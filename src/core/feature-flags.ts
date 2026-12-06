import { getPrefs } from './prefs'

// أعلام الميزات.
// محركات الاشتراك (Claude Code / Gemini CLI / Codex CLI) مغلقة افتراضياً احتراماً لشروط المزوّدين،
// ويمكن تفعيلها يدوياً من الإعدادات ← الحسابات الأساسية أو عبر متغير بيئة للمطوّر.
export const subscriptionEnginesEnabled = (): boolean =>
  process.env.TRL_DEV_SUBSCRIPTION_ENGINES === '1' || getPrefs().subscriptionEngines === true
