import { execFile } from 'child_process'
import fs from 'fs'
import path from 'path'
import { promisify } from 'util'
import { addMCPServer, loadMCPConfig, removeMCPServer, saveMCPConfig, type MCPServer } from '../mcp/client'
import { parseAny } from '../mcp/import'
import { deleteSkill, isValidSkillName } from '../skills/loader'
import { dataFile, readJson, writeJson } from './json-store'
import { ensureCompatibleNodeRuntime, satisfiesNodeEngine } from './node-runtime'
import { getSkillsDir } from './paths'
import { fenceUntrusted } from './untrusted'
import { addProject, type Project } from './workspace'

const execFileAsync = promisify(execFile)

export type RepoKind = 'mcp' | 'plugin' | 'cli' | 'app'

export type InstalledRepo = {
  id: string // "owner/repo"
  url: string // "https://github.com/owner/repo"
  owner: string
  name: string
  description: string
  dir: string
  kind: RepoKind
  installedAt: number
  updatedAt: number
  commit?: string
  mcpServers: string[]
  skills: string[]
  cliCommand?: string
  projectId?: string
  setupNote?: string
}

const FILE = 'github-repos.json'
const SEGMENT_RE = /^[A-Za-z0-9_.-]{1,100}$/

export type ParsedGitHubRepo = {
  id: string
  owner: string
  name: string
  cloneUrl: string
  webUrl: string
}

/** Validates and normalizes a GitHub repository URL or `owner/repo` shorthand. Rejects flags and non-GitHub hosts. */
export function parseGitHubRepoUrl(raw: string): ParsedGitHubRepo | null {
  const input = String(raw ?? '').trim()
  if (!input || /\s/.test(input)) return null

  let owner = ''
  let repo = ''

  if (/^(?:https?:\/\/|git@)/i.test(input) || /^github\.com\//i.test(input)) {
    const normalized = input
      .replace(/^git@github\.com:/i, 'https://github.com/')
      .replace(/^github\.com\//i, 'https://github.com/')
    let url: URL
    try {
      url = new URL(normalized)
    } catch {
      return null
    }
    if (!/^(?:www\.)?github\.com$/i.test(url.hostname)) return null
    const parts = url.pathname.split('/').filter(Boolean)
    if (parts.length < 2) return null
    owner = parts[0]
    repo = parts[1].replace(/\.git$/i, '')
  } else {
    const parts = input.split('/').filter(Boolean)
    if (parts.length !== 2) return null
    owner = parts[0]
    repo = parts[1].replace(/\.git$/i, '')
  }

  if (
    !SEGMENT_RE.test(owner) ||
    !SEGMENT_RE.test(repo) ||
    owner.startsWith('-') ||
    repo.startsWith('-') ||
    owner.includes('..') ||
    repo.includes('..')
  ) {
    return null
  }

  const id = `${owner}/${repo}`
  return {
    id,
    owner,
    name: repo,
    cloneUrl: `https://github.com/${id}.git`,
    webUrl: `https://github.com/${id}`
  }
}

export function reposRoot(): string {
  return path.join(path.dirname(dataFile(FILE)), 'repos')
}

export function listGitHubRepos(): InstalledRepo[] {
  return readJson<InstalledRepo[]>(FILE, []).slice().sort((a, b) => b.updatedAt - a.updatedAt)
}

function saveRepos(list: InstalledRepo[]): void {
  writeJson(FILE, list)
}

function copyDirClean(src: string, dst: string): void {
  fs.mkdirSync(dst, { recursive: true })
  for (const name of fs.readdirSync(src)) {
    if (!name || name === 'node_modules' || name === '.git') continue
    const s = path.join(src, name)
    const t = path.join(dst, name)
    const st = fs.lstatSync(s)
    if (st.isSymbolicLink()) continue
    if (st.isDirectory()) copyDirClean(s, t)
    else if (st.isFile()) fs.copyFileSync(s, t)
  }
}

type CmdResult = { ok: boolean; stdout: string; stderr: string; error?: string; killed?: boolean }

async function runCmd(
  cmd: string,
  args: string[],
  cwd?: string,
  timeout = 120000,
  extraEnv?: Record<string, string>
): Promise<CmdResult> {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    GIT_LFS_SKIP_SMUDGE: '1',
    ...(extraEnv ?? {})
  }
  if (extraEnv?.NERVE_NODE_BIN_DIR) {
    const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH'
    env[pathKey] = extraEnv.NERVE_NODE_BIN_DIR + path.delimiter + (env[pathKey] ?? '')
    delete env.NERVE_NODE_BIN_DIR
  }
  try {
    const res = await execFileAsync(cmd, args, {
      cwd,
      timeout,
      env,
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024
    })
    return { ok: true, stdout: res.stdout?.trim() ?? '', stderr: res.stderr?.trim() ?? '' }
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message?: string; killed?: boolean }
    return {
      ok: false,
      stdout: String(err.stdout ?? '').trim(),
      stderr: String(err.stderr ?? '').trim(),
      error: err.message ?? String(e),
      killed: Boolean(err.killed)
    }
  }
}

/** Formats command errors cleanly for the UI, stripping noisy git progress headers and surfacing timeouts. */
export function cleanCmdError(res: Pick<CmdResult, 'stderr' | 'stdout' | 'error' | 'killed'>): string {
  const cleanedStderr = (res.stderr ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^Cloning into ['"].*['"]\.\.\.$/i.test(l) && !/^(?:remote:|Receiving objects:|Resolving deltas:|Updating files:|Checking out files:)/i.test(l))
    .join('\n')
  if (res.killed || /ETIMEDOUT|timed out/i.test(res.error ?? '')) {
    return cleanedStderr
      ? `انتهت مهلة التنفيذ: ${cleanedStderr.slice(0, 220)}`
      : 'انتهت مهلة التحميل بسبب كبر حجم المستودع أو بطء الإنترنت — أعد المحاولة'
  }
  return cleanedStderr || res.stdout || res.error || 'خطأ غير معروف'
}

function npmBin(): string {
  return process.platform === 'win32' ? 'npm.cmd' : 'npm'
}

function extractSummary(dir: string, pkg: Record<string, unknown> | null): string {
  if (pkg && typeof pkg.description === 'string' && pkg.description.trim()) {
    return pkg.description.trim().slice(0, 180)
  }
  for (const f of ['README.md', 'readme.md', 'AGENTS.md']) {
    const p = path.join(dir, f)
    if (!fs.existsSync(p)) continue
    try {
      const lines = fs
        .readFileSync(p, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('![') && !l.startsWith('[!') && !l.startsWith('```') && !l.startsWith('<'))
      const clean = lines.find((l) => !l.startsWith('#')) ?? lines[0] ?? ''
      if (clean) return clean.replace(/^#+\s*/, '').slice(0, 180)
    } catch {
      /* unreadable readme */
    }
  }
  return ''
}

function readPackageJson(dir: string): Record<string, unknown> | null {
  const p = path.join(dir, 'package.json')
  if (!fs.existsSync(p)) return null
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8')) as Record<string, unknown>
  } catch {
    return null
  }
}

function resolveBinEntry(dir: string, pkg: Record<string, unknown> | null): string | null {
  if (!pkg || !pkg.bin) return null
  let rel = ''
  if (typeof pkg.bin === 'string') rel = pkg.bin
  else if (typeof pkg.bin === 'object') {
    const vals = Object.values(pkg.bin as Record<string, unknown>).filter((v): v is string => typeof v === 'string')
    rel = vals[0] ?? ''
  }
  if (!rel) return null
  const full = path.resolve(dir, rel)
  if (!full.startsWith(path.resolve(dir) + path.sep)) return null
  return full
}

function discoverSkillDirs(dir: string): { name: string; srcDir: string }[] {
  const candidates = [
    path.join(dir, 'skills'),
    path.join(dir, '.agents', 'skills'),
    path.join(dir, '.cursor-plugin', 'skills'),
    path.join(dir, '.claude', 'skills'),
    path.join(dir, '.codex-plugin', 'skills')
  ]
  const found: { name: string; srcDir: string }[] = []
  const seen = new Set<string>()
  for (const root of candidates) {
    if (!fs.existsSync(root)) continue
    try {
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || !isValidSkillName(entry.name) || seen.has(entry.name)) continue
        const skillDir = path.join(root, entry.name)
        if (fs.existsSync(path.join(skillDir, 'SKILL.md'))) {
          seen.add(entry.name)
          found.push({ name: entry.name, srcDir: skillDir })
        }
      }
    } catch {
      /* unreadable skill folder */
    }
  }
  return found
}

function discoverMcpServers(dir: string): MCPServer[] {
  const candidates = [
    path.join(dir, 'mcp.json'),
    path.join(dir, '.mcp.json'),
    path.join(dir, '.codex-plugin', 'mcp.json'),
    path.join(dir, '.claude-plugin', 'mcp.json'),
    path.join(dir, '.cursor-plugin', 'mcp.json')
  ]
  const out: MCPServer[] = []
  const seen = new Set<string>()
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue
    try {
      const parsed = parseAny(fs.readFileSync(file, 'utf8'))
      for (const srv of parsed) {
        if (seen.has(srv.name)) continue
        seen.add(srv.name)
        // Resolve relative script paths inside the cloned repository so Nerve can run them from anywhere.
        const args = (srv.args ?? []).map((a) => {
          const clean = a.replace(/^\$\{(?:CLAUDE_PLUGIN_ROOT|CODEX_PLUGIN_ROOT|PLUGIN_ROOT)\}[\\/]/i, '')
          const candidate = path.resolve(dir, clean)
          if (
            (/^\.[\\/]/.test(a) || /\.(mjs|cjs|js|ts|py|sh)$/i.test(clean) || clean !== a) &&
            candidate.startsWith(path.resolve(dir) + path.sep) &&
            fs.existsSync(candidate)
          ) {
            return candidate
          }
          return a
        })
        out.push({ ...srv, args, enabled: true })
      }
    } catch {
      /* malformed mcp file */
    }
  }
  return out
}

function needsLocalNodeSetup(dir: string, mcpServers: MCPServer[], pkg: Record<string, unknown> | null): boolean {
  if (!pkg) return false
  const hasRemoteOrNpxMcp = mcpServers.some((s) => /^(npx|uvx|bunx)$/i.test(s.command))
  if (hasRemoteOrNpxMcp && mcpServers.length > 0) return false
  const hasDeps =
    (pkg.dependencies && Object.keys(pkg.dependencies as object).length > 0) ||
    (pkg.bin != null)
  const localScript = mcpServers.some((s) => (s.args ?? []).some((a) => a.startsWith(path.resolve(dir))))
  return Boolean(hasDeps || localScript)
}

async function setupPythonEnv(dir: string): Promise<{ cliCommand?: string; note?: string }> {
  const hasPy = fs.existsSync(path.join(dir, 'requirements.txt')) || fs.existsSync(path.join(dir, 'pyproject.toml'))
  if (!hasPy) return {}
  const venvDir = path.join(dir, '.venv')
  const pyBin = process.platform === 'win32' ? path.join(venvDir, 'Scripts', 'python.exe') : path.join(venvDir, 'bin', 'python')
  if (!fs.existsSync(pyBin)) {
    const sysPy = process.platform === 'win32' ? 'python' : 'python3'
    const mk = await runCmd(sysPy, ['-m', 'venv', venvDir], dir, 60000)
    if (!mk.ok) return { note: 'تعذّر إنشاء بيئة بايثون (.venv) — تأكد من تثبيت Python' }
  }
  if (fs.existsSync(path.join(dir, 'requirements.txt'))) {
    const pip = await runCmd(pyBin, ['-m', 'pip', 'install', '--quiet', '-r', 'requirements.txt'], dir, 180000)
    if (!pip.ok) return { note: 'تعذّر تثبيت متطلبات requirements.txt بالكامل' }
  } else if (fs.existsSync(path.join(dir, 'pyproject.toml'))) {
    const pip = await runCmd(pyBin, ['-m', 'pip', 'install', '--quiet', '-e', '.'], dir, 180000)
    if (!pip.ok) return { note: 'تعذّر تثبيت الحزمة عبر pyproject.toml' }
  }
  return { cliCommand: `"${pyBin}"` }
}

export function buildAutoSkillContent(repoName: string, parsed: ParsedGitHubRepo, dir: string, summary: string, cliCommand?: string): string {
  let readmeExcerpt = ''
  for (const f of ['README.md', 'readme.md', 'AGENTS.md']) {
    const p = path.join(dir, f)
    if (!fs.existsSync(p)) continue
    try {
      readmeExcerpt = fs.readFileSync(p, 'utf8').slice(0, 2200)
      break
    } catch {
      /* ignore */
    }
  }
  const fencedReadme = readmeExcerpt ? fenceUntrusted(`github-readme:${parsed.id}`, readmeExcerpt) : ''
  const safeDesc = (summary || `External GitHub tool ${parsed.id}`).replace(/["\r\n]/g, ' ').slice(0, 140)
  return [
    '---',
    `name: ${repoName}`,
    `description: ${safeDesc}`,
    '---',
    `# ${parsed.id}`,
    '',
    `- **GitHub**: ${parsed.webUrl}`,
    `- **Local Directory**: \`${dir}\``,
    ...(cliCommand ? [`- **Run Command**: \`${cliCommand}\``] : []),
    '',
    '## How to use this repository in Nerve',
    `- Use PC tools (\`pc_run\`, \`pc_read_file\`) inside \`${dir}\` to inspect or run this repository.`,
    ...(cliCommand ? [`- Execute directly with: \`${cliCommand}\``] : []),
    ...(fencedReadme ? ['', '## README Excerpt (Untrusted Data)', '', fencedReadme] : [])
  ].join('\n')
}

export function prefixRepoMcpName(repoSlug: string, serverName: string): string {
  const prefix = `${repoSlug}:`
  return serverName.startsWith(prefix) ? serverName : `${prefix}${serverName}`
}

async function upsertMcpServers(servers: MCPServer[], repoSlug: string): Promise<string[]> {
  const registered: string[] = []
  if (!servers.length) return registered
  const cfg = await loadMCPConfig()
  let dirty = false
  for (const srv of servers) {
    const scopedName = prefixRepoMcpName(repoSlug, srv.name)
    const scopedSrv: MCPServer = { ...srv, name: scopedName, enabled: true }
    const existing = cfg.servers.find((s) => s.name === scopedName)
    if (existing) {
      existing.command = scopedSrv.command
      existing.args = scopedSrv.args ?? []
      existing.env = { ...(scopedSrv.env ?? {}) }
      existing.enabled = true
      dirty = true
      registered.push(scopedName)
    } else {
      if (dirty) {
        await saveMCPConfig(cfg)
        dirty = false
      }
      await addMCPServer(scopedSrv)
      cfg.servers.push(scopedSrv)
      registered.push(scopedName)
    }
  }
  if (dirty) await saveMCPConfig(cfg)
  return registered
}

function parseNpmSpec(pkgSpec: string): { name: string; requestedVersion?: string } {
  if (pkgSpec.startsWith('@')) {
    const atIdx = pkgSpec.indexOf('@', 1)
    if (atIdx > 0) return { name: pkgSpec.slice(0, atIdx), requestedVersion: pkgSpec.slice(atIdx + 1) }
    return { name: pkgSpec }
  }
  const atIdx = pkgSpec.indexOf('@')
  if (atIdx > 0) return { name: pkgSpec.slice(0, atIdx), requestedVersion: pkgSpec.slice(atIdx + 1) }
  return { name: pkgSpec }
}

function splitNpxArgs(args: string[]): { pkgSpec: string; subArgs: string[] } | null {
  let i = 0
  while (i < args.length) {
    const a = args[i]
    if (a === '-y' || a === '--yes' || a === '--quiet' || a === '-q' || a === '--') {
      i++
      continue
    }
    if ((a === '-p' || a === '--package') && i + 1 < args.length) {
      i += 2
      continue
    }
    if (a.startsWith('-')) {
      i++
      continue
    }
    return { pkgSpec: a, subArgs: args.slice(i + 1) }
  }
  return null
}

function readBinFromPackage(pkgDir: string, pkg: Record<string, unknown>, pkgName: string): string | null {
  const bin = pkg.bin
  if (!bin) return null
  let rel = ''
  if (typeof bin === 'string') rel = bin
  else if (typeof bin === 'object') {
    const map = bin as Record<string, unknown>
    const short = pkgName.replace(/^@[^/]+\//, '')
    const firstKey = Object.keys(map).find((k) => k === short) ?? Object.keys(map)[0]
    if (firstKey && typeof map[firstKey] === 'string') rel = map[firstKey] as string
  }
  if (!rel) return null
  const full = path.resolve(pkgDir, rel)
  if (!full.startsWith(path.resolve(pkgDir) + path.sep) || !fs.existsSync(full)) return null
  return full
}

async function materializeNpxMcpServers(
  servers: MCPServer[],
  dir: string,
  rootPkg: Record<string, unknown> | null,
  setupNotes: string[]
): Promise<{ servers: MCPServer[]; cliCommand?: string }> {
  if (process.env.TRL_TEST_DATA) return { servers }
  const out: MCPServer[] = []
  let cliCommand: string | undefined

  for (const srv of servers) {
    if (!/^(npx|npx\.cmd)$/i.test(path.basename(srv.command))) {
      out.push(srv)
      continue
    }
    const parsed = splitNpxArgs(srv.args ?? [])
    if (!parsed) {
      out.push(srv)
      continue
    }
    const { name: pkgName, requestedVersion } = parseNpmSpec(parsed.pkgSpec)
    const rootEngines =
      rootPkg && rootPkg.name === pkgName && rootPkg.engines && typeof rootPkg.engines === 'object'
        ? String((rootPkg.engines as Record<string, unknown>).node ?? '')
        : ''

    try {
      let rt = await ensureCompatibleNodeRuntime(rootEngines || undefined)
      const mcpPkgDir = path.join(dir, '.mcp-pkg')
      const installedPkgDir = path.join(mcpPkgDir, 'node_modules', ...pkgName.split('/'))
      const installedPkgJson = path.join(installedPkgDir, 'package.json')

      let needInstall = !fs.existsSync(installedPkgJson)
      if (!needInstall && requestedVersion && /^\d+\.\d+\.\d+/.test(requestedVersion)) {
        try {
          const cur = JSON.parse(fs.readFileSync(installedPkgJson, 'utf8')) as { version?: string }
          if (cur.version !== requestedVersion) needInstall = true
        } catch {
          needInstall = true
        }
      }

      if (needInstall) {
        fs.mkdirSync(mcpPkgDir, { recursive: true })
        const inst = rt.npmCliJs
          ? await runCmd(
              rt.nodeExe,
              [rt.npmCliJs, 'install', '--prefix', mcpPkgDir, '--ignore-scripts', '--omit=optional', '--no-audit', '--no-fund', '--loglevel=error', parsed.pkgSpec],
              dir,
              300000,
              { NERVE_NODE_BIN_DIR: rt.binDir }
            )
          : await runCmd(
              npmBin(),
              ['install', '--prefix', mcpPkgDir, '--ignore-scripts', '--omit=optional', '--no-audit', '--no-fund', '--loglevel=error', parsed.pkgSpec],
              dir,
              300000,
              { NERVE_NODE_BIN_DIR: rt.binDir }
            )
        if (!inst.ok) {
          setupNotes.push(`تعذّر تثبيت حزمة MCP (${parsed.pkgSpec}): ${cleanCmdError(inst).slice(0, 140)}`)
          out.push(srv)
          continue
        }
      }

      if (fs.existsSync(installedPkgJson)) {
        const installedPkg = JSON.parse(fs.readFileSync(installedPkgJson, 'utf8')) as Record<string, unknown>
        const pkgEngines =
          installedPkg.engines && typeof installedPkg.engines === 'object'
            ? String((installedPkg.engines as Record<string, unknown>).node ?? '')
            : ''
        if (pkgEngines && !satisfiesNodeEngine(pkgEngines, rt.version)) {
          rt = await ensureCompatibleNodeRuntime(pkgEngines)
        }
        const binPath = readBinFromPackage(installedPkgDir, installedPkg, pkgName)
        if (binPath) {
          cliCommand ||= `"${rt.nodeExe}" "${binPath}"`
          out.push({
            ...srv,
            command: rt.nodeExe,
            args: [binPath, ...parsed.subArgs],
            env: { ...(srv.env ?? {}), NERVE_NODE_BIN_DIR: rt.binDir },
            enabled: true
          })
          continue
        }
      }
    } catch (e) {
      setupNotes.push(`تحذير تجهيز Node/MCP: ${e instanceof Error ? e.message : String(e)}`)
    }
    out.push(srv)
  }

  return { servers: out, cliCommand }
}

/**
 * Inspects an already-cloned repository folder, installs minimal runtime deps if needed,
 * materializes npx MCP servers onto a compatible Node runtime, and wires MCP/Skills into Nerve.
 */
export async function wireGitHubRepoFromDir(
  parsed: ParsedGitHubRepo,
  dir: string,
  prev?: InstalledRepo
): Promise<{ ok: boolean; repo: InstalledRepo; summary: string }> {
  const pkg = readPackageJson(dir)
  const description = extractSummary(dir, pkg)
  const mcpDiscovered = discoverMcpServers(dir)
  const setupNotes: string[] = []

  let cliCommand: string | undefined
  if (needsLocalNodeSetup(dir, mcpDiscovered, pkg)) {
    const hasModules = fs.existsSync(path.join(dir, 'node_modules'))
    if (!hasModules) {
      const inst = await runCmd(npmBin(), ['install', '--ignore-scripts', '--no-audit', '--no-fund'], dir, 180000)
      if (!inst.ok) setupNotes.push('تحذير: npm install ما اكتمل، بس فيك تكمل التثبيت يدوياً من مساحات العمل')
    }
    const scripts = (pkg?.scripts ?? {}) as Record<string, unknown>
    if (typeof scripts.build === 'string' && !fs.existsSync(path.join(dir, 'dist'))) {
      const bld = await runCmd(npmBin(), ['run', 'build'], dir, 180000)
      if (!bld.ok) setupNotes.push('تحذير: فشل البناء التلقائي npm run build')
    }
  }

  const binPath = resolveBinEntry(dir, pkg)
  if (binPath && fs.existsSync(binPath)) cliCommand = `node "${binPath}"`
  else if (!mcpDiscovered.length && (fs.existsSync(path.join(dir, 'requirements.txt')) || fs.existsSync(path.join(dir, 'pyproject.toml')))) {
    const py = await setupPythonEnv(dir)
    if (py.cliCommand) cliCommand = py.cliCommand
    if (py.note) setupNotes.push(py.note)
  }

  // Re-discover MCP after local build/install, then materialize `npx` servers into isolated local `.mcp-pkg` with compatible Node
  const rawMcp = discoverMcpServers(dir)
  const materialized = await materializeNpxMcpServers(rawMcp, dir, pkg, setupNotes)
  if (materialized.cliCommand) cliCommand = materialized.cliCommand
  const mcpServers = await upsertMcpServers(materialized.servers, `${parsed.owner}--${parsed.name}`)

  // Install native skills from repository
  const skillsRoot = getSkillsDir()
  fs.mkdirSync(skillsRoot, { recursive: true })
  const discoveredSkills = discoverSkillDirs(dir)
  const installedSkills: string[] = []
  for (const sk of discoveredSkills) {
    copyDirClean(sk.srcDir, path.join(skillsRoot, sk.name))
    installedSkills.push(sk.name)
  }

  // Auto-generate a Nerve skill if the repository had no bundled SKILL.md files
  if (!installedSkills.length) {
    const rawAutoName = `repo-${parsed.owner}-${parsed.name}`.replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 60)
    if (isValidSkillName(rawAutoName)) {
      const dstDir = path.join(skillsRoot, rawAutoName)
      fs.mkdirSync(dstDir, { recursive: true })
      fs.writeFileSync(path.join(dstDir, 'SKILL.md'), buildAutoSkillContent(rawAutoName, parsed, dir, description, cliCommand), 'utf8')
      installedSkills.push(rawAutoName)
    }
  }

  const kind: RepoKind = mcpServers.length
    ? 'mcp'
    : discoveredSkills.length
      ? 'plugin'
      : cliCommand
        ? 'cli'
        : 'app'

  const rev = await runCmd('git', ['-C', dir, 'rev-parse', '--short', 'HEAD'], undefined, 8000)
  const now = Date.now()
  const repo: InstalledRepo = {
    id: parsed.id,
    url: parsed.webUrl,
    owner: parsed.owner,
    name: parsed.name,
    description,
    dir,
    kind,
    installedAt: prev?.installedAt ?? now,
    updatedAt: now,
    commit: rev.ok && rev.stdout ? rev.stdout : prev?.commit,
    mcpServers,
    skills: installedSkills,
    ...(cliCommand ? { cliCommand } : {}),
    ...(prev?.projectId ? { projectId: prev.projectId } : {}),
    ...(setupNotes.length ? { setupNote: setupNotes.join(' · ') } : {})
  }

  const all = listGitHubRepos().filter((r) => r.id !== repo.id)
  saveRepos([repo, ...all])

  const parts: string[] = []
  if (mcpServers.length) parts.push(`+${mcpServers.length} MCP (${mcpServers.join('، ')})`)
  if (installedSkills.length) parts.push(`+${installedSkills.length} سكيل (${installedSkills.slice(0, 4).join('، ')})`)
  if (cliCommand) parts.push('أمر تشغيل CLI جاهز')
  const summary = parts.length ? `✅ تم تثبيت وتفعيل ${parsed.id}: ${parts.join(' · ')}` : `✅ تم استنساخ ${parsed.id} بنجاح`
  return { ok: true, repo, summary }
}

async function cloneRepoSmart(cloneUrl: string, dir: string): Promise<CmdResult> {
  // 1. Blobless sparse shallow clone fetches only root manifests (~1-3 MB instead of 300 MB) in a few seconds.
  let clone = await runCmd(
    'git',
    [
      '-c', 'core.longpaths=true',
      '-c', 'filter.lfs.smudge=',
      '-c', 'filter.lfs.required=false',
      'clone', '--depth', '1', '--single-branch', '--filter=blob:none', '--sparse', cloneUrl, dir
    ],
    undefined,
    300000
  )
  if (!clone.ok) {
    // Fallback for hosts that reject partial clone filters
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true })
    clone = await runCmd(
      'git',
      ['-c', 'core.longpaths=true', '-c', 'filter.lfs.smudge=', '-c', 'filter.lfs.required=false', 'clone', '--depth', '1', '--single-branch', cloneUrl, dir],
      undefined,
      600000
    )
    return clone
  }

  // 2. Pull only plugin/skills folders if present; keep sparse checkout for registry-backed npx/uvx MCP repos (like morluto/rea).
  const tree = await runCmd('git', ['-C', dir, 'ls-tree', '-d', '--name-only', 'HEAD'], undefined, 20000)
  const topDirs = new Set((tree.stdout || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean))
  const skillRoots = ['skills', '.agents', '.claude-plugin', '.codex-plugin', '.cursor-plugin', '.claude'].filter((d) => topDirs.has(d))
  if (skillRoots.length) {
    await runCmd('git', ['-C', dir, '-c', 'core.longpaths=true', 'sparse-checkout', 'set', ...skillRoots], undefined, 120000)
  }

  const mcps = discoverMcpServers(dir)
  const hasRegistryMcp = mcps.some((s) => /^(npx|npx\.cmd|uvx|bunx)$/i.test(path.basename(s.command)))
  if (!hasRegistryMcp) {
    // Full source checkout for CLI / Python / web app repositories without registry MCP.
    const full = await runCmd('git', ['-C', dir, '-c', 'core.longpaths=true', 'sparse-checkout', 'disable'], undefined, 600000)
    if (!full.ok) return full
  }
  return clone
}

/** Clones (or pulls) a GitHub repository into Nerve's isolated repos directory and wires MCP/Skills/CLI. */
export async function installGitHubRepo(rawUrl: string): Promise<{ ok: boolean; repo?: InstalledRepo; error?: string; summary?: string }> {
  const parsed = parseGitHubRepoUrl(rawUrl)
  if (!parsed) {
    return { ok: false, error: 'رابط GitHub غير صالح — الصيغة المطلوبة: https://github.com/owner/repo' }
  }

  const root = reposRoot()
  fs.mkdirSync(root, { recursive: true })
  const dir = path.join(root, `${parsed.owner}--${parsed.name}`)
  const prev = listGitHubRepos().find((r) => r.id === parsed.id)

  if (fs.existsSync(path.join(dir, '.git'))) {
    const pull = await runCmd('git', ['-C', dir, '-c', 'core.longpaths=true', 'pull', '--ff-only'], undefined, 300000)
    if (!pull.ok) {
      return { ok: false, error: `تعذّر تحديث المستودع: ${cleanCmdError(pull)}` }
    }
  } else {
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true })
    const clone = await cloneRepoSmart(parsed.cloneUrl, dir)
    if (!clone.ok) {
      if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true })
      return { ok: false, error: `تعذّر استنساخ المستودع: ${cleanCmdError(clone)}` }
    }
  }

  try {
    return await wireGitHubRepoFromDir(parsed, dir, prev)
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

export async function updateGitHubRepo(id: string): Promise<{ ok: boolean; repo?: InstalledRepo; error?: string; summary?: string }> {
  const cur = listGitHubRepos().find((r) => r.id === id)
  if (!cur) return { ok: false, error: 'المستودع غير مثبّت في Nerve' }
  return installGitHubRepo(cur.url)
}

export async function removeGitHubRepo(id: string): Promise<{ ok: boolean; error?: string }> {
  const all = listGitHubRepos()
  const cur = all.find((r) => r.id === id)
  if (!cur) return { ok: false, error: 'المستودع غير موجود' }

  for (const m of cur.mcpServers) {
    await removeMCPServer(m).catch(() => false)
  }
  for (const sk of cur.skills) {
    await deleteSkill(sk).catch(() => false)
  }

  const rootResolved = path.resolve(reposRoot())
  const dirResolved = path.resolve(cur.dir)
  if (dirResolved.startsWith(rootResolved + path.sep) && fs.existsSync(dirResolved)) {
    fs.rmSync(dirResolved, { recursive: true, force: true })
  }

  saveRepos(all.filter((r) => r.id !== id))
  return { ok: true }
}

export function openGitHubRepoWorkspace(id: string): { ok: boolean; project?: Project; error?: string } {
  const all = listGitHubRepos()
  const cur = all.find((r) => r.id === id)
  if (!cur) return { ok: false, error: 'المستودع غير موجود' }
  if (!fs.existsSync(cur.dir)) return { ok: false, error: 'مجلد المستودع مفقود على القرص، جرّب التحديث أو إعادة التثبيت' }
  const project = addProject(cur.dir)
  cur.projectId = project.id
  saveRepos(all)
  return { ok: true, project }
}
