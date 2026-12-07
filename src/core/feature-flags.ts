import { getPrefs } from './prefs'

// أعلام الميزات.
// محركات الاشتراك (Claude Code / Gemini Antigravity / Codex CLI) مفعّلة افتراضياً،
// ويمكن إيقافها أو تشغيلها من الإعدادات ← الحسابات الأساسية أو عبر متغير بيئة للمطوّر.
export const subscriptionEnginesEnabled = (): boolean =>
  process.env.TRL_DEV_SUBSCRIPTION_ENGINES === '1' || getPrefs().subscriptionEngines !== false
