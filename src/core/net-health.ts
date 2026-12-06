import { hostOf } from './hosts'

// Net-Watch integration: tells «النت مقطوع» apart from «المزوّد واقع» before the user blames the keys or the models.
// The probes send NO key and spend NO quota: any HTTP answer (even 401/404) means the host is reachable.
// Probing only happens on demand (a failed request or the health page), never in the background.

export type NetProbe = { id: string; name: string; url: string; anchor?: boolean }
export type NetResult = {
  id: string
  name: string
  ok: boolean
  ms: number
  status?: number
  error?: string
  anchor?: boolean
}
export type NetVerdict = 'ok' | 'slow' | 'provider-down' | 'internet-down'
export type NetDiagnosis = {
  verdict: NetVerdict
  down: string[]
  message: string
  results: NetResult[]
  at: number
}
type FetchLike = (
  url: string,
  init: { method: string; signal: AbortSignal }
) => Promise<{ status: number }>

export const SLOW_MS = 3000
export const PROBE_TIMEOUT_MS = 10000
const CACHE_MS = 30000

// The hosts come from hosts.ts so a custom proxy/mirror the user configured is the one probed.
export function netTargets(): NetProbe[] {
  return [
    { id: 'anchor', name: 'Internet', url: 'https://www.gstatic.com/generate_204', anchor: true },
    { id: 'openrouter', name: 'OpenRouter', url: hostOf('openrouter') },
    { id: 'huggingface', name: 'Hugging Face', url: hostOf('huggingface') },
    { id: 'gemini', name: 'Gemini', url: hostOf('gemini') },
    { id: 'anthropic', name: 'Anthropic', url: 'https://api.anthropic.com' },
    { id: 'apinex', name: 'APINEX', url: 'https://api.apinex.bond/v1' }
  ]
}

export async function probeOne(
  t: NetProbe,
  f: FetchLike = fetch as unknown as FetchLike,
  timeoutMs = PROBE_TIMEOUT_MS
): Promise<NetResult> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  const t0 = Date.now()
  try {
    const r = await f(t.url, { method: 'GET', signal: ctl.signal })
    return {
      id: t.id,
      name: t.name,
      ok: true,
      ms: Date.now() - t0,
      status: r.status,
      anchor: t.anchor
    }
  } catch (e) {
    const err = e as { name?: string; message?: string }
    return {
      id: t.id,
      name: t.name,
      ok: false,
      ms: Date.now() - t0,
      error: err?.name === 'AbortError' ? 'timeout' : String(err?.message ?? e).slice(0, 120),
      anchor: t.anchor
    }
  } finally {
    clearTimeout(timer)
  }
}

// Pure decision logic (no network): tested directly.
// 5.21.45: on a slow link a timeout is NOT proof that a provider is down. When any probe that did answer was slow, timeouts count as «slow»; only a refused/DNS error, or a timeout on a fast link, counts as «down».
export function diagnoseNet(results: NetResult[], at = Date.now()): NetDiagnosis {
  const providers = results.filter((r) => !r.anchor)
  if (!results.some((r) => r.ok)) {
    return {
      verdict: 'internet-down',
      down: providers.map((r) => r.name),
      message:
        '🌐 النت مقطوع عندك (ولا مزوّد بيرد). تأكد من الاتصال وجرّب مرة ثانية، مو مشكلة بالمفاتيح.',
      results,
      at
    }
  }
  const failed = providers.filter((r) => !r.ok)
  const slowLink = results.some((r) => r.ok && r.ms > SLOW_MS)
  const hardDown = failed.filter((r) => r.error !== 'timeout' || !slowLink).map((r) => r.name)
  const softTimeout = failed.filter((r) => r.error === 'timeout' && slowLink).map((r) => r.name)
  const slow = [
    ...softTimeout,
    ...providers.filter((r) => r.ok && r.ms > SLOW_MS).map((r) => r.name)
  ]
  if (hardDown.length) {
    return {
      verdict: 'provider-down',
      down: hardDown,
      message:
        '⚠️ النت شغّال بس هالمزوّد/مزوّدين ما عم يردّوا: ' +
        hardDown.join('، ') +
        '. المشكلة عندهم، الموديلات التانية بتكمّل.',
      results,
      at
    }
  }
  if (slow.length) {
    return {
      verdict: 'slow',
      down: [],
      message: '🐢 الاتصال بطيء أو متقطّع مع: ' + slow.join('، '),
      results,
      at
    }
  }
  return { verdict: 'ok', down: [], message: '✅ النت والمزوّدين شغّالين', results, at }
}

let cache: NetDiagnosis | null = null
export async function checkProviders(
  opts: { force?: boolean; fetchImpl?: FetchLike; timeoutMs?: number } = {}
): Promise<NetDiagnosis> {
  if (!opts.force && cache && Date.now() - cache.at < CACHE_MS) return cache
  const results = await Promise.all(
    netTargets().map((t) => probeOne(t, opts.fetchImpl, opts.timeoutMs))
  )
  cache = diagnoseNet(results)
  return cache
}

// Used by the router when every model failed: only network-looking failures are worth a diagnosis.
export const looksLikeNetworkFailure = (reason: string): boolean =>
  /ENOTFOUND|ETIMEDOUT|ECONNRESET|EAI_AGAIN|fetch failed|Connection error|network|timeout|socket hang up/i.test(
    reason
  )

// A short note for the failure message, or '' when the network is fine (so it never adds noise).
export async function netNote(failures: { reason: string }[]): Promise<string> {
  if (!failures.length || !failures.some((f) => looksLikeNetworkFailure(f.reason))) return ''
  try {
    const d = await checkProviders({ timeoutMs: 4000 })
    return d.verdict === 'ok' ? '' : '\n\n' + d.message
  } catch {
    return ''
  }
}
