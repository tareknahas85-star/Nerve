import { execFileSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import type { ConversationSummary, Project } from './workspace'

export type ProjectBrief = {
  projectId: string
  projectName: string
  confidential: boolean
  hasState: boolean
  stateSummary: string
  pendingTasks: string[]
  recentFiles: { name: string; mtime: number }[]
  recentConvs: { id: string; title: string; updatedAt: number; count: number }[]
  gitBranch?: string
  gitDirtyCount?: number
  gitLastCommit?: string
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'build', 'dist', 'out', 'release', '.next'])
const PENDING_SECTION_RE = /(?:المهام\s+العالقة|المتبقي|الخطوات\s+التالية|التعديلات\s+المطلوبة|remaining|pending|next\s+steps|todo|open\s+items?|blockers?|risks?)/i

/** Extracts unchecked markdown tasks (- [ ] ...) and bullet points under remaining/pending/next headings. */
export function extractPendingTasks(markdown: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  const add = (raw: string): void => {
    const clean = raw.replace(/\s+/g, ' ').trim()
    if (!clean || clean.length < 3) return
    const key = clean.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    out.push(clean.slice(0, 180))
  }

  let inPendingSection = false
  for (const line of (markdown ?? '').split(/\r?\n/)) {
    const t = line.trim()
    const checkbox = t.match(/^[-*]\s+\[\s\]\s+(.+)$/)
    if (checkbox) add(checkbox[1])

    const heading = t.match(/^#{1,4}\s+(.+)$/)
    if (heading) {
      inPendingSection = PENDING_SECTION_RE.test(heading[1])
      continue
    }
    if (inPendingSection && (/^[-*•]\s+/.test(t) || /^\d+[.)]\s+/.test(t)) && !/^[-*]\s+\[[xX]\]\s+/.test(t)) {
      add(t.replace(/^(?:[-*•]|\d+[.)])\s+(?:\[\s\]\s*)?/, ''))
    }
  }
  return out.slice(0, 10)
}

function scanRecentFiles(root: string): { name: string; mtime: number }[] {
  const list: { name: string; mtime: number }[] = []
  const walk = (dir: string, depth: number): void => {
    if (depth > 2) return
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (!e.name || e.name.startsWith('.') && e.name !== '.env.example') continue
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) walk(full, depth + 1)
      } else if (e.isFile()) {
        try {
          const st = fs.statSync(full)
          const rel = path.relative(root, full).replace(/\\/g, '/')
          list.push({ name: rel, mtime: st.mtimeMs })
        } catch {
          /* unreadable file */
        }
      }
    }
  }
  walk(root, 0)
  return list.sort((a, b) => b.mtime - a.mtime).slice(0, 6)
}

function readGitSummary(dir: string): { gitBranch?: string; gitDirtyCount?: number; gitLastCommit?: string } {
  if (!fs.existsSync(path.join(dir, '.git'))) return {}
  try {
    const statusOut = execFileSync('git', ['status', '--short', '-b'], {
      cwd: dir,
      timeout: 2000,
      windowsHide: true,
      encoding: 'utf8'
    })
    const lines = statusOut.split(/\r?\n/).filter(Boolean)
    const branchLine = lines[0]?.match(/^##\s+([^\s.]+)/)?.[1]
    const gitDirtyCount = Math.max(0, lines.length - 1)
    let gitLastCommit: string | undefined
    try {
      gitLastCommit = execFileSync('git', ['log', '-1', '--pretty=format:%h %s'], {
        cwd: dir,
        timeout: 2000,
        windowsHide: true,
        encoding: 'utf8'
      })
        .trim()
        .slice(0, 100)
    } catch {
      /* repo may have no commits yet */
    }
    return { gitBranch: branchLine, gitDirtyCount, gitLastCommit }
  } catch {
    return {}
  }
}

export function buildProjectBrief(project: Project, convs: ConversationSummary[]): ProjectBrief {
  const dir = project.path
  let hasState = false
  let stateSummary = ''
  let pendingTasks: string[] = []
  const statePath = path.join(dir, 'STATE.md')
  if (fs.existsSync(statePath)) {
    try {
      const raw = fs.readFileSync(statePath, 'utf8')
      hasState = true
      pendingTasks = extractPendingTasks(raw)
      const cleaned = raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !/^---+$/.test(l))
        .join('\n')
      stateSummary = cleaned.slice(0, 600) + (cleaned.length > 600 ? '…' : '')
    } catch {
      /* unreadable STATE.md */
    }
  }

  const recentFiles = fs.existsSync(dir) ? scanRecentFiles(dir) : []
  const recentConvs = convs
    .filter((c) => c.projectId === project.id)
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, 5)
    .map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, count: c.count }))

  return {
    projectId: project.id,
    projectName: project.name,
    confidential: !!project.confidential,
    hasState,
    stateSummary,
    pendingTasks,
    recentFiles,
    recentConvs,
    ...readGitSummary(dir)
  }
}
