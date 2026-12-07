import fs from 'fs'
import os from 'os'
import path from 'path'
import { getSkillsDir } from './paths'
import { looksSecret } from './agent-memory'
import { importMemory, listMemory } from './memory'

export type AiSource = 'claude' | 'chatgpt' | 'gemini' | 'all'
export type ExternalSkillHit = { name: string; source: 'Claude' | 'ChatGPT' | 'Gemini'; srcDir: string; alreadyExists: boolean }
export type ExternalMemHit = { title: string; content: string; origin: 'Claude' | 'ChatGPT' | 'Gemini' }

const SAFE_NAME_RE = /^[a-zA-Z0-9._-]+$/

/** Lists subdirectories following Windows junctions / symlinks via fs.statSync. */
function listSubdirsFollowingLinks(dir: string): { name: string; fullPath: string }[] {
  const out: { name: string; fullPath: string }[] = []
  let names: string[] = []
  try {
    names = fs.readdirSync(dir)
  } catch {
    return out
  }
  for (const name of names) {
    if (!name || name.startsWith('.') || name.includes('.user-backup-')) continue
    const fullPath = path.join(dir, name)
    try {
      if (fs.statSync(fullPath).isDirectory()) out.push({ name, fullPath })
    } catch {
      /* broken link or unreadable */
    }
  }
  return out
}

function scanSkillContainer(containerDir: string, source: 'Claude' | 'ChatGPT' | 'Gemini', out: ExternalSkillHit[], seen: Set<string>, targetSkillsDir: string): void {
  for (const sub of listSubdirsFollowingLinks(containerDir)) {
    if (!SAFE_NAME_RE.test(sub.name) || seen.has(sub.name)) continue
    try {
      const skillFile = path.join(sub.fullPath, 'SKILL.md')
      if (!fs.existsSync(skillFile)) continue
      seen.add(sub.name)
      out.push({
        name: sub.name,
        source,
        srcDir: sub.fullPath,
        alreadyExists: fs.existsSync(path.join(targetSkillsDir, sub.name))
      })
    } catch {
      /* skip */
    }
  }
}

function scanPluginCacheSkills(cacheRoot: string, source: 'Claude' | 'ChatGPT', out: ExternalSkillHit[], seen: Set<string>, targetSkillsDir: string): void {
  for (const mk of listSubdirsFollowingLinks(cacheRoot)) {
    for (const pl of listSubdirsFollowingLinks(mk.fullPath)) {
      const skillsDirect = path.join(pl.fullPath, 'skills')
      if (fs.existsSync(skillsDirect)) scanSkillContainer(skillsDirect, source, out, seen, targetSkillsDir)
      for (const ver of listSubdirsFollowingLinks(pl.fullPath)) {
        const skillsVer = path.join(ver.fullPath, 'skills')
        if (fs.existsSync(skillsVer)) scanSkillContainer(skillsVer, source, out, seen, targetSkillsDir)
      }
    }
  }
}

export function scanExternalSkills(
  source: AiSource = 'all',
  homeDir = os.homedir(),
  targetSkillsDir = getSkillsDir()
): ExternalSkillHit[] {
  const out: ExternalSkillHit[] = []
  const seen = new Set<string>()
  if (source === 'claude' || source === 'all') {
    scanSkillContainer(path.join(homeDir, '.claude', 'skills'), 'Claude', out, seen, targetSkillsDir)
    scanPluginCacheSkills(path.join(homeDir, '.claude', 'plugins', 'cache'), 'Claude', out, seen, targetSkillsDir)
  }
  if (source === 'chatgpt' || source === 'all') {
    scanSkillContainer(path.join(homeDir, '.codex', 'skills'), 'ChatGPT', out, seen, targetSkillsDir)
    scanSkillContainer(path.join(homeDir, '.agents', 'skills'), 'ChatGPT', out, seen, targetSkillsDir)
    scanPluginCacheSkills(path.join(homeDir, '.codex', 'plugins', 'cache'), 'ChatGPT', out, seen, targetSkillsDir)
  }
  if (source === 'gemini' || source === 'all') {
    scanSkillContainer(path.join(homeDir, '.gemini', 'skills'), 'Gemini', out, seen, targetSkillsDir)
    for (const pl of listSubdirsFollowingLinks(path.join(homeDir, '.gemini', 'config', 'plugins'))) {
      scanSkillContainer(path.join(pl.fullPath, 'skills'), 'Gemini', out, seen, targetSkillsDir)
    }
    scanSkillContainer(path.join(homeDir, '.gemini', 'antigravity', 'builtin', 'skills'), 'Gemini', out, seen, targetSkillsDir)
  }
  return out
}

function copyTreeFollowingLinks(src: string, dst: string): void {
  fs.mkdirSync(dst, { recursive: true })
  let names: string[] = []
  try {
    names = fs.readdirSync(src)
  } catch {
    return
  }
  for (const name of names) {
    if (!name || name === 'node_modules' || name === '.git') continue
    const s = path.join(src, name)
    const d = path.join(dst, name)
    try {
      const st = fs.statSync(s)
      if (st.isDirectory()) copyTreeFollowingLinks(s, d)
      else if (st.isFile()) fs.copyFileSync(s, d)
    } catch {
      /* ignore unreadable */
    }
  }
}

export function importExternalSkills(
  source: AiSource = 'all',
  homeDir = os.homedir(),
  targetSkillsDir = getSkillsDir()
): { ok: boolean; added: string[]; skipped: string[]; totalFound: number } {
  const hits = scanExternalSkills(source, homeDir, targetSkillsDir)
  const added: string[] = []
  const skipped: string[] = []
  fs.mkdirSync(targetSkillsDir, { recursive: true })
  for (const h of hits) {
    if (h.alreadyExists) {
      skipped.push(h.name)
      continue
    }
    try {
      copyTreeFollowingLinks(h.srcDir, path.join(targetSkillsDir, h.name))
      added.push(h.name)
    } catch {
      skipped.push(h.name)
    }
  }
  return { ok: true, added, skipped, totalFound: hits.length }
}

function splitMarkdownSections(md: string, fallbackTitle: string, origin: 'Claude' | 'ChatGPT' | 'Gemini'): ExternalMemHit[] {
  const cleaned = md.replace(/\r\n/g, '\n').trim()
  if (cleaned.length < 20) return []
  const matches = [...cleaned.matchAll(/^#{1,3}\s+(.+)$/gm)]
  const blocks: { heading: string; body: string }[] = []
  if (!matches.length) {
    blocks.push({ heading: fallbackTitle, body: cleaned })
  } else {
    const pre = cleaned.slice(0, matches[0].index ?? 0).trim()
    if (pre.length >= 20) blocks.push({ heading: fallbackTitle, body: pre })
    for (let i = 0; i < matches.length; i++) {
      const m = matches[i]
      const start = (m.index ?? 0) + m[0].length
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? cleaned.length) : cleaned.length
      const body = cleaned.slice(start, end).trim()
      if (body.length >= 20) blocks.push({ heading: m[1].trim(), body })
    }
  }
  const out: ExternalMemHit[] = []
  for (const b of blocks) {
    const content = b.body.slice(0, 1500).trim()
    if (content.length < 20 || looksSecret(content)) continue
    const title = `${origin} — ${b.heading}`.slice(0, 120)
    out.push({ title, content, origin })
  }
  return out
}

function readMdFilesRecursive(dir: string, depth = 0): { name: string; text: string }[] {
  if (depth > 3) return []
  const out: { name: string; text: string }[] = []
  let names: string[] = []
  try {
    names = fs.readdirSync(dir)
  } catch {
    return out
  }
  for (const n of names) {
    if (!n || n.startsWith('.')) continue
    const full = path.join(dir, n)
    try {
      const st = fs.statSync(full)
      if (st.isDirectory()) out.push(...readMdFilesRecursive(full, depth + 1))
      else if (st.isFile() && /\.md$/i.test(n) && st.size > 0 && st.size < 250_000) {
        out.push({ name: n.replace(/\.md$/i, ''), text: fs.readFileSync(full, 'utf8') })
      }
    } catch {
      /* ignore */
    }
  }
  return out
}

export function collectExternalMemories(source: AiSource = 'all', homeDir = os.homedir()): ExternalMemHit[] {
  const out: ExternalMemHit[] = []
  const pushFile = (filePath: string, title: string, origin: 'Claude' | 'ChatGPT' | 'Gemini'): void => {
    try {
      if (!fs.existsSync(filePath)) return
      const st = fs.statSync(filePath)
      if (!st.isFile() || st.size === 0 || st.size > 250_000) return
      out.push(...splitMarkdownSections(fs.readFileSync(filePath, 'utf8'), title, origin))
    } catch {
      /* ignore */
    }
  }
  if (source === 'claude' || source === 'all') {
    pushFile(path.join(homeDir, '.claude', 'CLAUDE.md'), 'تفضيلات Claude', 'Claude')
    for (const pr of listSubdirsFollowingLinks(path.join(homeDir, '.claude', 'projects'))) {
      for (const mf of readMdFilesRecursive(path.join(pr.fullPath, 'memory'))) {
        out.push(...splitMarkdownSections(mf.text, mf.name, 'Claude'))
      }
    }
  }
  if (source === 'chatgpt' || source === 'all') {
    pushFile(path.join(homeDir, '.codex', 'AGENTS.md'), 'تفضيلات ChatGPT/Codex', 'ChatGPT')
    pushFile(path.join(homeDir, '.codex', 'memories', 'MEMORY.md'), 'ذاكرة ChatGPT', 'ChatGPT')
  }
  if (source === 'gemini' || source === 'all') {
    pushFile(path.join(homeDir, '.gemini', 'GEMINI.md'), 'تفضيلات Google Gemini', 'Gemini')
    for (const kf of readMdFilesRecursive(path.join(homeDir, '.gemini', 'antigravity', 'knowledge'))) {
      out.push(...splitMarkdownSections(kf.text, kf.name, 'Gemini'))
    }
  }
  return out
}

export function importExternalMemory(source: AiSource = 'all', homeDir = os.homedir()): { ok: boolean; added: number; found: number; message: string } {
  const hits = collectExternalMemories(source, homeDir)
  const existing = new Set(listMemory().map((e) => (e.title + '||' + e.content.slice(0, 120)).toLowerCase()))
  const byOrigin: Record<'Claude' | 'ChatGPT' | 'Gemini', { title: string; content: string }[]> = {
    Claude: [],
    ChatGPT: [],
    Gemini: []
  }
  for (const h of hits) {
    const key = (h.title + '||' + h.content.slice(0, 120)).toLowerCase()
    if (existing.has(key)) continue
    existing.add(key)
    byOrigin[h.origin].push({ title: h.title, content: h.content })
  }
  let added = 0
  for (const origin of ['Claude', 'ChatGPT', 'Gemini'] as const) {
    if (byOrigin[origin].length) added += importMemory(byOrigin[origin], origin)
  }
  const message = hits.length === 0
    ? 'ما انوجدت ملفات ذاكرة محفوظة في هالمصدر على جهازك.'
    : added === 0
      ? `تم العثور على ${hits.length} مدخل وجميعها مستورد مسبقاً.`
      : `تم استيراد ${added} مدخل ذاكرة جديد (من أصل ${hits.length}).`
  return { ok: true, added, found: hits.length, message }
}
