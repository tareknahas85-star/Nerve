import fs from 'fs/promises'
import fss from 'fs'
import os from 'os'
import path from 'path'
import crypto from 'crypto'
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { findOnPath } from '../core/platform'
import { getMCPConfigPath } from '../core/paths'
import { writeFileAtomic } from '../core/json-atomic'
import { getSecret, setSecret } from '../store/secure-store'

export type MCPServer = {
  name: string
  command: string
  args?: string[]
  env?: Record<string, string>
  enabled?: boolean
}
export type MCPConfig = { servers: MCPServer[] }

const MCP_SECRET_PREFIX = '$NERVE_SECRET:'

export function isSensitiveEnvKey(key: string): boolean {
  if (/(_PATH|_DIR|_FILE|_URL|_HOST|_EMAIL|_ID)$/i.test(key)) return false
  return /(KEY|TOKEN|SECRET|PASSWORD|PASS|CREDENTIAL|AUTH|PRIVATE|COOKIE)/i.test(key)
}

export function externalizeMcpEnv(
  serverName: string,
  env?: Record<string, string>,
  store: { get: (k: string) => string; set: (k: string, v: string) => void } = { get: getSecret, set: setSecret }
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(env ?? {})) {
    if (!v || v.startsWith(MCP_SECRET_PREFIX) || !isSensitiveEnvKey(k)) {
      out[k] = v
      continue
    }
    const ref = `mcp:${serverName}:${k}`
    store.set(ref, v)
    out[k] = store.get(ref) === v ? `${MCP_SECRET_PREFIX}${ref}` : v
  }
  return out
}

export function hydrateMcpEnv(
  env?: Record<string, string>,
  store: { get: (k: string) => string } = { get: getSecret }
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(env ?? {})) {
    if (typeof v === 'string' && v.startsWith(MCP_SECRET_PREFIX)) {
      out[k] = store.get(v.slice(MCP_SECRET_PREFIX.length)) || ''
    } else {
      out[k] = v
    }
  }
  return out
}

export async function loadMCPConfig(): Promise<MCPConfig> {
  try {
    const parsed = JSON.parse(await fs.readFile(getMCPConfigPath(), 'utf-8'))
    const raw: MCPServer[] = Array.isArray(parsed.servers) ? parsed.servers : []
    return {
      servers: raw.map((s) => ({
        ...s,
        ...(s.env && typeof s.env === 'object' ? { env: hydrateMcpEnv(s.env) } : {})
      }))
    }
  } catch {
    return { servers: [] }
  }
}

export async function saveMCPConfig(config: MCPConfig): Promise<void> {
  const encrypted: MCPConfig = {
    servers: config.servers.map((s) => ({
      ...s,
      ...(s.env && typeof s.env === 'object' ? { env: externalizeMcpEnv(s.name, s.env) } : {})
    }))
  }
  writeFileAtomic(getMCPConfigPath(), JSON.stringify(encrypted, null, 2))
}

export async function listMCPServers(): Promise<MCPServer[]> {
  return (await loadMCPConfig()).servers
}

export async function addMCPServer(server: MCPServer): Promise<MCPServer> {
  const name = String(server.name ?? '').trim()
  const command = String(server.command ?? '').trim()
  if (!name || !command) throw new Error('الاسم والأمر مطلوبين')
  const cfg = await loadMCPConfig()
  if (cfg.servers.some((s) => s.name === name)) throw new Error('في سيرفر بنفس الاسم')
  const clean: MCPServer = {
    name,
    command,
    args: Array.isArray(server.args) ? server.args.map(String).filter(Boolean) : [],
    env: server.env && typeof server.env === 'object' ? server.env : {},
    enabled: server.enabled !== false
  }
  cfg.servers.push(clean)
  await saveMCPConfig(cfg)
  return clean
}

export async function removeMCPServer(name: string): Promise<boolean> {
  const cfg = await loadMCPConfig()
  const removed = cfg.servers.filter((s) => s.name === name)
  const next = cfg.servers.filter((s) => s.name !== name)
  if (next.length === cfg.servers.length) return false
  for (const srv of removed) {
    for (const k of Object.keys(srv.env ?? {})) {
      if (isSensitiveEnvKey(k)) setSecret(`mcp:${name}:${k}`, '')
    }
  }
  await saveMCPConfig({ servers: next })
  return true
}

export async function toggleMCPServer(name: string): Promise<boolean | null> {
  const cfg = await loadMCPConfig()
  const s = cfg.servers.find((x) => x.name === name)
  if (!s) return null
  s.enabled = s.enabled === false
  await saveMCPConfig(cfg)
  return s.enabled
}

// 5.21.17: سيرفرات بعيدة بتحتاج تسجيل دخول OAuth (mcp-remote وأمثالها): الفحص ما بيشغّلها إلا إذا عندها توكن.
export function isRemoteLoginServer(server: MCPServer): boolean {
  const parts = [server.command, ...(server.args ?? [])]
  const all = parts.join(' ')
  const url = parts.find((p) => /^https?:\/\//i.test(p))
  if (url) {
    try {
      const u = new URL(url)
      const h = u.hostname.toLowerCase()
      if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]') return false
      if (h === 'mcp.assemblyai.com' && u.pathname.startsWith('/docs')) return false
    } catch {
      /* ignore malformed url */
    }
  }
  if ((server.args ?? []).some((a) => a === '--header')) return false
  return /mcp-remote|mcp-proxy|supergateway/i.test(all) || (/https?:\/\//i.test(all) && /\/(mcp|sse)(\b|\/|$)/i.test(all))
}

/** Checks whether mcp-remote already saved valid OAuth tokens under ~/.mcp-auth/<ver>/<md5(url)>_tokens.json. */
export function hasMcpRemoteToken(server: MCPServer): boolean {
  const url = (server.args ?? []).find((a) => /^https?:\/\//i.test(a))
  if (!url) return false
  const authRoot = path.join(os.homedir(), '.mcp-auth')
  if (!fss.existsSync(authRoot)) return false
  const hash = crypto.createHash('md5').update(url).digest('hex')
  try {
    for (const dir of fss.readdirSync(authRoot)) {
      const tokPath = path.join(authRoot, dir, `${hash}_tokens.json`)
      if (!fss.existsSync(tokPath)) continue
      try {
        const j = JSON.parse(fss.readFileSync(tokPath, 'utf8')) as { access_token?: string; refresh_token?: string }
        if (j.access_token || j.refresh_token) return true
      } catch {
        /* ignore malformed token */
      }
    }
  } catch {
    /* ignore unreadable dir */
  }
  return false
}

function resolveGlobalMcpRemoteEntry(): string | null {
  const appData = process.env.APPDATA ?? ''
  const bases = [
    path.join(appData, 'npm', 'node_modules', 'mcp-remote'),
    path.join(os.homedir(), 'AppData', 'Roaming', 'npm', 'node_modules', 'mcp-remote')
  ]
  for (const dir of bases) {
    const pkg = path.join(dir, 'package.json')
    if (!fss.existsSync(pkg)) continue
    try {
      const j = JSON.parse(fss.readFileSync(pkg, 'utf8')) as { bin?: Record<string, string> | string }
      const rel = typeof j.bin === 'string' ? j.bin : j.bin?.['mcp-remote']
      const entry = path.join(dir, rel || 'dist/proxy.js')
      if (fss.existsSync(entry)) return entry
    } catch {
      const fallback = path.join(dir, 'dist', 'proxy.js')
      if (fss.existsSync(fallback)) return fallback
    }
  }
  return null
}

export function resolveMcpSpawnSpec(
  command: string,
  args: string[] = [],
  platform: NodeJS.Platform = process.platform
): { command: string; args: string[]; shell: boolean } {
  if (platform !== 'win32') return { command, args, shell: false }
  const q = (v: string): string => (/[\s&()^%!<>|]/.test(v) && !/^".*"$/.test(v) ? `"${v}"` : v)
  if (/^npx(\.cmd)?$/i.test(path.basename(command))) {
    const idx = args.findIndex((a) => /^mcp-remote(@|$)/i.test(a))
    if (idx >= 0) {
      const entry = resolveGlobalMcpRemoteEntry()
      const nodeExe = findOnPath('node')
      if (entry && nodeExe && fss.existsSync(nodeExe)) {
        return { command: nodeExe, args: [entry, ...args.slice(idx + 1)], shell: false }
      }
    }
  }
  let resolved = command
  if (!path.isAbsolute(command) && !command.includes('\\') && !command.includes('/')) {
    resolved = findOnPath(command) ?? command
  }
  const lower = resolved.toLowerCase()
  const isExe = lower.endsWith('.exe') && !lower.endsWith('cmd.exe')
  if (isExe) {
    // Run native .exe binaries directly without cmd.exe so Windows paths containing spaces stay intact.
    return { command: resolved, args, shell: false }
  }
  return { command: q(command), args: args.map(q), shell: true }
}

export const NERVE_SECRET_ENV_KEYS = [
  'OPENROUTER_API_KEY',
  'APINEX_API_KEY',
  'NVIDIA_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'HUGGINGFACE_API_KEY',
  'VIRUSTOTAL_API_KEY',
  'LEONARDO_API_KEY',
  'ELEVENLABS_API_KEY'
] as const

const SECRET_ENV_SET = new Set<string>(NERVE_SECRET_ENV_KEYS.map((k) => k.toUpperCase()))

/**
 * Build child environment for an MCP server without leaking Nerve's own API keys
 * from process.env unless explicitly configured in server.env.
 */
export function buildSafeMcpEnv(
  baseEnv: NodeJS.ProcessEnv,
  serverEnv?: Record<string, string>,
  opts?: { nonInteractive?: boolean }
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(baseEnv)) {
    if (value === undefined) continue
    if (SECRET_ENV_SET.has(key.toUpperCase())) continue
    env[key] = value
  }
  if (serverEnv) {
    Object.assign(env, serverEnv)
  }
  if (opts?.nonInteractive) {
    env.BROWSER = 'echo'
  }
  return env
}

export function spawnMcpChild(server: MCPServer, opts?: { nonInteractive?: boolean }): ChildProcessWithoutNullStreams {
  const spec = resolveMcpSpawnSpec(server.command, server.args ?? [])
  const cwd = fss.existsSync(server.command) ? path.dirname(server.command) : undefined
  const env = buildSafeMcpEnv(process.env, server.env, opts)
  if (server.env?.NERVE_NODE_BIN_DIR) {
    const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH'
    env[pathKey] = server.env.NERVE_NODE_BIN_DIR + path.delimiter + (env[pathKey] ?? '')
  }
  return spawn(spec.command, spec.args, {
    env,
    shell: spec.shell,
    detached: process.platform !== 'win32',
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    ...(cwd ? { cwd } : {})
  })
}

// Spawn the server and perform an MCP `initialize` handshake over stdio.
export function testMCPServer(server: MCPServer, timeoutMs = 60000, opts?: { nonInteractive?: boolean }): Promise<{ ok: boolean; message: string }> {
  return new Promise((resolve) => {
    let done = false
    let buf = ''
    let stderr = ''
    const child = spawnMcpChild(server, opts)
    const finish = (ok: boolean, message: string): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      try {
        if (process.platform === 'win32' && child.pid) {
          spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true })
        } else if (process.platform !== 'win32' && child.pid) {
          try {
            process.kill(-child.pid, 'SIGKILL')
          } catch {
            child.kill('SIGKILL')
          }
        } else child.kill('SIGKILL')
      } catch {
        /* ignore */
      }
      resolve({ ok, message })
    }
    const timer = setTimeout(() => finish(false, `انتهت المهلة (${Math.round(timeoutMs / 1000)} ثانية) بدون رد من السيرفر`), timeoutMs)
    child.on('error', (e) => finish(false, 'ما زبط تشغيل الأمر: ' + e.message))
    child.on('exit', (code) => finish(false, `السيرفر سكّر (code ${code}) ${stderr.trim().slice(0, 200)}`))
    child.stderr.on('data', (d) => (stderr += d.toString()))
    child.stdout.on('data', (d) => {
      buf += d.toString()
      let i: number
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim()
        buf = buf.slice(i + 1)
        if (!line) continue
        try {
          const msg = JSON.parse(line)
          if (msg.id === 1 && msg.result) {
            const info = msg.result.serverInfo
            child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
            finish(true, info ? `متصل: ${info.name ?? ''} ${info.version ?? ''}`.trim() : 'متصل')
          } else if (msg.id === 1 && msg.error) finish(false, 'خطأ من السيرفر: ' + (msg.error.message ?? ''))
        } catch {
          /* non-JSON line */
        }
      }
    })
    child.stdin.on('error', () => undefined)
    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'ai-router-os', version: '0.1.0' }
        }
      }) + '\n'
    )
  })
}

export function buildMCPSystemPrompt(servers: MCPServer[]): string {
  const active = servers.filter((s) => s.enabled !== false)
  if (!active.length) return ''
  return `\nAvailable MCP Servers: ${active.map((s) => s.name).join(', ')}`
}
