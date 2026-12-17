import { secureStoreMode, getApiKey } from '../store/secure-store'
import { BrowserWindow, dialog, ipcMain, nativeImage, shell } from 'electron'
import fsp from 'fs/promises'
import path from 'path'
import { prepareFile } from './attach'
import { listCatalog } from '../core/catalog'
import { listCustomModels } from '../core/custom-models'
import { costOf, knownPrice } from '../core/pricing'
import { readJson, writeJson } from '../core/json-store'
import { getConversation, listConversations } from '../core/workspace'
import { listTodo, onTodoChange, todoOp } from '../core/todo-store'
import { googleAccessToken, googleHeaders, googleLoggedIn } from '../core/google-gemini'
import { minutesToDocxBuffer, minutesToMarkdown, parseMeetingMinutes, type MeetingMinutes } from '../core/meeting-minutes'

// ---------- files created by the model: exists / preview / open / reveal ----------
const RUNNABLE = new Set(
  'exe bat cmd com msi scr vbs vbe js jse wsf wsh ps1 psm1 lnk reg dll jar hta cpl msc pif url appref-ms application settingcontent-ms sh desktop iso cab chm inf sct ws jnlp appimage deb rpm py rb pl command terminal dmg pkg'.split(' ')
)
const MIME: Record<string, string> = {
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', flac: 'audio/flac', opus: 'audio/ogg',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', m4v: 'video/mp4'
}
const IMG = new Set('png jpg jpeg gif webp bmp ico'.split(' '))
const extOf = (p: string): string => path.extname(p).slice(1).toLowerCase()
const asPath = (p: unknown): string => (typeof p === 'string' && path.isAbsolute(p) ? path.normalize(p) : '')

export type FilePreview = { ok: boolean; kind?: string; name?: string; size?: number; text?: string; dataUrl?: string; mime?: string; note?: string }

async function preview(file: string): Promise<FilePreview> {
  let st
  try {
    st = await fsp.stat(file)
    if (!st.isFile()) return { ok: false, note: 'مش ملف' }
  } catch {
    return { ok: false, note: 'الملف مش موجود' }
  }
  const ext = extOf(file)
  const name = path.basename(file)
  if (IMG.has(ext)) {
    const img = nativeImage.createFromPath(file)
    if (!img.isEmpty()) {
      const { width, height } = img.getSize()
      const s = Math.min(1, 1400 / Math.max(width, height))
      const out = s < 1 ? img.resize({ width: Math.round(width * s), height: Math.round(height * s) }) : img
      return { ok: true, kind: 'image', name, size: st.size, dataUrl: 'data:image/png;base64,' + out.toPNG().toString('base64') }
    }
  }
  if (MIME[ext]) {
    if (st.size > 25_000_000) return { ok: true, kind: 'media-big', name, size: st.size, note: 'الملف كبير للمعاينة، افتحو بالزر' }
    const buf = await fsp.readFile(file)
    return { ok: true, kind: MIME[ext].startsWith('video') ? 'video' : 'audio', name, size: st.size, mime: MIME[ext], dataUrl: `data:${MIME[ext]};base64,${buf.toString('base64')}` }
  }
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'heic', 'tif', 'tiff', 'ico'].includes(ext)) {
    return { ok: true, kind: 'other', name, size: st.size, note: 'ما قدرت أعرض الصورة، افتحها بالزر' }
  }
  // text / office / pdf: reuse the attach extractor (no model calls for these kinds)
  const a = await prepareFile(file)
  if (a.text) return { ok: true, kind: a.kind, name, size: st.size, text: a.text, note: a.note }
  return { ok: true, kind: a.kind, name, size: st.size, note: a.note ?? 'ما في معاينة لهالنوع، افتحو بالزر' }
}

// ---------- tasks report (from saved conversations) ----------
export type TaskRow = {
  at: number
  convId: string
  convTitle: string
  projectId: string | null
  cost: number
  costKnown: boolean // false = paid model with no known price (cost shown as unknown, not $0)
  model: string
  tried: string[]
  escalated: boolean
  failures: number
  tools: string[]
  totalMs: number
  tokens: number
  promptTokens: number
  completionTokens: number
  tier: 'free' | 'cheap' | 'sub' | 'custom' | 'other'
  prompt: string
}

function parseMeta(meta: string): Omit<TaskRow, 'at' | 'convId' | 'convTitle' | 'prompt' | 'projectId' | 'cost' | 'costKnown'> | null {
  const model = meta.match(/^Model:\s*([^|[]+?)(?:\s*\[[^\]]*\])?(?:\s*·[^|]*)?\s*(?:🔒)?\s*\|/)?.[1]?.trim()
  if (!model) return null
  const tried = (meta.match(/\| Tried:\s*([^|]*?)\s*\|\s*Stats:/)?.[1] ?? '').split('->').map((s) => s.trim()).filter(Boolean)
  let st: { totalMs?: number; promptTokens?: number; completionTokens?: number; tools?: string[]; failures?: unknown[] } = {}
  try {
    st = JSON.parse(meta.slice(meta.indexOf('Stats:') + 6).trim())
  } catch {
    /* old messages without stats */
  }
  const tier = meta.includes('استخدمت موديل مجاني') || meta.includes('مجاني') ? 'free' : meta.includes('اشتراكك') ? 'sub' : meta.includes('المخصص') ? 'custom' : meta.includes('رخيص') ? 'cheap' : 'other'
  return {
    model,
    tried,
    escalated: tried.length > 1,
    failures: Array.isArray(st.failures) ? st.failures.length : Math.max(0, tried.length - 1),
    tools: st.tools ?? [],
    totalMs: st.totalMs ?? 0,
    tokens: (st.promptTokens ?? 0) + (st.completionTokens ?? 0),
    promptTokens: st.promptTokens ?? 0,
    completionTokens: st.completionTokens ?? 0,
    tier
  }
}

// Estimated cost in USD from prompt/completion tokens. Order: free/subscription/local = 0 (known); a price the user typed on the
// custom model; the built-in direct-provider table (Gemini...); the OpenRouter catalog's blended price. Anything else is
// "unknown" (shown as such, never as $0).
function estCost(r: { model: string; tier: TaskRow['tier']; promptTokens: number; completionTokens: number }): { cost: number; known: boolean } {
  const { promptTokens: pt, completionTokens: ct } = r
  if (!pt && !ct) return { cost: 0, known: true }
  if (r.tier === 'free' || r.tier === 'sub' || r.model.endsWith(':free')) return { cost: 0, known: true }
  try {
    const cm = listCustomModels().find((m) => m.name === r.model || m.id === r.model || m.model === r.model)
    if (cm && /localhost|127\.0\.0\.1|:11434|:1234/i.test(cm.baseURL ?? '')) return { cost: 0, known: true }
    if (cm && cm.priceIn !== undefined && cm.priceOut !== undefined) return { cost: costOf({ in: cm.priceIn, out: cm.priceOut }, pt, ct), known: true }
    const pid = cm?.model ?? r.model
    const kp = knownPrice(pid)
    if (kp) return { cost: costOf(kp, pt, ct), known: true }
    const id = pid.replace(/:free$/, '')
    const m = listCatalog().models.find((x) => x.id === pid || x.id === id)
    if (m) return { cost: pid.endsWith(':free') ? 0 : ((pt + ct) / 1e6) * m.pricePerM, known: true }
  } catch {
    /* fall through to unknown */
  }
  return { cost: 0, known: false }
}

export function tasksReport(limit = 400): TaskRow[] {
  const rows: TaskRow[] = []
  const convs = [...listConversations()].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)).slice(0, 120)
  for (const s of convs) {
    const c = getConversation(s.id)
    if (!c) continue
    c.messages.forEach((m, i) => {
      if (m.role !== 'assistant' || !m.meta) return
      const p = parseMeta(m.meta)
      if (!p) return
      const prev = [...c.messages.slice(0, i)].reverse().find((x) => x.role === 'user')
      rows.push({ ...p, at: m.at ?? 0, convId: s.id, convTitle: s.title, projectId: s.projectId ?? null, ...((): { cost: number; costKnown: boolean } => { const e = estCost(p); return { cost: e.cost, costKnown: e.known } })(), prompt: (prev?.content ?? '').split('\n')[0].slice(0, 90) })
    })
  }
  return rows.sort((a, b) => b.at - a.at).slice(0, limit)
}

async function structureMeetingMinutes(sourceText: string, titleHint: string, isTranscript: boolean): Promise<MeetingMinutes> {
  const today = new Date().toISOString().slice(0, 10)
  const trimmed = sourceText.trim().slice(0, 50000)
  if (trimmed.length >= 40) {
    const auths: Record<string, string>[] = []
    if (googleLoggedIn()) {
      try {
        auths.push({ authorization: 'Bearer ' + (await googleAccessToken()), ...googleHeaders() })
      } catch {
        /* try api key */
      }
    }
    const apiKey = getApiKey('GEMINI_API_KEY')
    if (apiKey) auths.push({ 'x-goog-api-key': apiKey })
    const sysPrompt =
      'Convert the following ' +
      (isTranscript ? 'audio transcript' : 'chat/notes text') +
      ' into structured meeting minutes. Return ONLY valid JSON (no markdown fences) with exact keys: ' +
      '{"title":"short Arabic title","date":"' +
      today +
      '","summary":"concise executive summary in clear Arabic keeping English technical terms","participants":["name"],"decisions":["decision"],"actions":[{"owner":"person or غير محدد","task":"action item","due":"deadline or غير محدد"}]}.\n\nTEXT:\n' +
      trimmed
    for (const headers of auths) {
      try {
        const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
          method: 'POST',
          headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: sysPrompt }] }] }),
          signal: AbortSignal.timeout(60000)
        })
        if (!r.ok) continue
        const j = (await r.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
        const raw = (j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('\n') ?? '').trim()
        if (raw) return parseMeetingMinutes(raw, titleHint || 'محضر اجتماع', isTranscript ? sourceText : undefined)
      } catch {
        /* fallback below */
      }
    }
  }
  return parseMeetingMinutes(sourceText, titleHint || 'محضر اجتماع', isTranscript ? sourceText : undefined)
}

export function registerExtrasHandlers(): void {
  ipcMain.handle('minutes:export', async (_e, req: unknown) => {
    const o = (req ?? {}) as { text?: unknown; title?: unknown; format?: unknown; isTranscript?: unknown }
    const text = typeof o.text === 'string' ? o.text.trim() : ''
    const format = o.format === 'md' ? 'md' : 'docx'
    const titleHint = typeof o.title === 'string' && o.title.trim() ? o.title.trim() : 'محضر اجتماع'
    const isTranscript = Boolean(o.isTranscript)
    if (!text) return { ok: false, error: 'النص فاضي' }
    try {
      const m = await structureMeetingMinutes(text, titleHint, isTranscript)
      const ext = format === 'md' ? 'md' : 'docx'
      const r = await dialog.showSaveDialog({
        defaultPath: 'meeting-minutes-' + new Date().toISOString().slice(0, 10) + '.' + ext,
        filters: [format === 'md' ? { name: 'Markdown', extensions: ['md'] } : { name: 'Word Document', extensions: ['docx'] }]
      })
      if (r.canceled || !r.filePath) return { ok: false }
      if (format === 'md') {
        await fsp.writeFile(r.filePath, '\uFEFF' + minutesToMarkdown(m), 'utf8')
      } else {
        await fsp.writeFile(r.filePath, await minutesToDocxBuffer(m))
      }
      return { ok: true, path: r.filePath, title: m.title }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  })
  ipcMain.handle('report:export', async (_e, csv: unknown) => {
    if (typeof csv !== 'string') return { ok: false }
    const r = await dialog.showSaveDialog({ defaultPath: 'tasks-report-' + new Date().toISOString().slice(0, 10) + '.csv', filters: [{ name: 'CSV', extensions: ['csv'] }] })
    if (r.canceled || !r.filePath) return { ok: false }
    await fsp.writeFile(r.filePath, '\uFEFF' + csv, 'utf8')
    return { ok: true, path: r.filePath }
  })
  ipcMain.handle('report:budget', (_e, v?: unknown) => {
    if (typeof v === 'number' && v >= 0) writeJson('budget.json', { monthly: v })
    return readJson<{ monthly?: number }>('budget.json', {}).monthly ?? 0
  })
  ipcMain.handle('file:exists', async (_e, paths: unknown) => {
    if (!Array.isArray(paths)) return []
    return Promise.all(
      paths.slice(0, 30).map(async (p) => {
        const f = asPath(p)
        if (!f) return false
        try {
          return (await fsp.stat(f)).isFile()
        } catch {
          return false
        }
      })
    )
  })
  ipcMain.handle('file:preview', async (_e, p: unknown): Promise<FilePreview> => {
    const f = asPath(p)
    return f ? preview(f) : { ok: false, note: 'مسار غير صالح' }
  })
  ipcMain.handle('file:open', async (_e, p: unknown) => {
    const f = asPath(p)
    if (!f) return { ok: false, error: 'مسار غير صالح' }
    if (RUNNABLE.has(extOf(f))) return { ok: false, error: 'ما بفتح ملفات تنفيذية/سكربتات من هون (أمان). افتحها بنفسك من المجلد' }
    const err = await shell.openPath(f)
    return err ? { ok: false, error: err } : { ok: true }
  })
  ipcMain.handle('file:reveal', (_e, p: unknown) => {
    const f = asPath(p)
    if (f) shell.showItemInFolder(f)
    return !!f
  })
  ipcMain.handle('report:tasks', () => tasksReport())

  ipcMain.handle('security:status', () => ({ keyStorage: secureStoreMode(), phoneApproval: false }))
  ipcMain.handle('todo:list', () => listTodo())
  ipcMain.handle('todo:op', (_e, op: unknown) => todoOp(op))
  onTodoChange(() => {
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('todo:changed')
  })
}
