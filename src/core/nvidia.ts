import OpenAI from 'openai'
import fs from 'fs'
import { getApiKey } from '../store/secure-store'
import { dataFile, readJson, writeJson } from './json-store'

// 5.21.49: NVIDIA build.nvidia.com (NIM): free OpenAI-compatible API with the user's own key (rate limit ~40 requests/minute,
// plus a credit allowance). Same idea as apinex: model ids carry a prefix so the router can tell them apart.
export const NVIDIA_PREFIX = 'nvidia:'
const API_BASE = 'https://integrate.api.nvidia.com/v1'
const DAY_MS = 6 * 60 * 60 * 1000

// Strong chat models with function calling, best first. Only ids that the live list confirms are offered (when it can be read).
const PREFERRED = [
  // 5.21.51: models confirmed callable with tools on the live free endpoint come first (nemotron-3-ultra verified end-to-end).
  'nvidia/nemotron-3-ultra-550b-a55b',
  'mistralai/mistral-large-4-1t-a52b',
  'minimaxai/minimax-m3.1-flash',
  'z-ai/glm-5.3-flash',
  'moonshotai/kimi-k3.1-pro',
  'qwen/qwen3-coder-480b-a35b-instruct',
  'deepseek-ai/deepseek-v3.1',
  'moonshotai/kimi-k2-instruct',
  'openai/gpt-oss-120b',
  'nvidia/llama-3.3-nemotron-super-49b-v1.5',
  'meta/llama-3.3-70b-instruct',
  'mistralai/mistral-large-2-instruct'
]

let cache: { at: number; ids: string[] } | null = null
let refreshing: Promise<unknown> | null = null

export const nvidiaKey = (): string => getApiKey('NVIDIA_API_KEY').trim()
export const hasNvidiaKey = (): boolean => nvidiaKey().length > 0

export function nvidiaClient(): OpenAI {
  return new OpenAI({ baseURL: API_BASE, apiKey: nvidiaKey(), dangerouslyAllowBrowser: true, timeout: 90000, maxRetries: 0 })
}

// Not chat models (embeddings, vision, safety, speech, retrieval...): never offered.
const NOT_CHAT = /starcoder|gemma-3-(1|4|12)b|detector|calibration|ising|-e4b|embed|rerank|retriev|guard|safety|reward|vision|-vl|vl-|clip|parse|whisper|tts|riva|canary|parakeet|image|diffusion|flux|sdxl|stable|cosmos|gliner|nemoguard|content-safety|topic-control|jailbreak|segment|ocr|paddle|bge|e5-|arctic-embed|nv-embed|nvclip|fuyu|neva|kosmos|deplot|audio|speech|translate|riva|sana|trellis|usdcode|molmim|genmol|diffdock|esm|alphafold|boltz|evo2|proteinmpnn|rfdiffusion/i

/** Pure: preferred models first (only the ones the live list confirms), then every other chat-looking model the list shows. */
export function pickNvidiaModels(live: string[]): string[] {
  if (!live.length) return PREFERRED.map((m) => NVIDIA_PREFIX + m)
  const set = new Set(live)
  const pref = PREFERRED.filter((m) => set.has(m))
  const rest = live.filter((m) => !PREFERRED.includes(m) && !NOT_CHAT.test(m)).sort()
  const all = [...pref, ...rest]
  return (all.length ? all : PREFERRED).map((m) => NVIDIA_PREFIX + m)
}

const STATE = 'nvidia-models.json'
type State = { at: number; ids: string[]; known: string[] }
const loadState = (): State => readJson<State>(STATE, { at: 0, ids: [], known: [] })
async function refreshCatalog(): Promise<string | null> {
  try {
    const r = await fetch(API_BASE + '/models', { headers: { Authorization: 'Bearer ' + nvidiaKey() }, signal: AbortSignal.timeout(15000) })
    if (!r.ok) throw new Error('HTTP ' + r.status)
    const j = (await r.json()) as { data?: { id?: string }[] }
    const live = (j.data ?? []).map((m) => m.id).filter((x): x is string => typeof x === 'string')
    const ids = pickNvidiaModels(live)
    cache = { at: Date.now(), ids }
    const st = loadState()
    const fresh = st.known.length ? ids.filter((x) => !st.known.includes(x)) : []
    writeJson(STATE, { at: Date.now(), ids, known: [...new Set([...st.known, ...ids])] })
    if (fresh.length) {
      try { fs.appendFileSync(dataFile('router.log'), new Date().toISOString() + ' NVIDIA :: موديلات جديدة انسحبت تلقائياً: ' + fresh.map((x) => x.slice(NVIDIA_PREFIX.length)).join(', ') + '\n') } catch { /* السجل اختياري */ }
    }
  } catch (e) {
    console.warn('[nvidia] catalog refresh failed:', (e as Error).message)
    return (e as Error).message
  }
  return null
}

export function nvidiaFreeIds(): string[] {
  if (!hasNvidiaKey()) return []
  const stale = !cache || Date.now() - cache.at > DAY_MS
  if (stale && !refreshing && hasNvidiaKey()) {
    refreshing = refreshCatalog().finally(() => {
      refreshing = null
    })
  }
  if (!cache) {
    const st = loadState()
    if (st.ids.length) cache = { at: st.at, ids: st.ids }
  }
  return cache?.ids ?? PREFERRED.map((m) => NVIDIA_PREFIX + m)
}

// Daily watch (like apinex): a few minutes after start and every 6 hours, pulls the live list if the last pull is older than a day.
export function startNvidiaWatch(): void {
  const tick = (): void => {
    if (hasNvidiaKey() && Date.now() - loadState().at > 24 * 3600 * 1000) void refreshCatalog()
  }
  setTimeout(tick, 2 * 60 * 1000)
  setInterval(tick, 6 * 3600 * 1000)
}

export async function nvidiaRefreshNow(): Promise<{ ok: boolean; error?: string; ids: string[] }> {
  const err = await refreshCatalog()
  return { ok: !err, error: err ?? undefined, ids: nvidiaFreeIds() }
}

export function nvidiaStatus(): { ids: string[]; syncedAt: number } {
  const st = loadState()
  const syncedAt = cache?.at || st.at || 0
  return { ids: nvidiaFreeIds(), syncedAt }
}

export const isNvidiaModel = (model: string): boolean => model.startsWith(NVIDIA_PREFIX)
export const nvidiaModelId = (model: string): string => model.slice(NVIDIA_PREFIX.length)

export function clearNvidiaCache(): number {
  const prevCount = cache?.ids.length || loadState().ids.length
  cache = { at: 0, ids: [] }
  writeJson(STATE, { at: 0, ids: [], known: [] })
  return prevCount
}

export function removeNvidiaModel(id: string): boolean {
  const fullId = id.startsWith(NVIDIA_PREFIX) ? id : NVIDIA_PREFIX + id
  const cur = nvidiaFreeIds()
  const next = cur.filter((x) => x !== fullId)
  if (next.length === cur.length) return false
  const st = loadState()
  const at = cache?.at || st.at || Date.now()
  cache = { at, ids: next }
  writeJson(STATE, { at, ids: next, known: st.known })
  return true
}