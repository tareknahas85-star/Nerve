import fs from 'fs'
import os from 'os'
import path from 'path'
import { addMCPServer, loadMCPConfig, type MCPServer } from './client'

// Import MCP servers from other apps' local config files (or pasted JSON/TOML).
export type ImportSource = 'claude-desktop' | 'claude-code' | 'gemini' | 'codex' | 'paste'
export type Found = { source: string; file: string; servers: MCPServer[] }

const home = os.homedir()
const appdata = process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming')

const SOURCES: { id: Exclude<ImportSource, 'paste'>; label: string; files: string[] }[] = [
  { id: 'claude-desktop', label: 'Claude Desktop', files: [path.join(appdata, 'Claude', 'claude_desktop_config.json'), path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'), path.join(home, '.config', 'Claude', 'claude_desktop_config.json')] },
  { id: 'claude-code', label: 'Claude Code', files: [path.join(home, '.claude.json'), path.join(home, '.claude', 'settings.json'), path.join(home, '.mcp.json')] },
  { id: 'gemini', label: 'Google (Gemini CLI)', files: [path.join(home, '.gemini', 'settings.json')] },
  { id: 'codex', label: 'ChatGPT (Codex CLI)', files: [path.join(home, '.codex', 'config.toml')] }
]

type RawServerEntry = {
  name?: unknown
  command?: unknown
  args?: unknown
  env?: unknown
  disabled?: unknown
}

type TomlServerDraft = {
  command?: string
  args?: string[]
  env: Record<string, string>
  [key: string]: unknown
}

function fromObject(o: unknown): MCPServer[] {
  const out: MCPServer[] = []
  if (!o || typeof o !== 'object') return out
  for (const [name, v] of Object.entries(o as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue
    const item = v as RawServerEntry
    if (typeof item.command !== 'string' || !item.command) continue // remote (url) servers are not supported here
    out.push({
      name,
      command: item.command,
      args: Array.isArray(item.args) ? item.args.map(String) : [],
      env:
        item.env && typeof item.env === 'object'
          ? Object.fromEntries(Object.entries(item.env as Record<string, unknown>).map(([k, x]) => [k, String(x)]))
          : {},
      enabled: item.disabled === true ? false : true
    })
  }
  return out
}

// Minimal TOML reader for [mcp_servers.NAME] tables (command, args = [...], [mcp_servers.NAME.env]).
function parseCodexToml(text: string): MCPServer[] {
  const servers: Record<string, TomlServerDraft> = {}
  let cur: { name: string; env: boolean } | null = null
  const val = (raw: string): string | string[] => {
    const t = raw.trim()
    if (t.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(t.replace(/'/g, '"'))
        return Array.isArray(parsed) ? parsed.map(String) : []
      } catch {
        return []
      }
    }
    return t.replace(/^["']|["']$/g, '')
  }
  for (const line0 of text.split(/\r?\n/)) {
    const line = line0.trim()
    if (!line || line.startsWith('#')) continue
    const h = line.match(/^\[mcp_servers\.([^.\]]+)(\.env)?\]$/)
    if (h) {
      cur = { name: h[1].replace(/^["']|["']$/g, ''), env: !!h[2] }
      servers[cur.name] ??= { env: {} }
      continue
    }
    if (line.startsWith('[')) {
      cur = null
      continue
    }
    const kv = line.match(/^([\w-]+)\s*=\s*(.+)$/)
    if (kv && cur) {
      if (cur.env) servers[cur.name].env[kv[1]] = String(val(kv[2]))
      else servers[cur.name][kv[1]] = val(kv[2])
    }
  }
  return fromObject(servers)
}

export function parseAny(text: string): MCPServer[] {
  const t = text.trim()
  if (!t) return []
  try {
    const j = JSON.parse(t) as Record<string, unknown>
    if (j.mcpServers) return fromObject(j.mcpServers)
    if (j.servers && !Array.isArray(j.servers)) return fromObject(j.servers)
    if (Array.isArray(j.servers)) {
      return fromObject(
        Object.fromEntries(
          j.servers
            .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object' && typeof (s as RawServerEntry).name === 'string')
            .map((s) => [String(s.name), s])
        )
      )
    }
    if (j.projects && typeof j.projects === 'object') {
      // ~/.claude.json keeps per-project servers too
      const all: MCPServer[] = []
      for (const p of Object.values(j.projects as Record<string, unknown>)) {
        if (p && typeof p === 'object') all.push(...fromObject((p as Record<string, unknown>).mcpServers))
      }
      return all
    }
    return fromObject(j)
  } catch {
    return parseCodexToml(t)
  }
}

export function scanSources(): Found[] {
  const found: Found[] = []
  for (const src of SOURCES) {
    for (const f of src.files) {
      try {
        if (!fs.existsSync(f)) continue
        const text = fs.readFileSync(f, 'utf-8')
        let servers = parseAny(text)
        if (src.id === 'claude-code' && f.endsWith('.claude.json')) {
          const j = JSON.parse(text)
          servers = [...fromObject(j.mcpServers), ...servers]
        }
        const seen = new Set<string>()
        servers = servers.filter((s) => (seen.has(s.name) ? false : (seen.add(s.name), true)))
        if (servers.length) found.push({ source: src.label, file: f, servers })
      } catch {
        /* unreadable file */
      }
    }
  }
  return found
}

export async function importServers(servers: MCPServer[]): Promise<{ added: string[]; skipped: string[] }> {
  const have = new Set((await loadMCPConfig()).servers.map((s) => s.name))
  const added: string[] = []
  const skipped: string[] = []
  for (const s of servers) {
    if (have.has(s.name)) {
      skipped.push(s.name)
      continue
    }
    try {
      await addMCPServer({ ...s, enabled: false }) // imported servers start OFF until the user tests and enables them
      added.push(s.name)
    } catch {
      skipped.push(s.name)
    }
  }
  return { added, skipped }
}
