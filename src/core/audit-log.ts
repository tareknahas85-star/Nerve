import fs from 'fs'
import path from 'path'
import { dataFile } from './json-store'
import { rotateLogFile } from './log-rotate'

export type AuditEntry = {
  at: string
  action: string
  target: string
  decision: 'allowed' | 'denied' | 'blocked'
  detail?: string
}

const clean = (s: string): string => s.replace(/\s+/g, ' ').trim().slice(0, 300)

/** Append a single structured audit line to data/audit.jsonl (best-effort, never throws). */
export function recordAudit(entry: Omit<AuditEntry, 'at'>): void {
  try {
    const file = dataFile('audit.jsonl')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    rotateLogFile(file)
    const row: AuditEntry = {
      at: new Date().toISOString(),
      action: entry.action,
      target: clean(entry.target),
      decision: entry.decision,
      ...(entry.detail ? { detail: clean(entry.detail) } : {})
    }
    fs.appendFileSync(file, JSON.stringify(row) + '\n', 'utf8')
  } catch {
    /* audit logging must never break execution */
  }
}

/** Read up to the last N valid audit entries from data/audit.jsonl. */
export function readAuditLog(limit = 50): AuditEntry[] {
  try {
    const raw = fs.readFileSync(dataFile('audit.jsonl'), 'utf8')
    const out: AuditEntry[] = []
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim()
      if (!t) continue
      try {
        const parsed = JSON.parse(t) as AuditEntry
        if (parsed && typeof parsed.action === 'string' && typeof parsed.decision === 'string') out.push(parsed)
      } catch {
        /* skip corrupt lines */
      }
    }
    return limit > 0 ? out.slice(-limit) : out
  } catch {
    return []
  }
}
