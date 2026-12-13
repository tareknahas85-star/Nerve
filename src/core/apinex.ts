import OpenAI from 'openai'
import { getApiKey } from '../store/secure-store'
import { readJson, writeJson } from './json-store'

// APInex: a third-party OpenAI-compatible gateway. Its no-subscription free models are a second free source,
// used when OpenRouter is slow, out of quota, or chosen second. Model ids carry the prefix so the router can
// tell them apart from OpenRouter ids.
export const APINEX_PREFIX = 'apinex:'
const API_BASE = 'https://api.apinex.bond/v1'
const CATALOG_URL = 'https://apinex.bond/api/public/models'
const DAY_MS = 6 * 60 * 60 * 1000 // refresh every 6 hours (was 24) so new free models show up sooner

// 5.21.9: the free list comes only from the live catalog's allowFree flag. The old hard-coded "subscription only"
// blacklist is gone: the site moves models between free and subscription, and the blacklist kept new free models
// (Qwen 3.8 Max, Kimi K3, DeepSeek V4 Flash, HY4) out of Alto even after the site listed them as FREE.

// Used when the live catalog cannot be reached. Verified against the catalog on 2026-11-12.
const FALLBACK_FREE = [
  'free/qwen-3.8-max',
  'free/kimi-k3',
  'free/deepseek-v4.1-flash',
  'free/gemini-3.8-flash',
  'free/glm-5.3-flash',
  'free/deepseek-v4-pro-0813',
  'free/deepseek-v4-flash-0731',
  'free/muse-spark-1.3',
  'free/hy4',
  'free/glm-5.3',
  'free/minimax-m3.1-flash',
  'free/gpt-6-luna'
]

type CatalogEntry = {
  id?: string
  allowFree?: boolean
  dollarsPer1M?: number
  outputDollarsPer1M?: number
  supportsTools?: boolean
  health?: string
}

let cache: { at: number; ids: string[] } | null = null
let refreshing: Promise<void> | null = null
const STATE = 'apinex-models.json'
type ApinexState = { at: number; ids: string[] }
const loadState = (): ApinexState => readJson<ApinexState>(STATE, { at: 0, ids: [] })

export const apinexKey = (): string => getApiKey('APINEX_API_KEY').trim()
export const hasApinexKey = (): boolean => apinexKey().length > 0

export function apinexClient(): OpenAI {
  return new OpenAI({
    baseURL: API_BASE,
    apiKey: apinexKey(),
    dangerouslyAllowBrowser: true,
    timeout: 90000,
    maxRetries: 0
  })
}

// Pulls the public catalog and keeps the free, tool-capable, live, no-subscription models.
async function refreshCatalog(): Promise<void> {
  try {
    const r = await fetch(CATALOG_URL, { signal: AbortSignal.timeout(15000) })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const j = (await r.json()) as { models?: CatalogEntry[] }
    const ids = (j.models ?? [])
      .filter(
        (m) =>
          typeof m.id === 'string' &&
          m.allowFree === true &&
          m.dollarsPer1M === 0 &&
          (m.outputDollarsPer1M ?? 0) === 0 &&
          m.supportsTools !== false &&
          m.health !== 'down'
      )
      .map((m) => APINEX_PREFIX + (m.id as string))
    if (ids.length) {
      const at = Date.now()
      cache = { at, ids }
      writeJson(STATE, { at, ids })
    }
  } catch (e) {
    // Keep the previous list (or the fallback) and try again on the next call.
    console.warn('[apinex] catalog refresh failed:', (e as Error).message)
  }
}

// Synchronous view for the router. Refreshes in the background once a day; never blocks a chat request.
export function apinexFreeIds(): string[] {
  if (!hasApinexKey()) return []
  if (!cache) {
    const st = loadState()
    if (st.ids.length) cache = st
  }
  const stale = !cache || Date.now() - cache.at > DAY_MS
  if (stale && !refreshing) {
    refreshing = refreshCatalog().finally(() => {
      refreshing = null
    })
  }
  return cache?.ids ?? FALLBACK_FREE.map((m) => APINEX_PREFIX + m)
}

export function clearApinexCache(): number {
  const prevCount = cache?.ids.length || loadState().ids.length
  cache = { at: 0, ids: [] }
  writeJson(STATE, { at: 0, ids: [] })
  return prevCount
}

export function removeApinexModel(id: string): boolean {
  const fullId = id.startsWith(APINEX_PREFIX) ? id : APINEX_PREFIX + id
  const cur = apinexFreeIds()
  const next = cur.filter((x) => x !== fullId)
  if (next.length === cur.length) return false
  const at = cache?.at || loadState().at || Date.now()
  cache = { at, ids: next }
  writeJson(STATE, { at, ids: next })
  return true
}

export function apinexStatus(): { ids: string[]; syncedAt: number } {
  const st = loadState()
  const syncedAt = cache?.at || st.at || 0
  const ids = apinexFreeIds()
  return { ids, syncedAt }
}

// For the UI and the daily report: forces a fresh pull and returns the list.
export async function apinexRefreshNow(): Promise<string[]> {
  await refreshCatalog()
  return apinexFreeIds()
}

export const isApinexModel = (model: string): boolean => model.startsWith(APINEX_PREFIX)
export const apinexModelId = (model: string): string => model.slice(APINEX_PREFIX.length)
