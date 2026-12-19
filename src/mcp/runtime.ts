import { setComputerBase } from '../computer/pathbase'
import { addBrowserOnlyTools, addComputerTools, computerEnabled, confirmAlways } from '../computer/control'
import { currentSignal } from '../core/progress'
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'

export function hasSavedWorkspaceCred(email?: string): boolean {
  const clean = email?.trim()
  if (!clean) return false
  const dir = path.join(os.homedir(), '.google_workspace_mcp', 'credentials')
  for (const name of [clean, clean.toLowerCase()]) {
    try {
      if (fs.existsSync(path.join(dir, `${name}.json`))) return true
    } catch {
      /* ignore fs errors */
    }
  }
  return false
}

export function stripManagedMcpParams<T extends { properties?: Record<string, unknown>; required?: string[] } | undefined>(
  server: string,
  googleEmail: string | undefined,
  schema: T
): T {
  if (server !== 'google-workspace' || !googleEmail || !schema?.properties?.user_google_email) return schema
  const next = JSON.parse(JSON.stringify(schema))
  delete next.properties.user_google_email
  if (Array.isArray(next.required)) {
    next.required = next.required.filter((r: string) => r !== 'user_google_email')
  }
  return next
}
import type OpenAI from 'openai'
import { loadSkill, skillCatalog } from '../skills/loader'
import { relevantSkillsForPrompt } from '../core/master'
import { hasMcpRemoteToken, loadMCPConfig, isRemoteLoginServer, spawnMcpChild, type MCPServer } from './client'
import { readFile, listFiles } from '../tools/file-tools'
import { readState } from '../core/state'
import { approveNewTool, approveWrite, auditLog, getAccounts } from '../core/accounts'
import { fenceUntrusted } from '../core/untrusted'
import { shell } from 'electron'
import { addPlaceTools } from '../tools/place-tools'
import { getPrefs } from '../core/prefs'
import { needsBrowser, needsDocTools, needsLocation, needsSecurity } from '../core/guidance'
import { addDocTools } from '../tools/doc-tools'
import { addSecurityTools } from '../tools/security-tools'
import { addSandboxTools, needsSandbox } from '../tools/sandbox-tools'
import { addNotebookTools, needsNotebook } from '../tools/notebook-tools'
import { addGoogleMediaTools, needsGoogleMedia } from '../tools/google-media-tools'
import { addWebTools } from '../computer/devtools'
import { installGitHubRepo, listGitHubRepos, removeGitHubRepo, updateGitHubRepo } from '../core/github-repos'
import { toolPrior } from '../core/learning'
import { neededConnectors } from '../core/connector-hints'
import { verifyAfter } from '../computer/extras'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Pending = { resolve: (v: any) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }

class Conn {
  private child: ChildProcessWithoutNullStreams
  private buf = ''
  private id = 0
  private pending = new Map<number, Pending>()
  dead = false

  constructor(server: MCPServer, onExit: () => void, nonInteractive = false) {
    this.child = spawnMcpChild(server, { nonInteractive })
    const fail = (e: Error): void => {
      this.dead = true
      for (const p of this.pending.values()) {
        clearTimeout(p.timer)
        p.reject(e)
      }
      this.pending.clear()
      onExit()
    }
    this.child.on('error', (e) => fail(e))
    this.child.on('exit', () => fail(new Error('MCP server exited')))
    this.child.stderr.on('data', () => undefined)
    this.child.stdin.on('error', () => undefined)
    this.child.stdout.on('data', (d) => {
      this.buf += d.toString()
      let i: number
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i).trim()
        this.buf = this.buf.slice(i + 1)
        if (!line) continue
        try {
          const msg = JSON.parse(line)
          const p = typeof msg.id === 'number' ? this.pending.get(msg.id) : undefined
          if (!p) continue
          this.pending.delete(msg.id)
          clearTimeout(p.timer)
          if (msg.error) p.reject(new Error(msg.error.message ?? 'MCP error'))
          else p.resolve(msg.result)
        } catch {
          /* non-JSON line */
        }
      }
    })
  }

  request(method: string, params: unknown, ms: number): Promise<any> {
    return new Promise((resolve, reject) => {
      if (this.dead) return reject(new Error('MCP connection closed'))
      const id = ++this.id
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`MCP timeout: ${method}`))
      }, ms)
      this.pending.set(id, { resolve, reject, timer })
      this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    })
  }

  notify(method: string): void {
    this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n')
  }

  kill(): void {
    this.dead = true
    try {
      if (process.platform === 'win32' && this.child.pid) {
        spawn('taskkill', ['/pid', String(this.child.pid), '/T', '/F'], { windowsHide: true })
      } else this.child.kill()
    } catch {
      /* ignore */
    }
  }
}

const pool = new Map<string, Promise<Conn>>()

function getConn(server: MCPServer, nonInteractive = false): Promise<Conn> {
  const existing = pool.get(server.name)
  if (existing) return existing
  const p = (async () => {
    const c = new Conn(server, () => pool.delete(server.name), nonInteractive)
    try {
      await c.request(
        'initialize',
        { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'ai-router-os', version: '1.0.0' } },
        120000
      )
      c.notify('notifications/initialized')
      return c
    } catch (e) {
      c.kill()
      pool.delete(server.name)
      throw e
    }
  })()
  pool.set(server.name, p)
  p.catch(() => pool.delete(server.name))
  return p
}

export type McpToolInfo = { fullName: string; server: string; name: string; description: string; schema: any }
// Per-server cache: a server that failed to answer (cold start under load) is NOT cached, so the next call retries it.
const toolCache = new Map<string, { at: number; tools: McpToolInfo[] }>()
const TTL = 10 * 60 * 1000
// A failed server is not retried for a while, and one request never waits more than WAIT_MS for cold starters (they keep starting in the background).
const failedAt = new Map<string, number>()
const FAIL_TTL = 5 * 60 * 1000
const WAIT_MS = 15000

const safe = (s: string): string => s.replace(/[^a-zA-Z0-9_-]/g, '_')

export function clearMcpFailure(name: string): void {
  failedAt.delete(name)
}

const DOMAIN_SERVER_MATCH: [RegExp, RegExp][] = [
  [/google-workspace/i, /gmail|email|mail|inbox|calendar|drive|docs|sheets|slides|tasks|contacts|google|ايميل|إيميل|ايميلات|إيميلات|جيميل|جي\s*ميل|بريد|تقويم|كلندر|موعد|اجتماع|درايف|مستند|شيت|سلايد|مهام|جهات اتصال/i],
  [/ms365/i, /outlook|onedrive|onenote|excel|teams|microsoft|ms365|اوتلوك|مايكروسوفت|ون درايف/i],
  [/github/i, /github|repo|issue|pull request|\bpr\b|commit|branch|غيت هاب|مستودع/i],
  [/gcloud/i, /gcloud|google cloud|\bgcp\b|cloud run|bigquery|iam/i],
  [/kubernetes/i, /k8s|kubectl|kubernetes|\bpod\b|cluster|namespace|helm|كلاستر/i],
  [/terraform/i, /terraform|hcl|tfstate/i],
  [/sql-database/i, /\bsql\b|sqlite|database|table|query|قاعدة بيانات|جدول|استعلام/i],
  [/whisper-transcribe|deepgram/i, /transcribe|whisper|audio|mp3|wav|تفريغ|ملف صوت/i],
  [/office-files/i, /docx|xlsx|pptx|\bpdf\b|word|excel|powerpoint|markitdown|ملف أوفيس|وورد|اكسل/i],
  [/colab/i, /colab|\bgpu\b|كولاب/i],
  [/live-search|web-crawler/i, /search|web|url|http|fetch|crawl|ddg|ابحث|بحث|موقع|رابط|أخبار|سعر|طقس/i],
  [/filesystem|desktopcommander|system-monitor|windows/i, /file|folder|directory|desktop|process|cpu|ram|disk|window|ملف|مجلد|سطح المكتب|معالج|رام|قرص|جهازي/i]
]

/** Strips OS directory prefixes (e.g. C:\Users\...\Desktop\, C:\...\My Drive\...) so folder names never trigger unrelated MCP servers or disable lean mode, while keeping filenames/extensions like report.xlsx. */
export function stripPathPrefixes(text: string): string {
  return text
    .replace(/[A-Za-z]:\\(?:[^\\\r\n]+\\)+/g, '')
    .replace(/(?:^|[\s(])\/(?:[^\s/\r\n]+\/)+/g, ' ')
    .replace(/\bGoogleDriveFS\b/gi, '')
}

/** Picks at most 4 uncached MCP servers relevant to the prompt, avoiding cold-booting idle servers. */
export function relevantMcpServers(servers: MCPServer[], query: string, opts?: { fresh?: boolean }): string[] {
  const q = stripPathPrefixes(query).trim().toLowerCase()
  const matched: string[] = []
  for (const s of servers) {
    if (matched.length >= 4) break
    const name = s.name.toLowerCase()
    if (opts?.fresh && /(live-search|web-crawler)/i.test(name)) {
      matched.push(s.name)
      continue
    }
    if (!q) continue
    if (DOMAIN_SERVER_MATCH.some(([srvRe, qRe]) => srvRe.test(name) && qRe.test(q))) {
      matched.push(s.name)
      continue
    }
    const tokens = name.split(/[-_./]+/).filter((t) => t.length >= 3)
    if (tokens.some((t) => q.includes(t))) matched.push(s.name)
  }
  return matched
}

// opts.only: start/ask just this one server (an explicit test must not wait behind 25 cold starts), ignore its recent failure and wait longer.
// opts.query: lazy on-demand mode — already-cached servers stay available at 0ms, while cold servers only start when relevant to the prompt.
export async function listMcpTools(opts?: { only?: string; waitMs?: number; query?: string; fresh?: boolean; nonInteractive?: boolean }): Promise<McpToolInfo[]> {
  const cfg = await loadMCPConfig()
  // 5.21.17: سيرفرات OAuth البعيدة ما بتشتغل تلقائياً (بتفتح صفحة تسجيل دخول بالمتصفح)، بس إذا طلبتها بالاسم.
  // 5.21.26: a remote OAuth server the user already connected (sign-in done, token stored) is a normal server; only the never-connected ones stay off.
  const connected = getAccounts().connected
  const active = cfg.servers.filter((s) => s.enabled !== false && (opts?.only ? s.name === opts.only : !isRemoteLoginServer(s) || connected.includes(s.name) || hasMcpRemoteToken(s)))
  let stale = active.filter((s) => {
    const hit = toolCache.get(s.name)
    if (hit && Date.now() - hit.at <= TTL) return false
    if (opts?.only) return true
    const f = failedAt.get(s.name)
    return !(f && Date.now() - f < FAIL_TTL)
  })
  if (!opts?.only && opts?.query !== undefined) {
    const want = new Set(relevantMcpServers(stale, opts.query, { fresh: opts.fresh }))
    stale = stale.filter((s) => want.has(s.name))
  }
  if (stale.length) {
    const work = Promise.all(
      stale.map(async (s) => {
        try {
          const c = await getConn(s, !!opts?.nonInteractive)
          const r = await c.request('tools/list', {}, 60000)
          const mapped = ((r?.tools ?? []) as any[]).map(
            (t): McpToolInfo => ({
              fullName: `${safe(s.name)}__${safe(String(t.name))}`.slice(0, 64),
              server: s.name,
              name: String(t.name),
              description: String(t.description ?? ''),
              schema: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object', properties: {} }
            })
          )
          toolCache.set(s.name, { at: Date.now(), tools: mapped })
          failedAt.delete(s.name)
        } catch (e) {
          failedAt.set(s.name, Date.now())
          console.warn('[MCP] tools/list failed for', s.name, e instanceof Error ? e.message : e)
        }
      })
    )
    await Promise.race([work, new Promise((r) => setTimeout(r, opts?.waitMs ?? WAIT_MS))])
  }
  return active.flatMap((s) => toolCache.get(s.name)?.tools ?? [])
}

const GOOGLE_AUTH = /https:\/\/accounts\.google\.com\/o\/oauth2[^\s)>\]"']+/
let lastReauth = 0

export async function callMcpTool(info: McpToolInfo, args: Record<string, unknown>, opts?: { noReauth?: boolean }): Promise<string> {
  const cfg = await loadMCPConfig()
  const server = cfg.servers.find((s) => s.name === info.server && s.enabled !== false)
  if (!server) return 'Error: MCP server is disabled or removed'
  try {
    const c = await getConn(server)
    const r = await c.request('tools/call', { name: info.name, arguments: args }, 60000)
    const text = ((r?.content ?? []) as any[])
      .map((x) => (x?.type === 'text' ? String(x.text) : `[${x?.type ?? 'content'}]`))
      .join('\n')
    // Expired Google sign-in: open the login page for the user instead of failing silently (at most once per 3 minutes).
    if (!opts?.noReauth && info.server === 'google-workspace') {
      const url = text.match(GOOGLE_AUTH)?.[0]
      if (url) {
        if (Date.now() - lastReauth > 3 * 60 * 1000) {
          lastReauth = Date.now()
          void shell.openExternal(url)
        }
        return 'Error: Google sign-in has expired. A login page was opened in the user\'s browser. Tell the user to sign in there, then ask again. Do not retry now.'
      }
    }
    return (r?.isError ? 'Error: ' : '') + text
  } catch (e) {
    return 'Error: ' + (e instanceof Error ? e.message : String(e))
  }
}

export function resetMcp(): void {
  closeAllMcp()
  toolCache.clear()
}

export async function mcpStatus(): Promise<{ id: string; prefix: string; running: boolean; tools: number; names: string[] }[]> {
  const cfg = await loadMCPConfig()
  return cfg.servers
    .filter((s) => s.enabled !== false)
    .map((s) => {
      const hit = toolCache.get(s.name)
      return { id: s.name, prefix: safe(s.name) + '__', running: pool.has(s.name), tools: hit?.tools.length ?? 0, names: (hit?.tools ?? []).map((t) => t.name) }
    })
}

export function closeAllMcp(): void {
  for (const p of pool.values()) p.then((c) => c.kill()).catch(() => undefined)
  pool.clear()
}

export type Toolset = {
  defs: OpenAI.Chat.ChatCompletionTool[]
  call: (name: string, args: Record<string, unknown>) => Promise<string>
  // Why some capabilities are missing this turn (shown to the model and, if it pretends, to the user).
  notes: string[]
  // Authoritative active integration guidance (e.g. ready MCP connectors so models do not open embedded sign-in pages).
  hints?: string[]
}

const MAX_MCP = 12
// Permanent deletion is never offered to the model, even when write access is on.
const HARD_BLOCK = /(delete|purge|empty[_-]?trash)/i
// Arabic request words -> English tool keywords, so Arabic requests can find English tool names.
const SYN: [RegExp, string[]][] = [
  [/ايميل|إيميل|ايميلات|إيميلات|بريد|رسال|ايميلاتي|جيميل|جي\s*ميل/, ['gmail', 'email', 'message', 'messages', 'thread', 'search', 'labels', 'content', 'draft', 'send']],
  [/تقويم|كلندر|موعد|مواعيد|اجتماع|حدث/, ['calendar', 'event', 'events']],
  [/مهام|مهمة|ملاحظ|تذكير/, ['task', 'tasks']],
  [/درايف|ملفات|مجلد/, ['drive', 'file', 'files', 'folder']],
  [/جدول بيانات|شيت|اكسل|إكسل/, ['sheet', 'spreadsheet', 'values']],
  [/مستند|دوك|وثيقة/, ['doc', 'docs', 'document']],
  [/عرض تقديمي|سلايد|بوربوينت/, ['presentation', 'slides']],
  [/جهات اتصال|جهة اتصال|كونتاكت/, ['contact', 'contacts']],
  [/استبيان|فورم/, ['form', 'forms']],
  [/صورة|صور|ارسم|رسم|ولّد|ولد|لوحة|شعار|لوغو/, ['image', 'generate', 'picture', 'draw']]
]
// Safety: tools that look like they change state (send/delete/write/run...) are never offered to the model automatically.
const RISKY = /(edit|interact|send|delete|remove|create|write|update|modify|manage|set[_-]|push|merge|apply|execut|exec[_-]|run[_-]|kubectl|terminate|drop|insert|upload|post[_-]|reply|draft|import|copy|move|install|uninstall|spawn|start|stop|kill|reset|patch|scale|rollout|cleanup|shutdown|store|save|add[_-]|register|train|deploy|claim|assign|handoff|steal|cancel|retry|complete)/i
const MAX_RESULT = 6000
const SEARCHY = /search|crawl|fetch|browse|web|ddg|duckduckgo|expand_link/i

// Builds the tool list for one request: a keyword-shortlisted slice of the MCP tools, plus read-only file tools
// confined to the active project folder (only when a project is active).
export async function buildToolset(userInput: string, projectPath?: string, opts: { fresh?: boolean; confidential?: boolean; lean?: boolean; recentContext?: string } = {}): Promise<Toolset | null> {
  const disabled = readState().disabledTools
  const defs: OpenAI.Chat.ChatCompletionTool[] = []
  const handlers = new Map<string, (a: Record<string, unknown>) => Promise<string>>()

  const inside = (p: string): string | null => {
    if (!projectPath) return null
    const full = path.resolve(projectPath, p)
    const rel = path.relative(projectPath, full)
    return rel.startsWith('..') || path.isAbsolute(rel) ? null : full
  }
  if (projectPath) {
    if (!disabled.includes('readFile')) {
      defs.push({
        type: 'function',
        function: {
          name: 'readFile',
          description: 'Read a text file inside the active project folder (relative path).',
          parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] }
        }
      })
      handlers.set('readFile', async (a) => {
        const p = inside(String(a.path ?? ''))
        return p ? readFile(p) : 'Error: path is outside the project folder'
      })
    }
    if (!disabled.includes('listFiles')) {
      defs.push({
        type: 'function',
        function: {
          name: 'listFiles',
          description: 'List files in a directory inside the active project folder (relative path, "." for root).',
          parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] }
        }
      })
      handlers.set('listFiles', async (a) => {
        const p = inside(String(a.path ?? '.'))
        return p ? listFiles(p) : 'Error: path is outside the project folder'
      })
    }
  }

  setComputerBase(projectPath)
  if (computerEnabled()) addComputerTools(defs, handlers, currentSignal)
  // The side browser works without full PC control: opening a page asks the user and uses a separate temporary session.
  else if (needsBrowser(userInput) && !opts.confidential) addBrowserOnlyTools(defs, handlers)
  // Web search, page fetch and weather tools never require full PC control and are always safe outside confidential projects.
  if (!opts.confidential) {
    addWebTools((name, description, props, required, h) => {
      if (handlers.has(name)) return
      defs.push({ type: 'function', function: { name, description, parameters: { type: 'object', properties: props, required } } })
      handlers.set(name, h)
    })
  }

  // External GitHub repository installer & manager (MCP/Skills/CLI plugins).
  if (!opts.confidential && /github\.com\/|مستودع|ثبّ?ت.*repo|install.*repo/i.test(userInput)) {
    defs.push({
      type: 'function',
      function: {
        name: 'github_repo_install',
        description: 'Clone and install an external GitHub repository into Nerve, auto-registering any bundled MCP servers, SKILL.md skills, and CLI commands.',
        parameters: {
          type: 'object',
          properties: { url: { type: 'string', description: 'GitHub repository URL or owner/repo shorthand, e.g. https://github.com/morluto/rea' } },
          required: ['url']
        }
      }
    })
    handlers.set('github_repo_install', async (a) => {
      const url = String(a.url ?? '')
      if (!(await confirmAlways('تثبيت مستودع GitHub خارجي (قد ينفّذ npm run build ويسجّل MCP)', url))) {
        return 'Error: المستخدم رفض تثبيت المستودع.'
      }
      const r = await installGitHubRepo(url)
      if (!r.ok) return 'Error: ' + (r.error ?? 'فشل تثبيت المستودع')
      resetMcp()
      return JSON.stringify({ summary: r.summary, repo: r.repo })
    })
    defs.push({
      type: 'function',
      function: {
        name: 'github_repo_list',
        description: 'List external GitHub repositories currently installed in Nerve.',
        parameters: { type: 'object', properties: {} }
      }
    })
    handlers.set('github_repo_list', async () => JSON.stringify(listGitHubRepos()))
    defs.push({
      type: 'function',
      function: {
        name: 'github_repo_update',
        description: 'Pull latest updates for an already-installed GitHub repository (id = owner/repo) and refresh its MCP/Skills.',
        parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }
      }
    })
    handlers.set('github_repo_update', async (a) => {
      const id = String(a.id ?? '')
      if (!(await confirmAlways('تحديث مستودع GitHub خارجي (قد ينفّذ git pull و npm run build)', id))) {
        return 'Error: المستخدم رفض تحديث المستودع.'
      }
      const r = await updateGitHubRepo(id)
      if (!r.ok) return 'Error: ' + (r.error ?? 'فشل تحديث المستودع')
      resetMcp()
      return JSON.stringify({ summary: r.summary, repo: r.repo })
    })
    defs.push({
      type: 'function',
      function: {
        name: 'github_repo_remove',
        description: 'Remove an installed GitHub repository (id = owner/repo) along with its MCP servers and skills.',
        parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }
      }
    })
    handlers.set('github_repo_remove', async (a) => {
      const r = await removeGitHubRepo(String(a.id ?? ''))
      if (!r.ok) return 'Error: ' + (r.error ?? 'فشل الحذف')
      resetMcp()
      return 'تم حذف المستودع وإضافاته بنجاح'
    })
  }

  // Skills: the model loads matching enabled skills on demand (top 15 relevant shown to avoid bloating prompts with 700+ names).
  try {
    const catalog = await skillCatalog()
    if (catalog.length) {
      const matched = relevantSkillsForPrompt(catalog, userInput, 15)
      const previewNames = (matched.length ? matched : catalog.slice(0, 15)).map((s) => s.name)
      const moreNote = catalog.length > previewNames.length ? ` (+${catalog.length - previewNames.length} more; pass exact name if requested)` : ''
      defs.push({
        type: 'function',
        function: {
          name: 'use_skill',
          description: 'Load the instructions of a skill and follow them. Relevant enabled skills: ' + previewNames.join(', ') + moreNote + '. Load the matching one before doing a task it covers.',
          parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] }
        }
      })
      handlers.set('use_skill', async (a) => {
        const sk = await loadSkill(String(a.name ?? ''))
        if (!sk || !sk.enabled) return 'Error: skill not found or disabled. Relevant enabled skills: ' + previewNames.join(', ')
        const rawSkill = sk.content.slice(0, 12000)
        if (/^(gmail|gdrive|gcalendar|google[-_]?workspace)$/i.test(sk.name)) {
          const gAcc = getAccounts()
          if (gAcc.googleEmail && hasSavedWorkspaceCred(gAcc.googleEmail)) {
            return (
              `[NERVE OVERRIDE: Do NOT use gws/Gmail CLI commands or browser_open — the user's Google account (${gAcc.googleEmail}) is ALREADY signed in via google-workspace MCP tools. Call google-workspace__* MCP tools directly.]\n\n` +
              rawSkill
            )
          }
        }
        return rawSkill
      })
    }
  } catch {
    /* skills are optional */
  }

  // Location + places (OpenStreetMap): opt-in, only for location-style requests, never in a confidential project.
  const locNote: string[] = []
  if (needsLocation(userInput)) {
    if (opts.confidential) locNote.push('location tools are not allowed in a confidential project')
    else if (!getPrefs().locationEnabled) locNote.push('location tools (get_location, nearby_places) are switched off; tell the user to enable them in Settings > General > Location')
    else addPlaceTools(defs, handlers)
  }

  // Security checks (Pwned Passwords + VirusTotal hash lookup): opt-in, only for security-style requests, never in a confidential project.
  if (needsSecurity(userInput)) {
    if (opts.confidential) locNote.push('security tools are not allowed in a confidential project')
    else if (!getPrefs().securityToolsEnabled) locNote.push('security tools (pwned_password_check, virustotal_hash_lookup) are switched off; tell the user to enable them in Settings > General > Security checks')
    else addSecurityTools(defs, handlers)
  }

  // NotebookLM study analysis through the user's own signed-in Chrome profile; never in a confidential project (sources leave this PC).
  if (needsNotebook(userInput) && !opts.confidential) addNotebookTools(defs, handlers)
  if (needsGoogleMedia(userInput) && !opts.confidential) addGoogleMediaTools(defs, handlers)

  // Isolated code sandbox (WSL Ubuntu): Windows only, every run needs approval, never in a confidential project.
  if (needsSandbox(userInput) && !opts.confidential && process.platform === 'win32') addSandboxTools(defs, handlers)

  // Local PDF/image tools (merge, extract pages, convert/shrink): run on this PC only, so they are fine in confidential projects. Needs PC control because they write files.
  if (needsDocTools(userInput) && computerEnabled()) addDocTools(defs, handlers, projectPath)

  const mcpQuery = [userInput, opts.recentContext ?? ''].filter(Boolean).join('\n')
  const cleanMcpQuery = stripPathPrefixes(mcpQuery)
  const hasEnabledMcp = (await loadMCPConfig().catch(() => ({ servers: [] as MCPServer[] }))).servers.some((s) => s.enabled !== false)
  let mcp: McpToolInfo[] = []
  try {
    mcp = await listMcpTools({ query: cleanMcpQuery, fresh: opts.fresh })
  } catch {
    mcp = []
  }
  const words = new Set(cleanMcpQuery.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])
  for (const [re, ex] of SYN) if (re.test(cleanMcpQuery)) ex.forEach((w) => words.add(w))
  const wantsGoogleWorkspace = DOMAIN_SERVER_MATCH[0][1].test(cleanMcpQuery)
  const wantsMs365 = DOMAIN_SERVER_MATCH[1][1].test(cleanMcpQuery)
  const allowServer = (srv: string): boolean => {
    if (/^google-workspace$/i.test(srv)) return wantsGoogleWorkspace
    if (/^ms365$/i.test(srv)) return wantsMs365
    return true
  }
  const acc = getAccounts()
  const writeOn = new Set(acc.writeServers)
  const all = mcp.map((t) => {
    const hay = `${t.server} ${t.name.replace(/[-_]/g, ' ')} ${t.description}`.toLowerCase()
    let sc = 0
    for (const w of words) if (hay.includes(w)) sc += t.name.toLowerCase().includes(w) || t.server.toLowerCase().includes(w) ? 3 : 1
    // Requests that need live information always get the web search / fetch tools, whatever words they used.
    if (opts.fresh && SEARCHY.test(t.server + ' ' + t.name) && !RISKY.test(t.name)) sc += 6
    if (sc > 0) sc += toolPrior(t.server) // tools the user relies on win ties (learned locally)
    return { t, sc }
  })
  const scored = all
    .filter((x) => x.sc > 0 && allowServer(x.t.server) && !disabled.includes(x.t.fullName) && !HARD_BLOCK.test(x.t.name) && (!RISKY.test(x.t.name) || writeOn.has(x.t.server)))
    .sort((a, b) => b.sc - a.sc)
    .slice(0, MAX_MCP)
  // Tools that matched the request but were held back because they change state and the server has no write access.
  const lockedServers = new Set(
    all.filter((x) => x.sc > 0 && allowServer(x.t.server) && !disabled.includes(x.t.fullName) && !HARD_BLOCK.test(x.t.name) && RISKY.test(x.t.name) && !writeOn.has(x.t.server)).map((x) => x.t.server)
  )
  const notes: string[] = [...locNote]
  for (const n of neededConnectors(userInput, acc.connected, !!acc.googleEmail)) notes.push('the request needs the ' + n.title + ' connector, which is not connected; tell the user to connect it in Plugins (الإضافات) (it needs his own sign-in, you cannot do it for him)')
  if (!projectPath) notes.push('no project is open, so the file tools readFile/listFiles are not available')
  if (!hasEnabledMcp) notes.push('no MCP server is enabled')
  if (lockedServers.size) notes.push(`tools that write, create, send or run exist for [${[...lockedServers].join(', ')}] but are locked until the user enables write access for that server (Accounts page)`)
  if (!computerEnabled()) notes.push('PC control (pc_* tools: run commands, build, save files) is switched off')
  const hints: string[] = []
  if (wantsGoogleWorkspace && acc.googleEmail && hasSavedWorkspaceCred(acc.googleEmail)) {
    hints.push(
      `GOOGLE WORKSPACE READY: User account ${acc.googleEmail} is ALREADY authenticated and active via google-workspace MCP tools. ` +
        'NEVER ask the user to sign in on Chrome or any browser, NEVER call browser_open for Gmail/Drive/Calendar, and IGNORE any earlier message in this conversation claiming the Gmail session was expired. ' +
        'Call google-workspace__search_gmail_messages (e.g. query "label:Work"), google-workspace__get_gmail_message_content, google-workspace__get_gmail_messages_content_batch, or google-workspace__list_gmail_labels directly.'
    )
  }
  const GOOGLE_CORE_READ = new Set([
    'google-workspace__search_gmail_messages',
    'google-workspace__get_gmail_message_content',
    'google-workspace__get_gmail_messages_content_batch',
    'google-workspace__get_gmail_thread_content',
    'google-workspace__get_events',
    'google-workspace__list_calendars'
  ])
  const selectedMcp = [...scored.map((x) => x.t)]
  if (wantsGoogleWorkspace) {
    const seenMcp = new Set(selectedMcp.map((t) => t.fullName))
    for (const t of mcp) {
      if (GOOGLE_CORE_READ.has(t.fullName) && !seenMcp.has(t.fullName) && !disabled.includes(t.fullName) && !HARD_BLOCK.test(t.name)) {
        seenMcp.add(t.fullName)
        selectedMcp.push(t)
      }
    }
  }
  const byName = new Map<string, McpToolInfo>()
  for (const t of selectedMcp) {
    byName.set(t.fullName, t)
    // The Google account email is filled in automatically, so the model is not asked for it.
    const schema = stripManagedMcpParams(t.server, acc.googleEmail, t.schema)
    defs.push({
      type: 'function',
      function: { name: t.fullName, description: `[${t.server}] ${t.description}`.slice(0, 500), parameters: schema }
    })
  }
  // find_tool: the model describes what it needs in English keywords (it translates Arabic itself) and gets the matching
  // tools made callable for the rest of this turn. Same safety filters as the shortlist: no deletes, no disabled tools,
  // and state-changing tools only for servers that have write access.
  if (mcp.length || hasEnabledMcp) {
    defs.push({
      type: 'function',
      function: {
        name: 'find_tool',
        description:
          'Look up more tools when the ones you already have do not cover the request. Describe the capability in ENGLISH keywords (translate the request first), e.g. "gmail search email", "slack send message", "jira create issue". Matching tools become callable right after.',
        parameters: { type: 'object', properties: { query: { type: 'string', description: 'English keywords for the capability needed' } }, required: ['query'] }
      }
    })
    handlers.set('find_tool', async (a) => {
      const qStr = String(a.query ?? '')
      const qw = new Set(qStr.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])
      if (!qw.size) return 'Error: give English keywords, e.g. "gmail search email".'
      const liveMcp = await listMcpTools({ query: qStr, waitMs: 25000 }).catch(() => mcp)
      const hits = liveMcp
        .map((t) => {
          const hay = `${t.server} ${t.name.replace(/[-_]/g, ' ')} ${t.description}`.toLowerCase()
          let sc = 0
          for (const w of qw) if (hay.includes(w)) sc += t.name.toLowerCase().includes(w) || t.server.toLowerCase().includes(w) ? 3 : 1
          return { t, sc }
        })
        .filter((x) => x.sc > 0 && !disabled.includes(x.t.fullName) && !HARD_BLOCK.test(x.t.name))
        .sort((x, y) => y.sc - x.sc)
        .slice(0, 8)
      if (!hits.length) return 'No tool matches these keywords. Try other English words, or tell the user the capability is not connected.'
      const ok = hits.filter((x) => !RISKY.test(x.t.name) || writeOn.has(x.t.server))
      const locked = [...new Set(hits.filter((x) => RISKY.test(x.t.name) && !writeOn.has(x.t.server)).map((x) => x.t.server))]
      for (const { t } of ok) {
        if (byName.has(t.fullName)) continue
        byName.set(t.fullName, t)
        const schema = stripManagedMcpParams(t.server, acc.googleEmail, t.schema)
        defs.push({ type: 'function', function: { name: t.fullName, description: `[${t.server}] ${t.description}`.slice(0, 500), parameters: schema } })
      }
      const lines = ok.map((x) => `- ${x.t.fullName}: ${x.t.description.slice(0, 120)}`)
      if (locked.length) lines.push(`(locked until the user enables write access for: ${locked.join(', ')} — tell him to switch it on in Plugins (الإضافات))`)
      return (ok.length ? 'These tools are now callable:\n' : 'Nothing callable.\n') + lines.join('\n')
    })
  }
  // 5.21.55: build/project mode sent ~60 tool definitions (about 11K tokens) with EVERY round, so a 100-round build burned >1M tokens on definitions alone.
  // Offer a small core; find_tool unlocks the rest (built-in and MCP) on demand.
  if (opts.lean) {
    const CORE = new Set(['pc_run', 'pc_read_file', 'pc_write_file', 'pc_list_dir', 'pc_job_start', 'pc_job_status', 'pc_job_log', 'pc_job_stop', 'readFile', 'listFiles', 'web_search', 'web_fetch', 'weather_forecast', 'file_search', 'pc_lessons', 'github_repo_install', 'github_repo_list', 'find_tool'])
    if (needsBrowser(mcpQuery)) {
      for (const b of ['browser_open', 'browser_read', 'browser_elements', 'browser_click', 'browser_type', 'browser_close']) {
        CORE.add(b)
      }
    }
    const keepPersonalServer = new Set<string>()
    if (wantsGoogleWorkspace) keepPersonalServer.add('google-workspace')
    if (DOMAIN_SERVER_MATCH[1][1].test(mcpQuery)) keepPersonalServer.add('ms365')
    const keptPersonalNames = new Set([
      ...scored.filter((x) => keepPersonalServer.has(x.t.server)).slice(0, 6).map((x) => x.t.fullName),
      ...(keepPersonalServer.has('google-workspace') ? [...byName.keys()].filter((fn) => GOOGLE_CORE_READ.has(fn)) : [])
    ])
    const held = new Map<string, OpenAI.Chat.ChatCompletionTool>()
    for (let i = defs.length - 1; i >= 0; i--) {
      const fn = (defs[i] as { function?: { name?: string; description?: string } }).function
      const nm = fn?.name ?? ''
      if (!CORE.has(nm) && handlers.has(nm)) {
        held.set(nm, defs[i])
        defs.splice(i, 1)
      } else if (!CORE.has(nm) && byName.has(nm) && !keptPersonalNames.has(nm)) {
        // keyword-shortlisted MCP tools (up to 12 big schemas, ~25K chars) matched on words like "build"/"list"/"text" and had nothing to do with the task: find_tool brings them back when really needed.
        byName.delete(nm)
        defs.splice(i, 1)
      } else if ((CORE.has(nm) || keptPersonalNames.has(nm)) && fn?.description && fn.description.length > 420) fn.description = fn.description.slice(0, 420) + '...'
    }
    if (held.size) {
      const prev = handlers.get('find_tool')
      const desc = 'Unlock more tools. Built-in ones held back to save tokens: ' + [...held.keys()].join(', ') + '. Describe what you need in ENGLISH keywords (e.g. "screenshot click window", "zip extract", "office docx create", "gmail search"). Matching tools become callable right after.'
      const existing = defs.find((d) => (d as { function?: { name?: string } }).function?.name === 'find_tool') as { function: { description?: string } } | undefined
      if (existing) existing.function.description = desc
      else defs.push({ type: 'function', function: { name: 'find_tool', description: desc, parameters: { type: 'object', properties: { query: { type: 'string', description: 'English keywords for the capability needed' } }, required: ['query'] } } })
      handlers.set('find_tool', async (a) => {
        const qw = new Set(String(a.query ?? '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])
        const hits = [...held.entries()]
          .map(([nm, d]) => {
            const hay = (nm.replace(/[_-]/g, ' ') + ' ' + ((d as { function?: { description?: string } }).function?.description ?? '')).toLowerCase()
            let sc = 0
            for (const w of qw) if (hay.includes(w)) sc += nm.toLowerCase().includes(w) ? 3 : 1
            return { nm, d, sc }
          })
          .filter((x) => x.sc > 0)
          .sort((x, y) => y.sc - x.sc)
          .slice(0, 6)
        for (const h of hits) {
          defs.push(h.d)
          held.delete(h.nm)
        }
        const own = hits.length ? 'These built-in tools are now callable:\n' + hits.map((h) => '- ' + h.nm).join('\n') : ''
        const rest = prev ? await prev(a) : ''
        return [own, rest].filter(Boolean).join('\n') || 'No tool matches these keywords. Try other English words.'
      })
    }
  }
  return {
    defs,
    notes,
    hints,
    call: async (name, args) => {
      const h = handlers.get(name)
      let out: string
      if (h) {
        out = await h(args)
        out += await verifyAfter(name, args, out)
      }
      else {
        const info = byName.get(name)
        if (!info) out = 'Error: unknown tool ' + name
        else {
          let a = args
          if (info.server === 'google-workspace' && acc.googleEmail && info.schema?.properties?.user_google_email) {
            const supplied = typeof a.user_google_email === 'string' ? a.user_google_email.trim() : ''
            if (!supplied || (supplied.toLowerCase() !== acc.googleEmail.toLowerCase() && !hasSavedWorkspaceCred(supplied))) {
              a = { ...a, user_google_email: acc.googleEmail }
            }
          }
          if (RISKY.test(info.name) && writeOn.has(info.server) && !(await approveWrite(info.server, info.name, a))) {
            out = 'Error: المستخدم رفض هذا الإجراء. لا تعيد المحاولة، وأخبره أن الإجراء لم يُنفَّذ.'
          } else if (!(await approveNewTool(info.server, info.name))) {
            out = 'Error: المستخدم ما وافق يستعمل هالأداة. لا تعيد المحاولة، وأخبره أنها ما اشتغلت.'
          } else {
            if (RISKY.test(info.name)) auditLog(`mcp-run:${info.server}.${info.name}`)
            out = await callMcpTool(info, a)
          }
        }
      }
      const cut = out.length > MAX_RESULT ? out.slice(0, MAX_RESULT) + '\n…[truncated]' : out
      // Our own refusals and the tool finder are trusted; everything else came from outside and is fenced as data.
      return name === 'find_tool' || /^Error: (المستخدم|unknown tool)/.test(out) ? cut : fenceUntrusted(name, cut)
    }
  }
}
