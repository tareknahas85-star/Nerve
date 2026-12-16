import { hostOf } from './hosts'
import OpenAI from 'openai'
import { readJson, writeJson, newId } from './json-store'
import { getApiKey, getSecret, setSecret } from '../store/secure-store'
import { knownPrice, type Price } from './pricing'
import { isChatKind, normKind } from './media-custom'
import { googleLoggedIn } from './google-gemini'
import { googleNativeFetch } from './google-native'
import { responsesFallbackFetch } from './responses-fetch'
import { orderCustom, type Prefer, type ScanLite } from './custom-order'
import { curateModels } from './model-curator'
import { ensureOllama } from './ollama'
import { noteProviderSynced } from './provider-sync'

export type Tier = 'TIER_1_FREE' | 'TIER_2_CHEAP' | 'TIER_3_EXPENSIVE'
export type CustomModel = {
  id: string
  name: string
  model: string // provider model id, e.g. "gpt-4o-mini" or "meta-llama/llama-3.3-70b-instruct"
  baseURL: string // empty => OpenRouter
  tier: Tier
  enabled: boolean
  kind?: 'chat' | 'image' | 'audio' | 'video' // missing = chat. image/audio models only appear under the generation buttons.
  desc?: string // what it is best at (shown next to it in the generation list)
  limit?: string // daily limit text (shown next to it)
  last?: boolean // true => tried after the OpenRouter models of its tier
  priceIn?: number // USD per 1M input tokens (manual; wins over the built-in table)
  priceOut?: number // USD per 1M output tokens
  keyRef?: 'OPENAI_API_KEY' | 'ANTHROPIC_API_KEY' // virtual direct-provider model: uses the saved provider key
  auth?: 'google' // 5.21.27: signs in with the user's Google account (OAuth token) instead of an API key
}
export type CustomModelView = CustomModel & { hasKey: boolean; autoPrice: Price | null }

const FILE = 'custom-models.json'
const TIERS: Tier[] = ['TIER_1_FREE', 'TIER_2_CHEAP', 'TIER_3_EXPENSIVE']
export const CUSTOM_PREFIX = 'custom:'

// النماذج اللي اسمها "free/..." أو ينتهي معرّفها بـ ":free" مجانية بالتعريف.
// نصحّح التصنيف عند القراءة، وهكذا النماذج القديمة المصنّفة TIER_2 تدخل المجاني تلقائياً.
const isFreeByName = (model: string): boolean => /^free\//i.test(model) || /:free$/i.test(model)
export const listCustomModels = (): CustomModel[] =>
  readJson<CustomModel[]>(FILE, []).map((m) => (m.tier !== 'TIER_1_FREE' && isFreeByName(m.model) ? { ...m, tier: 'TIER_1_FREE' as Tier } : m))
export const getCustomModel = (id: string): CustomModel | undefined => {
  if (id.startsWith('d:')) {
    const [, p, ...rest] = id.split(':')
    return DIRECT[p] ? directView(p, rest.join(':')) : undefined
  }
  return listCustomModels().find((m) => m.id === id)
}

// Direct providers (OpenAI / Anthropic) with the user's own key: their model list is cached when "اختبار وكشف الموديلات" runs.
const DIRECT: Record<string, { label: string; baseURL: string; keyRef: 'OPENAI_API_KEY' | 'ANTHROPIC_API_KEY' }> = {
  openai: { label: 'OpenAI', baseURL: 'https://api.openai.com/v1', keyRef: 'OPENAI_API_KEY' },
  anthropic: { label: 'Anthropic', baseURL: 'https://api.anthropic.com/v1/', keyRef: 'ANTHROPIC_API_KEY' }
}
const DIRECT_FILE = 'direct-models.json'
const DIRECT_ENABLED_FILE = 'direct-enabled.json'
const NOT_CHAT = /(tts|whisper|transcribe|embedding|image|dall-e|moderation|realtime|audio|search|computer-use|babbage|davinci|curie|ada|sora|codex-mini|instruct)/i
const OPENAI_CHAT = /^(gpt-|o[134]\b|o[134]-|chatgpt-)/i
export function clearDirectModels(p: 'openai' | 'anthropic'): number {
  const all = readJson<Record<string, string[]>>(DIRECT_FILE, {})
  const count = all[p]?.length ?? 0
  if (p in all) {
    delete all[p]
    writeJson(DIRECT_FILE, all)
  }
  const saved = readJson<Record<string, string[]>>(DIRECT_ENABLED_FILE, {})
  if (p in saved) {
    delete saved[p]
    writeJson(DIRECT_ENABLED_FILE, saved)
  }
  return count
}

export function hostOfBaseUrl(u?: string): string {
  if (!u) return 'openrouter (مخصص)'
  try {
    return new URL(u).host || u
  } catch {
    return u
  }
}

export function setDirectModels(p: string, ids: string[]): void {
  if (!DIRECT[p]) return
  const all = readJson<Record<string, string[]>>(DIRECT_FILE, {})
  all[p] = ids.filter((x) => {
    if (NOT_CHAT.test(x)) return false
    if (p === 'openai') return OPENAI_CHAT.test(x)
    if (p === 'anthropic') return /^claude-/i.test(x)
    return true
  })
  writeJson(DIRECT_FILE, all)
  noteProviderSynced(p)
}
function directView(p: string, model: string, enabled = true): CustomModel {
  const d = DIRECT[p]
  const tier: Tier = /(mini|nano|haiku|flash)/i.test(model) ? 'TIER_2_CHEAP' : 'TIER_3_EXPENSIVE'
  return { id: `d:${p}:${model}`, name: `${model} (${d.label})`, model, baseURL: d.baseURL, tier, enabled, last: true, keyRef: d.keyRef }
}
function enabledSetFor(p: string, ids: string[]): Set<string> {
  const saved = readJson<Record<string, string[]>>(DIRECT_ENABLED_FILE, {})
  if (Array.isArray(saved[p])) return new Set(saved[p])
  if (ids.length <= 4) return new Set(ids)
  return new Set(curateModels(ids.map((id) => ({ id }))).recommended.map((x) => x.id))
}
export function listDirectModelsForUi(p: 'openai' | 'anthropic'): { id: string; model: string; label: string; tier: Tier; enabled: boolean }[] {
  const all = readJson<Record<string, string[]>>(DIRECT_FILE, {})
  const ids = all[p] ?? []
  const on = enabledSetFor(p, ids)
  const d = DIRECT[p]
  return ids.map((model) => ({
    id: `d:${p}:${model}`,
    model,
    label: `${model} (${d.label})`,
    tier: /(mini|nano|haiku|flash)/i.test(model) ? 'TIER_2_CHEAP' : 'TIER_3_EXPENSIVE',
    enabled: on.has(model)
  }))
}
export function toggleDirectModel(p: 'openai' | 'anthropic', model: string): boolean {
  const all = readJson<Record<string, string[]>>(DIRECT_FILE, {})
  const ids = all[p] ?? []
  const on = enabledSetFor(p, ids)
  const nextState = !on.has(model)
  if (nextState) on.add(model)
  else on.delete(model)
  const saved = readJson<Record<string, string[]>>(DIRECT_ENABLED_FILE, {})
  saved[p] = [...on]
  writeJson(DIRECT_ENABLED_FILE, saved)
  return nextState
}
function directModels(): CustomModel[] {
  const all = readJson<Record<string, string[]>>(DIRECT_FILE, {})
  return Object.keys(DIRECT)
    .filter((p) => !!getApiKey(DIRECT[p].keyRef)?.trim())
    .flatMap((p) => {
      const ids = all[p] ?? []
      const on = enabledSetFor(p, ids)
      return ids.filter((m) => on.has(m)).map((m) => directView(p, m, true))
    })
}
const keyOf = (m: CustomModel): string => (m.keyRef ? getApiKey(m.keyRef) ?? '' : getSecret(`model:${m.id}`) ?? '')

const toView = (m: CustomModel): CustomModelView => ({ ...m, hasKey: m.auth === 'google' ? googleLoggedIn() : !!keyOf(m), autoPrice: knownPrice(m.model) })
// Chat routing (picker, tiers, reviewers) only ever sees chat models; the Models page sees everything.
export const listCustomModelViews = (): CustomModelView[] => [...listCustomModels().filter((m) => isChatKind(m.kind)), ...directModels()].map(toView)
export const listAllCustomModelViews = (): CustomModelView[] => listCustomModels().map(toView)

// What the last manual scan says about each model (read straight from its file: master-scan imports this module).
function scanOf(): (id: string) => ScanLite | undefined {
  const entries = readJson<{ entries?: Record<string, ScanLite> }>('master-scan.json', {}).entries ?? {}
  return (id) => entries[CUSTOM_PREFIX + id] ?? entries[id]
}

// Inside a tier the order is: light first for simple/medium requests, heavy first for complex ones (see custom-order.ts).
export function customModelsForTier(tier: Tier, last = false, prefer: Prefer = 'light'): string[] {
  const pool = [...listCustomModels(), ...(last ? directModels() : [])]
  const list = pool.filter((m) => m.enabled && isChatKind(m.kind) && m.tier === tier && !!m.last === last)
  return orderCustom(list, prefer, scanOf()).map((m) => CUSTOM_PREFIX + m.id)
}

function validBaseURL(u: string): boolean {
  if (!u) return true
  try {
    const p = new URL(u)
    return p.protocol === 'https:' || p.protocol === 'http:'
  } catch {
    return false
  }
}

export function addCustomModel(input: {
  name: string
  model: string
  baseURL?: string
  apiKey?: string
  tier?: string
  auth?: string
  kind?: string
  desc?: string
  limit?: string
}): CustomModelView {
  const name = String(input.name ?? '').trim()
  const model = String(input.model ?? '').trim()
  const baseURL = String(input.baseURL ?? '').trim().replace(/\/+$/, '')
  if (!name || !model) throw new Error('الاسم ومعرّف الموديل مطلوبين')
  if (!validBaseURL(baseURL)) throw new Error('Base URL مو صالح')
  const tier = TIERS.includes(input.tier as Tier) ? (input.tier as Tier) : 'TIER_2_CHEAP'
  const kind = normKind(input.kind)
  const m: CustomModel = { id: newId(), name, model, baseURL, tier, enabled: true }
  if (input.auth === 'google') m.auth = 'google'
  if (kind !== 'chat') m.kind = kind
  const desc = String(input.desc ?? '').trim().slice(0, 200)
  const limit = String(input.limit ?? '').trim().slice(0, 120)
  if (desc) m.desc = desc
  if (limit) m.limit = limit
  writeJson(FILE, [...listCustomModels(), m])
  if (input.apiKey) setSecret(`model:${m.id}`, String(input.apiKey))
  return { ...m, hasKey: !!input.apiKey, autoPrice: knownPrice(m.model) }
}

// Manual price per 1M tokens; null/empty clears it (then the built-in table / OpenRouter catalog is used).
export function setCustomModelPrice(id: string, priceIn: unknown, priceOut: unknown): boolean {
  const all = listCustomModels()
  const m = all.find((x) => x.id === id)
  if (!m) return false
  const num = (v: unknown): number | undefined => {
    const n = typeof v === 'string' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN
    return Number.isFinite(n) && n >= 0 ? n : undefined
  }
  const a = num(priceIn)
  const b = num(priceOut)
  if (a === undefined || b === undefined) {
    delete m.priceIn
    delete m.priceOut
  } else {
    m.priceIn = a
    m.priceOut = b
  }
  writeJson(FILE, all)
  return true
}

export function removeCustomModel(id: string): boolean {
  const all = listCustomModels()
  const next = all.filter((m) => m.id !== id)
  if (next.length === all.length) return false
  writeJson(FILE, next)
  setSecret(`model:${id}`, '')
  return true
}

export function toggleCustomModel(id: string): boolean | null {
  const all = listCustomModels()
  const m = all.find((x) => x.id === id)
  if (!m) return null
  m.enabled = !m.enabled
  writeJson(FILE, all)
  return m.enabled
}

/** Endpoint + key of a custom model, for the image/speech calls that the OpenAI SDK wrapper does not cover. */
export function customEndpoint(m: CustomModel): { base: string; key: string } {
  return { base: m.baseURL || hostOf('openrouter'), key: keyOf(m) || (m.baseURL ? '' : process.env.OPENROUTER_API_KEY || '') }
}

export function clientForCustomModel(m: CustomModel): { client: OpenAI; modelId: string } {
  if (m.auth === 'google') {
    // native generateContent through a translating fetch (the OpenAI-compatible endpoint rejects OAuth tokens)
    return { client: new OpenAI({ baseURL: m.baseURL, apiKey: 'google-oauth', fetch: googleNativeFetch }), modelId: m.model }
  }
  const key = keyOf(m) || (m.baseURL ? '' : process.env.OPENROUTER_API_KEY || '')
  return {
    client: new OpenAI({
      baseURL: m.baseURL || hostOf('openrouter'),
      // Some local/OpenAI-compatible servers need no key; the SDK still requires a non-empty string.
      apiKey: key || 'not-needed',
      fetch: responsesFallbackFetch
    }),
    modelId: m.model
  }
}

const isOllamaUrl = (u?: string): boolean => /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\]):11434(\/|$)/i.test(u ?? '')
const isLocalUrl = (u?: string): boolean => /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/i.test(u ?? '')

export async function testCustomModel(id: string): Promise<{ ok: boolean; message: string }> {
  const m = getCustomModel(id)
  if (!m) return { ok: false, message: 'الموديل مو موجود' }
  if (isOllamaUrl(m.baseURL)) {
    const up = await ensureOllama().catch(() => false)
    if (!up) return { ok: false, message: 'ما قدرت شغّل Ollama تلقائياً — تأكد إنو مثبّت' }
  }
  try {
    const { client, modelId } = clientForCustomModel(m)
    const r = await client.chat.completions.create(
      { model: modelId, messages: [{ role: 'user', content: 'ping' }], max_tokens: 16 },
      { timeout: isLocalUrl(m.baseURL) ? 45000 : 15000, maxRetries: 0 }
    )
    const msg = r.choices[0]?.message as { content?: string | null; reasoning?: string | null } | undefined
    const txt = (msg?.content ?? msg?.reasoning ?? '') || ''
    if (txt.length < 400 && /to prevent abuse|free resource|too many requests|rate.?limit|quota (exceeded|exhausted)|insufficient (balance|quota|credit)|usage limit/i.test(txt)) return { ok: false, message: 'رفض: ' + txt.slice(0, 100) }
    return { ok: true, message: 'اشتغل' + (txt.trim() ? ': ' + txt.trim().slice(0, 40) : ' ✓') }
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message.slice(0, 160) : String(e) }
  }
}

// ---- Local runtimes (Ollama / LM Studio): detect what is running and which models they serve.
export type LocalRuntime = { runtime: string; baseURL: string; models: string[] }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function probe(url: string, pick: (j: any) => string[]): Promise<string[] | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) })
    if (!res.ok) return null
    return pick(await res.json())
  } catch {
    return null
  }
}

export async function detectLocalModels(): Promise<LocalRuntime[]> {
  const [initialOllama, lmstudio, jan, llamacpp, vllm] = await Promise.all([
    probe('http://127.0.0.1:11434/api/tags', (j) => (j.models ?? []).map((m: { name: string }) => m.name)),
    probe('http://127.0.0.1:1234/v1/models', (j) => (j.data ?? []).map((m: { id: string }) => m.id)),
    probe('http://127.0.0.1:1337/v1/models', (j) => (j.data ?? []).map((m: { id: string }) => m.id)),
    probe('http://127.0.0.1:8080/v1/models', (j) => (j.data ?? []).map((m: { id: string }) => m.id)),
    probe('http://127.0.0.1:8000/v1/models', (j) => (j.data ?? []).map((m: { id: string }) => m.id))
  ])
  let ollama = initialOllama
  if (!ollama && (await ensureOllama().catch(() => false))) {
    ollama = await probe('http://127.0.0.1:11434/api/tags', (j) => (j.models ?? []).map((m: { name: string }) => m.name))
  }
  const out: LocalRuntime[] = []
  if (ollama) out.push({ runtime: 'Ollama', baseURL: 'http://127.0.0.1:11434/v1', models: ollama })
  if (lmstudio) out.push({ runtime: 'LM Studio', baseURL: 'http://127.0.0.1:1234/v1', models: lmstudio })
  if (jan) out.push({ runtime: 'Jan', baseURL: 'http://127.0.0.1:1337/v1', models: jan })
  if (llamacpp) out.push({ runtime: 'llama.cpp / LocalAI', baseURL: 'http://127.0.0.1:8080/v1', models: llamacpp })
  if (vllm) out.push({ runtime: 'vLLM Local', baseURL: 'http://127.0.0.1:8000/v1', models: vllm })
  noteProviderSynced('local')
  return out
}

/** Scans all running local runtimes and automatically imports any uninstalled local models into Nerve. */
export async function syncAllLocalModels(): Promise<{ runtimes: LocalRuntime[]; added: number; syncedAt: number }> {
  const runtimes = await detectLocalModels()
  const existing = listCustomModels()
  const addedList: CustomModel[] = []
  for (const rt of runtimes) {
    for (const model of rt.models) {
      const dup = existing.some((x) => x.model === model && x.baseURL === rt.baseURL) || addedList.some((x) => x.model === model && x.baseURL === rt.baseURL)
      if (dup) continue
      addedList.push({
        id: newId(),
        name: `${model} (${rt.runtime})`,
        model,
        baseURL: rt.baseURL,
        tier: 'TIER_1_FREE',
        enabled: true
      })
    }
  }
  if (addedList.length) writeJson(FILE, [...existing, ...addedList])
  const syncedAt = noteProviderSynced('local')
  return { runtimes, added: addedList.length, syncedAt }
}

export function setCustomModelPosition(id: string, last: boolean): boolean {
  const all = listCustomModels()
  const m = all.find((x) => x.id === id)
  if (!m) return false
  m.last = last
  writeJson(FILE, all)
  return true
}

export function setCustomModelKey(id: string, key: string): boolean {
  if (!getCustomModel(id)) return false
  setSecret(`model:${id}`, key)
  return true
}

// ---- Bulk import of a provider's free models, using a key already stored for one of its models.
export type RemoteModel = { id: string; recommended: boolean; added: boolean; free: boolean }
const NON_CHAT = /ocr|embed|rerank|safety|guard|moderation|whisper|tts|speech|image|flux|diffusion|video|sora|dall|transcri/i
const NOT_RECOMMENDED = /^coding-|^kimi-for-coding|code-preview/i

export async function fetchRemoteModels(
  sourceId: string,
  all = false
): Promise<{ ok: boolean; models?: RemoteModel[]; error?: string }> {
  const src = getCustomModel(sourceId)
  if (!src || !src.baseURL) return { ok: false, error: 'اختار موديل له Base URL' }
  const key = getSecret(`model:${src.id}`)
  try {
    const res = await fetch(src.baseURL + '/models', {
      headers: key ? { Authorization: 'Bearer ' + key } : {},
      signal: AbortSignal.timeout(20000)
    })
    if (!res.ok) return { ok: false, error: 'HTTP ' + res.status }
    const j = (await res.json()) as { data?: { id?: string; pricing?: Record<string, unknown> }[] }
    const have = listCustomModels()
    const out: RemoteModel[] = []
    for (const m of j.data ?? []) {
      const id = String(m.id ?? '')
      if (!id || NON_CHAT.test(id)) continue
      const p = m.pricing
      const zero = !!p && ['input', 'output', 'prompt', 'completion'].some((k) => k in p) &&
        ['input', 'output', 'prompt', 'completion'].every((k) => !(k in p) || Number(p[k]) === 0)
      const free = /[-:]free$/i.test(id) || zero
      if (!all && !free) continue
      out.push({
        id,
        free,
        recommended: !NOT_RECOMMENDED.test(id),
        added: have.some((x) => x.model === id && x.baseURL === src.baseURL)
      })
    }
    out.sort((a, b) => Number(b.recommended) - Number(a.recommended) || a.id.localeCompare(b.id))
    return { ok: true, models: out }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 160) : String(e) }
  }
}

export function importRemoteModels(sourceId: string, items: (string | { id: string; free: boolean })[]): number {
  const src = getCustomModel(sourceId)
  if (!src || !src.baseURL) return 0
  const key = getSecret(`model:${src.id}`)
  const all = listCustomModels()
  const added: CustomModel[] = []
  for (const it of items.slice(0, 80)) {
    const id = typeof it === 'string' ? it : it.id
    const free = typeof it === 'string' ? true : !!it.free
    if (all.some((x) => x.model === id && x.baseURL === src.baseURL) || added.some((x) => x.model === id)) continue
    added.push({ id: newId(), name: id, model: id, baseURL: src.baseURL, tier: free ? 'TIER_1_FREE' : 'TIER_2_CHEAP', enabled: true, last: true })
  }
  if (!added.length) return 0
  writeJson(FILE, [...all, ...added])
  if (key) for (const m of added) setSecret(`model:${m.id}`, key)
  return added.length
}

export function setCustomHostKey(host: string, key: string): number {
  const clean = key.trim()
  let updated = 0
  for (const m of listCustomModels()) {
    if (m.auth === 'google' || m.keyRef) continue
    if (hostOfBaseUrl(m.baseURL) !== host) continue
    setSecret(`model:${m.id}`, clean)
    updated++
  }
  return updated
}

export function removeCustomModelsByPredicate(pred: (m: CustomModel) => boolean): number {
  const all = listCustomModels()
  const keep: CustomModel[] = []
  let removed = 0
  for (const m of all) {
    if (pred(m)) {
      setSecret(`model:${m.id}`, '')
      removed++
    } else {
      keep.push(m)
    }
  }
  if (removed > 0) writeJson(FILE, keep)
  return removed
}

export function removeCustomModelsByHost(host: string): number {
  return removeCustomModelsByPredicate((m) => hostOfBaseUrl(m.baseURL) === host)
}
