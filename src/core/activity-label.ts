export type StepStatus = 'pending' | 'in_progress' | 'done' | 'skipped' | 'failed'
export type PlanStep = { title: string; status: StepStatus }

const AGENT_TAG_RE = /^\u27e6[^|\u27e7]*\|[^\u27e7]*\u27e7\s*/

function baseOf(rawPath: string): string {
  const cleaned = rawPath.trim().replace(/^["']|["']$/g, '').split(/\s+[\u2014|·]/)[0].trim()
  if (!cleaned) return ''
  const parts = cleaned.replace(/\\/g, '/').split('/').filter(Boolean)
  return parts[parts.length - 1] || cleaned.slice(0, 48)
}

export function cleanShellCommand(cmd: string): string {
  const stripped = cmd
    .replace(/try\s*\{\s*\$OutputEncoding[\s\S]*?catch\s*\{\s*\}\s*;?\s*/gi, '')
    .replace(/pwsh\s+-NoProfile\s+-Command\s+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^['"]|['"]$/g, '')
  return stripped.length > 64 ? stripped.slice(0, 61) + '…' : stripped
}

/** Formats raw progress / tool events into a clean, Antigravity-style activity label. */
export function formatActivityLabel(raw: string): string {
  const s = raw.replace(AGENT_TAG_RE, '').trim()
  if (!s) return ''
  if (/^(?:update_steps|manage_task)\s*:/i.test(s)) return ''

  const focus = /^update_focus\s*:\s*(.+)$/i.exec(s)
  if (focus) return focus[1].trim().slice(0, 80)

  const edit = /^(?:edit_file|multi_edit|MultiEdit|Edit|pc_edit_file|replace_in_file)\s*:\s*(.+)$/i.exec(s)
  if (edit) {
    const b = baseOf(edit[1])
    return b ? 'يعدّل ' + b : 'يعدّل ملفاً…'
  }

  const write = /^(?:write_file|Write|pc_write_file|create_file)\s*:\s*(.+)$/i.exec(s)
  if (write) {
    const b = baseOf(write[1])
    return b ? 'يكتب ' + b : 'يكتب ملفاً…'
  }

  const read = /^(?:read_file|Read|pc_read_file|view_file)\s*:\s*(.+)$/i.exec(s)
  if (read) {
    const b = baseOf(read[1])
    if (/^trl-agy-task-|^trl-sys-/i.test(b)) return 'يقرأ تعليمات المهمة…'
    return b ? 'يقرأ ' + b : 'يقرأ ملفاً…'
  }

  const search = /^(?:grep_search|Grep|Glob|find_by_name|list_dir|pc_list_dir)\s*:\s*(.*)$/i.exec(s)
  if (search) {
    const arg = search[1].trim()
    const b = arg ? baseOf(arg) : ''
    return b ? 'يبحث في ملفات المشروع: ' + b : 'يبحث في ملفات المشروع…'
  }

  const cmd = /^(?:run_command|Bash|shell|pc_run)\s*:\s*(.+)$/i.exec(s)
  if (cmd) {
    const clean = cleanShellCommand(cmd[1])
    return clean ? 'يشغّل: ' + clean : 'ينفّذ أمراً…'
  }

  if (/^(?:browser_|web_|WebFetch|WebSearch|read_url)/i.test(s)) {
    return 'يتصفّح ويجلب البيانات…'
  }

  const genericTool = /^(?:tool|أداة)\s*:\s*(.+)$/i.exec(s)
  if (genericTool) return formatActivityLabel(genericTool[1]) || 'ينفّذ أداة…'

  return s.length > 80 ? s.slice(0, 77) + '…' : s
}

/** Extracts markdown checklist steps (- [x] / - [ ] or 1. [x]) from STATE.md. */
export function parseStateMdSteps(markdown: string): PlanStep[] {
  const re = /^\s*(?:[-*]|\d+[.)])\s*\[([ xX✓-])\]\s+(.+)$/gm
  const items: { done: boolean; skipped: boolean; title: string }[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(markdown)) !== null) {
    const flag = m[1]
    const title = m[2].replace(/`/g, '').replace(/\s+/g, ' ').trim().slice(0, 110)
    if (!title) continue
    items.push({
      done: flag === 'x' || flag === 'X' || flag === '✓',
      skipped: flag === '-',
      title
    })
  }
  if (items.length < 2) return []
  let activated = false
  return items.slice(0, 10).map((it) => {
    if (it.done) return { title: it.title, status: 'done' }
    if (it.skipped) return { title: it.title, status: 'skipped' }
    if (!activated) {
      activated = true
      return { title: it.title, status: 'in_progress' }
    }
    return { title: it.title, status: 'pending' }
  })
}

export function seedPlanSteps(plan: string[], includeReview: boolean): PlanStep[] {
  const cleaned = plan.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 8)
  if (!cleaned.length) return []
  if (includeReview && !cleaned.some((s) => /مراجعة|تحقق/.test(s))) {
    cleaned.push('مراجعة مستقلة وفحص النتيجة')
  }
  return cleaned.map((title, i) => ({ title, status: i === 0 ? 'in_progress' : 'pending' }))
}

export function defaultBuildSteps(includeReview: boolean): PlanStep[] {
  const titles = [
    'فهم الطلب وفحص ملفات المشروع',
    'تنفيذ التعديلات وكتابة الكود',
    'تشغيل الاختبارات والتحقق من النتيجة',
    ...(includeReview ? ['مراجعة مستقلة وفحص النتيجة'] : [])
  ]
  return titles.map((title, i) => ({ title, status: i === 0 ? 'in_progress' : 'pending' }))
}

export function defaultSearchSteps(): PlanStep[] {
  return [
    { title: 'البحث في الإنترنت وجلب البيانات الحديثة', status: 'in_progress' },
    { title: 'تجهيز الجواب وتلخيص النتيجة', status: 'pending' }
  ]
}

/** Extracts a concise single-line preview of a user turn for timeline dot tooltips. */
export function cleanTurnPreview(raw: string, maxLen = 44): string {
  const s = (raw ?? '')
    .replace(/\[📎[^\]]*\]/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!s) return ''
  return s.length > maxLen ? s.slice(0, Math.max(1, maxLen - 1)).trimEnd() + '…' : s
}
