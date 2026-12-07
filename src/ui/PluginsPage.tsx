import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { Download, Loader2, Plug, RefreshCw, Sparkles, Zap, CheckCircle2, Link2 } from 'lucide-react'
import { Chip, Empty, Hub, cardCls, ghostBtn, primaryBtn } from './components/ui'
import { AccountsPanel } from './AccountsPanel'
import { SkillsPage } from './SkillsPage'
import { MCPPage } from './MCPPage'

type EngStatus = Awaited<ReturnType<typeof window.api.engineAccounts.status>>
type DiscoveredPlugin = Awaited<ReturnType<typeof window.api.mcp.scanPlugins>>[number]

function QuickAiConnections({ onOpenModels }: { onOpenModels: () => void }): ReactElement {
  const [eng, setEng] = useState<EngStatus | null>(null)
  const [hasOR, setHasOR] = useState(false)
  const [hasHF, setHasHF] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState('')

  const refresh = useCallback(async () => {
    const [e, orK, hfK] = await Promise.all([
      window.api.engineAccounts.status(),
      window.api.getKey('OPENROUTER_API_KEY'),
      window.api.getKey('HUGGINGFACE_API_KEY')
    ])
    setEng(e)
    setHasOR(!!orK.trim())
    setHasHF(!!hfK.trim())
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const connectEngine = async (kind: 'claude' | 'codex' | 'gemini', title: string): Promise<void> => {
    setBusy(kind)
    setMsg('')
    try {
      const r = await window.api.engineAccounts.login(kind)
      setMsg(r.ok ? `انفتحت نافذة تسجيل الدخول لـ ${title} — كمّل التسجيل وبعدين اضغط تحديث.` : (r.error ?? 'تعذّر فتح نافذة الدخول'))
      setTimeout(() => void refresh(), 3500)
    } finally {
      setBusy(null)
    }
  }

  const connectOR = async (): Promise<void> => {
    setBusy('openrouter')
    setMsg('')
    try {
      const r = await window.api.openrouterOauth()
      setMsg(r.ok ? '✅ تم ربط OpenRouter تلقائياً!' : '❌ ' + (r.error ?? 'فشل الربط'))
      await refresh()
    } finally {
      setBusy(null)
    }
  }

  const cards = [
    {
      id: 'claude',
      title: 'Claude (اشتراك)',
      desc: eng?.claude.email || eng?.claude.plan || 'ربط اشتراك Pro / Max مباشرة',
      ok: !!eng?.claude.loggedIn,
      action: () => void connectEngine('claude', 'Claude')
    },
    {
      id: 'codex',
      title: 'ChatGPT / Codex',
      desc: eng?.codex.email || (eng?.codex.plan ? 'خطة ' + eng.codex.plan : 'ربط حساب ChatGPT Plus / Pro'),
      ok: !!eng?.codex.loggedIn,
      action: () => void connectEngine('codex', 'ChatGPT')
    },
    {
      id: 'gemini',
      title: 'Google Gemini',
      desc: eng?.gemini.email || eng?.gemini.plan || 'ربط حساب Google وAntigravity',
      ok: eng?.gemini.mode === 'subscription',
      action: () => void connectEngine('gemini', 'Google Gemini')
    },
    {
      id: 'openrouter',
      title: 'OpenRouter OAuth',
      desc: hasOR ? 'مربوط وجاهز للنماذج المجانية والسحابية' : 'ربط بنقرة واحدة عبر Google / GitHub',
      ok: hasOR,
      action: () => void connectOR()
    },
    {
      id: 'huggingface',
      title: 'Hugging Face',
      desc: hasHF ? 'مفتاح HF محفوظ وجاهز' : 'نماذج مجانية ووصف وتوليد صور',
      ok: hasHF,
      action: () => onOpenModels()
    }
  ] as const

  return (
    <section className={cardCls + ' mb-5 space-y-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles size={15} className="text-primary" /> ربط حسابات الذكاء الاصطناعي بنقرة
          </h3>
          <p className="text-xs text-muted">اتصل مباشرة بحسابات اشتراكك أو مزوّدات النماذج من هنا، أو افتح «إدارة النماذج» لضبط المفاتيح.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} onClick={() => void refresh()}>
            <RefreshCw size={12} /> تحديث
          </button>
          <button type="button" className={ghostBtn + ' border border-primary/40 text-xs text-primary'} onClick={onOpenModels}>
            إدارة المفاتيح والموديلات
          </button>
        </div>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((c) => (
          <div key={c.id} className="flex flex-col justify-between gap-2 rounded-xl border border-outline bg-surface2/50 p-3">
            <div>
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold">{c.title}</span>
                <Chip cls={c.ok ? 'bg-success/15 text-success' : 'bg-surface2 text-muted'}>{c.ok ? 'متصل ✓' : 'غير متصل'}</Chip>
              </div>
              <p dir="auto" className="mt-1 line-clamp-2 text-[11px] text-muted">{c.desc}</p>
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={c.action}
              className={(c.ok ? ghostBtn : primaryBtn) + ' w-full border border-outline py-1 text-center text-xs'}
            >
              {busy === c.id ? <Loader2 size={12} className="mx-auto animate-spin" /> : c.id === 'huggingface' ? (c.ok ? 'إدارة' : 'إضافة مفتاح') : c.ok ? 'تبديل / تحديث' : 'Connect'}
            </button>
          </div>
        ))}
      </div>
      {msg && <div className="text-xs text-primary">{msg}</div>}
    </section>
  )
}

function PluginBundlesTab({ onOpenConnect }: { onOpenConnect: () => void }): ReactElement {
  const [list, setList] = useState<DiscoveredPlugin[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | 'claude' | 'chatgpt' | 'gemini'>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [cardNotes, setCardNotes] = useState<Record<string, string>>({})

  const scan = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      setList(await window.api.mcp.scanPlugins())
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void scan()
  }, [scan])

  const installOne = async (ids: string[], label: string): Promise<void> => {
    const single = ids.length === 1 ? ids[0] : null
    setBusyId(single ?? '__all__')
    setMsg('')
    try {
      const r = await window.api.mcp.importPlugins(ids)
      const parts: string[] = []
      if (r.skills.length) parts.push(`+${r.skills.length} سكيل`)
      if (r.mcp.length) parts.push(`+${r.mcp.length} MCP (مفعّل)`)
      if (r.enabledExistingMcp?.length) parts.push(`تفعّل ${r.enabledExistingMcp.length} MCP`)
      const summary = parts.length
        ? `✅ تم التثبيت والتفعيل (${parts.join(' · ')})`
        : `✓ كل العناصر (${r.skippedSkills.length} سكيل${r.skippedMcp.length ? ` · ${r.skippedMcp.length} MCP` : ''}) مثبّتة ومفعّلة مسبقاً`
      if (single) setCardNotes((p) => ({ ...p, [single]: summary }))
      else setMsg(`✅ ${label}: ${summary}`)
      await scan(true)
    } finally {
      setBusyId(null)
    }
  }

  const shown = list.filter((p) => {
    if (filter === 'all') return true
    if (filter === 'claude') return /claude/i.test(p.origin)
    if (filter === 'chatgpt') return /chatgpt|codex/i.test(p.origin)
    return /google|gemini/i.test(p.origin)
  })

  return (
    <div className="space-y-4">
      <div className={cardCls + ' flex flex-wrap items-center justify-between gap-3'}>
        <div>
          <div className="text-sm font-semibold">حزم الإضافات المكتشفة من أدواتك على الجهاز</div>
          <p className="text-xs text-muted">يفحص حزم Plugins من Claude وChatGPT (Codex) وGoogle Gemini ويستورد ما فيها من Skills وسيرفرات MCP بنقرة.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} disabled={loading} onClick={() => void scan()}>
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> إعادة فحص
          </button>
          {shown.length > 0 && (
            <button
              type="button"
              className={primaryBtn + ' flex items-center gap-1 text-xs'}
              disabled={busyId !== null}
              onClick={() => void installOne(shown.map((p) => p.id), 'تثبيت الكل')}
            >
              <Zap size={13} /> {busyId === '__all__' ? 'جاري التثبيت…' : `تثبيت الكل (${shown.length})`}
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        {(
          [
            ['all', `الكل (${list.length})`],
            ['claude', 'Claude'],
            ['chatgpt', 'ChatGPT (Codex)'],
            ['gemini', 'Google Gemini']
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={'rounded-full px-3 py-1 ' + (filter === id ? 'bg-primary text-white' : 'border border-outline hover:bg-surface2')}
          >
            {label}
          </button>
        ))}
      </div>

      {msg && <div className="rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs">{msg}</div>}

      {loading ? (
        <div className="flex items-center gap-2 p-6 text-sm text-muted">
          <Loader2 size={16} className="animate-spin" /> جاري البحث عن الإضافات على جهازك…
        </div>
      ) : shown.length === 0 ? (
        <Empty text="ما لقيت حزم Plugins بهالفئة على جهازك." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((p) => {
            const cloudOnly = p.skills.length === 0 && p.mcp.length === 0 && p.remoteMcp > 0
            const note = cardNotes[p.id]
            return (
              <div key={p.id} className={cardCls + ' flex flex-col justify-between gap-3 ' + (p.installed ? 'border-success/40 bg-success/5' : '')}>
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <Plug size={14} className="shrink-0 text-primary" />
                        <span dir="ltr" className="truncate">{p.name}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <Chip>{p.origin}</Chip>
                        {p.version && <Chip>v{p.version}</Chip>}
                        {p.installed && <Chip cls="bg-success/15 text-success">✓ مثبّت ومفعّل</Chip>}
                        {cloudOnly && <Chip cls="bg-primary/10 text-primary">سيرفر سحابي (OAuth)</Chip>}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2.5 space-y-1 text-xs text-muted">
                    <div>⚡ السكيلز: {p.skills.length ? p.skills.slice(0, 4).join('، ') + (p.skills.length > 4 ? ` (+${p.skills.length - 4})` : '') : '—'}</div>
                    <div>🔌 سيرفرات MCP: {p.mcp.length ? p.mcp.join('، ') : p.remoteMcp ? `${p.remoteMcp} عن بُعد (ربط OAuth)` : '—'}</div>
                  </div>
                  {note && <div className="mt-2 rounded-lg bg-success/10 px-2.5 py-1.5 text-[11px] font-medium text-success">{note}</div>}
                </div>
                {cloudOnly ? (
                  <button
                    type="button"
                    onClick={onOpenConnect}
                    className={ghostBtn + ' flex w-full items-center justify-center gap-1 border border-outline text-xs'}
                  >
                    <Link2 size={13} /> فتح ربط الحسابات
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void installOne([p.id], p.name)}
                    className={
                      ghostBtn +
                      ' flex w-full items-center justify-center gap-1 border text-xs ' +
                      (p.installed ? 'border-success/40 bg-success/10 text-success' : 'border-primary/40 text-primary')
                    }
                  >
                    {p.installed ? <CheckCircle2 size={13} /> : <Download size={13} />}
                    {busyId === p.id ? 'جاري التثبيت…' : p.installed ? 'مثبّت ومفعّل (تحديث)' : 'تثبيت وتفعيل'}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function PluginsPage({ onOpenModels }: { onOpenModels: () => void }): ReactElement {
  const openConnect = (): void => {
    window.dispatchEvent(new CustomEvent('nerve:hub-tab', { detail: { key: 'nerve.plugins.tab', id: 'connect' } }))
  }
  return (
    <Hub
      title="الإضافات وربط الحسابات (Plugins)"
      subtitle="مركز موحّد لربط حساباتك بالمنصات، وتثبيت حزم Plugins والسكيلز وسيرفرات MCP"
      storageKey="nerve.plugins.tab"
      tabs={[
        {
          id: 'connect',
          label: '🔗 ربط الحسابات والخدمات',
          node: (
            <div>
              <QuickAiConnections onOpenModels={onOpenModels} />
              <AccountsPanel />
            </div>
          )
        },
        { id: 'bundles', label: '📦 حزم Plugins الجاهزة', node: <PluginBundlesTab onOpenConnect={openConnect} /> },
        { id: 'skills', label: '⚡ السكيلز (Skills)', node: <SkillsPage /> },
        { id: 'mcp', label: '🔌 سيرفرات MCP', node: <MCPPage /> }
      ]}
    />
  )
}
