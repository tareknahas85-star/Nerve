import { app, ipcMain, type WebContents } from 'electron'
import fsp from 'fs/promises'
import path from 'path'
import WebSocket from 'ws'
import { setOrbTrust } from './orb'
import { getApiKey } from '../store/secure-store'
import { googleAccessToken, googleHeaders, googleLoggedIn } from '../core/google-gemini'
import { memoryPrompt } from '../core/memory'
import { masterMemoryPrompt } from '../core/master-memory'
import { listConversations, listProjects } from '../core/workspace'
import { pickLiveModel, liveSetup, parseLiveAll, type LiveModelInfo, trustCommand } from '../core/live-voice'
import { liveToolDecls, runLiveTool } from './live-tools'

// محادثة صوتية مباشرة عبر Gemini Live (بمفتاح Gemini أو بحساب Google OAuth، مع وصول كامل لذاكرة البرنامج).
// الـmain بيحمل الـWebSocket والمفتاح، والواجهة بس بتبعت/بتستقبل صوت PCM عبر IPC.

const WS_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent'
const cfgPath = (): string => path.join(app.getPath('userData'), 'voice-live.json')

interface LiveCfg { model?: string; voice?: string }
async function readCfg(): Promise<LiveCfg> {
  try { return JSON.parse(await fsp.readFile(cfgPath(), 'utf8')) as LiveCfg } catch { return {} }
}

type LiveAuth = { kind: 'key'; key: string } | { kind: 'oauth'; headers: Record<string, string> }

let cachedModel: { tag: string; info: LiveModelInfo } | null = null
async function resolveModel(auth: LiveAuth, forced?: string): Promise<LiveModelInfo> {
  if (forced) return { name: forced.startsWith('models/') ? forced : 'models/' + forced, label: forced }
  const tag = auth.kind
  if (cachedModel && cachedModel.tag === tag) return cachedModel.info
  const url =
    auth.kind === 'key'
      ? 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=' + encodeURIComponent(auth.key)
      : 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200'
  const r = await fetch(url, { ...(auth.kind === 'oauth' ? { headers: auth.headers } : {}), signal: AbortSignal.timeout(15000) })
  if (!r.ok) throw new Error('تعذّر جلب لائحة الموديلات (' + r.status + ')')
  const j = (await r.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }
  const picked = pickLiveModel(j.models ?? [])
  if (!picked) throw new Error('حساب/مفتاح Gemini ما عندو موديل صوت مباشر (Live)')
  cachedModel = { tag, info: picked }
  return picked
}

async function liveAuthCandidates(): Promise<LiveAuth[]> {
  const out: LiveAuth[] = []
  if (googleLoggedIn()) {
    try {
      const tok = await googleAccessToken()
      out.push({ kind: 'oauth', headers: { Authorization: 'Bearer ' + tok, ...googleHeaders() } })
    } catch {
      /* refresh failed: key fallback can still connect */
    }
  }
  const key = getApiKey('GEMINI_API_KEY')
  if (key) out.push({ kind: 'key', key })
  return out
}

function buildLiveMemoryContext(projectId: string | null): string {
  const parts: string[] = []
  try {
    const mp = memoryPrompt(projectId)
    if (mp?.text) parts.push(mp.text)
    const mm = masterMemoryPrompt(projectId, '')
    if (mm?.text) parts.push(mm.text)
    const { projects } = listProjects()
    const curProj = projectId ? projects.find((p) => p.id === projectId) : undefined
    if (!curProj?.confidential) {
      const confIds = new Set(projects.filter((p) => p.confidential).map((p) => p.id))
      const recent = listConversations()
        .filter((c) => !c.projectId || !confIds.has(c.projectId))
        .slice(0, 6)
        .map((c) => '- ' + c.title)
      if (recent.length) parts.push('RECENT APP CONVERSATIONS (titles):\n' + recent.join('\n'))
    }
  } catch {
    /* memory optional */
  }
  return parts.join('\n\n').slice(0, 8000)
}

let ws: WebSocket | null = null
// موافقة بالصوت: بنسجّل آخر وقت سمعنا فيه "إي" من المستخدم، ووقت آخر طلب تأكيد.
const YES = /(^|\s)(أوكي|اوكي|أوكيه|اوكيه|أوكى|اوكى|اوكيي|okay|okey|ok|o\.k|إي|اي|ايه|إيه|أيوا|ايوا|أيوه|ايوه|نعم|موافق|yes)(\s|$|[.!،,؟?])/i
const NO = /(^|\s)(لا|لأ|لاء|ما بدي|بلاش|وقف|no|nope)(\s|$|[.!،,؟?])/i
let pendingAt = 0
// الصلاحية الكاملة: بتتفعّل بس لما نسمع الكلمة من تفريغ صوت المستخدم نفسو (مو لما الموديل يقول)، وبتنتهي بعد 30 دقيقة أو بإلغاء أو بسكر الجلسة.
const TRUST_MS = 30 * 60 * 1000
let trustUntil = 0
let trustTimer: NodeJS.Timeout | null = null
let heardBuf = ''
function isTrusted(): boolean { return Date.now() < trustUntil }
function setTrust(on: boolean): void {
  trustUntil = on ? Date.now() + TRUST_MS : 0
  if (trustTimer) { clearTimeout(trustTimer); trustTimer = null }
  if (on) trustTimer = setTimeout(() => { trustUntil = 0; setOrbTrust(false); emit({ type: 'trust', on: false }); sayToModel('انتهت الصلاحية الكاملة (30 دقيقة). رجعي تسألي قبل كل إجراء، وبلغي المستخدم بجملة قصيرة.') }, TRUST_MS)
  setOrbTrust(on)
  emit({ type: 'trust', on })
}
function sayToModel(text: string): void {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ realtimeInput: { text: '[النظام] ' + text } }))
}
let lastYesAt = 0
async function heardYes(): Promise<boolean> {
  for (let i = 0; i < 8; i++) {
    if (lastYesAt > pendingAt) return true
    await new Promise((r) => setTimeout(r, 250))
  }
  return false
}
let sender: WebContents | null = null

function emit(ev: Record<string, unknown>): void {
  try { sender?.send('live:event', ev) } catch { /* window closed */ }
}

function closeLive(): void {
  const w = ws
  ws = null
  if (isTrusted()) setTrust(false)
  heardBuf = ''
  try { w?.close() } catch { /* ignore */ }
}

export function registerLiveIpc(): void {
  ipcMain.handle('live:start', async (e, projectId?: unknown) => {
    const auths = await liveAuthCandidates()
    if (!auths.length) return { ok: false, error: 'ما في مفتاح Gemini ولا حساب Google مربوط (افتح الإعدادات ← Gemini)' }
    closeLive()
    sender = e.sender
    const pid = typeof projectId === 'string' && projectId ? projectId : null
    const extraSystem = buildLiveMemoryContext(pid)
    const cfg = await readCfg()
    let lastErr = ''
    for (const auth of auths) {
      try {
        const model = await resolveModel(auth, cfg.model)
        const sock =
          auth.kind === 'key'
            ? new WebSocket(WS_URL + '?key=' + encodeURIComponent(auth.key))
            : new WebSocket(WS_URL, { headers: auth.headers })
        ws = sock
        await new Promise<void>((resolve, reject) => {
          let up = false
          const t = setTimeout(() => reject(new Error('انتهى الوقت وانا عم وصل بـGemini Live')), 15000)
          sock.on('open', () => sock.send(JSON.stringify(liveSetup(model.name, cfg.voice, liveToolDecls(), extraSystem))))
          sock.on('message', (data) => {
            for (const ev of parseLiveAll(data.toString())) {
              if (ev.type === 'ready') { up = true; clearTimeout(t); resolve(); continue }
              if (ev.type === 'userText') {
                const tx = ev.text
                if (YES.test(tx) && !NO.test(tx)) lastYesAt = Date.now()
                heardBuf = (heardBuf + ' ' + tx).slice(-200)
                const tc = trustCommand(heardBuf)
                if (tc) {
                  heardBuf = ''
                  if (tc === 'on' && !isTrusted()) { setTrust(true); sayToModel('المستخدم فعّل الصلاحية الكاملة لمدة 30 دقيقة: نفّذي الأوامر العادية مباشرة بدون ما تسألي «أوكي». الإجراءات الحسّاسة لسا بتحتاج تأكيد من الشاشة. أكّدي بجملة قصيرة.') }
                  else if (tc === 'off' && isTrusted()) { setTrust(false); sayToModel('المستخدم ألغى الصلاحية الكاملة. رجعي تسألي «أوكي» قبل كل إجراء. أكّدي بجملة قصيرة.') }
                }
              }
              if (ev.type === 'toolCall' && ev.name !== 'run_task') {
                const id = ev.id
                const name = ev.name
                void runLiveTool(name, ev.args, heardYes, isTrusted()).then((res) => {
                  if (res.startsWith('{"needs_confirmation"')) pendingAt = Date.now()
                  if (ws === sock && sock.readyState === WebSocket.OPEN) {
                    sock.send(JSON.stringify({ toolResponse: { functionResponses: [{ id, name, response: { result: res.slice(0, 6000) } }] } }))
                  }
                })
                continue
              }
              if (ev.type !== 'ignore') emit(ev as unknown as Record<string, unknown>)
            }
          })
          sock.on('error', (err) => { clearTimeout(t); if (!up) reject(err as Error); else emit({ type: 'error', error: String((err as Error).message ?? err) }) })
          sock.on('close', (code, reason) => {
            clearTimeout(t)
            if (!up) { reject(new Error('انسكرت الجلسة ' + code + ' ' + reason.toString())); return }
            if (ws === sock) { ws = null; emit({ type: 'closed', code, reason: reason.toString() }) }
          })
        })
        return { ok: true, model: model.label }
      } catch (err) {
        closeLive()
        lastErr = String((err as Error).message ?? err)
      }
    }
    return { ok: false, error: lastErr || 'تعذّر بدء المحادثة الصوتية' }
  })

  ipcMain.on('live:audio', (_e, b64: unknown) => {
    if (!ws || ws.readyState !== WebSocket.OPEN || typeof b64 !== 'string') return
    ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64, mimeType: 'audio/pcm;rate=16000' } } }))
  })

  ipcMain.on('live:toolResponse', (_e, p: unknown) => {
    const x = p as { id?: string; name?: string; result?: string }
    if (!ws || ws.readyState !== WebSocket.OPEN || !x?.id || !x.name) return
    ws.send(JSON.stringify({ toolResponse: { functionResponses: [{ id: x.id, name: x.name, response: { result: String(x.result ?? '').slice(0, 6000) } }] } }))
  })

  ipcMain.handle('live:stop', () => { closeLive(); return true })
  ipcMain.handle('live:available', () => !!getApiKey('GEMINI_API_KEY') || googleLoggedIn())
}
