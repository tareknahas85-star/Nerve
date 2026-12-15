import type { AttachmentInfo, ChatMode } from '../../preload/index.d'

export const fmtSize = (n: number): string =>
  n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB'

export const currentTimeMs = (): number => Date.now()

export const attBlock = (a: AttachmentInfo): string =>
  '--- ' +
  a.name +
  ' [' +
  a.kind +
  ', ' +
  fmtSize(a.size) +
  ']\npath: ' +
  a.path +
  '\n' +
  (a.text ?? '') +
  (a.note ? '\n[ملاحظة] ' + a.note : a.kind === 'image' && a.pending ? '\n[ملاحظة] الصورة مرفقة على المسار أعلاه.' : '')

export type PersonaId = 'everyday' | 'designer' | 'architect' | 'developer'

export const PERSONAS: {
  id: PersonaId
  label: string
  desc: string
  templates: { label: string; text: string }[]
}[] = [
  {
    id: 'everyday',
    label: '🌟 يومي عام',
    desc: 'دردشة ذكية، تلخيص ملفات، إيميلات، وجداول',
    templates: [
      { label: '📎 لخّص ملف مرفق', text: 'لخّصلي الملف المرفق بنقاط واضحة وطلّعلي القرارات والمهام:\n\n' },
      { label: '✉️ اكتب أو راجع إيميل', text: 'صيغلي هالإيميل بأسلوب واضح ومحترم واقترح تحسينات:\n\n' },
      { label: '📊 تقرير Excel منظم', text: 'اعملي ملف Excel فيه جدول منسّق وملخص للبيانات التالية:\n\n' },
      { label: '📄 مستند Word جاهز', text: 'اكتبلي مستند Word مرتب ومنسّق عن:\n\n' },
      { label: '🌐 ترجم وبسّط نص', text: 'ترجملي هالنص واشرحلي أفكارو الأساسية ببساطة:\n\n' }
    ]
  },
  {
    id: 'designer',
    label: '🎨 مصمم وإبداعي',
    desc: 'هويات بصرية، ألوان، وصف صور، ومحتوى إعلاني',
    templates: [
      { label: '🎯 هوية بصرية ولوحة ألوان', text: 'اقترحلي هوية بصرية كاملة (الألوان بالـ Hex، الخطوط، والروح العامة) لعلامة تجارية في مجال:\n\n' },
      { label: '🖼️ صِغ وصف صورة احترافي', text: 'حوّللي هالفكرة لوصف تفصيلي دقيق لتوليد صورة (الإضاءة، الكاميرا، الخامات):\n\n' },
      { label: '📱 نقد واجهة مرفقة', text: 'حلّل التصميم المرفق واقترح تحسينات بصرية وتجربة مستخدم واضحة:\n\n' },
      { label: '📣 أفكار حملة وسيناريو', text: 'اكتبلي أفكار وسيناريو ريلز/إعلان قصير جذاب عن:\n\n' }
    ]
  },
  {
    id: 'architect',
    label: '🏛️ معماري وديكور',
    desc: 'تحليل مخططات، توزيع فراغات، مواد، وجداول كميات',
    templates: [
      { label: '📐 تحليل مخطط مرفق', text: 'حلّلي المخطط المعماري المرفق: التوجيه، الحركة، توزيع الفراغات، وأي ملاحظات لتحسين الاستغلال:\n\n' },
      { label: '🛋️ مودبورد خامات وإضاءة', text: 'اقترحلي لوحة مواد وتشطيبات وإضاءة متكاملة لتصميم داخلي بأسلوب:\n\n' },
      { label: '📊 جدول كميات Excel (BOQ)', text: 'جهزلي ملف Excel كجدول كميات ومواصفات مبدئي للأعمال التالية:\n\n' },
      { label: '📑 عرض سعر ومقترح عميل', text: 'اكتبلي مقترح تصميم معماري وعرض سعر رسمي بملف Word لمشروع:\n\n' }
    ]
  },
  {
    id: 'developer',
    label: '💻 مبرمج وتقني',
    desc: 'برمجة، بناء مشاريع، طرفية، وأدوات المحترفين',
    templates: [
      { label: '🛠️ ابني ميزة أو مشروع', text: 'ابنيلي داخل مجلد المشروع التالي (مع اختبارات حقيقية):\n\n' },
      { label: '🐞 تشخيص وإصلاح خطأ', text: 'افحص هالخطأ بملفات المشروع واشرح سببو وصلّحو:\n\n' },
      { label: '⚙️ سكربت أتمتة PowerShell', text: 'اكتبلي سكربت PowerShell نظيف وآمن ينفّذ التالي:\n\n' },
      { label: '🔍 مراجعة كود وهندسة', text: 'راجع الكود المرفق أو ملفات المشروع من ناحية الأداء والأمان والبنية:\n\n' }
    ]
  }
]

export function pickerForMode<T extends { tier: string }>(mode: ChatMode, picker: T[]): T[] {
  if (mode.kind === 'council' && !mode.author && !mode.critic) {
    return picker.filter((p) => p.tier !== 'TIER_1_FREE' && p.tier !== 'LOCAL' && p.tier !== 'SUBSCRIPTION')
  }
  return picker
}

export type Stats = {
  masterMs: number
  execMs: number
  totalMs: number
  master: string
  masterModel: string
  masterError?: string
  spendKind?: 'free' | 'personal' | 'key'
  complexity: string
  type: string
  promptTokens: number
  completionTokens: number
  tps: number
  est: boolean
  memory: number
  tools: string[]
  why?: string
  failures: { model: string; reason: string }[]
  plan?: string[]
}

// meta looks like: "Model: X | Memory: n | Tools: t | Skill: Y | <saved text> | Tried: a -> b | Stats: {json}"
export function parseMeta(meta: string): {
  model: string
  skill: string
  saved: string
  tried: string[]
  council: string
  tools: string[]
  stats: Stats | null
} {
  const si = meta.indexOf(' | Stats: ')
  let stats: Stats | null = null
  if (si >= 0) {
    try {
      stats = JSON.parse(meta.slice(si + 10)) as Stats
    } catch {
      stats = null
    }
  }
  const out = { model: '', skill: '', saved: '', tried: [] as string[], council: '', tools: [] as string[], stats }
  for (const p of (si >= 0 ? meta.slice(0, si) : meta).split(' | ')) {
    const idx = p.indexOf(': ')
    const k = idx > 0 ? p.slice(0, idx) : ''
    const v = idx > 0 ? p.slice(idx + 2) : p
    if (k === 'Model') out.model = v
    else if (k === 'Skill') out.skill = v
    else if (k === 'Council') out.council = v
    else if (k === 'Tried') out.tried = v.split(' -> ').filter(Boolean)
    else if (k === 'Tools') out.tools = v === '-' ? [] : [...new Set(v.split(',').map((x) => x.trim()).filter(Boolean))]
    else if (k === 'Memory') continue
    else out.saved = p
  }
  return out
}

export type AgentCard = { key: string; engine: string; role: string; last: string; at: number; started: number; n: number }
export const AGENT_TAG = /^\u27e6([^|\u27e7]*)\|([^\u27e7]*)\u27e7\s*([\s\S]*)$/
export const engineName = (e: string): string =>
  e.startsWith('cli:claude')
    ? 'Claude' + (/opus/i.test(e) ? ' Opus' : /sonnet/i.test(e) ? ' Sonnet' : '')
    : e === 'cli:gemini'
      ? 'Gemini'
      : e === 'cli:codex'
        ? 'Codex / GPT'
        : e
