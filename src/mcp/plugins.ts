import fs from 'fs'
import os from 'os'
import path from 'path'
import { getSkillsDir } from '../core/paths'
import { addMCPServer, loadMCPConfig, saveMCPConfig, type MCPServer } from './client'
import { parseAny } from './import'

// Plugins = bundles (skills + MCP servers) installed by ChatGPT (Codex) or Claude. We read them from disk and
// import their skills into our Skills folder and enable their local MCP servers.
export type PluginInfo = { id: string; name: string; origin: string; dir: string; version: string; skills: string[]; mcp: MCPServer[]; remoteMcp: number }
export type PluginStatusInfo = {
  id: string
  name: string
  origin: string
  version: string
  skills: string[]
  mcp: string[]
  remoteMcp: number
  installed: boolean
  installedSkills: number
  enabledMcp: number
}

const home = os.homedir()

function subdirs(p: string): string[] {
  try {
    return fs.readdirSync(p).filter((name) => {
      if (!name || name.startsWith('.')) return false
      try {
        return fs.statSync(path.join(p, name)).isDirectory()
      } catch {
        return false
      }
    })
  } catch {
    return []
  }
}

function vkey(v: string): number[] {
  return v.split(/[.\-]/).map((x) => parseInt(x, 10) || 0)
}
function newest(vers: string[]): string {
  return [...vers].sort((a, b) => {
    const x = vkey(a)
    const y = vkey(b)
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0)
    return 0
  })[0]
}

function describe(dir: string, name: string, origin: string, version: string): PluginInfo | null {
  const skillsDir = path.join(dir, 'skills')
  const skills = subdirs(skillsDir).filter((s) => fs.existsSync(path.join(skillsDir, s, 'SKILL.md')))
  let mcp: MCPServer[] = []
  let total = 0
  for (const f of ['.mcp.json', 'mcp.json']) {
    try {
      const p = path.join(dir, f)
      if (!fs.existsSync(p)) continue
      const text = fs.readFileSync(p, 'utf8')
      mcp = parseAny(text)
      const j = JSON.parse(text)
      const obj = j.mcpServers ?? j
      total = Object.keys(obj ?? {}).length
      break
    } catch {
      /* bad file */
    }
  }
  if (!skills.length && !total) return null
  return { id: origin + '::' + name, name, origin, dir, version, skills, mcp, remoteMcp: Math.max(0, total - mcp.length) }
}

export function scanPlugins(): PluginInfo[] {
  const out: PluginInfo[] = []
  // ChatGPT / Codex: ~/.codex/plugins/cache/<marketplace>/<plugin>/<version>/
  const cx = path.join(home, '.codex', 'plugins', 'cache')
  for (const mk of subdirs(cx)) {
    for (const pl of subdirs(path.join(cx, mk))) {
      const vers = subdirs(path.join(cx, mk, pl))
      const v = vers.length ? newest(vers) : ''
      const dir = v ? path.join(cx, mk, pl, v) : path.join(cx, mk, pl)
      const d = describe(dir, pl, 'ChatGPT (' + mk + ')', v)
      if (d) out.push(d)
    }
  }
  // Claude: ~/.claude/plugins/cache/<marketplace>/<plugin>/<version>/ (installed ones only)
  const cc = path.join(home, '.claude', 'plugins', 'cache')
  for (const mk of subdirs(cc)) {
    for (const pl of subdirs(path.join(cc, mk))) {
      const vers = subdirs(path.join(cc, mk, pl))
      const v = vers.length ? newest(vers) : ''
      const dir = v ? path.join(cc, mk, pl, v) : path.join(cc, mk, pl)
      const d = describe(dir, pl, 'Claude (' + mk + ')', v)
      if (d) out.push(d)
    }
  }
  // Google Gemini / Antigravity: ~/.gemini/config/plugins/<plugin>/
  const gp = path.join(home, '.gemini', 'config', 'plugins')
  for (const pl of subdirs(gp)) {
    const d = describe(path.join(gp, pl), pl, 'Google Gemini', '')
    if (d) out.push(d)
  }
  return out
}

export async function scanPluginsStatus(): Promise<PluginStatusInfo[]> {
  const list = scanPlugins()
  const sk = getSkillsDir()
  const installedSet = new Set(subdirs(sk))
  const cfg = await loadMCPConfig()
  const mcpByName = new Map(cfg.servers.map((s) => [s.name, s]))
  return list.map((p) => {
    const installedSkills = p.skills.filter((s) => installedSet.has(s)).length
    const enabledMcp = p.mcp.filter((m) => {
      const s = mcpByName.get(m.name)
      return !!s && s.enabled !== false
    }).length
    const hasLocalItems = p.skills.length + p.mcp.length > 0
    const installed = hasLocalItems && installedSkills === p.skills.length && enabledMcp === p.mcp.length
    return {
      id: p.id,
      name: p.name,
      origin: p.origin,
      version: p.version,
      skills: p.skills,
      mcp: p.mcp.map((m) => m.name),
      remoteMcp: p.remoteMcp,
      installed,
      installedSkills,
      enabledMcp
    }
  })
}

function copyDir(src: string, dst: string): void {
  fs.mkdirSync(dst, { recursive: true })
  for (const name of fs.readdirSync(src)) {
    if (!name || name === 'node_modules' || name === '.git') continue
    const s = path.join(src, name)
    const t = path.join(dst, name)
    try {
      const st = fs.statSync(s)
      if (st.isDirectory()) copyDir(s, t)
      else if (st.isFile()) fs.copyFileSync(s, t)
    } catch {
      /* unreadable symlink */
    }
  }
}

export async function importPlugins(ids: string[]): Promise<{ skills: string[]; skippedSkills: string[]; mcp: string[]; skippedMcp: string[]; enabledExistingMcp: string[] }> {
  const all = scanPlugins().filter((p) => ids.includes(p.id))
  const res = { skills: [] as string[], skippedSkills: [] as string[], mcp: [] as string[], skippedMcp: [] as string[], enabledExistingMcp: [] as string[] }
  const sk = getSkillsDir()
  const cfg = await loadMCPConfig()
  const byName = new Map(cfg.servers.map((s) => [s.name, s]))
  let cfgDirty = false
  for (const p of all) {
    for (const s of p.skills) {
      const dst = path.join(sk, s)
      if (fs.existsSync(dst)) {
        res.skippedSkills.push(s)
        continue
      }
      try {
        copyDir(path.join(p.dir, 'skills', s), dst)
        res.skills.push(s)
      } catch {
        res.skippedSkills.push(s)
      }
    }
    for (const m of p.mcp) {
      const cur = byName.get(m.name)
      if (cur) {
        if (cur.enabled === false) {
          cur.enabled = true
          cfgDirty = true
          res.enabledExistingMcp.push(m.name)
        } else {
          res.skippedMcp.push(m.name)
        }
        continue
      }
      try {
        const added = await addMCPServer({ ...m, enabled: true })
        byName.set(m.name, added)
        res.mcp.push(m.name)
      } catch {
        res.skippedMcp.push(m.name)
      }
    }
  }
  if (cfgDirty) await saveMCPConfig(cfg)
  return res
}
