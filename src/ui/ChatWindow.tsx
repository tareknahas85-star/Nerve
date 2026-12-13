import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { ModelPicker } from './ModelPicker'
import { startLiveAudio } from './live-audio'
import { startWake } from './wake-audio'
import { ArrowUp, AudioLines, Bot, Check, Copy, FileText, Headphones, Ear, Volume2, FolderOpen, Image as ImageIcon, Loader2, Mic, Paperclip, Pencil, Play, RotateCcw, SlidersHorizontal, Sparkles, Split, Square, Video as VideoIcon, X } from 'lucide-react'
import { LiveToolFeed, mergeToolEvent, type LiveToolItem } from './chat/LiveToolFeed'
import { LiveStepCard } from './chat/LiveStepCard'
import { ChatTimelineDots, type TimelineTurn } from './chat/ChatTimelineDots'
import { cleanTurnPreview, formatActivityLabel } from '../core/activity-label'
import { MediaPanel } from './MediaPanel'
import { MediaCard } from './MediaCard'
import { encodeMediaMsg, parseMediaMsg, type MediaRef } from '../core/media-msg'
import { Markdown } from './Markdown'
import { useTheme } from './ThemeContext'
import eagle from '../renderer/src/assets/syria-eagle.svg'
import tanalabMarkDark from '../renderer/src/assets/tanalab-mark-dark.svg'
import tanalabMarkLight from '../renderer/src/assets/tanalab-mark-light.svg'
import { CostDashboard } from './CostDashboard'
import { Chip } from './components/ui'
import { FileChips } from './FileChips'
import type { AttachmentInfo, ChatMode, PlanStepInfo, ProjectInfo, StoredMessage } from '../preload/index.d'
import { brandOf, type Brand } from '../core/brands'

type ChatMessage = StoredMessage

const fmtSize = (n: number): string => (n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB')
const attBlock = (a: AttachmentInfo): string =>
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

type PersonaId = 'everyday' | 'designer' | 'architect' | 'developer'

const PERSONAS: {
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

// أوضاع المحادثة الثلاثة (فوق اختيار الموديل). كل وضع يربط بوضع التشغيل الموجود في الراوتر.
const CHAT_MODES: { id: 'chat' | 'project' | 'council'; label: string; hint: string; mode: ChatMode }[] = [
  { id: 'chat', label: '💬 محادثة عادية', hint: 'المجاني أولاً، وإذا فشل بتنتقل للمدفوع تلقائياً (بيصرف)', mode: { kind: 'free' } },
  { id: 'project', label: '🛠️ بناء مشروع', hint: 'منفّذ ومراجع من مزوّداتك (بمفاتيحك)', mode: { kind: 'auto' } },
  { id: 'council', label: '🏛️ المجلس', hint: 'نماذج مدفوعة بس، للمشاريع الكبيرة', mode: { kind: 'council' } }
]
const activeChatMode = (mode: ChatMode): string => (mode.kind === 'free' ? 'chat' : mode.kind === 'auto' ? 'project' : mode.kind === 'council' ? 'council' : '')

const roleOptions = (list: { value: string; label: string; tier?: string }[]): ReactElement => {
  const isAcct = (p: { label: string; tier?: string }): boolean => p.tier === 'SUBSCRIPTION'
  const acct = list.filter(isAcct)
  const keyed = list.filter((p) => !isAcct(p))
  return (
    <>
      {keyed.length > 0 && <optgroup label="🔑 بمفتاح API">{keyed.map((p) => <option key={p.value} value={p.value}>{p.label + ' — مفتاح' + (/(?:^|[-_/.:\s])(?:flash|lite|mini|nano|free)(?:$|[-_/.:\s])/i.test(p.label) ? ' ⚠️ ضعيف' : '')}</option>)}</optgroup>}
      {acct.length > 0 && <optgroup label="👤 حساب مسجل">{acct.map((p) => <option key={p.value} value={p.value}>{p.label + ' — حساب مسجل'}</option>)}</optgroup>}
    </>
  )
}
function pickerForMode<T extends { tier: string }>(mode: ChatMode, picker: T[]): T[] {
  if (mode.kind === 'council' && !mode.author && !mode.critic) return picker.filter((p) => p.tier !== 'TIER_1_FREE' && p.tier !== 'LOCAL' && p.tier !== 'SUBSCRIPTION')
  return picker
}

function BrandAvatar({ brand }: { brand: Brand }): ReactElement {
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: brand.color }} title={brand.label}>
      <svg viewBox="0 0 24 24" width="18" height="18" dangerouslySetInnerHTML={{ __html: brand.glyph }} />
    </div>
  )
}

function Avatar({ model }: { model?: string; pin?: boolean } = {}): ReactElement {
  const { palette, theme } = useTheme()
  const brand = brandOf(model)
  if (brand) return <BrandAvatar brand={brand} />
  if (palette === 'tanalab')
    return (
      <div
        dir="ltr"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-outline"
        style={{ background: theme === 'dark' ? '#15151B' : '#FFFFFF' }}
      >
        <img
          src={theme === 'dark' ? tanalabMarkDark : tanalabMarkLight}
          alt="tana lap"
          className="h-[22px] w-[22px] object-contain"
          draggable={false}
        />
      </div>
    )
  if (palette === 'syrian')
    return (
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: '#054239' }}>
        <img src={eagle} alt="" className="h-6 w-6" draggable={false} />
      </div>
    )
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-white">
      <Bot size={18} />
    </div>
  )
}

type Stats = {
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
function parseMeta(meta: string): { model: string; skill: string; saved: string; tried: string[]; council: string; tools: string[]; stats: Stats | null } {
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

type AgentCard = { key: string; engine: string; role: string; last: string; at: number; started: number; n: number }
const AGENT_TAG = /^\u27e6([^|\u27e7]*)\|([^\u27e7]*)\u27e7\s*([\s\S]*)$/
const engineName = (e: string): string =>
  e.startsWith('cli:claude') ? 'Claude' + (/opus/i.test(e) ? ' Opus' : /sonnet/i.test(e) ? ' Sonnet' : '') : e === 'cli:gemini' ? 'Gemini' : e === 'cli:codex' ? 'Codex / GPT' : e

/** لوحة حيّة: مين النموذج الشغّال، شو دورو، آخر عملية، ومن أي وقت (لونها بيتحوّل إذا سكت كتير). */
function AgentPanel({ agents }: { agents: AgentCard[] }): ReactElement | null {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  if (!agents.length) return null
  return (
    <div className="mt-2 w-full max-w-xl space-y-1.5">
      {agents.map((a) => {
        const idle = Math.max(0, Math.round((now - a.at) / 1000))
        const tone = idle < 60 ? 'bg-green-500' : idle < 180 ? 'bg-amber-500' : 'bg-red-500'
        return (
          <div key={a.key} className="flex items-start gap-2 rounded-xl border border-outline bg-surface px-3 py-1.5 text-[11px]">
            <span className={'mt-1 h-2 w-2 shrink-0 rounded-full ' + tone} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2">
                <b>{engineName(a.engine)}</b>
                <span className="text-muted">{a.role}</span>
                <span className="text-muted" dir="ltr">
                  {Math.round((now - a.started) / 60000)}m · {a.n} عملية
                </span>
                <span className={idle >= 180 ? 'text-warning' : 'text-muted'}>آخر نشاط قبل {idle}s</span>
              </div>
              <div className="truncate text-muted" dir="auto">
                {a.last}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
const fmtMs = (ms: number): string => (ms >= 1000 ? (ms / 1000).toFixed(1) + 's' : Math.round(ms) + 'ms')

function StatusBar({
  loading,
  progress,
  elapsed,
  messages
}: {
  loading: boolean
  progress: string
  elapsed: number
  messages: { meta?: string }[]
}): ReactElement {
  const [open, setOpen] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [act, setAct] = useState<{ id: string; title: string; prefix: string; running: boolean; tools: number; names: string[] }[]>([])
  useEffect(() => {
    if (!open) return
    let on = true
    const tick = (): void => {
      window.api.connectors.active().then((r) => on && setAct(r)).catch(() => undefined)
    }
    tick()
    const t = setInterval(tick, 3000)
    return () => {
      on = false
      clearInterval(t)
    }
  }, [open])
  const parsed = messages.filter((m) => m.meta).map((m) => parseMeta(m.meta as string))
  const last = parsed[parsed.length - 1]
  const st = last?.stats
  const withStats = parsed.filter((p) => p.stats)
  const totalTok = withStats.reduce((a, p) => a + (p.stats?.promptTokens ?? 0) + (p.stats?.completionTokens ?? 0), 0)
  const speeds = withStats.map((p) => p.stats?.tps ?? 0).filter((x) => x > 0)
  const avgTps = speeds.length ? speeds.reduce((a, x) => a + x, 0) / speeds.length : 0
  const failCount = withStats.reduce((a, p) => a + (p.stats?.failures.length ?? 0), 0)
  const masterLabel =
    st?.master === 'local'
      ? 'Orchestrator محلي'
      : st?.master === 'openrouter'
        ? 'Orchestrator سحابي'
        : st?.master === 'hydrogen' || st?.master === 'google' || st?.master === 'cli'
          ? 'Orchestrator: ' + (st.masterModel || st.master)
          : st
            ? 'Orchestrator احتياطي'
            : ''
  return (
    <div className="mx-auto mt-1 max-w-3xl">
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-xl px-3 py-1 text-start text-[11px] text-muted hover:bg-surface2"
      >
        {loading ? (
          <>
            <Loader2 size={12} className="animate-spin" />
            <span>{progress || 'عم يشتغل…'}</span>
            <span dir="ltr">{elapsed}s</span>
          </>
        ) : st && last ? (
          <>
            <span dir="ltr" title="الموديل اللي جاوب فعلاً" style={{ color: brandOf(last.model)?.color }}>جاوب: {last.model}{last.tried.length > 1 ? ` (بعد فشل ${last.tried.slice(0, -1).join(' ← ')})` : ''}</span>
            <span dir="ltr">⏱ {fmtMs(st.totalMs)}</span>
            <span dir="ltr">
              ⇅ {st.promptTokens || '—'}/{st.completionTokens}
              {st.est ? '~' : ''} tok
            </span>
            {st.tps > 0 && <span dir="ltr">⚡ {st.tps} t/s</span>}
            <span>{masterLabel}</span>
            {st.memory > 0 && <span>ذاكرة {st.memory}</span>}
            {st.tools.length > 0 && <span>أدوات {st.tools.length}</span>}
            {st.failures.length > 0 && <span className="text-warning">فشل {st.failures.length}</span>}
          </>
        ) : (
          <span>جاهز — ابعت طلب لتطلع الإحصاءات هون</span>
        )}
        <span className="ms-auto">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="mt-1 space-y-1 rounded-card border border-outline bg-surface p-3 text-[11px] text-muted">
          {st ? (
            <>
              <div dir="ltr">
                orchestrator: {st.masterModel || st.master} · {fmtMs(st.masterMs)} → {st.complexity}/{st.type}
              </div>
              {st.masterError ? (
                <div dir="ltr" className="text-amber-600">
                  orchestrator fallback: {st.masterError}
                </div>
              ) : null}
              <div dir="ltr">
                model: {fmtMs(st.execMs)} · in {st.promptTokens || '—'} · out {st.completionTokens}
                {st.est ? ' (estimated)' : ''} · {st.tps || '—'} t/s
              </div>
              {st.tools.length > 0 && <div dir="ltr">tools: {st.tools.join(', ')}</div>}
              {st.tools.length > 0 && st.why && <div>ليش هالأدوات؟ {st.why}. (بتقدر تنسّي البرنامج أي أداة من الإعدادات ← الذاكرة)</div>}
              {st.failures.map((f, i) => (
                <div key={i} dir="ltr" className="text-warning">
                  ✗ {f.model}: {f.reason}
                </div>
              ))}
            </>
          ) : (
            <div>ما في إحصاءات للرد الأخير.</div>
          )}
          <div className="border-t border-outline pt-1">
            <div className="mb-1 flex items-center gap-2">
              <span>الأدوات الشغّالة:</span>
              <button
                disabled={scanning}
                onClick={() => {
                  setScanning(true)
                  window.api.connectors.active(true).then(setAct).catch(() => undefined).finally(() => setScanning(false))
                }}
                className="rounded-full border border-outline px-2 py-0.5 text-primary hover:bg-surface2 disabled:opacity-50"
              >
                {scanning ? 'عم أفحص…' : 'فحص / تحديث'}
              </button>
            </div>
            {act.length === 0 ? (
              <div>ما في موصلات مفعّلة.</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {act.map((a) => {
                  const used = !!st?.tools.some((t) => t.startsWith(a.prefix))
                  return (
                    <span key={a.id} title={a.names.join(', ')} className={`rounded-full border px-2 py-0.5 ${used ? 'border-primary text-primary' : 'border-outline'}`}>
                      <span className={a.running ? 'text-success' : 'text-muted'}>●</span> {a.title} · {a.tools || '—'}
                      {used ? ' · استُعمل بآخر رد' : ''}
                    </span>
                  )
                })}
              </div>
            )}
          </div>
          <div className="border-t border-outline pt-1">
            الجلسة: {parsed.length} ردود · {totalTok} توكن · متوسط السرعة {avgTps ? avgTps.toFixed(1) : '—'} t/s · محاولات فاشلة {failCount}
          </div>
        </div>
      )}
    </div>
  )
}

function spendBadge(m: { model: string; saved: string; stats: Stats | null }): { label: string; cls: string; tip: string } {
  const kind: 'free' | 'personal' | 'key' =
    m.stats?.spendKind ??
    (m.saved.includes('اشتراكك') || m.model.includes('حسابك') || m.model.includes('حساب شخصي')
      ? 'personal'
      : m.saved.includes('مجاني') || m.model.includes('مجاني') || m.model.startsWith('ollama:')
        ? 'free'
        : 'key')
  if (kind === 'free') {
    return {
      label: '🟢 مجاني',
      cls: 'border border-emerald-500/30 bg-emerald-500/10 font-medium text-emerald-600 dark:text-emerald-400',
      tip: 'مجاني بالكامل (0$) — لم يُسحب شيء من مفاتيحك المدفوعة'
    }
  }
  if (kind === 'personal') {
    return {
      label: '🔵 رصيد اشتراكك الأسبوعي',
      cls: 'border border-sky-500/30 bg-sky-500/10 font-medium text-sky-600 dark:text-sky-400',
      tip: 'تم الرد من رصيد اشتراكك الشخصي المسجّل مباشرة (0$ من المفاتيح)'
    }
  }
  return {
    label: '🟡 مفتاح API مدفوع',
    cls: 'border border-amber-500/30 bg-amber-500/10 font-medium text-amber-600 dark:text-amber-400',
    tip: 'تم الرد باستخدام مفتاح API مدفوع'
  }
}

let speaking: HTMLAudioElement | null = null
let speechToken = 0
let cancelPlay: (() => void) | null = null

function stopSpeech(): void {
  speechToken++
  if (speaking) { speaking.pause(); speaking = null }
  const c = cancelPlay
  cancelPlay = null
  if (c) c()
}

function playUrl(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const a = new Audio(url)
    speaking = a
    let ok = true
    const done = (): void => { if (speaking === a) speaking = null; if (cancelPlay === fin) cancelPlay = null; resolve(ok) }
    const fin = (): void => { ok = false; done() }
    cancelPlay = fin
    a.onended = done
    a.onerror = () => { ok = false; done() }
    void a.play().catch(() => { ok = false; done() })
  })
}

/** قراءة بصوت سعاد: أول دفعة بتبلّش بسرعة والباقي بينجهز وإنت عم تسمع. إذا سعاد ما اشتغلت بنرجع للصوت السوري/ويندوز. */
async function speakText(text: string, h: { onPlay?: () => void; onNote?: (n: string) => void } = {}): Promise<{ ok: boolean; error?: string }> {
  const my = ++speechToken
  const first = await window.api.voice.suaadStart(text)
  if (my !== speechToken) return { ok: true }
  if (first.ok && first.url) {
    h.onPlay?.()
    let cur = first
    while (cur.ok && cur.url && my === speechToken) {
      // جهّز الدفعة الجاية وإنت عم تسمع يلي قبلها
      const pending = cur.id ? window.api.voice.suaadNext(cur.id) : null
      await playUrl(cur.url)
      if (!pending || my !== speechToken) { if (cur.id && my !== speechToken) void window.api.voice.suaadStop(cur.id); break }
      cur = await pending
      if (cur.done) break
    }
    return { ok: true }
  }
  const r = await window.api.voice.speak(text.slice(0, 1200))
  if (my !== speechToken) return { ok: true }
  if (!r.ok || !r.url) return { ok: false, error: r.error ?? 'ما قدرت أقرأ' }
  if (r.note) h.onNote?.(r.note)
  h.onPlay?.()
  await playUrl(r.url)
  return { ok: true }
}

/** Voice conversation: speak a reply and resolve when it ends (or is skipped). */
function playSpeech(text: string, skip: { current: (() => void) | null }): Promise<void> {
  return new Promise((resolve) => {
    skip.current = () => stopSpeech()
    void speakText(text.slice(0, 1200)).finally(() => { skip.current = null; resolve() })
  })
}

function MsgFooter({ text, at, onFork }: { text: string; at?: number; onFork?: () => void }): ReactElement {
  const [ok, setOk] = useState(false)
  const [say, setSay] = useState<'' | 'load' | 'play'>('')
  const [sayErr, setSayErr] = useState('')
  const [exp, setExp] = useState<'' | 'busy' | 'ok'>('')
  const exportMinutes = async (): Promise<void> => {
    if (exp === 'busy') return
    setExp('busy')
    try {
      const r = await window.api.minutes.export({ text, format: 'docx', isTranscript: false })
      if (r.ok) {
        setExp('ok')
        setTimeout(() => setExp(''), 2000)
      } else setExp('')
    } catch {
      setExp('')
    }
  }
  const speak = async (): Promise<void> => {
    if (say) { stopSpeech(); setSay(''); return }
    setSay('load'); setSayErr('')
    const r = await speakText(text, { onPlay: () => setSay('play'), onNote: (n) => setSayErr(n) })
    setSay('')
    if (!r.ok) setSayErr(r.error ?? 'ما قدرت أقرأ')
  }
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
    setOk(true)
    setTimeout(() => setOk(false), 1500)
  }
  return (
    <div className="mt-1.5 flex items-center gap-2 text-[11px] text-muted">
      <button onClick={copy} title="انسخ الرسالة كاملة" aria-label="انسخ الرسالة كاملة" className="rounded-full p-1 hover:bg-surface2">
        {ok ? <Check size={13} /> : <Copy size={13} />}
      </button>
      {onFork && (
        <button type="button" onClick={onFork} title="فرّع المحادثة من هنا (Fork)" aria-label="فرّع المحادثة من هنا" className="rounded-full p-1 hover:bg-surface2 hover:text-primary">
          <Split size={13} />
        </button>
      )}
      <button type="button" onClick={() => void exportMinutes()} title="تصدير كمحضر Word (DOCX)" aria-label="تصدير كمحضر Word" className="rounded-full p-1 hover:bg-surface2 hover:text-primary">
        {exp === 'busy' ? <Loader2 size={13} className="animate-spin" /> : exp === 'ok' ? <Check size={13} className="text-success" /> : <FileText size={13} />}
      </button>
      <button onClick={() => void speak()} title="اقرأ بصوت" aria-label="اقرأ بصوت" className="rounded-full p-1 hover:bg-surface2">
        {say === 'load' ? <Loader2 size={13} className="animate-spin" /> : <Volume2 size={13} className={say === 'play' ? 'text-primary' : ''} />}
      </button>
      {sayErr ? <span className="text-warning">{sayErr}</span> : null}
      {at ? <span>{new Date(at).toLocaleString('ar', { dateStyle: 'medium', timeStyle: 'short' })}</span> : null}
    </div>
  )
}

// تفاصيل التنفيذ: مين رد، ومين فشل وليش، والوقت. مخفية افتراضياً، بتنفتح بالضغط.
function ExecDetails({ meta }: { meta: string }): ReactElement {
  const m = parseMeta(meta)
  const st = m.stats as unknown as { failures?: { model: string; reason: string }[]; why?: string; complexity?: string; totalMs?: number; plan?: string[] } | null
  const failures = st?.failures ?? []
  const plan = st?.plan ?? []
  return (
    <details className="mt-3 rounded-lg border border-outline bg-surface2/60 p-3 text-[12px] leading-6">
      <summary className="cursor-pointer select-none font-semibold text-muted">
        🔍 شو صار بالخلفية {plan.length ? `· خطة من ${plan.length} خطوات ` : ''}{failures.length ? `(${failures.length} تحويل)` : '(بدون تحويلات)'}
      </summary>
      {plan.length > 0 && (
        <div className="mt-2 rounded-lg border border-primary/20 bg-primary/5 p-2 text-[11px]">
          <div className="mb-1 font-semibold text-primary">🗺️ خطة المنسّق (Orchestrator):</div>
          <ol className="list-decimal space-y-0.5 ps-5">
            {plan.map((step, idx) => (
              <li key={idx}>{step}</li>
            ))}
          </ol>
        </div>
      )}
      <ul className="mt-2 space-y-1.5">
        {failures.map((f, i) => (
          <li key={i} className="flex gap-2">
            <span>❌</span>
            <span>
              <span dir="ltr" className="font-mono">{f.model}</span> — {f.reason}
            </span>
          </li>
        ))}
        <li className="flex gap-2">
          <span>✅</span>
          <span>
            الرد من <span dir="ltr" className="font-mono">{m.model}</span>
            {m.tools.length > 0 && ` · أدوات: ${m.tools.length}`}
          </span>
        </li>
      </ul>
      <div className="mt-2 text-muted">
        {st?.complexity && <span>التعقيد: {st.complexity} · </span>}
        {st?.totalMs ? <span>الوقت: {(st.totalMs / 1000).toFixed(1)}s · </span> : null}
        {m.saved && <span>{m.saved} · </span>}
        {st?.why && <span>السبب: {st.why}</span>}
      </div>
      {m.council && <div className="mt-1">🏛️ المجلس: {m.council}</div>}
    </details>
  )
}

function MetaBar({ meta }: { meta: string }): ReactElement {
  const m = parseMeta(meta)
  const b = spendBadge(m)
  return (
    <>
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <span title={b.tip}>
        <Chip cls={b.cls}>{b.label}</Chip>
      </span>
      <Chip>
        <span dir="ltr" style={{ color: brandOf(m.model)?.color }}>{m.model}</span>
      </Chip>
      {m.skill && m.skill !== 'none' && <Chip cls="bg-primary/10 text-primary">{m.skill}</Chip>}
      {m.tools.length > 0 && (
        <Chip cls="bg-surface2 text-muted">
          <span title={m.tools.join('، ')} dir="ltr">
            🔧 {m.tools.slice(0, 3).map((x) => x.replace(/^mcp__/, '').replace(/__/g, ' › ')).join(' · ')}
            {m.tools.length > 3 ? `  +${m.tools.length - 3}` : ''}
          </span>
        </Chip>
      )}
      {m.council && <Chip cls="bg-primary/10 text-primary">🏛️ {m.council}</Chip>}
    </div>
    <ExecDetails meta={meta} />
    </>
  )
}

function StatusChips(): ReactElement | null {
  // 5.21.45: internet / provider health chip (Net-Watch idea): green = fine, yellow = slow, red = no internet or a provider is down.
  const [net, setNet] = useState<Awaited<ReturnType<typeof window.api.net.probe>> | null>(null)
  const [offline, setOffline] = useState(typeof navigator !== 'undefined' && !navigator.onLine)
  useEffect(() => {
    let alive = true
    const run = (force: boolean): void => {
      window.api.net.probe(force).then((x) => alive && setNet(x)).catch(() => undefined)
    }
    run(false)
    const id = setInterval(() => run(false), 30000)
    const on = (): void => {
      setOffline(false)
      run(true)
    }
    const off = (): void => setOffline(true)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      alive = false
      clearInterval(id)
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  const [st, setSt] = useState<{ key: boolean; ollama: boolean; localMaster: boolean; mcpOn: number; mcpTotal: number; free: { count: number; limit: number; limited: boolean } } | null>(null)
  useEffect(() => {
    let alive = true
    const load = (): void => {
      window.api.status().then((x) => alive && setSt(x)).catch(() => undefined)
    }
    load()
    const id = setInterval(load, 30000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [])
  if (!st) return null
  const nv: { dot: string; label: string; tip: string } | null = offline
    ? { dot: 'bg-danger', label: 'النت مقطوع', tip: 'الجهاز مو متصل بالشبكة' }
    : !net
      ? null
      : {
          dot: net.verdict === 'ok' ? 'bg-success' : net.verdict === 'slow' ? 'bg-warning' : 'bg-danger',
          label:
            net.verdict === 'ok'
              ? 'النت شغّال'
              : net.verdict === 'slow'
                ? 'النت بطيء'
                : net.verdict === 'internet-down'
                  ? 'النت مقطوع'
                  : 'واقع: ' + net.down.join('، '),
          tip: net.message + '\n' + net.results.map((r) => r.name + ': ' + (r.ok ? r.ms + 'ms' : r.error ?? 'فشل')).join('\n')
        }
  const dot = (ok: boolean): string => (ok ? 'bg-success' : 'bg-danger')
  const item = (ok: boolean, label: string): ReactElement => (
    <Chip>
      <span className={`inline-block h-2 w-2 rounded-full ${dot(ok)}`} /> {label}
    </Chip>
  )
  return (
    <>
      {nv && (
        <span title={nv.tip}>
          <Chip>
            <span className={`inline-block h-2 w-2 rounded-full ${nv.dot}`} /> {nv.label}
          </Chip>
        </span>
      )}
      {item(st.key, 'OpenRouter')}
      {item(st.ollama, 'Ollama')}
      {item(st.localMaster, 'Orchestrator محلي')}
      {item(st.mcpTotal === 0 || st.mcpOn > 0, `MCP ${st.mcpOn}/${st.mcpTotal}`)}
      {item(!st.free.limited && st.free.count < st.free.limit - 5, st.free.limited ? '🆓 OpenRouter المجاني خلص اليوم (باقي المزودين شغّالين)' : `🆓 OpenRouter المجاني ${st.free.count}/${st.free.limit} اليوم`)}
    </>
  )
}

export function ChatWindow({
  tabId,
  active,
  conversationId,
  initialMessages,
  project,
  mode,
  onModeChange,
  onBusy,
  onSaved,
  onFork
}: {
  tabId: string
  active: boolean
  conversationId: string | null
  initialMessages: ChatMessage[]
  project: ProjectInfo | null
  mode: ChatMode
  onModeChange: (m: ChatMode) => void
  onBusy: (b: boolean) => void
  onSaved: (id: string, title?: string) => void
  onFork?: (conv: { id: string; title: string; projectId: string | null; messages: ChatMessage[] }) => void
}): ReactElement {
  // F17: the unsent draft is saved per tab as you type, so a crash or quit never loses it.
  const draftKey = 'air.draft.v1.' + tabId
  // وضع المنسّق (Orchestrator) لكل تبويب ولكل وضع محادثة: تلقائي / تخطيط عميق / مباشر بدون منسّق.
  type OrchMode = 'auto' | 'deep' | 'off'
  const masterKey = (k: string): string => 'air.master.v1.' + tabId + '.' + k
  const orchKey = (k: string): string => 'nerve.orch.v1.' + tabId + '.' + k
  const [orchTick, setOrchTick] = useState(0)
  const orchFor = (k: string): OrchMode => {
    try {
      const v = localStorage.getItem(orchKey(k))
      if (v === 'auto' || v === 'deep' || v === 'off') return v
      const legacy = localStorage.getItem(masterKey(k))
      if (legacy === '0') return 'off'
      if (legacy === '1') return 'auto'
    } catch {
      /* ignore */
    }
    return k === 'auto' ? 'off' : 'auto'
  }
  const setOrchFor = (k: string, next: OrchMode): void => {
    try {
      localStorage.setItem(orchKey(k), next)
    } catch {
      /* ignore */
    }
    setOrchTick((n) => n + 1)
  }
  void orchTick
  const [input, setInput] = useState(() => {
    try {
      return localStorage.getItem(draftKey) ?? ''
    } catch {
      return ''
    }
  })
  useEffect(() => {
    try {
      if (input) localStorage.setItem(draftKey, input)
      else localStorage.removeItem(draftKey)
    } catch {
      // storage unavailable: the draft just won't survive a restart
    }
  }, [input, draftKey])
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages)
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const chatScrollRef = useRef<HTMLDivElement>(null)
  const [activeTurnIndex, setActiveTurnIndex] = useState<number | null>(null)
  const [flashTurnIndex, setFlashTurnIndex] = useState<number | null>(null)
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const convIdRef = useRef<string | null>(conversationId)
  const [progress, setProgress] = useState('')
  const [agents, setAgents] = useState<AgentCard[]>([])
  const [elapsed, setElapsed] = useState(0)
  const [atts, setAtts] = useState<AttachmentInfo[]>([])
  const [dragOver, setDragOver] = useState(false)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const lastTypedRef = useRef('')
  const [prep, setPrep] = useState(0)
  const cancelledAttsRef = useRef<Set<string>>(new Set())
  const prepGenRef = useRef(0)
  const [previewModal, setPreviewModal] = useState<{ url: string; name: string } | null>(null)
  const [persona, setPersona] = useState<PersonaId>(() => {
    try {
      const v = localStorage.getItem('nerve.persona')
      return v === 'designer' || v === 'architect' || v === 'developer' ? v : 'everyday'
    } catch {
      return 'everyday'
    }
  })
  const pickPersona = (p: PersonaId): void => {
    setPersona(p)
    try {
      localStorage.setItem('nerve.persona', p)
    } catch {
      /* ignore */
    }
  }
  const [showAdv, setShowAdv] = useState(false)
  const [costLock, setCostLock] = useState<'free-only' | 'ask'>('ask')
  useEffect(() => {
    window.api.costPolicy.get(project?.id ?? null).then(setCostLock).catch(() => undefined)
  }, [project?.id])
  const toggleCostLock = (): void => {
    const next = costLock === 'free-only' ? 'ask' : 'free-only'
    setCostLock(next)
    window.api.costPolicy.set(next, project?.id ?? null).then(setCostLock).catch(() => undefined)
  }
  const [enhancing, setEnhancing] = useState(false)
  const [enhanceErr, setEnhanceErr] = useState('')
  const advVisible = persona === 'developer' || showAdv
  const curPersona = PERSONAS.find((p) => p.id === persona) ?? PERSONAS[0]
  // 5.21.38: رسالة جديدة أثناء الشغل: ابعتها دغري للشغّال (بدون وقف) أو خلّيها بالطابور لحد ما يخلص.
  type Pending = { typed: string; shown: string; toModel: string }
  const [queue, setQueue] = useState<Pending[]>([])
  const [queuePaused, setQueuePaused] = useState(false)
  const [choice, setChoice] = useState(false)
  const [injected, setInjected] = useState<string[]>([])
  const injectedRef = useRef<ChatMessage[]>([])
  // voice note: record with the mic, transcribe locally (Whisper) and drop the text into the input box
  const [rec, setRec] = useState(false)
  const [media, setMedia] = useState<{ kind: 'image' | 'video' | 'audio'; prompt?: string; exclude?: string } | null>(null)
  const recRef = useRef<MediaRecorder | null>(null)
  const toggleRec = async (): Promise<void> => {
    if (recRef.current) {
      recRef.current.stop()
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      const chunks: Blob[] = []
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        recRef.current = null
        setRec(false)
        if (!chunks.length) return
        setPrep((n) => n + 1)
        try {
          const blob = new Blob(chunks, { type: 'audio/webm' })
          const [a] = await window.api.attach.savePasted('voice-' + Date.now() + '.webm', await blob.arrayBuffer(), project?.id ?? null)
          const txt = a?.text?.trim()
          if (txt) setInput((v) => (v ? v + ' ' : '') + txt)
          else addAtts(a ? [a] : [])
        } finally {
          setPrep((n) => Math.max(0, n - 1))
        }
      }
      recRef.current = mr
      mr.start()
      setRec(true)
    } catch (e) {
      console.warn('mic failed', e)
    }
  }
  // Hands-free voice conversation: listen (silence detection) -> Whisper -> ask -> speak the reply -> listen again
  const [talk, setTalk] = useState<'' | 'listen' | 'think' | 'speak'>('')
  const talkOn = useRef(false)
  const talkStream = useRef<MediaStream | null>(null)
  const skipSpeech = useRef<(() => void) | null>(null)
  const liveStop = useRef<(() => void) | null>(null)
  const [wakeOn, setWakeOn] = useState<boolean>(() => { try { return localStorage.getItem('wakeWord') === '1' } catch { return false } })
  const [wakeErr, setWakeErr] = useState('')
  const [wakeInfo, setWakeInfo] = useState('')
  const toggleTalkRef = useRef<() => Promise<void>>(async () => undefined)
  useEffect(() => { try { window.api.orb.state(talk || (wakeOn ? 'wake' : '')) } catch { /* ignore */ } }, [talk, wakeOn])
  const lastReplyRef = useRef('')
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const sendVoiceRef = useRef<(t: string) => Promise<void>>(async () => undefined)
  const sendVoice = async (txt: string): Promise<void> => {
    const toModel = txt + '\n\n[وضع محادثة صوتية: جاوب بالشامي بجمل قصيرة وطبيعية متل الحكي، بدون جداول أو قوائم أو رموز أو روابط.]'
    lastTypedRef.current = txt
    lastUserRef.current = toModel
    const withUser = [...messagesRef.current, { role: 'user' as const, content: txt, at: Date.now() }]
    setMessages(withUser)
    await runRequest(false, withUser)
  }
  sendVoiceRef.current = sendVoice
  const listenOnce = async (): Promise<string> => {
    const stream = talkStream.current
    if (!stream) return ''
    const ctx = new AudioContext()
    const an = ctx.createAnalyser()
    an.fftSize = 1024
    ctx.createMediaStreamSource(stream).connect(an)
    const buf = new Float32Array(an.fftSize)
    const level = (): number => {
      an.getFloatTimeDomainData(buf)
      let sum = 0
      for (const v of buf) sum += v * v
      return Math.sqrt(sum / buf.length)
    }
    const mr = new MediaRecorder(stream)
    const chunks: Blob[] = []
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    mr.start(250)
    const t0 = Date.now()
    let floor = 0
    let n = 0
    let voiced = 0
    let speechAt = 0
    let lastVoice = 0
    while (talkOn.current) {
      await new Promise((r) => setTimeout(r, 60))
      const lvl = level()
      const now = Date.now()
      if (now - t0 < 400) { floor = (floor * n + lvl) / (n + 1); n++; continue }
      const thr = Math.max(0.02, floor * 2.5)
      if (lvl > thr) {
        voiced += 60
        lastVoice = now
        if (!speechAt && voiced >= 180) speechAt = now
      } else if (!speechAt) voiced = 0
      if (speechAt && now - lastVoice > 1300) break
      if (speechAt && now - speechAt > 60000) break
      if (!speechAt && now - t0 > 25000) break
    }
    await new Promise<void>((r) => { mr.onstop = () => r(); try { mr.stop() } catch { r() } })
    void ctx.close()
    if (!speechAt || !talkOn.current || !chunks.length) return ''
    const blob = new Blob(chunks, { type: 'audio/webm' })
    const r = await window.api.voice.transcribe(await blob.arrayBuffer())
    return r.ok ? (r.text ?? '').trim() : ''
  }
  const talkLoop = async (): Promise<void> => {
    while (talkOn.current) {
      setTalk('listen')
      const txt = await listenOnce()
      if (!talkOn.current) break
      if (txt.length < 3) continue
      setTalk('think')
      lastReplyRef.current = ''
      await sendVoiceRef.current(txt)
      if (!talkOn.current) break
      const reply = lastReplyRef.current
      lastReplyRef.current = ''
      if (reply && !reply.startsWith('Error:')) {
        setTalk('speak')
        await playSpeech(reply, skipSpeech)
      }
    }
    setTalk('')
  }
  const stopTalk = (): void => {
    talkOn.current = false
    liveStop.current?.()
    liveStop.current = null
    skipSpeech.current?.()
    stopSpeech()
    talkStream.current?.getTracks().forEach((t) => t.stop())
    talkStream.current = null
    setTalk('')
  }
  const toggleTalk = async (): Promise<void> => {
    if (talkOn.current) {
      if (loading) void window.api.cancelChat(tabId)
      stopTalk()
      return
    }
    if (loading) return
    if (await window.api.live.available()) {
      setTalk('think')
      const lr = await startLiveAudio({
        projectId: project?.id ?? null,
        onTool: async (request) => {
          lastReplyRef.current = ''
          await sendVoiceRef.current(request + '\n\n[بعد التنفيذ تأكّد فعلياً من النتيجة (قائمة العمليات أو لقطة للشاشة) وبلّغ بصدق إذا ما نجح.]')
          return lastReplyRef.current || 'تم التنفيذ بدون ردّ نصي'
        },
        onState: (s) => setTalk(s),
        onTurn: (u, m) => {
          const at = Date.now()
          const add: ChatMessage[] = []
          if (u) add.push({ role: 'user', content: u, at })
          if (m) add.push({ role: 'assistant', content: m, at })
          if (add.length) setMessages([...messagesRef.current, ...add])
        },
        onClose: (msg) => {
          if (!talkOn.current) return
          stopTalk()
          setMessages([...messagesRef.current, { role: 'assistant', content: msg, at: Date.now() }])
        },
      })
      if (lr.ok) {
        talkOn.current = true
        liveStop.current = lr.stop
        return
      }
      setTalk('')
      setMessages([...messagesRef.current, { role: 'assistant', content: 'تعذّر Gemini Live (' + (lr.error ?? '') + '). رح استعمل الوضع المحلي.', at: Date.now() }])
    }
    try {
      talkStream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch (e) {
      console.warn('mic failed', e)
      return
    }
    talkOn.current = true
    void window.api.voice.warm()
    void talkLoop()
  }
  useEffect(() => () => { talkOn.current = false; liveStop.current?.(); talkStream.current?.getTracks().forEach((t) => t.stop()) }, [])
  useEffect(() => {
    const h = (e: Event): void => {
      const detail = (e as CustomEvent<{ tabId?: string | null; text?: string }>).detail
      if (!detail?.text) return
      if (detail.tabId ? detail.tabId === tabId : active) {
        setInput(detail.text)
        requestAnimationFrame(() => taRef.current?.focus())
      }
    }
    window.addEventListener('nerve:chat-prefill', h)
    return () => window.removeEventListener('nerve:chat-prefill', h)
  }, [tabId, active])
  toggleTalkRef.current = toggleTalk
  useEffect(() => {
    if (!wakeOn || !active || talk) return
    let stop: (() => void) | null = null
    let dead = false
    void startWake(() => { if (!talkOn.current) void toggleTalkRef.current() }, setWakeInfo).then((r) => {
      if (dead) { r.stop(); return }
      if (!r.ok) { setWakeErr(r.error ?? 'تعذّر تشغيل كلمة التنبيه'); setWakeOn(false); try { localStorage.setItem('wakeWord', '0') } catch { /* ignore */ } return }
      setWakeErr('')
      stop = r.stop
    })
    return () => { dead = true; stop?.() }
  }, [wakeOn, active, talk])
  const addAtts = (list: AttachmentInfo[]): void => {
    for (const item of list) cancelledAttsRef.current.delete(item.path)
    setAtts((a) => [...a, ...list.filter((x) => !a.some((y) => y.path === x.path))])
    for (const item of list) {
      if (item.kind === 'image' && item.pending) {
        void window.api.attach
          .describe(item.path, project?.id ?? null)
          .then((res) => {
            if (cancelledAttsRef.current.has(item.path)) return
            setAtts((prev) => prev.map((x) => (x.path === item.path ? { ...x, text: res.text, note: res.note, pending: false } : x)))
          })
          .catch(() => {
            if (cancelledAttsRef.current.has(item.path)) return
            setAtts((prev) => prev.map((x) => (x.path === item.path ? { ...x, pending: false } : x)))
          })
      }
    }
  }
  const [minutesBusy, setMinutesBusy] = useState(false)
  const [minutesNote, setMinutesNote] = useState<{ text: string; path?: string; ok: boolean } | null>(null)
  const exportAudioMinutes = async (a: AttachmentInfo, format: 'docx' | 'md'): Promise<void> => {
    if (!a.text || minutesBusy) return
    setMinutesBusy(true)
    setMinutesNote(null)
    try {
      const title = a.name.replace(/\.[^.]+$/, '')
      const r = await window.api.minutes.export({ text: a.text, title, format, isTranscript: true })
      if (r.ok && r.path) setMinutesNote({ ok: true, path: r.path, text: '✅ انحفظ محضر الاجتماع: ' + (r.title ?? title) })
      else if (r.error) setMinutesNote({ ok: false, text: '❌ ' + r.error })
    } finally {
      setMinutesBusy(false)
    }
  }
  const removeAtt = (p: string): void => {
    cancelledAttsRef.current.add(p)
    setAtts((x) => x.filter((y) => y.path !== p))
  }
  const cancelPrep = (): void => {
    prepGenRef.current += 1
    setPrep(0)
  }
  const pickFiles = async (): Promise<void> => {
    const myGen = prepGenRef.current
    try {
      setPrep((n) => n + 1)
      const list = await window.api.attach.pick(project?.id ?? null)
      if (prepGenRef.current !== myGen) return
      addAtts(list)
    } catch (e) {
      console.warn('attach pick failed', e)
    } finally {
      if (prepGenRef.current === myGen) setPrep((n) => Math.max(0, n - 1))
    }
  }
  const addFiles = async (files: File[]): Promise<void> => {
    const myGen = prepGenRef.current
    setPrep((n) => n + 1)
    try {
      const paths: string[] = []
      for (const f of files) {
        if (prepGenRef.current !== myGen) return
        const p = window.api.attach.pathFor(f)
        if (p) paths.push(p)
        else {
          const saved = await window.api.attach.savePasted(f.name || 'pasted-' + Date.now() + '.png', await f.arrayBuffer(), project?.id ?? null)
          if (prepGenRef.current !== myGen) return
          addAtts(saved)
        }
      }
      if (paths.length) {
        const prepared = await window.api.attach.prepare(paths, project?.id ?? null)
        if (prepGenRef.current !== myGen) return
        addAtts(prepared)
      }
    } finally {
      if (prepGenRef.current === myGen) setPrep((n) => Math.max(0, n - 1))
    }
  }
  useEffect(() => {
    const el = taRef.current
    if (!el) return
    if (!input) {
      el.style.height = '40px'
      el.style.overflowY = 'hidden'
      return
    }
    el.style.height = 'auto'
    const next = Math.max(40, Math.min(el.scrollHeight, 160))
    el.style.height = next + 'px'
    el.style.overflowY = el.scrollHeight > 160 ? 'auto' : 'hidden'
  }, [input, active])

  useEffect(
    () =>
      window.api.onProgress((id, t) => {
        if (id !== tabId) return
        const lbl = formatActivityLabel(t)
        if (lbl) setActivityLabel(lbl)
        const m = AGENT_TAG.exec(t)
        if (!m) return setProgress(t)
        const [, engine, role, text] = m
        setProgress(text)
        const nowMs = Date.now()
        setAgents((prev) => {
          const key = engine + '|' + role
          const i = prev.findIndex((a) => a.key === key)
          if (i < 0) return [...prev, { key, engine, role, last: text, at: nowMs, started: nowMs, n: 1 }]
          const next = prev.slice()
          next[i] = { ...next[i], last: text, at: nowMs, n: next[i].n + 1 }
          return next
        })
      }),
    [tabId]
  )
  const [liveSteps, setLiveSteps] = useState<PlanStepInfo[]>([])
  const [activityLabel, setActivityLabel] = useState('')
  const [liveDetailsOpen, setLiveDetailsOpen] = useState(false)
  useEffect(
    () =>
      window.api.onSteps((id, steps) => {
        if (id !== tabId) return
        setLiveSteps(steps)
      }),
    [tabId]
  )
  const [liveTools, setLiveTools] = useState<LiveToolItem[]>([])
  useEffect(
    () =>
      window.api.onTool((ev) => {
        if (ev.tabId !== tabId) return
        setLiveTools((prev) => mergeToolEvent(prev, ev))
        if (ev.status === 'start' || ev.argsPreview) {
          const lbl = formatActivityLabel(ev.name + ': ' + (ev.argsPreview ?? ''))
          if (lbl) setActivityLabel(lbl)
        }
      }),
    [tabId]
  )
  useEffect(
    () =>
      window.api.app.onFocusInput(() => {
        if (!active) return
        setTimeout(() => taRef.current?.focus(), 30)
      }),
    [active]
  )
  useEffect(() => {
    onBusy(loading)
  }, [loading]) // eslint-disable-line react-hooks/exhaustive-deps
  const [picker, setPicker] = useState<{ value: string; label: string; tier: string; keyed?: boolean }[]>([])
  const [roleList, setRoleList] = useState<{ value: string; label: string; tier: string; keyed?: boolean }[]>([])
  const [needsChoice, setNeedsChoice] = useState(false)
  const [policyRefused, setPolicyRefused] = useState(false)
  const [freeWait, setFreeWait] = useState<{ left: number; total: number; kind: string } | null>(null)
  const freeRetriesRef = useRef(0)
  const [editIdx, setEditIdx] = useState<number | null>(null)
  const [editText, setEditText] = useState('')
  const [skillCard, setSkillCard] = useState<{ tools: string[]; request: string; answer: string; name: string; msg: string } | null>(null)
  const [effort, setEffortUi] = useState('auto')
  const [roles, setRolesUi] = useState<{ executor: string; reviewer: string }>({ executor: 'auto', reviewer: 'auto' })
  useEffect(() => {
    window.api.roles.get().then((r) => setRolesUi({ executor: r.executor, reviewer: r.reviewer })).catch(() => undefined)
  }, [active])
  useEffect(() => {
    window.api.effort.get().then(setEffortUi).catch(() => undefined)
  }, [active])
  useEffect(() => {
    window.api.modelPicker().then(setPicker).catch(() => undefined)
    window.api.roleCandidates().then(setRoleList).catch(() => undefined)
  }, [active])
  useEffect(() => {
    if (!freeWait || loading) return
    if (freeWait.left <= 0) {
      setFreeWait(null)
      void handleRetry()
      return
    }
    const t = setTimeout(() => {
      setFreeWait((w) => (w ? { ...w, left: w.left - 1 } : null))
    }, 1000)
    return () => clearTimeout(t)
  }, [freeWait, loading]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!loading) return
    const t0 = Date.now()
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 500)
    return () => {
      clearInterval(id)
      setElapsed(0)
    }
  }, [loading])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading, liveSteps.length])

  const persist = async (msgs: ChatMessage[]): Promise<void> => {
    try {
      const saved = await window.api.conversations.save({
        id: convIdRef.current ?? undefined,
        messages: msgs,
        projectId: project?.id ?? null
      })
      convIdRef.current = saved.id
      onSaved(saved.id, saved.title)
    } catch (e) {
      console.warn('save conversation failed', e)
    }
  }

  const forkFrom = async (index: number): Promise<void> => {
    try {
      const forked = await window.api.conversations.fork({
        messages,
        upToIndex: index,
        projectId: project?.id ?? null
      })
      onFork?.(forked)
    } catch (e) {
      console.warn('fork conversation failed', e)
    }
  }

  const lastUserRef = useRef('')
  const streamRef = useRef('')
  const partialRef = useRef('') // last streamed text; survives the 'reset' a cancel triggers, so Stop keeps what was written
  const [streamText, setStreamText] = useState('')
  const [retrying, setRetrying] = useState(false)
  const [retryNote, setRetryNote] = useState('')

  const timelineTurns = useMemo<TimelineTurn[]>(() => {
    const out: TimelineTurn[] = []
    let stage = 0
    for (let i = 0; i < messages.length; i++) {
      if (retrying && i === messages.length - 1) continue
      const m = messages[i]
      if (m.role !== 'user') continue
      stage += 1
      const next = messages[i + 1]
      out.push({
        msgIndex: i,
        stageNum: stage,
        preview: cleanTurnPreview(m.content),
        at: m.at,
        hasReply: !!next && next.role === 'assistant'
      })
    }
    return out
  }, [messages, retrying])

  const updateActiveTurn = useCallback(() => {
    const scroller = chatScrollRef.current
    if (!scroller || timelineTurns.length < 2) return
    const topCutoff = scroller.getBoundingClientRect().top + scroller.clientHeight * 0.35
    const nodes = scroller.querySelectorAll<HTMLElement>('[data-turn-anchor]')
    let current = timelineTurns[0].msgIndex
    nodes.forEach((node) => {
      const idx = Number(node.dataset.turnAnchor)
      if (Number.isFinite(idx) && node.getBoundingClientRect().top <= topCutoff) {
        current = idx
      }
    })
    setActiveTurnIndex((prev) => (prev === current ? prev : current))
  }, [timelineTurns])

  useEffect(() => {
    if (timelineTurns.length < 2) {
      setActiveTurnIndex(null)
      return
    }
    updateActiveTurn()
  }, [timelineTurns, updateActiveTurn])

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    }
  }, [])

  const jumpToTurn = useCallback((msgIndex: number) => {
    const scroller = chatScrollRef.current
    const el = scroller?.querySelector<HTMLElement>(`[data-turn-anchor="${msgIndex}"]`)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setActiveTurnIndex(msgIndex)
    setFlashTurnIndex(msgIndex)
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    flashTimerRef.current = setTimeout(() => setFlashTurnIndex(null), 1400)
  }, [])

  useEffect(
    () =>
      window.api.onStream((id, kind, t) => {
        if (id !== tabId) return
        if (kind === 'reset') {
          if (streamRef.current.trim()) partialRef.current = streamRef.current
          streamRef.current = ''
          setStreamText('')
        } else if (t) {
          streamRef.current += t
          partialRef.current = streamRef.current
          setStreamText(streamRef.current)
        }
      }),
    [tabId]
  )

  const runRequest = async (retry: boolean, base: ChatMessage[], retryMode?: ChatMode, allowWeaker?: boolean): Promise<void> => {
    setProgress('')
    setActivityLabel('')
    setLiveSteps([])
    setLiveDetailsOpen(false)
    setAgents([])
    setLiveTools([])
    setFreeWait(null)
    setStreamText('')
    streamRef.current = ''
    partialRef.current = ''
    setRetryNote('')
    setNeedsChoice(false)
    setPolicyRefused(false)
    setSkillCard(null)
    setLoading(true)
    // حفظ فوري لرسالة المستخدم قبل بدء التنفيذ — حتى لو طفى الجهاز أو سكّر البرنامج وسط الشغل ما تضيع (5.21.42)
    if (!retry) await persist(base)
    let next: ChatMessage[] = base
    try {
      const m = retryMode ?? mode
      const om = orchFor(m.kind)
      const opts = { tabId, projectId: project?.id ?? null, mode: m, orchestrator: om, master: om !== 'off', persona, ...(allowWeaker ? { allowWeaker: true } : {}) }
      const r = retry
        ? await window.api.retryChat(opts)
        : await window.api.chat(lastUserRef.current, base.slice(0, -1).map((m) => ({ role: m.role, content: m.content })), opts)
      if (r.needsChoice) setNeedsChoice(true)
      if (r.policyRefused) setPolicyRefused(true)
      if (!r.cancelled && r.freeOnly && r.waitSec && r.waitSec > 0 && freeRetriesRef.current < 6) {
        freeRetriesRef.current += 1
        setFreeWait({ left: r.waitSec, total: r.waitSec, kind: r.waitKind ?? 'rate-limit' })
      }
      if (r.skillHint && !r.cancelled) {
        const slug = (lastUserRef.current.match(/[A-Za-z0-9]+/g) ?? []).slice(0, 4).join('-').toLowerCase().slice(0, 40)
        setSkillCard({ tools: r.skillHint.tools, request: lastUserRef.current, answer: r.content, name: slug || 'task-' + Date.now().toString(36), msg: '' })
      }
      if (r.cancelled) {
        const partial = streamRef.current.trim() ? streamRef.current : partialRef.current
        if (partial.trim()) {
          next = [...base, { role: 'assistant', content: partial + '\n\n_⏹ انوقف_', at: Date.now() }]
        } else if (retry) {
          next = base
        } else {
          setInput(lastTypedRef.current)
          next = base.slice(0, -1)
        }
      } else if (retry && r.failed) {
        setRetryNote(r.content)
        next = base
      } else if (retry) {
        next = [...base.slice(0, -1), { role: 'assistant', content: r.content, meta: r.meta, at: Date.now(), pin: opts.mode.kind === 'model' }]
      } else {
        next = [...base, { role: 'assistant', content: r.content, meta: r.meta, at: Date.now(), pin: opts.mode.kind === 'model' }]
      }
    } catch (e) {
      next = [...base, { role: 'assistant', content: 'Error: ' + (e instanceof Error ? e.message : String(e)), at: Date.now() }]
    }
    setStreamText('')
    streamRef.current = ''
    lastReplyRef.current = next.length && next[next.length - 1].role === 'assistant' ? next[next.length - 1].content : ''
    if (injectedRef.current.length) {
      const inj = injectedRef.current
      injectedRef.current = []
      setInjected([])
      const lastM = next[next.length - 1]
      next = next !== base && lastM?.role === 'assistant' ? [...next.slice(0, -1), ...inj, lastM] : [...next, ...inj]
    }
    setMessages(next)
    setLoading(false)
    if (next.length && next !== base) persist(next)
    void window.api.takeLeftover(tabId).then((left) => {
      if (left.length) setQueue((q) => [...left.map((x) => ({ typed: x, shown: x, toModel: x })), ...q])
    })
  }

  const buildMsg = (): Pending => {
    const typed = input.trim() ? input : 'حلل الملفات المرفقة وقلي شو فيها.'
    const shown = atts.length ? typed + '\n\n' + atts.map((a) => '📎 ' + a.path).join('\n') : typed
    const toModel = atts.length ? (typed + '\n\n[ملفات مرفقة من المستخدم]\n' + atts.map(attBlock).join('\n\n')).slice(0, 70000) : typed
    return { typed, shown, toModel }
  }

  const sendMsg = async (m: Pending): Promise<void> => {
    freeRetriesRef.current = 0
    setEditIdx(null)
    lastTypedRef.current = m.typed
    lastUserRef.current = m.toModel
    const withUser = [...messages, { role: 'user' as const, content: m.shown, at: Date.now() }]
    setMessages(withUser)
    await runRequest(false, withUser)
  }

  const handleSend = async (): Promise<void> => {
    if ((!input.trim() && !atts.length) || prep > 0) return
    if (loading) {
      setChoice(true)
      return
    }
    const m = buildMsg()
    setInput('')
    setAtts([])
    await sendMsg(m)
  }

  const queueIt = (): void => {
    const m = buildMsg()
    setQueue((q) => [...q, m])
    setInput('')
    setAtts([])
    setChoice(false)
    setQueuePaused(false)
  }

  const sendNow = async (): Promise<void> => {
    const m = buildMsg()
    setChoice(false)
    const ok = await window.api.injectChat(tabId, m.toModel)
    setInput('')
    setAtts([])
    if (!ok) {
      setQueue((q) => [...q, m])
      return
    }
    injectedRef.current = [...injectedRef.current, { role: 'user', content: m.shown + '\n\n_↪ انبعتت أثناء الشغل_', at: Date.now() }]
    setInjected((x) => [...x, m.typed])
  }

  useEffect(() => {
    if (!loading && !queuePaused && queue.length && prep === 0) {
      const [m, ...rest] = queue
      setQueue(rest)
      void sendMsg(m)
    }
  }, [loading, queue, queuePaused]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleRetry = async (retryMode?: ChatMode, allowWeaker?: boolean): Promise<void> => {
    if (loading) return
    setRetrying(true)
    await runRequest(true, messages, retryMode, allowWeaker)
    setRetrying(false)
  }

  const handleResume = async (): Promise<void> => {
    if (loading) return
    const t = 'كمّل من وين وقفت، وما تعيد اللي خلص.'
    lastTypedRef.current = t
    lastUserRef.current = t
    const w = [...messages, { role: 'user' as const, content: t, at: Date.now() }]
    setMessages(w)
    await runRequest(false, w)
  }

  const handleStop = (): void => {
    if (queue.length) setQueuePaused(true)
    void window.api.cancelChat(tabId)
  }

  const handleEnhance = async (): Promise<void> => {
    if (enhancing || loading || input.trim().length < 3) return
    setEnhancing(true)
    setEnhanceErr('')
    try {
      const r = await window.api.enhancePrompt(input, persona)
      if (r.ok && r.text) {
        setInput(r.text)
        taRef.current?.focus()
      } else {
        setEnhanceErr(r.error ?? 'تعذّر تحسين الطلب')
      }
    } catch (e) {
      setEnhanceErr(e instanceof Error ? e.message : String(e))
    } finally {
      setEnhancing(false)
    }
  }

  return (
    <div className={`${active ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col bg-bg text-fg`}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-outline bg-surface px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{project ? 'ملف المشروع' : 'محادثة'}</span>
          {project && (
            <Chip cls="bg-primary/15 text-primary">
              <FolderOpen size={12} /> {project.name}
            </Chip>
          )}
          <div className="flex flex-wrap items-center gap-1 rounded-full border border-outline bg-bg p-0.5">
            {PERSONAS.map((p) => (
              <button
                key={p.id}
                type="button"
                title={p.desc}
                onClick={() => pickPersona(p.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] transition ${
                  persona === p.id ? 'bg-primary/20 font-semibold text-primary' : 'text-muted hover:bg-surface2 hover:text-fg'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusChips />
        </div>
      </header>
      <div className="pt-3">
        <CostDashboard messages={messages} />
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <ChatTimelineDots turns={timelineTurns} activeTurnIndex={activeTurnIndex} onJump={jumpToTurn} />
        <div ref={chatScrollRef} onScroll={updateActiveTurn} className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
          {messages.length === 0 && !loading && (
            <div className="pt-8 text-center">
              <div className="text-lg font-bold">شو حابب ننجز سوا اليوم؟</div>
              <p className="mt-1 text-xs text-muted">اختار مجالك لتجهيز القوالب والأدوات المناسبة، أو اكتب طلبك مباشرة.</p>
              <div className="mx-auto mt-4 grid max-w-2xl gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {PERSONAS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => pickPersona(p.id)}
                    className={`rounded-2xl border p-3 text-start transition ${
                      persona === p.id ? 'border-primary bg-primary/10 shadow-card' : 'border-outline bg-surface hover:bg-surface2'
                    }`}
                  >
                    <div className="text-xs font-semibold">{p.label}</div>
                    <div className="mt-1 text-[11px] leading-snug text-muted">{p.desc}</div>
                  </button>
                ))}
              </div>
              <div className="mx-auto mt-4 flex max-w-xl flex-wrap justify-center gap-2">
                {curPersona.templates.map((t) => (
                  <button
                    key={t.label}
                    onClick={() => {
                      setInput(t.text)
                      taRef.current?.focus()
                    }}
                    className="rounded-full border border-outline bg-surface px-3 py-1.5 text-xs hover:border-primary hover:bg-surface2"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, i) =>
            retrying && i === messages.length - 1 ? null : msg.role === 'user' ? (
              <div
                key={i}
                data-turn-anchor={i}
                className={
                  'group ms-auto w-fit max-w-[80%] scroll-mt-4 rounded-3xl transition-all duration-500' +
                  (flashTurnIndex === i ? ' bg-primary/5 ring-2 ring-primary/50' : '')
                }
              >
                {editIdx === i ? (
                  <div className="min-w-[300px] max-w-full rounded-2xl border border-primary bg-surface p-3 shadow-card">
                    <textarea
                      dir="auto"
                      rows={3}
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      className="w-full resize-y rounded-xl border border-outline bg-bg p-2 text-sm outline-none focus:border-primary"
                    />
                    <div className="mt-2 flex items-center justify-end gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setEditIdx(null)}
                        className="rounded-full border border-outline px-3 py-1 text-muted hover:bg-surface2"
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        disabled={!editText.trim() || loading}
                        onClick={() => {
                          const trimmed = editText.trim()
                          if (!trimmed || loading) return
                          freeRetriesRef.current = 0
                          lastTypedRef.current = trimmed
                          lastUserRef.current = trimmed
                          const withEdited = [...messages.slice(0, i), { role: 'user' as const, content: trimmed, at: Date.now() }]
                          setMessages(withEdited)
                          setEditIdx(null)
                          void runRequest(false, withEdited)
                        }}
                        className="rounded-full bg-primary px-3 py-1 text-white disabled:opacity-50"
                      >
                        حفظ وإعادة إرسال
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="whitespace-pre-wrap rounded-3xl rounded-te-md bg-bubble px-4 py-3">{msg.content}</div>
                    <div className="flex items-center justify-end gap-1.5">
                      {!loading && (
                        <button
                          type="button"
                          title="تعديل وإعادة إرسال"
                          aria-label="تعديل وإعادة إرسال"
                          onClick={() => {
                            setEditIdx(i)
                            setEditText(msg.content)
                          }}
                          className="rounded-full p-1 text-muted opacity-0 transition hover:bg-surface2 hover:text-fg group-hover:opacity-100"
                        >
                          <Pencil size={12} />
                        </button>
                      )}
                      <MsgFooter text={msg.content} at={msg.at} onFork={!loading && onFork ? () => void forkFrom(i) : undefined} />
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div key={i} className="flex gap-3">
                <Avatar model={msg.meta ? parseMeta(msg.meta).model : undefined} pin={msg.pin} />
                <div className="min-w-0 flex-1 rounded-card border border-outline bg-surface p-4 shadow-card">
                  {(() => {
                    const mm = parseMediaMsg(msg.content)
                    return mm ? (
                      <MediaCard mediaRef={mm.ref} text={mm.text} onRetry={(r: MediaRef) => setMedia({ kind: r.k, prompt: r.q, exclude: r.i })} />
                    ) : (
                      <Markdown text={msg.content} />
                    )
                  })()}
                  <FileChips text={msg.content} />
                  {msg.meta && <MetaBar meta={msg.meta} />}
                  <MsgFooter text={msg.content} at={msg.at} onFork={!loading && onFork ? () => void forkFrom(i) : undefined} />
                  {!msg.meta && i === messages.length - 1 && !loading && (msg.content.trimEnd().endsWith('_⏹ انوقف_') || msg.content.startsWith('Error:')) && (
                    <div className="mt-2 flex items-center gap-2">
                      <button onClick={() => void handleResume()} className="flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-[11px] text-white">
                        <Play size={12} /> كمّل من وين وقفت
                      </button>
                    </div>
                  )}
                  {msg.meta && i === messages.length - 1 && !loading && (
                    <div className="mt-2 flex items-center gap-2">
                      <button onClick={() => handleRetry()} className="flex items-center gap-1 rounded-full border border-outline px-3 py-1 text-[11px] text-muted hover:bg-surface2">
                        <RotateCcw size={12} /> جرّب بموديل تاني
                      </button>
                      {retryNote && <span className="text-[11px] text-warning">{retryNote}</span>}
                    </div>
                  )}
                </div>
              </div>
            )
          )}

          {loading && streamText && (
            <div className="flex gap-3">
              <Avatar />
              <div className="min-w-0 flex-1 rounded-card border border-outline bg-surface p-4 shadow-card">
                <Markdown text={streamText} />
                <span className="inline-block h-4 w-1.5 animate-pulse bg-primary align-middle" />
              </div>
            </div>
          )}

          {loading && !streamText && (
            <div className="flex items-start gap-3">
              <Avatar />
              <div className="min-w-0 flex-1">
                <LiveStepCard
                  steps={liveSteps}
                  activity={activityLabel || formatActivityLabel(progress) || progress}
                  elapsedSec={elapsed}
                  detailsOpen={liveDetailsOpen}
                  onToggleDetails={() => setLiveDetailsOpen((v) => !v)}
                  hasDetails={liveTools.length > 0 || agents.length > 0}
                />
                {liveDetailsOpen && (
                  <div className="mt-2 space-y-2">
                    {liveTools.length > 0 && <LiveToolFeed tools={liveTools} />}
                    {agents.length > 0 && (
                      <div className="flex justify-center">
                        <AgentPanel agents={agents} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>
      </div>

      <div
        className="bg-bg px-4 pb-4 pt-2"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault()
            setDragOver(true)
          }
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return
          e.preventDefault()
          setDragOver(false)
          void addFiles(Array.from(e.dataTransfer.files))
        }}
      >
        {skillCard && !loading && (
          <div className="mx-auto mb-2 max-w-3xl rounded-card border border-primary/40 bg-primary/5 p-3 text-xs">
            <div className="mb-2 font-medium">المهمة كانت من {skillCard.tools.length} خطوات (أدوات). بدك أحفظها كسكيل لتتكرر أسهل؟</div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                dir="ltr"
                value={skillCard.name}
                onChange={(e) => setSkillCard({ ...skillCard, name: e.target.value })}
                placeholder="skill-name"
                className="w-48 rounded-lg border border-outline bg-bg px-2 py-1"
              />
              <button
                className="rounded-full bg-primary px-3 py-1 text-white"
                onClick={async () => {
                  const uniq = [...new Set(skillCard.tools)]
                  const body = ['# ' + skillCard.request.slice(0, 80), '', 'استعمل هالسكيل لطلبات مشابهة لـ: ' + skillCard.request.slice(0, 300), '', 'الأدوات اللي اشتغلت المرة الماضية بالترتيب: ' + skillCard.tools.join(' ← '), '', 'الأدوات المميزة: ' + uniq.join('، '), '', 'مثال على الناتج:', skillCard.answer.slice(0, 600), '', '(مسودة انحفظت من محادثة؛ عدّلها من صفحة السكيلز.)'].join('\n')
                  const r = await window.api.skills.create(skillCard.name.trim(), body)
                  if (r.ok) setSkillCard(null)
                  else setSkillCard({ ...skillCard, msg: r.error ?? 'فشل الحفظ' })
                }}
              >
                احفظ كسكيل
              </button>
              <button className="rounded-full px-3 py-1 text-muted hover:bg-surface2" onClick={() => setSkillCard(null)}>
                لا، شكراً
              </button>
              {skillCard.msg && <span className="text-danger">{skillCard.msg}</span>}
            </div>
          </div>
        )}
        {freeWait && !loading && (
          <div className="mx-auto mb-2 max-w-3xl rounded-card border border-primary/40 bg-primary/10 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">
                ⏳ سياسة المشروع «مجاني فقط»: انتظر {freeWait.left} ثانية للمحاولة التلقائية التالية ({freeWait.kind === 'quota' ? 'حد يومي/كوتا' : 'تهدئة سرعة'})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFreeWait(null)
                    void handleRetry()
                  }}
                  className="rounded-full bg-primary px-3 py-1 text-white hover:opacity-90"
                >
                  ⚡ جرّب هلأ
                </button>
                <button
                  type="button"
                  onClick={() => setFreeWait(null)}
                  className="rounded-full border border-outline px-3 py-1 text-muted hover:bg-surface2"
                >
                  إلغاء الانتظار
                </button>
              </div>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-outline">
              <div
                className="h-full rounded-full bg-primary transition-all duration-700"
                style={{ width: `${freeWait.total ? Math.round(((freeWait.total - freeWait.left) / freeWait.total) * 100) : 0}%` }}
              />
            </div>
          </div>
        )}
        {needsChoice && !loading && (
          <div className="mx-auto mb-2 max-w-3xl rounded-card border border-warning/50 bg-warning/10 p-3 text-xs">
            <div className="mb-2 font-medium">
              {policyRefused
                ? 'الموديلات القوية مشغولة، والطلب معقد فما نزّلناه تلقائياً.'
                : mode.kind === 'model'
                  ? 'الموديل المحدد ما رد.'
                  : 'الموديلات المجانية خلصت أو ما ردت.'}{' '}
              شو بتحب نعمل؟
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {policyRefused ? (
                <button className="rounded-full bg-warning px-3 py-1 text-white" onClick={() => handleRetry({ kind: 'auto' }, true)}>
                  ⬇️ موافق، كمّل بموديل أخف (جواب أسرع وأقل جودة)
                </button>
              ) : (
                <button className="rounded-full bg-primary px-3 py-1 text-white" onClick={() => handleRetry({ kind: 'auto' })}>
                  ⚡ موافق، كمّل بالمدفوع (تلقائي) — مرة وحدة
                </button>
              )}
              <select
                className="rounded-full border border-outline bg-surface px-2 py-1"
                value=""
                onChange={(e) => e.target.value && handleRetry({ kind: 'model', id: e.target.value })}
              >
                <option value="">🎯 اختار موديل…</option>
                {picker.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label} ({p.tier === 'LOCAL' ? 'محلي' : p.tier === 'TIER_1_FREE' ? 'مجاني' : p.tier === 'SUBSCRIPTION' ? 'اشتراكك' : 'مدفوع'})
                  </option>
                ))}
              </select>
              {mode.kind !== 'free' && (
                <button className="rounded-full border border-outline px-3 py-1" onClick={() => handleRetry({ kind: 'free' })}>
                  🆓 جرّب المجاني
                </button>
              )}
              <button className="rounded-full px-3 py-1 text-muted hover:bg-surface2" onClick={() => setNeedsChoice(false)}>
                لا، خلص
              </button>
            </div>
          </div>
        )}
        <div className="mx-auto mb-1 flex max-w-3xl flex-wrap items-center gap-2 text-[11px] text-muted">
          <span>الموديل:</span>
          <ModelPicker mode={mode} picker={pickerForMode(mode, picker)} onModeChange={onModeChange} />
          <select
            aria-label="Orchestrator"
            title="المخطّط الذكي (Orchestrator): يحلّل الطلب ويضع خطة خطوات ويوزّع التنفيذ والتحقق"
            value={orchFor(mode.kind)}
            onChange={(e) => setOrchFor(mode.kind, e.target.value as 'auto' | 'deep' | 'off')}
            className="rounded-full border border-outline bg-surface px-2.5 py-0.5 text-[11px] text-fg hover:bg-surface2"
          >
            <option value="auto">⚡ Orchestrator: تلقائي</option>
            <option value="deep">🧠 Orchestrator: تخطيط عميق</option>
            <option value="off">⏸️ بدون منسّق (مباشر)</option>
          </select>
          <button
            type="button"
            onClick={toggleCostLock}
            title={
              costLock === 'free-only'
                ? 'قفل الصرف مفعّل: يستخدم المجاني ورصيد اشتراكاتك الأسبوعية فقط ويمنع المفاتيح المدفوعة نهائياً (اضغط للسماح بالمفاتيح عند الحاجة)'
                : 'يبدأ بالمجاني ثم اشتراكاتك الأسبوعية، ويستأذنك قبل استخدام أي مفتاح API مدفوع (اضغط لقفل المفاتيح نهائياً)'
            }
            className={
              costLock === 'free-only'
                ? 'rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-400'
                : 'rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] text-amber-600 hover:bg-amber-500/20 dark:text-amber-400'
            }
          >
            {costLock === 'free-only' ? '🔒 مجاني + اشتراكاتي فقط' : '⚡ المفاتيح مسموحة (باستئذان)'}
          </button>
          {persona !== 'developer' && (
            <button
              type="button"
              onClick={() => setShowAdv((v) => !v)}
              className="flex items-center gap-1 rounded-full border border-outline bg-surface px-2.5 py-0.5 text-[11px] text-muted hover:bg-surface2 hover:text-fg"
            >
              <SlidersHorizontal size={11} />
              <span>{showAdv ? 'تبسيط' : 'خيارات متقدمة'}</span>
            </button>
          )}
          {advVisible && (
            <>
              <div className="flex overflow-hidden rounded-full border border-outline" role="radiogroup" aria-label="وضع المحادثة">
                {CHAT_MODES.map((b) => {
                  const on = activeChatMode(mode) === b.id
                  return (
                    <button key={b.id} type="button" role="radio" aria-checked={on} title={b.hint} onClick={() => onModeChange(b.mode)} className={`px-3 py-0.5 ${on ? 'bg-primary/20 font-medium text-primary' : 'bg-surface text-fg hover:bg-surface2'}`}>
                      {b.label}
                    </button>
                  )
                })}
              </div>
              {mode.kind === 'auto' && (
                <>
                  <span>المنفّذ:</span>
                  <select className="rounded-full border border-outline bg-surface px-2 py-0.5" value={roles.executor} title="المنفّذ: موديل من مزوّد عنده مفتاح، أو تلقائي" onChange={(e) => { setRolesUi({ ...roles, executor: e.target.value }); window.api.roles.set({ executor: e.target.value }).catch(() => undefined) }}>
                    <option value="auto">تلقائي</option>
                    {roleOptions(roleList)}
                  </select>
                  <span>المراجع:</span>
                  <select className="rounded-full border border-outline bg-surface px-2 py-0.5" value={roles.reviewer} title="المراجع: لازم يكون من عيلة مختلفة عن المنفّذ" onChange={(e) => { setRolesUi({ ...roles, reviewer: e.target.value }); window.api.roles.set({ reviewer: e.target.value }).catch(() => undefined) }}>
                    <option value="auto">تلقائي</option>
                    {roleOptions(roleList)}
                  </select>
                </>
              )}
              <span>التفكير:</span>
              <select
                className="rounded-full border border-outline bg-surface px-2 py-0.5"
                value={effort}
                title="مستوى التفكير لكل الجلسة، بينطبق على أي موديل بيدعمه"
                onChange={(e) => {
                  setEffortUi(e.target.value)
                  window.api.effort.set(e.target.value).catch(() => undefined)
                }}
              >
                <option value="auto">تلقائي</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="max">Max</option>
              </select>
              {mode.kind === 'council' && (mode.author || mode.critic) && (
                <>
                  <span>الكاتب:</span>
                  <select className="rounded-full border border-outline bg-surface px-2 py-0.5" value={mode.author ?? ''} onChange={(e) => onModeChange({ ...mode, author: e.target.value })}>
                    {picker.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label} ({p.tier === 'TIER_1_FREE' ? 'مجاني' : p.tier === 'SUBSCRIPTION' ? 'اشتراكك' : 'مدفوع'})
                    </option>
                  ))}
                  </select>
                  <span>الناقد:</span>
                  <select className="rounded-full border border-outline bg-surface px-2 py-0.5" value={mode.critic ?? ''} onChange={(e) => onModeChange({ ...mode, critic: e.target.value })}>
                    {picker.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label} ({p.tier === 'TIER_1_FREE' ? 'مجاني' : p.tier === 'SUBSCRIPTION' ? 'اشتراكك' : 'مدفوع'})
                    </option>
                  ))}
                  </select>
                </>
              )}
            </>
          )}
        </div>
        {prep > 0 && (
          <div className="mx-auto mb-1.5 flex max-w-3xl items-center gap-2 text-[11px] text-muted">
            <Loader2 size={12} className="animate-spin" />
            <span>عم يجهّز الملفات (تفريغ الصوت أو تحضير المرفق)…</span>
            <button
              type="button"
              onClick={cancelPrep}
              className="inline-flex items-center gap-1 rounded-full border border-outline px-2 py-0.5 text-[10px] text-fg hover:border-danger hover:text-danger"
            >
              <X size={10} /> إلغاء التحميل
            </button>
          </div>
        )}
        <div
          className={
            'mx-auto flex max-w-3xl flex-col rounded-3xl border bg-surface px-3 py-2 shadow-card focus-within:border-primary focus-within:shadow-glow ' +
            (dragOver ? 'border-primary' : 'border-outline')
          }
        >
          {atts.length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-2.5 border-b border-outline/60 pb-2.5 pt-1">
              {atts.map((a) =>
                a.kind === 'image' && a.previewUrl ? (
                  <div key={a.path} className="group/thumb relative h-16 w-16 shrink-0">
                    <img
                      src={a.previewUrl}
                      alt={a.name}
                      title={`${a.name} — اضغط للتكبير`}
                      onClick={() => setPreviewModal({ url: a.previewUrl!, name: a.name })}
                      className="h-full w-full cursor-zoom-in rounded-2xl border border-outline object-cover shadow-sm"
                    />
                    {a.pending && (
                      <span
                        title="جاري تحليل تفاصيل الصورة بالخلفية (يمكنك الإرسال أو الإلغاء فوراً)"
                        className="absolute bottom-1 start-1 flex h-4 w-4 items-center justify-center rounded-full bg-bg/85 text-primary shadow"
                      >
                        <Loader2 size={10} className="animate-spin" />
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={`إزالة ${a.name}`}
                      title="إزالة الصورة"
                      onClick={() => removeAtt(a.path)}
                      className="absolute -end-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full border border-outline bg-surface text-fg shadow hover:bg-danger hover:text-white"
                    >
                      <X size={11} />
                    </button>
                  </div>
                ) : (
                  <span key={a.path} title={a.note ?? a.path} className="flex items-center gap-1.5 rounded-2xl border border-outline bg-surface2 px-2.5 py-1.5 text-[11px]">
                    <Paperclip size={11} />
                    <span dir="ltr" className="max-w-[180px] truncate">
                      {a.name}
                    </span>
                    {a.note && !a.text && <span className="text-warning">⚠</span>}
                    {(a.kind === 'audio' || a.kind === 'video') && a.text && (
                      <>
                        <button
                          type="button"
                          disabled={minutesBusy}
                          onClick={() => void exportAudioMinutes(a, 'docx')}
                          title="تحويل التسجيل لمحضر اجتماع Word (DOCX)"
                          className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary hover:bg-primary/20 disabled:opacity-40"
                        >
                          {minutesBusy ? '…' : '📝 Word'}
                        </button>
                        <button
                          type="button"
                          disabled={minutesBusy}
                          onClick={() => void exportAudioMinutes(a, 'md')}
                          title="تصدير محضر الاجتماع كملف Markdown"
                          className="rounded-full border border-outline bg-bg px-1.5 py-0.5 text-[10px] hover:bg-surface disabled:opacity-40"
                        >
                          MD
                        </button>
                      </>
                    )}
                    <button type="button" aria-label="شيل المرفق" onClick={() => removeAtt(a.path)} className="rounded-full p-0.5 hover:bg-danger hover:text-white">
                      <X size={11} />
                    </button>
                  </span>
                )
              )}
              {minutesNote && (
                <div className={'flex items-center gap-2 rounded-full px-2.5 py-1 text-[11px] ' + (minutesNote.ok ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger')}>
                  <span>{minutesNote.text}</span>
                  {minutesNote.path && (
                    <button type="button" onClick={() => void window.api.files.open(minutesNote.path!)} className="underline">
                      فتح الملف
                    </button>
                  )}
                  <button type="button" onClick={() => setMinutesNote(null)} className="opacity-70 hover:opacity-100">
                    <X size={11} />
                  </button>
                </div>
              )}
            </div>
          )}
          <div className="flex items-end gap-2">
          <button
            onClick={() => void pickFiles()}
            title="إرفاق ملفات (صوت، Office، صور، PDF، نصوص...)"
            aria-label="إرفاق ملفات"
            className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface2"
          >
            <Paperclip size={18} />
          </button>
          {talk && active && (
            <div className="fixed bottom-36 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border border-outline bg-surface px-4 py-2 text-sm shadow-lg" dir="rtl">
              <span className={'h-2.5 w-2.5 rounded-full ' + (talk === 'listen' ? 'animate-pulse bg-danger' : talk === 'think' ? 'animate-pulse bg-amber-500' : 'bg-green-500')} />
              <span>{talk === 'listen' ? 'عم سمعك... احكي' : talk === 'think' ? 'عم فكّر...' : 'عم احكي...'}</span>
              {talk === 'speak' && <button onClick={() => skipSpeech.current?.()} className="rounded-full border border-outline px-2 py-0.5 text-xs hover:bg-surface2">تخطّى</button>}
              <button onClick={() => void toggleTalk()} className="rounded-full bg-danger px-2 py-0.5 text-xs text-white">وقّف المحادثة</button>
            </div>
          )}
          <button
            onClick={() => { const v = !wakeOn; setWakeOn(v); setWakeErr(''); try { localStorage.setItem('wakeWord', v ? '1' : '0') } catch { /* ignore */ } }}
            title={wakeErr || (wakeOn ? 'كلمة التنبيه شغّالة: قول «سعاد» وبفتح المحادثة الصوتية (اضغط لتطفيها)' + (wakeInfo ? ' — ' + wakeInfo : '') : 'شغّل كلمة التنبيه (محلي): قول «سعاد» لفتح المحادثة الصوتية')}
            aria-label="كلمة التنبيه"
            className={'mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ' + (wakeErr ? 'text-danger' : wakeOn ? 'bg-green-500 text-white' : 'text-muted hover:bg-surface2')}
          >
            <Ear size={18} />
          </button>
          <button
            onClick={() => void toggleTalk()}
            title={talk ? 'وقّف المحادثة الصوتية' : 'محادثة صوتية (احكي معي وبرد عليك بصوت)'}
            aria-label="محادثة صوتية"
            className={'mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ' + (talk ? 'bg-danger text-white' : 'text-muted hover:bg-surface2')}
          >
            <Headphones size={18} />
          </button>
          <button
            onClick={() => void toggleRec()}
            title={rec ? 'وقّف التسجيل وفرّغو لنص' : 'فويس نوت (بيتفرّغ محلياً بـ Whisper)'}
            aria-label="تسجيل صوت"
            className={'mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ' + (rec ? 'animate-pulse bg-danger text-white' : 'text-muted hover:bg-surface2')}
          >
            <Mic size={18} />
          </button>
          {(['image', 'video', 'audio'] as const).map((k) => (
            <button
              key={k}
              onClick={() => setMedia({ kind: k })}
              title={k === 'image' ? 'توليد صورة' : k === 'video' ? 'توليد فيديو' : 'توليد صوت'}
              aria-label={k === 'image' ? 'توليد صورة' : k === 'video' ? 'توليد فيديو' : 'توليد صوت'}
              className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface2"
            >
              {k === 'image' ? <ImageIcon size={18} /> : k === 'video' ? <VideoIcon size={18} /> : <AudioLines size={18} />}
            </button>
          ))}
          <textarea
            ref={taRef}
            rows={1}
            dir="auto"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={(e) => {
              const fs = Array.from(e.clipboardData.files)
              if (fs.length) {
                e.preventDefault()
                void addFiles(fs)
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void handleSend()
              }
            }}
            placeholder="اكتب طلبك هون…"
            title="Enter بيبعت · Shift+Enter سطر جديد"
            className="min-h-[40px] max-h-40 flex-1 resize-none self-center overflow-y-hidden bg-transparent px-1 py-2.5 text-sm leading-5 outline-none placeholder:truncate placeholder:text-muted"
          />
          {loading ? (
            <>
              {(input.trim() || atts.length > 0) && prep === 0 && (
                <button
                  onClick={() => setChoice(true)}
                  aria-label="ابعت رسالة أثناء الشغل"
                  title="ابعت رسالة أثناء الشغل (دغري أو بالطابور)"
                  className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-white"
                >
                  <ArrowUp size={18} />
                </button>
              )}
              <button
                onClick={handleStop}
                aria-label="وقّف"
                title="وقّف الطلب"
                className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-danger text-white"
              >
                <Square size={14} fill="currentColor" />
              </button>
            </>
          ) : (
            <>
              {input.trim().length > 2 && (
                <button
                  type="button"
                  disabled={enhancing}
                  onClick={() => void handleEnhance()}
                  title="✨ حسّن صياغة طلبي بذكاء"
                  aria-label="حسّن طلبي"
                  className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-primary/40 bg-primary/10 text-primary transition hover:bg-primary/20 disabled:opacity-40"
                >
                  {enhancing ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                </button>
              )}
              <button
                onClick={handleSend}
                disabled={(!input.trim() && !atts.length) || prep > 0}
                aria-label="ابعت"
                className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-white transition-opacity disabled:opacity-40"
              >
                <ArrowUp size={18} />
              </button>
            </>
          )}
          </div>
        </div>
        {enhanceErr && <div className="mx-auto mt-1 max-w-3xl text-xs text-danger">{enhanceErr}</div>}
        {(choice || queue.length > 0 || injected.length > 0) && (
          <div className="mt-2 flex flex-col gap-1 text-xs" dir="rtl">
            {choice && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-outline bg-surface px-3 py-2">
                <span>الشغّال لسا ماشي، شو بدك بهالرسالة؟</span>
                <button onClick={() => void sendNow()} className="rounded-full bg-primary px-3 py-1 text-white">
                  ابعتو دغري (بدون وقف)
                </button>
                <button onClick={queueIt} className="rounded-full border border-outline px-3 py-1 hover:bg-surface2">
                  استنّى يخلص الشغّال
                </button>
                <button onClick={() => setChoice(false)} className="px-2 text-muted">
                  إلغاء
                </button>
              </div>
            )}
            {injected.map((x, i) => (
              <div key={'inj' + i} className="flex items-center gap-2 rounded-lg bg-surface2 px-3 py-1">
                <Check size={12} className="text-green-600" />
                <span className="text-muted">انبعتت للشغّال:</span>
                <span className="flex-1 truncate">{x}</span>
              </div>
            ))}
            {queue.map((q, i) => (
              <div key={'q' + i} className="flex items-center gap-2 rounded-lg bg-surface2 px-3 py-1">
                <span className="text-muted">بالانتظار{queuePaused ? ' (متوقف)' : ''}:</span>
                <span className="flex-1 truncate">{q.typed}</span>
                {queuePaused && !loading && i === 0 && (
                  <button onClick={() => setQueuePaused(false)} className="rounded-full border border-outline px-2 py-0.5 hover:bg-surface">
                    كمّل الطابور
                  </button>
                )}
                <button onClick={() => setQueue((qq) => qq.filter((_, j) => j !== i))} aria-label="إلغاء" className="text-muted hover:text-danger">
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
        <StatusBar loading={loading} progress={progress} elapsed={elapsed} messages={messages} />
        {media && (
          <MediaPanel
            key={media.kind + (media.exclude ?? '')}
            kind={media.kind}
            initialPrompt={media.prompt}
            excludeId={media.exclude}
            onClose={() => setMedia(null)}
            onResult={(kind, prompt, r) => {
              if (!r.ok || !r.path) return
              const at = Date.now()
              const next: ChatMessage[] = [
                ...messages,
                { role: 'user', content: (kind === 'image' ? 'ولّد صورة: ' : kind === 'video' ? 'ولّد فيديو: ' : 'حوّل لصوت: ') + prompt, at },
                { role: 'assistant', content: encodeMediaMsg({ k: kind, p: r.path, m: r.model ?? '', i: r.modelId ?? '', q: prompt, c: r.color }), at }
              ]
              setMessages(next)
              void persist(next)
            }}
          />
        )}
        {previewModal && (
          <div
            data-side-overlay
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            onClick={() => setPreviewModal(null)}
          >
            <div className="relative max-h-[88vh] max-w-[90vw]" onClick={(e) => e.stopPropagation()}>
              <img src={previewModal.url} alt={previewModal.name} className="max-h-[82vh] max-w-full rounded-2xl border border-outline shadow-2xl" />
              <div className="mt-2 flex items-center justify-between text-xs text-white">
                <span dir="ltr" className="truncate">{previewModal.name}</span>
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  className="inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1 text-fg shadow"
                >
                  <X size={12} /> إغلاق
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
