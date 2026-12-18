import { useEffect, useRef, useState } from 'react'
import { Check, ChevronUp, Search } from 'lucide-react'
import type { ChatMode } from '../preload/index.d'
import { nameColor } from './brandColor'
import { modelCaps } from '../core/model-caps'
import { useLang } from './language-context'

type Entry = { value: string; label: string; tier: string }

const TIERS_BASE: { id: string; titleAr: string; titleEn: string; badgeAr: string; badgeEn: string; cls: string }[] = [
  { id: 'LOCAL', titleAr: 'محلي', titleEn: 'Local', badgeAr: 'محلي', badgeEn: 'Local', cls: 'bg-success/15 text-success' },
  { id: 'TIER_1_FREE', titleAr: 'مجاني', titleEn: 'Free', badgeAr: 'مجاني', badgeEn: 'Free', cls: 'bg-success/15 text-success' },
  { id: 'SUBSCRIPTION', titleAr: 'اشتراكك', titleEn: 'Your Plan', badgeAr: 'اشتراك', badgeEn: 'Plan', cls: 'bg-primary/15 text-primary' },
  { id: 'PAID', titleAr: 'مدفوع', titleEn: 'Paid', badgeAr: 'مدفوع', badgeEn: 'Paid', cls: 'bg-warning/20 text-warning' }
]
const TOOL_CHIP_META = {
  yes: { ar: '🛠 أدوات', en: '🛠 Tools', cls: 'bg-success/15 text-success' },
  weak: { ar: '🛠 جزئي', en: '🛠 Partial', cls: 'bg-warning/20 text-warning' },
  no: { ar: '💬 نص فقط', en: '💬 Text only', cls: 'bg-surface2 text-muted' },
  maybe: { ar: '🛠 ؟', en: '🛠 ?', cls: 'bg-surface2 text-muted' }
} as const
const tierOf = (t: string): string => (t === 'TIER_1_FREE' || t === 'SUBSCRIPTION' || t === 'LOCAL' ? t : 'PAID')

const SMART_MODES_BASE: { id: 'free' | 'auto' | 'council'; labelAr: string; labelEn: string; hintAr: string; hintEn: string }[] = [
  {
    id: 'free',
    labelAr: '⚡ تلقائي (Orchestrator)',
    labelEn: '⚡ Auto (Orchestrator)',
    hintAr: 'المنسّق الذكي يختار الأنسب (مجاني واشتراكاتك أولاً)',
    hintEn: 'Smart orchestrator picks best fit (free & subscriptions first)'
  },
  {
    id: 'auto',
    labelAr: '🛠️ تلقائي — الأقوى أولاً',
    labelEn: '🛠️ Auto — Strongest First',
    hintAr: 'للمشاريع والبناء الثقيل مع مراجعة مستقلة',
    hintEn: 'For heavy builds and projects with independent review'
  },
  {
    id: 'council',
    labelAr: '🏛️ المجلس (كاتب + ناقد)',
    labelEn: '🏛️ Council (Author + Critic)',
    hintAr: 'موديلان يناقشان ويدقّقان لقرار مهم',
    hintEn: 'Two models debate and verify important decisions'
  }
]
const MODE_NAME_BASE: Record<string, { ar: string; en: string }> = {
  free: { ar: '⚡ تلقائي (Orchestrator)', en: '⚡ Auto (Orchestrator)' },
  auto: { ar: '🛠️ تلقائي — الأقوى أولاً', en: '🛠️ Auto — Strongest First' },
  council: { ar: '🏛️ المجلس (كاتب + ناقد)', en: '🏛️ Council (Author + Critic)' },
  'council-manual': { ar: '🏛️ المجلس (مخصّص)', en: '🏛️ Council (Custom)' }
}
const CAP_KIND_EN: Record<string, string> = {
  'برمجة': 'Coding',
  'صور': 'Vision',
  'تفكير عميق': 'Reasoning',
  'سريع': 'Fast',
  'عام': 'General',
  'محادثة بسيطة': 'Simple chat'
}
const CAP_NOTE_EN: Record<string, string> = {
  'LFM3: صغير ومدرَّب على استدعاء الأدوات، مو للبرمجة الثقيلة أو التفكير المعقّد.': 'LFM3: small & trained for tool calling, not for heavy coding or complex reasoning.',
  'موديل صغير جداً: بيجاوب أسئلة بسيطة، ما بيمسك أدوات.': 'Very small model: answers simple questions, does not support tools.',
  'موديل محلي: الأدوات حسب حجمو، الأفضل للأسئلة العادية.': 'Local model: tool support depends on size, best for general questions.',
  'مجاني على OpenRouter: غالباً المزوّد بيرفض الأدوات، بيجاوب نص بس.': 'Free on OpenRouter: provider often rejects tool calls, text-only replies.',
  'موديل قوي: بيمسك أدوات الجهاز والملفات.': 'Strong model: supports device and file tools.',
  'موديل خفيف: ممكن يستعمل أدوات بسيطة وما بينفّذ مهام طويلة بثقة.': 'Light model: may use simple tools, not reliable for long multi-step tasks.',
  'ما في معلومة مؤكدة عن دعمو للأدوات، جرّبو بمهمة صغيرة.': 'No confirmed info on tool support; try it on a small task.'
}

function currentId(mode: ChatMode): string {
  if (mode.kind === 'model') return mode.id
  if (mode.kind === 'council' && (mode.author || mode.critic)) return 'council-manual'
  return mode.kind
}

export function ModelPicker({ mode, picker, onModeChange }: { mode: ChatMode; picker: Entry[]; onModeChange: (m: ChatMode) => void }) {
  const { isEn, tr } = useLang()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setQ('')
    window.setTimeout(() => input.current?.focus(), 0)
    const away = (e: MouseEvent): void => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', away)
    window.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  const tiers = TIERS_BASE.map((t) => ({
    id: t.id,
    title: isEn ? t.titleEn : t.titleAr,
    badge: isEn ? t.badgeEn : t.badgeAr,
    cls: t.cls
  }))
  const smartModes = SMART_MODES_BASE.map((a) => ({
    id: a.id,
    label: isEn ? a.labelEn : a.labelAr,
    hint: isEn ? a.hintEn : a.hintAr
  }))
  const needle = q.trim().toLowerCase()
  const match = (s: string): boolean => !needle || s.toLowerCase().includes(needle)
  const autos = smartModes.filter((a) => match(a.label) || match(a.hint))
  const groups = tiers
    .map((t) => ({ ...t, items: picker.filter((p) => tierOf(p.tier) === t.id && (match(p.label) || match(p.value))) }))
    .filter((g) => g.items.length)

  const select = (id: string): void => {
    if (id === 'council-manual') onModeChange({ kind: 'council', author: picker[0]?.value, critic: (picker[1] ?? picker[0])?.value })
    else if (id === 'free') onModeChange({ kind: 'free' })
    else if (id === 'auto') onModeChange({ kind: 'auto' })
    else if (id === 'council') onModeChange({ kind: 'council' })
    else onModeChange({ kind: 'model', id })
    setOpen(false)
  }
  const first = autos[0]?.id ?? groups[0]?.items[0]?.value

  const cur = currentId(mode)
  const curEntry = picker.find((p) => p.value === cur)
  const curAuto = smartModes.find((a) => a.id === cur)
  const curTier = curEntry ? tiers.find((t) => t.id === tierOf(curEntry.tier)) : undefined
  const curModeLabel = MODE_NAME_BASE[cur] ? (isEn ? MODE_NAME_BASE[cur].en : MODE_NAME_BASE[cur].ar) : cur
  const paid = mode.kind !== 'free'

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex max-w-[22rem] items-center gap-2 rounded-full border border-outline bg-surface px-3 py-0.5 text-fg hover:bg-surface2"
      >
        <span className="truncate" style={{ color: curEntry ? nameColor(curEntry.value + ' ' + curEntry.label) : undefined }}>{curAuto ? curAuto.label : curEntry ? curEntry.label : curModeLabel}</span>
        {curTier && <span className={`shrink-0 rounded-full px-1.5 text-[10px] ${curTier.cls}`}>{curTier.badge}</span>}
        {!curTier && paid && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" />}
        <ChevronUp size={12} className={`shrink-0 transition-transform ${open ? '' : 'rotate-180'}`} />
      </button>
      {open && (
        <div
          role="listbox"
          className="absolute bottom-full start-0 z-50 mb-1 w-[30rem] max-w-[92vw] overflow-hidden rounded-card border border-outline bg-surface text-[12px] text-fg shadow-card"
        >
          <div className="flex items-center gap-2 border-b border-outline px-3 py-2">
            <Search size={14} className="shrink-0 text-muted" />
            <input
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && first) select(first)
              }}
              placeholder={tr('ابحث أو اكتب اسم موديل…', 'Search or type a model name…')}
              className="w-full bg-transparent outline-none placeholder:text-muted"
              dir="auto"
            />
          </div>
          <div className="max-h-80 overflow-y-auto py-1">
            {autos.map((a) => (
              <button
                key={a.id}
                role="option"
                aria-selected={cur === a.id}
                onClick={() => select(a.id)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-start hover:bg-surface2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{a.label}</span>
                  <span className="block truncate text-[10px] text-muted">{a.hint}</span>
                </span>
                {cur === a.id && <Check size={14} className="shrink-0 text-primary" />}
              </button>
            ))}
            {groups.map((g) => (
              <div key={g.id}>
                <div className="sticky top-0 bg-surface px-3 pb-0.5 pt-2 text-[10px] font-medium text-muted">
                  🎯 {g.title} ({g.items.length})
                </div>
                {g.items.map((p) => (
                  <button
                    key={p.value}
                    role="option"
                    aria-selected={cur === p.value}
                    onClick={() => select(p.value)}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-start hover:bg-surface2"
                  >
                    <span dir="ltr" className="min-w-0 flex-1 truncate text-start" style={{ color: nameColor(p.value + ' ' + p.label) }}>
                      {p.label}
                    </span>
                    {(() => {
                      const cp = modelCaps(p.value, p.label, p.tier)
                      const capKind = isEn ? (CAP_KIND_EN[cp.kind] ?? cp.kind) : cp.kind
                      const capNote = isEn ? (CAP_NOTE_EN[cp.note] ?? cp.note) : cp.note
                      const chip = TOOL_CHIP_META[cp.tools]
                      return (
                        <span className="flex shrink-0 items-center gap-1" title={capNote + tr(' (تقدير من الاسم)', ' (estimated from name)')}>
                          <span className="text-[10px] text-muted">{capKind}</span>
                          <span className={`rounded-full px-1.5 text-[10px] ${chip.cls}`}>{isEn ? chip.en : chip.ar}</span>
                        </span>
                      )
                    })()}
                    <span className={`shrink-0 rounded-full px-1.5 text-[10px] ${g.cls}`}>{g.badge}</span>
                    {cur === p.value && <Check size={14} className="shrink-0 text-primary" />}
                  </button>
                ))}
              </div>
            ))}
            {!autos.length && !groups.length && <div className="px-3 py-6 text-center text-muted">{tr('ما لقيت موديل بهالاسم.', 'No model found with that name.')}</div>}
          </div>
        </div>
      )}
    </div>
  )
}