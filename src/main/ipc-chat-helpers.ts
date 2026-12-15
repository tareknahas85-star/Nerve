import { getApiKey } from '../store/secure-store'
import { getCostPolicy } from '../core/cost-policy'
import { freeResumeInfo } from '../core/model-health'
import { listCatalog } from '../core/catalog'
import { apinexFreeIds, hasApinexKey } from '../core/apinex'
import { nvidiaFreeIds, hasNvidiaKey } from '../core/nvidia'
import { hfFreeCached } from './hf'
import { subscriptionEnginesEnabled } from '../core/feature-flags'
import { CLAUDE_CLI, CLAUDE_CLI_MODELS, claudeCliPath, cliModelName } from '../core/cli-models'
import { CODEX_CLI, CODEX_MODEL_PREFIX, GEMINI_CLI, codexCliPath, codexModelsList, geminiCliPath } from '../core/cli-agent'
import { CUSTOM_PREFIX, listCustomModelViews } from '../core/custom-models'
import type { RunMode } from '../core/progress'

export const KEY_NAMES = [
  'OPENROUTER_API_KEY',
  'APINEX_API_KEY',
  'NVIDIA_API_KEY',
  'GEMINI_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'HUGGINGFACE_API_KEY',
  'VIRUSTOTAL_API_KEY'
] as const

export type KeyName = (typeof KEY_NAMES)[number]

export function isKeyName(k: unknown): k is KeyName {
  return typeof k === 'string' && (KEY_NAMES as readonly string[]).includes(k)
}

// The core logic reads keys from process.env, so keys saved in the secure store are copied there.
export function hydrateEnvFromStore(): void {
  for (const k of KEY_NAMES) {
    const v = getApiKey(k)
    if (v) process.env[k] = v
  }
}

export type Hist = { role: 'user' | 'assistant'; content: string }[]
export type PickerItem = { value: string; label: string; tier: string; keyed?: boolean }

export function cleanHistory(h: unknown): Hist {
  if (!Array.isArray(h)) return []
  const out: Hist = []
  for (const m of h) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') continue
    const c = m.content.trim()
    if (!c || c.startsWith('Error:')) continue
    out.push({ role: m.role, content: c.length > 3000 ? c.slice(0, 3000) + '…' : c })
  }
  let tail = out.slice(-12)
  let total = 0
  const keep: Hist = []
  for (let i = tail.length - 1; i >= 0; i--) {
    total += tail[i].content.length
    if (total > 12000) break
    keep.unshift(tail[i])
  }
  tail = keep
  while (tail.length && tail[0].role !== 'user') tail.shift()
  return tail
}

// الموديل المحلي = سيرفر على جهازك (Ollama أو LM Studio). بنعرضو بفئة «محلي» بالقائمة بس، والتوجيه بيضل يستعمل الفئة الأصلية.
export const isLocalBase = (u?: string): boolean => /localhost|127\.0\.0\.1|:11434|:1234/i.test(u ?? '')

// Models the user may pick explicitly in a tab (enabled custom models + enabled catalog models).
export function pickerModels(): PickerItem[] {
  return [
    // keyed: هل الموديل عنده مفتاح محفوظ (الواجهة تستخدمها لخيارات المنفّذ والمراجع في وضع بناء المشروع)
    ...listCustomModelViews()
      .filter((m) => m.enabled)
      .map((m) => ({ value: CUSTOM_PREFIX + m.id, label: m.name, tier: isLocalBase(m.baseURL) ? 'LOCAL' : m.tier, keyed: m.hasKey })),
    ...listCatalog()
      .models.filter((m) => m.pricePerM === 0)
      .map((m) => ({ value: m.id, label: (m.name || m.id) + ' (OpenRouter)', tier: m.tier })),
    // 5.18.0: موديلات apinex المجانية بقائمة المحادثة (مجرد ما يكون مفتاحو موجود).
    ...(hasApinexKey() ? apinexFreeIds().map((id) => ({ value: id, label: id.replace(/^apinex:/, '') + ' (apinex)', tier: 'TIER_1_FREE' })) : []),
    ...(hasNvidiaKey() ? nvidiaFreeIds().map((id) => ({ value: id, label: id.replace(/^nvidia:/, '') + ' (NVIDIA)', tier: 'TIER_1_FREE' })) : []),
    // 5.18.0: موديلات Hugging Face المجانية يلي بتدعم الأدوات (بعد سحب القائمة من الإعدادات).
    ...hfFreeCached().filter((m) => m.tools).map((m) => ({ value: 'hf:' + m.id, label: m.id + ' (HF)', tier: 'TIER_1_FREE' })),
    // Subscription accounts through their official CLI (enabled by default in prefs).
    ...(subscriptionEnginesEnabled() && geminiCliPath() ? [{ value: GEMINI_CLI, label: 'Google Gemini (حسابك — اشتراك)', tier: 'SUBSCRIPTION' }] : []),
    ...(subscriptionEnginesEnabled() && codexCliPath() ? [{ value: CODEX_CLI, label: 'ChatGPT (حسابك — الافتراضي)', tier: 'SUBSCRIPTION' }] : []),
    ...(subscriptionEnginesEnabled() && codexCliPath()
      ? codexModelsList().map((slug) => ({ value: CODEX_MODEL_PREFIX + slug, label: 'ChatGPT: ' + slug + ' (حسابك)', tier: 'SUBSCRIPTION' }))
      : []),
    ...(subscriptionEnginesEnabled() && claudeCliPath()
      ? [CLAUDE_CLI, ...CLAUDE_CLI_MODELS.map((x) => x.id)].map((id) => ({ value: id, label: cliModelName(id), tier: 'SUBSCRIPTION' }))
      : [])
  ]
}

export function parseMode(raw: unknown): RunMode {
  const r = raw as { kind?: unknown; id?: unknown } | null
  if (r && r.kind === 'auto') return { kind: 'auto' }
  const current = pickerModels()
  if (r && r.kind === 'council') {
    const q = raw as { author?: unknown; critic?: unknown }
    const ok = (v: unknown): string | undefined => (typeof v === 'string' && current.some((m) => m.value === v) ? v : undefined)
    return { kind: 'council', author: ok(q.author), critic: ok(q.critic) }
  }
  if (r && r.kind === 'model' && typeof r.id === 'string' && current.some((m) => m.value === r.id)) {
    return { kind: 'model', id: r.id }
  }
  return { kind: 'free' } // anything unknown falls back to the safe free-only mode
}

// 5.21.46: a "free only" project never stops at the paid question: the UI waits for the free models to come back and continues by itself.
export function waitInfo(none: boolean, projectPath?: string): { freeOnly?: boolean; waitSec?: number; waitKind?: string } {
  if (!none || getCostPolicy(projectPath) !== 'free-only') return {}
  const w = freeResumeInfo()
  return { freeOnly: true, waitSec: w.sec, waitKind: w.kind }
}

// At most N requests run at the same time; the rest wait their turn (protects free quotas).
export function createConcurrencyGate(maxParallel = 2): { acquire: () => Promise<void>; release: () => void; isFull: () => boolean } {
  let running = 0
  const waiters: (() => void)[] = []
  return {
    isFull: (): boolean => running >= maxParallel,
    acquire: async (): Promise<void> => {
      if (running < maxParallel) {
        running++
        return
      }
      await new Promise<void>((res) => waiters.push(res))
    },
    release: (): void => {
      const next = waiters.shift()
      if (next) next()
      else running--
    }
  }
}
