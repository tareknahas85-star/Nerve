// 5.21.41: cost guard. Order: free (apinex, OpenRouter, local) -> personal account (Google sign-in) -> paid API keys.
// A paid key is never used on its own: Alto asks the user first (or stops, when the policy is "free only").
import { readJson, writeJson } from './json-store'
import { isApinexModel } from './apinex'
import { isNvidiaModel } from './nvidia'
import { CUSTOM_PREFIX, getCustomModel } from './custom-models'

export type CostClass = 'free' | 'personal' | 'key'
export type CostPolicy = 'free-only' | 'ask'
type Store = { default?: CostPolicy; projects?: Record<string, CostPolicy> }
const FILE = 'cost-policy.json'
const RANK: Record<CostClass, number> = { free: 0, personal: 1, key: 2 }
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])([:/]|$)/i

export const COST_LABEL: Record<CostClass, string> = { free: 'مجاني', personal: 'حساب شخصي', key: 'مفتاح' }

// engine = CLI / agent engines that run on the user's own subscription login (no API key spend).
export function costClassOf(model: string, engine?: (m: string) => boolean): CostClass {
  if (isApinexModel(model) || isNvidiaModel(model) || /:free$/i.test(model) || /^free\//i.test(model) || /^ollama:/i.test(model)) return 'free'
  if (model.startsWith(CUSTOM_PREFIX)) {
    const m = getCustomModel(model.slice(CUSTOM_PREFIX.length))
    if (!m) return 'key'
    if (m.auth === 'google') return 'personal'
    if (m.tier === 'TIER_1_FREE') return 'free'
    if (LOCAL.test(m.baseURL || '')) return 'free'
    return 'key'
  }
  if (engine?.(model)) return 'personal'
  return 'key'
}

// Stable: free first, then personal account, then keys; the relative order inside each group stays as it was.
export function orderByCost(list: string[], engine?: (m: string) => boolean): string[] {
  return list
    .map((m, i) => ({ m, i, r: RANK[costClassOf(m, engine)] }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.m)
}

export function getCostPolicy(projectPath?: string): CostPolicy {
  const s = readJson<Store>(FILE, {})
  const p = projectPath ? s.projects?.[projectPath.toLowerCase()] : undefined
  return p ?? s.default ?? 'ask'
}

export function setCostPolicy(policy: CostPolicy, projectPath?: string): CostPolicy {
  const s = readJson<Store>(FILE, {})
  if (projectPath) s.projects = { ...(s.projects ?? {}), [projectPath.toLowerCase()]: policy }
  else s.default = policy
  writeJson(FILE, s)
  return policy
}

// One gate per run. Returns true when the model may be used.
// Free and personal models always pass. A key model passes when the user picked it by hand (exempt) or said yes for this run.
export function makeCostGate(o: {
  exempt: Set<string>
  engine?: (m: string) => boolean
  policy: CostPolicy
  ask: (model: string) => Promise<boolean>
}): (model: string) => Promise<{ ok: boolean; reason?: string }> {
  let allowed = false
  let denied = false
  return async (model) => {
    if (o.exempt.has(model) || costClassOf(model, o.engine) !== 'key') return { ok: true }
    if (allowed) return { ok: true }
    if (o.policy === 'free-only') return { ok: false, reason: 'سياسة المشروع: مجاني فقط' }
    if (denied) return { ok: false, reason: 'مفتاح مدفوع: رفضت تكمل بالمفاتيح' }
    if (await o.ask(model)) {
      allowed = true
      return { ok: true }
    }
    denied = true
    return { ok: false, reason: 'مفتاح مدفوع: رفضت تكمل بالمفاتيح' }
  }
}