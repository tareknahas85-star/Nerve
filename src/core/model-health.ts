import { readJson, writeJson } from './json-store'
import { isRateLimitError, parseRetryAfterMs, cooldownMs } from './rate-limit'

// Remembers models that cannot work right now so the router does not waste a request on them every time:
// - OpenRouter free daily limit reached (429 "free-models-per-day"): every :free model is skipped until the next UTC midnight.
// - Models that refuse API use (403 "only available on agentic harnesses" / not found): skipped for 24h.
// - F07/F08: models hit by a rate limit / overload are cooled down (Retry-After if sent, otherwise 30s doubling, max 30 min).
type Limited = { until: number; streak: number }
type Health = { freeUntil: number; blocked: Record<string, number>; limited: Record<string, Limited> }
const FILE = 'model-health.json'
const load = (): Health => {
  const raw = readJson<Partial<Health>>(FILE, {})
  return { freeUntil: 0, blocked: {}, ...raw, limited: raw.limited ?? {} }
}
const nextUtcMidnight = (): number => {
  const d = new Date()
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)
}

export function noteModelFailure(model: string, message: string): void {
  const h = load()
  let changed = false
  if (/free-models-per-day/i.test(message)) {
    h.freeUntil = nextUtcMidnight()
    changed = true
  } else if (/\b402\b|Make a single top-up|Daily check-in required/i.test(message)) {
    // 402 = الموديل يحتاج شحن أو check-in (apinex المجاني): ما بنعيد تجربته كل طلب، ينحجب 24 ساعة.
    // 5.21.55: the check-in / top-up is per ACCOUNT, not per model: block the whole provider (and only it, so one fix frees all) instead of failing on 30 models one by one (the log showed 100+ identical 402s).
    if (model.startsWith('apinex:')) h.blocked['provider:apinex'] = Date.now() + (/check-in/i.test(message) ? 4 : 24) * 3600 * 1000
    else h.blocked[model] = Date.now() + 24 * 3600 * 1000
    changed = true
  } else if (/credit balance is too low|insufficient[_ ]?quota|You need a subscription/i.test(message)) {
    // The provider says the account has no credit or plan: retrying on every request only adds delay.
    h.blocked[model] = Date.now() + 24 * 3600 * 1000
    changed = true
  } else if (/\b401\b|Invalid API Key|invalid x-api-key|Incorrect API key|Unauthorized/i.test(message)) {
    // A rejected key: skip for 30 minutes (the test buttons clear this block at once after the key is fixed).
    h.blocked[model] = Date.now() + 30 * 60 * 1000
    changed = true
  } else if (/only available on agentic harness|No endpoints found|model not found|is not a valid model/i.test(message)) {
    h.blocked[model] = Date.now() + 24 * 3600 * 1000
    changed = true
  } else if (/no longer available to new users|is not found for API version|not supported for generateContent|Multiturn chat is not enabled|model_not_found|The model .{0,80} does not exist/i.test(message)) {
    // 5.21.34: the model is gone or cannot hold a conversation: skip it instead of failing on it in every request.
    // 5.21.58: 7 days, not 24h: a retired model does not come back, and the daily retry showed a reviewer 404 warning in the chat every morning.
    h.blocked[model] = Date.now() + 7 * 24 * 3600 * 1000
    changed = true
  }
  if (changed) writeJson(FILE, h)
}

// Reads a header from the SDK error (a Headers object or a plain record, depending on the SDK version).
function headerOf(h: unknown, name: string): string | null {
  if (!h) return null
  const get = (h as { get?: (k: string) => string | null }).get
  if (typeof get === 'function') return get.call(h, name) ?? null
  const rec = h as Record<string, unknown>
  const v = rec[name] ?? rec[name.toLowerCase()]
  return v == null ? null : String(v)
}

// F07/F08: call on every failed attempt. Only real rate limits / overloads start a cooldown.
export function noteRateLimit(model: string, error: unknown): void {
  const e = error as { status?: number; headers?: unknown }
  const msg = error instanceof Error ? error.message : String(error)
  if (!isRateLimitError(e?.status, msg)) return
  const h = load()
  const now = Date.now()
  const prev = h.limited[model]
  // A streak continues while the previous cooldown ended less than an hour ago; otherwise it starts again.
  const streak = (prev && prev.until > now - 3600000 ? prev.streak : 0) + 1
  const retryAfter = parseRetryAfterMs(headerOf(e?.headers, 'retry-after'), now)
  h.limited[model] = { until: now + cooldownMs(streak, retryAfter), streak }
  writeJson(FILE, h)
}

// F07: a successful answer clears the cooldown and the streak for that model.
export function noteModelOk(model: string): void {
  const h = load()
  if (h.limited[model]) {
    delete h.limited[model]
    writeJson(FILE, h)
  }
}

// Seconds left on a model's rate-limit cooldown (0 when it is not cooling down).
export function rateLimitWaitSec(model: string): number {
  const lim = load().limited[model]
  return lim && lim.until > Date.now() ? Math.ceil((lim.until - Date.now()) / 1000) : 0
}

// 5.21.46: when the free chain is exhausted, how long until a free model is worth trying again (a cooldown ends soon; the OpenRouter daily cap ends at UTC midnight).
export function freeResumeInfo(): { sec: number; kind: 'short' | 'daily' } {
  const h = load()
  const now = Date.now()
  const cool = Object.values(h.limited).map((l) => l.until - now).filter((x) => x > 0)
  if (cool.length) return { sec: Math.max(5, Math.ceil(Math.min(...cool) / 1000)), kind: 'short' }
  if (h.freeUntil > now) return { sec: Math.ceil((h.freeUntil - now) / 1000), kind: 'daily' }
  return { sec: 30, kind: 'short' }
}

// The user pressed a test button: forget any block on this model so it is tried for real.
export function clearModelBlock(model: string): void {
  const h = load()
  if (h.blocked[model] === undefined && h.limited[model] === undefined && !(model.startsWith('apinex:') && h.blocked['provider:apinex'])) return
  delete h.blocked[model]
  if (model.startsWith('apinex:')) delete h.blocked['provider:apinex']
  delete h.limited[model]
  writeJson(FILE, h)
}

// Why a model is being skipped, in words the user can read.
export function blockNote(model: string): string {
  const why = modelBlockReason(model)
  if (why === 'rate-limited') return 'محدود مؤقتاً (429)، رح يتجرّب لاحقاً'
  if (why === 'free-daily-limit') return 'خلص حد المجاني اليومي'
  if (why === 'blocked') return 'محجوب مؤقتاً بسبب فشل سابق (اشتراك أو رصيد أو مفتاح، أو الموديل انسحب/ما بيدعم المحادثة). اضغط «جرّب الماستر المختار» بعد ما تصلحو'
  return ''
}

export function modelBlockReason(model: string): string | null {
  const h = load()
  const now = Date.now()
  const isOpenRouterFree = model.endsWith(':free') || model === 'openrouter/free'
  if (isOpenRouterFree && h.freeUntil > now) return 'free-daily-limit'
  if (model.startsWith('apinex:') && (h.blocked['provider:apinex'] ?? 0) > now) return 'blocked'
  if ((h.blocked[model] ?? 0) > now) return 'blocked'
  if ((h.limited[model]?.until ?? 0) > now) return 'rate-limited'
  return null
}

// Counts today's OpenRouter free-model requests (UTC day) so the UI can show how close the daily cap is.
const COUNT_FILE = 'free-usage.json'
export const FREE_DAILY_LIMIT = 50 // 1000 once the OpenRouter account has $10 credit
const utcDay = (): string => new Date().toISOString().slice(0, 10)
export function bumpFreeCount(): void {
  const u = readJson<{ day?: string; count?: number }>(COUNT_FILE, {})
  const day = utcDay()
  writeJson(COUNT_FILE, { day, count: (u.day === day ? (u.count ?? 0) : 0) + 1 })
}
export function freeUsage(): { count: number; limit: number; limited: boolean } {
  const u = readJson<{ day?: string; count?: number }>(COUNT_FILE, {})
  return { count: u.day === utcDay() ? (u.count ?? 0) : 0, limit: FREE_DAILY_LIMIT, limited: load().freeUntil > Date.now() }
}

export function healthSummary(now = Date.now()): {
  freeLimitedUntil: number
  blocked: { id: string; until: number }[]
  limited: { id: string; until: number; streak: number }[]
} {
  const h = load()
  return {
    freeLimitedUntil: h.freeUntil > now ? h.freeUntil : 0,
    blocked: Object.entries(h.blocked)
      .filter(([, until]) => until > now)
      .map(([id, until]) => ({ id, until }))
      .sort((a, b) => a.until - b.until),
    limited: Object.entries(h.limited)
      .filter(([, v]) => (v?.until ?? 0) > now)
      .map(([id, v]) => ({ id, until: v.until, streak: v.streak }))
      .sort((a, b) => a.until - b.until)
  }
}

export function clearAllBlocks(): void {
  writeJson(FILE, { freeUntil: 0, blocked: {}, limited: {} })
}
