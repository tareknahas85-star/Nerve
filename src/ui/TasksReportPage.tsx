import { Fragment, useEffect, useMemo, useState } from 'react'
import { Download, ExternalLink, RefreshCw } from 'lucide-react'
import type { ProjectInfo, TaskRowInfo } from '../preload/index.d'
import { useLang } from './language-context'

const TIER_AR: Record<TaskRowInfo['tier'], string> = { free: 'مجاني', cheap: 'رخيص', sub: 'اشتراكك', custom: 'مخصص', other: 'مدفوع/غير محدد' }
const TIER_EN: Record<TaskRowInfo['tier'], string> = { free: 'Free', cheap: 'Cheap', sub: 'Subscription', custom: 'Custom', other: 'Paid/Other' }
const fmtDur = (ms: number, isEn: boolean): string =>
  ms >= 60000
    ? Math.floor(ms / 60000) + (isEn ? 'm ' : 'د ') + Math.round((ms % 60000) / 1000) + (isEn ? 's' : 'ث')
    : ms > 0
      ? (ms / 1000).toFixed(1) + (isEn ? 's' : 'ث')
      : '-'
const fmtTime = (t: number, isEn: boolean): string =>
  t ? new Date(t).toLocaleString(isEn ? 'en-US' : 'ar', { dateStyle: 'short', timeStyle: 'short' }) : '-'
const fmtCost = (c: number): string => (c > 0 ? '$' + (c < 0.01 ? c.toFixed(4) : c.toFixed(2)) : '-')
const dayKey = (t: number): string => new Date(t).toISOString().slice(0, 10)
const csvCell = (v: string | number): string => '"' + String(v).replace(/"/g, '""') + '"'

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="rounded-card border border-outline/90 bg-surface/95 p-3.5 text-center shadow-card">
      <div className={'text-xl font-semibold ' + (tone ?? '')}>{value}</div>
      <div className="mt-0.5 text-[11px] text-muted">{label}</div>
    </div>
  )
}

function RadialRing({ pct }: { pct: number }) {
  const clamped = Math.min(100, Math.max(0, Math.round(pct)))
  const r = 18
  const c = 2 * Math.PI * r
  const off = c - (clamped / 100) * c
  return (
    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
      <svg viewBox="0 0 44 44" className="h-12 w-12 -rotate-90">
        <circle cx="22" cy="22" r={r} fill="none" stroke="rgb(var(--surface2))" strokeWidth="4.5" />
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="rgb(var(--secondary))"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={off}
        />
      </svg>
      <span className="absolute text-[10px] font-bold tabular-nums text-fg">{clamped}%</span>
    </div>
  )
}

const sel = 'rounded-full border border-outline bg-surface px-3 py-1.5 text-xs outline-none'

type QuotaSnap = Awaited<ReturnType<typeof window.api.quota.dashboard>>

const minsLeft = (until: number): number => Math.max(1, Math.ceil((until - Date.now()) / 60000))

export function TasksReportPage({ onOpenConv }: { onOpenConv?: (id: string) => void }) {
  const { isEn, tr } = useLang()
  const tierMap = isEn ? TIER_EN : TIER_AR
  const [rows, setRows] = useState<TaskRowInfo[] | null>(null)
  const [quota, setQuota] = useState<QuotaSnap | null>(null)
  const [projects, setProjects] = useState<ProjectInfo[]>([])
  const [open, setOpen] = useState<number | null>(null)
  const [q, setQ] = useState('')
  const [proj, setProj] = useState('all')
  const [model, setModel] = useState('all')
  const [period, setPeriod] = useState<'7' | '30' | 'all'>('all')
  const [status, setStatus] = useState<'all' | 'esc' | 'fail'>('all')
  const [budget, setBudget] = useState(0)
  const [note, setNote] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const load = (): void => {
    window.api.report.tasks().then((r) => {
      setNow(Date.now())
      setRows(r)
    }).catch(() => setRows([]))
    window.api.quota.dashboard().then(setQuota).catch(() => undefined)
    window.api.projects.list().then((r) => setProjects(r.projects)).catch(() => undefined)
    window.api.report.budget().then(setBudget).catch(() => undefined)
  }
  useEffect(load, [])

  const all = useMemo(() => rows ?? [], [rows])
  const models = useMemo(() => [...new Set(all.map((r) => r.model))].sort(), [all])
  const list = useMemo(() => {
    const since = period === 'all' ? 0 : now - Number(period) * 86400000
    const s = q.trim().toLowerCase()
    return all.filter(
      (r) =>
        r.at >= since &&
        (proj === 'all' || (proj === 'none' ? !r.projectId : r.projectId === proj)) &&
        (model === 'all' || r.model === model) &&
        (status === 'all' || (status === 'esc' ? r.escalated : r.failures > 0)) &&
        (!s || (r.prompt + ' ' + r.convTitle + ' ' + r.model).toLowerCase().includes(s))
    )
  }, [all, q, proj, model, period, status, now])

  const free = list.filter((r) => r.tier === 'free').length
  const esc = list.filter((r) => r.escalated).length
  const withFail = list.filter((r) => r.failures > 0).length
  const timed = list.filter((r) => r.totalMs > 0)
  const avg = timed.length ? timed.reduce((s, r) => s + r.totalMs, 0) / timed.length : 0
  const totalCost = list.reduce((s, r) => s + r.cost, 0)
  const unknownCost = list.filter((r) => !r.costKnown).length
  const monthKey = new Date().toISOString().slice(0, 7)
  const monthCost = all.filter((r) => dayKey(r.at).startsWith(monthKey)).reduce((s, r) => s + r.cost, 0)
  const overBudget = budget > 0 && monthCost >= budget
  const nearBudget = budget > 0 && monthCost >= budget * 0.8

  const byModel = new Map<string, number>()
  list.forEach((r) => byModel.set(r.model, (byModel.get(r.model) ?? 0) + 1))
  const top = [...byModel.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)

  // failures: every model in "tried" except the last one (the one that finally answered) counts as a failed attempt
  const fails = useMemo(() => {
    const m = new Map<string, { fail: number; seen: number }>()
    list.forEach((r) => {
      r.tried.forEach((t, i) => {
        const e = m.get(t) ?? { fail: 0, seen: 0 }
        e.seen++
        if (i < r.tried.length - 1) e.fail++
        m.set(t, e)
      })
    })
    return [...m.entries()].filter(([, v]) => v.fail > 0).sort((a, b) => b[1].fail - a[1].fail).slice(0, 5)
  }, [list])

  // last 14 days: tasks / free tasks / escalations
  const days = useMemo(() => {
    const out: { k: string; n: number; free: number; esc: number }[] = []
    for (let i = 13; i >= 0; i--) out.push({ k: dayKey(now - i * 86400000), n: 0, free: 0, esc: 0 })
    all.forEach((r) => {
      const d = out.find((x) => x.k === dayKey(r.at))
      if (!d) return
      d.n++
      if (r.tier === 'free') d.free++
      if (r.escalated) d.esc++
    })
    return out
  }, [all, now])
  const maxDay = Math.max(1, ...days.map((d) => d.n))

  const exportCsv = async (): Promise<void> => {
    const head = isEn
      ? ['Time', 'Conversation', 'Prompt', 'Model', 'Tier', 'Duration (s)', 'Attempts', 'Failures', 'Tokens', 'Est. Cost $', 'Tools']
      : ['الوقت', 'المحادثة', 'الطلب', 'الموديل', 'الفئة', 'المدة (ث)', 'محاولات', 'فشل', 'توكنز', 'تكلفة تقديرية $', 'أدوات']
    const lines = [head.map(csvCell).join(',')]
    list.forEach((r) =>
      lines.push([fmtTime(r.at, isEn), r.convTitle, r.prompt, r.model, tierMap[r.tier], (r.totalMs / 1000).toFixed(1), r.tried.join(' > '), r.failures, r.tokens, r.cost.toFixed(5), r.tools.join(' ')].map(csvCell).join(','))
    )
    const res = await window.api.report.export(lines.join('\r\n'))
    setNote(res.ok ? tr('انحفظ: ', 'Saved: ') + res.path : tr('انلغى التصدير', 'Export cancelled'))
  }
  const saveBudget = (v: string): void => {
    const n = Math.max(0, Number(v) || 0)
    window.api.report.budget(n).then(setBudget).catch(() => undefined)
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl space-y-4 p-6">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold">{tr('تقرير المهام', 'Tasks Report')}</h2>
            <p className="text-xs text-muted">
              {tr(
                `${list.length} من ${all.length} رد: مين نفّذ، قديش طوّل، وين فشل وصعّد.`,
                `${list.length} of ${all.length} replies: who ran it, how long it took, where it failed and escalated.`
              )}
            </p>
          </div>
          <div className="flex gap-2">
            <button onClick={exportCsv} disabled={!list.length} className="flex items-center gap-1 rounded-full border border-outline px-3 py-1.5 text-xs hover:bg-surface2 disabled:opacity-40">
              <Download size={13} /> {tr('تصدير CSV', 'Export CSV')}
            </button>
            <button onClick={load} className="flex items-center gap-1 rounded-full border border-outline px-3 py-1.5 text-xs hover:bg-surface2">
              <RefreshCw size={13} /> {tr('تحديث', 'Refresh')}
            </button>
          </div>
        </div>
        {note && <div className="text-[11px] text-muted">{note}</div>}

        {quota && (
          <div className="space-y-3.5 rounded-card border border-outline/90 bg-surface/95 p-5 shadow-card backdrop-blur-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">{tr('لوحة الحصص والمفاتيح الموحّدة', 'Unified Quotas & Keys Dashboard')}</h3>
                <p className="text-[11px] text-muted">
                  {tr('ملخص لحظي لاستهلاك اليوم واشتراكاتك وحالة التبريد · الحارس العام:', 'Live summary of today’s usage, subscriptions, and cooldown status · Global guard:')}{' '}
                  <b>{quota.freeOnly ? tr('مجاني فقط', 'Free only') : tr('يسمح بالمدفوع عند الحاجة', 'Allows paid when needed')}</b>
                </p>
              </div>
              {(quota.health.blocked.length > 0 || quota.health.limited.length > 0 || quota.health.freeLimitedUntil > now) && (
                <button
                  type="button"
                  onClick={async () => {
                    const h = await window.api.quota.clearBlocks()
                    setQuota((prev) => (prev ? { ...prev, health: h, free: { ...prev.free, limited: false } } : prev))
                  }}
                  className="rounded-full border border-warning/40 bg-warning/10 px-3 py-1 text-xs text-warning hover:bg-warning/20"
                >
                  {tr(
                    `🔄 إعادة تفعيل الكل (${quota.health.blocked.length + quota.health.limited.length})`,
                    `🔄 Re-enable All (${quota.health.blocked.length + quota.health.limited.length})`
                  )}
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-outline/80 bg-bg/75 p-3.5 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-muted">{tr('المجاني اليومي (OpenRouter)', 'Daily Free (OpenRouter)')}</div>
                  <div className="mt-1 text-base font-bold tabular-nums">
                    {quota.free.count} / {quota.free.limit}
                  </div>
                  <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] ${quota.free.limited ? 'bg-danger/15 text-danger' : 'bg-secondary/15 text-secondary'}`}>
                    {quota.free.limited ? tr('محدود', 'Limited') : tr('متاح', 'Available')}
                  </span>
                </div>
                <RadialRing pct={(quota.free.count / Math.max(1, quota.free.limit)) * 100} />
              </div>

              <div className="rounded-2xl border border-outline/80 bg-bg/75 p-3.5 text-xs">
                <div className="flex items-center justify-between font-medium">
                  <span>{tr('اشتراك Claude', 'Claude Subscription')}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] ${quota.subscriptions.claude.loggedIn ? 'border border-secondary/30 bg-secondary/15 text-secondary' : 'bg-surface2 text-muted'}`}>
                    {quota.subscriptions.claude.loggedIn ? tr('متصل ✓', 'Connected ✓') : tr('غير متصل', 'Disconnected')}
                  </span>
                </div>
                <div className="mt-1.5 text-base font-bold tabular-nums">
                  {tr(
                    `${quota.subscriptions.claude.usage.runs} طلب · ${Math.round(quota.subscriptions.claude.usage.minutes)} د`,
                    `${quota.subscriptions.claude.usage.runs} runs · ${Math.round(quota.subscriptions.claude.usage.minutes)} m`
                  )}
                </div>
                {quota.subscriptions.claude.usage.pct !== null && (
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface2">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: Math.min(100, Math.round(quota.subscriptions.claude.usage.pct)) + '%',
                        background: 'linear-gradient(to left, rgb(var(--primary)), rgb(var(--highlight)))'
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-outline/80 bg-bg/75 p-3.5 text-xs">
                <div className="flex items-center justify-between font-medium">
                  <span>Google Gemini</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] ${quota.subscriptions.gemini.loggedIn ? 'border border-secondary/30 bg-secondary/15 text-secondary' : 'bg-surface2 text-muted'}`}>
                    {quota.subscriptions.gemini.loggedIn ? tr('متصل ✓', 'Connected ✓') : tr('غير متصل', 'Disconnected')}
                  </span>
                </div>
                <div className="mt-1.5 text-base font-bold tabular-nums">
                  {tr(
                    `${quota.subscriptions.gemini.runsToday} طلب · ${Math.round(quota.subscriptions.gemini.minutesToday)} د`,
                    `${quota.subscriptions.gemini.runsToday} runs · ${Math.round(quota.subscriptions.gemini.minutesToday)} m`
                  )}
                </div>
                <div className="mt-1 text-[10px] text-muted">{tr('استخدام اليوم', 'Used today')}</div>
              </div>

              <div className="rounded-2xl border border-outline/80 bg-bg/75 p-3.5 text-xs">
                <div className="flex items-center justify-between font-medium">
                  <span>ChatGPT / Codex</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] ${quota.subscriptions.codex.loggedIn ? 'border border-secondary/30 bg-secondary/15 text-secondary' : 'bg-surface2 text-muted'}`}>
                    {quota.subscriptions.codex.loggedIn ? tr('متصل ✓', 'Connected ✓') : tr('غير متصل', 'Disconnected')}
                  </span>
                </div>
                <div className="mt-1.5 text-base font-bold tabular-nums">
                  {tr(
                    `${quota.subscriptions.codex.runsToday} طلب · ${Math.round(quota.subscriptions.codex.minutesToday)} د`,
                    `${quota.subscriptions.codex.runsToday} runs · ${Math.round(quota.subscriptions.codex.minutesToday)} m`
                  )}
                </div>
                <div className="mt-1 text-[10px] text-muted">{tr('استخدام اليوم', 'Used today')}</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {quota.keys.map((k) => (
                <span
                  key={k.id}
                  className={
                    'rounded-full border px-2.5 py-1 ' +
                    (k.configured ? 'border-secondary/35 bg-secondary/10 text-secondary' : 'border-outline bg-bg text-muted')
                  }
                >
                  {k.label}: {k.configured ? tr('✓ مفعّل', '✓ Active') : tr('غير مضاف', 'Not added')}
                  {k.runs7d > 0 ? tr(` (${k.runs7d} بـ 7 أيام)`, ` (${k.runs7d} in 7d)`) : ''}
                </span>
              ))}
            </div>

            {(quota.health.blocked.length > 0 || quota.health.limited.length > 0) && (
              <div className="flex flex-wrap gap-1.5 text-[11px] text-warning">
                {quota.health.blocked.slice(0, 6).map((b) => (
                  <span key={'b-' + b.id} className="rounded-lg border border-warning/30 bg-warning/10 px-2 py-0.5">
                    {tr(`⛔ ${b.id} (باقي ${minsLeft(b.until)} د)`, `⛔ ${b.id} (${minsLeft(b.until)}m left)`)}
                  </span>
                ))}
                {quota.health.limited.slice(0, 6).map((l) => (
                  <span key={'l-' + l.id} className="rounded-lg border border-outline bg-bg px-2 py-0.5 text-muted">
                    {tr(`⏳ ${l.id} (تهدئة ${minsLeft(l.until)} د)`, `⏳ ${l.id} (cooldown ${minsLeft(l.until)}m)`)}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('بحث بالطلب أو المحادثة أو الموديل…', 'Search by prompt, conversation, or model…')} className={sel + ' min-w-[220px] flex-1'} />
          <select value={proj} onChange={(e) => setProj(e.target.value)} className={sel}>
            <option value="all">{tr('كل المشاريع', 'All Projects')}</option>
            <option value="none">{tr('بدون مشروع', 'No Project')}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select value={model} onChange={(e) => setModel(e.target.value)} className={sel} dir="ltr">
            <option value="all">{tr('كل الموديلات', 'All Models')}</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select value={period} onChange={(e) => setPeriod(e.target.value as '7' | '30' | 'all')} className={sel}>
            <option value="all">{tr('كل الفترة', 'All Time')}</option>
            <option value="7">{tr('آخر 7 أيام', 'Last 7 Days')}</option>
            <option value="30">{tr('آخر 30 يوم', 'Last 30 Days')}</option>
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value as 'all' | 'esc' | 'fail')} className={sel}>
            <option value="all">{tr('كل الحالات', 'All Statuses')}</option>
            <option value="esc">{tr('المصعّدة بس', 'Escalated Only')}</option>
            <option value="fail">{tr('فيها فشل', 'With Failures')}</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Stat label={tr('مهام', 'Tasks')} value={list.length} />
          <Stat label={tr('نفّذها موديل مجاني', 'Free Model Runs')} value={free} tone="text-success" />
          <Stat label={tr('صعّدت لموديل تاني', 'Escalated')} value={esc} tone={esc ? 'text-warning' : ''} />
          <Stat label={tr('متوسط الوقت', 'Avg Duration')} value={fmtDur(avg, isEn)} />
          <Stat label={unknownCost ? tr(`تكلفة تقديرية (+${unknownCost} بدون سعر)`, `Est. Cost (+${unknownCost} unpriced)`) : tr('تكلفة تقديرية', 'Est. Cost')} value={totalCost > 0 ? fmtCost(totalCost) : unknownCost ? tr('غير معروفة', 'Unknown') : '$0'} />
        </div>
        {withFail > 0 && <div className="text-[11px] text-warning">{tr(`${withFail} مهمة فيها محاولات فاشلة قبل ما تنجح.`, `${withFail} tasks had failed attempts before succeeding.`)}</div>}

        <div className={'flex flex-wrap items-center gap-3 rounded-card border bg-surface p-3 text-xs shadow-card ' + (overBudget ? 'border-danger' : nearBudget ? 'border-warning' : 'border-outline')}>
          <span className="font-medium">{tr('ميزانية الشهر (تقديرية)', 'Monthly Budget (Est.)')}</span>
          <span>
            {tr('الصرف هالشهر:', 'Spent this month:')} <b>{fmtCost(monthCost) === '-' ? '$0' : fmtCost(monthCost)}</b>
          </span>
          <label className="flex items-center gap-1">
            {tr('الحد $', 'Limit $')}
            <input type="number" min={0} step={1} defaultValue={budget || ''} key={budget} onBlur={(e) => saveBudget(e.target.value)} placeholder={tr('0 = بدون حد', '0 = no limit')} className={sel + ' w-24'} dir="ltr" />
          </label>
          {overBudget && <span className="text-danger">{tr('وصلت الحد!', 'Limit reached!')}</span>}
          {!overBudget && nearBudget && <span className="text-warning">{tr('قربت من الحد (80%+)', 'Near limit (80%+)')}</span>}
          <span className="text-[11px] text-muted">{tr('محسوبة من التوكنز × سعر الموديل بالكتالوج؛ الاشتراك والمجاني = 0.', 'Calculated from tokens × catalog model price; subscription & free = 0.')}</span>
        </div>

        <div className="rounded-card border border-outline bg-surface p-3 text-xs shadow-card">
          <div className="mb-2 flex items-center justify-between font-medium">
            <span>{tr('آخر 14 يوم (مهام يومية)', 'Last 14 Days (Daily Tasks)')}</span>
            <span className="flex gap-3 text-[11px] font-normal text-muted">
              <span><span className="me-1 inline-block h-2 w-2 rounded-sm bg-success" />{tr('مجاني', 'Free')}</span>
              <span><span className="me-1 inline-block h-2 w-2 rounded-sm bg-primary" />{tr('غيره', 'Other')}</span>
              <span><span className="me-1 inline-block h-2 w-2 rounded-sm bg-warning" />{tr('تصعيد', 'Escalated')}</span>
            </span>
          </div>
          <div className="flex h-24 items-end gap-1.5">
            {days.map((d) => (
              <div key={d.k} className="flex flex-1 flex-col items-center justify-end gap-0.5" title={tr(`${d.k}: ${d.n} مهمة، ${d.free} مجانية، ${d.esc} تصعيد`, `${d.k}: ${d.n} tasks, ${d.free} free, ${d.esc} escalated`)}>
                <div className="flex w-full flex-col justify-end" style={{ height: Math.round((d.n / maxDay) * 80) + 'px' }}>
                  <div className="w-full bg-primary" style={{ flex: d.n - d.free }} />
                  <div className="w-full bg-success" style={{ flex: d.free }} />
                </div>
                <div className={'h-1 w-full rounded-full ' + (d.esc ? 'bg-warning' : 'bg-transparent')} />
                <span className="text-[9px] text-muted">{d.k.slice(8)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {top.length > 0 && (
            <div className="rounded-card border border-outline bg-surface p-3 text-xs shadow-card">
              <div className="mb-2 font-medium">{tr('أكتر الموديلات استعمالاً', 'Most Used Models')}</div>
              <div className="space-y-1.5">
                {top.map(([m, n]) => (
                  <div key={m} className="flex items-center gap-2">
                    <span dir="ltr" className="w-40 truncate text-start">
                      {m}
                    </span>
                    <div className="h-2 flex-1 rounded-full bg-surface2">
                      <div className="h-2 rounded-full bg-primary" style={{ width: Math.max(4, (n / top[0][1]) * 100) + '%' }} />
                    </div>
                    <span className="w-6 text-end text-muted">{n}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="rounded-card border border-outline bg-surface p-3 text-xs shadow-card">
            <div className="mb-2 font-medium">{tr('أكتر موديلات فشلت قبل ما يتصعّد', 'Models with Most Pre-Escalation Failures')}</div>
            {fails.length === 0 ? (
              <div className="text-muted">{tr('ما في فشل بهالفلتر', 'No failures in this filter')}</div>
            ) : (
              <div className="space-y-1.5">
                {fails.map(([m, v]) => (
                  <div key={m} className="flex items-center gap-2">
                    <span dir="ltr" className="w-40 truncate text-start">
                      {m}
                    </span>
                    <div className="h-2 flex-1 rounded-full bg-surface2">
                      <div className="h-2 rounded-full bg-warning" style={{ width: Math.max(4, (v.fail / fails[0][1].fail) * 100) + '%' }} />
                    </div>
                    <span className="w-14 text-end text-muted">
                      {v.fail}/{v.seen}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="overflow-hidden rounded-card border border-outline bg-surface shadow-card">
          <table className="w-full text-start text-xs">
            <thead className="bg-surface2 text-muted">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{tr('الوقت', 'Time')}</th>
                <th className="px-3 py-2 text-start font-medium">{tr('الطلب', 'Prompt')}</th>
                <th className="px-3 py-2 text-start font-medium">{tr('الموديل', 'Model')}</th>
                <th className="px-3 py-2 text-start font-medium">{tr('الفئة', 'Tier')}</th>
                <th className="px-3 py-2 text-start font-medium">{tr('المدة', 'Duration')}</th>
                <th className="px-3 py-2 text-start font-medium">{tr('التكلفة', 'Cost')}</th>
                <th className="px-3 py-2 text-start font-medium">{tr('الحالة', 'Status')}</th>
              </tr>
            </thead>
            <tbody>
              {rows === null && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-muted">
                    {tr('عم يحمّل…', 'Loading…')}
                  </td>
                </tr>
              )}
              {rows && !list.length && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-muted">
                    {tr('ما في مهام مطابقة.', 'No matching tasks.')}
                  </td>
                </tr>
              )}
              {list.map((r, i) => (
                <Fragment key={i}>
                  <tr onClick={() => setOpen(open === i ? null : i)} className="cursor-pointer border-t border-outline hover:bg-surface2">
                    <td className="whitespace-nowrap px-3 py-2">{fmtTime(r.at, isEn)}</td>
                    <td className="max-w-[260px] truncate px-3 py-2" title={r.prompt}>
                      {r.prompt || r.convTitle}
                    </td>
                    <td dir="ltr" className="max-w-[200px] truncate px-3 py-2 text-start">
                      {r.model}
                    </td>
                    <td className="px-3 py-2">{tierMap[r.tier]}</td>
                    <td className="whitespace-nowrap px-3 py-2">{fmtDur(r.totalMs, isEn)}</td>
                    <td className="whitespace-nowrap px-3 py-2">{r.costKnown ? fmtCost(r.cost) : tr('بدون سعر', 'Unpriced')}</td>
                    <td className="px-3 py-2">
                      {r.escalated ? <span className="text-warning">{tr(`صعّد (${r.tried.length} محاولات)`, `Escalated (${r.tried.length} tries)`)}</span> : r.failures > 0 ? <span className="text-warning">{tr(`${r.failures} فشل`, `${r.failures} failed`)}</span> : <span className="text-success">{tr('نجح', 'OK')}</span>}
                    </td>
                  </tr>
                  {open === i && (
                    <tr className="border-t border-outline bg-bg">
                      <td colSpan={7} className="space-y-1 px-3 py-2 text-[11px] text-muted">
                        <div className="flex items-center gap-2">
                          <span>{tr('المحادثة:', 'Conversation:')} {r.convTitle}</span>
                          {onOpenConv && (
                            <button onClick={() => onOpenConv(r.convId)} className="flex items-center gap-1 rounded-full border border-outline px-2 py-0.5 text-primary hover:bg-surface2">
                              <ExternalLink size={11} /> {tr('افتح المحادثة', 'Open Chat')}
                            </button>
                          )}
                        </div>
                        {r.tried.length > 0 && (
                          <div dir="ltr" className="text-start">
                            {tr('المحاولات:', 'Attempts:')} {r.tried.join(' → ')}
                          </div>
                        )}
                        <div>{tr('الأدوات:', 'Tools:')} {r.tools.length ? r.tools.join(tr('، ', ', ')) : '-'}</div>
                        <div>{tr('التوكنز:', 'Tokens:')} {r.tokens || '-'}</div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
