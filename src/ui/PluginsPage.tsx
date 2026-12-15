import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { Download, Loader2, Plug, RefreshCw, Sparkles, Zap, CheckCircle2, Link2, FolderGit2, Terminal, FolderOpen, Trash2, Play, MessageSquare } from 'lucide-react'
import { Chip, Empty, Hub, cardCls, ghostBtn, inputCls, primaryBtn } from './components/ui'
import { askConfirm } from './components/confirm-bus'
import { AccountsPanel } from './AccountsPanel'
import { SkillsPage } from './SkillsPage'
import { MCPPage } from './MCPPage'
import { formatSyncTime } from './provider-models-utils'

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
          <button
            type="button"
            className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'}
            onClick={() => window.dispatchEvent(new CustomEvent('nerve:hub-tab', { detail: { key: 'nerve.plugins.tab', id: 'repos' } }))}
          >
            <FolderGit2 size={13} /> تثبيت من GitHub
          </button>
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

type InstalledRepoInfo = Awaited<ReturnType<typeof window.api.repos.list>>[number]

const REPO_KIND_META: Record<InstalledRepoInfo['kind'], { label: string; cls: string }> = {
  mcp: { label: '🔌 MCP', cls: 'bg-primary/15 text-primary' },
  plugin: { label: '⚡ حزمة Skills', cls: 'bg-success/15 text-success' },
  cli: { label: '🛠️ أداة CLI', cls: 'bg-warning/15 text-warning' },
  app: { label: '🚀 مشروع / تطبيق', cls: 'bg-surface2 text-muted' }
}

function buildRepoPrompt(repo: InstalledRepoInfo): string {
  if (repo.skills.includes('security-audit')) return 'استخدم سكيل security-audit واعمل فحص أمني شامل للمشروع المفتوح'
  if (repo.mcpServers.includes('rea')) return 'استخدم أداة MCP (rea) واعرضلي الأدوات المتاحة فيها وكيف نقدر نحلل برنامج'
  if (repo.mcpServers.length) return `استخدم أداة MCP (${repo.mcpServers[0]}) واعرضلي الأدوات المتاحة فيها وكيف أستخدمها`
  if (repo.skills.length) return `استخدم سكيل ${repo.skills[0]} ونفّذ فحص سريع للمهمة الحالية`
  return `افحص المستودع ${repo.id} واشرحلي كيف أستفيد منو`
}

function GitHubReposTab(): ReactElement {
  const [url, setUrl] = useState('')
  const [repos, setRepos] = useState<InstalledRepoInfo[]>([])
  const [enabledMcps, setEnabledMcps] = useState<Set<string>>(() => new Set())
  const [enabledSkills, setEnabledSkills] = useState<Set<string>>(() => new Set())
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [mcpNotes, setMcpNotes] = useState<Record<string, { ok: boolean; text: string }>>({})

  const load = useCallback(async () => {
    const [rList, mList, sList] = await Promise.all([
      window.api.repos.list(),
      window.api.mcp.list().catch(() => []),
      window.api.skills.list().catch(() => [])
    ])
    setRepos(rList)
    setEnabledMcps(new Set(mList.filter((m) => m.enabled !== false).map((m) => m.name)))
    setEnabledSkills(new Set(sList.filter((s) => s.enabled).map((s) => s.name)))
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const install = async (targetUrl?: string): Promise<void> => {
    const raw = (targetUrl ?? url).trim()
    if (!raw) return
    setBusy('install')
    setMsg('')
    try {
      const r = await window.api.repos.install(raw)
      if (!r.ok) {
        setMsg('❌ ' + (r.error ?? 'فشل تثبيت المستودع'))
      } else {
        setMsg(r.summary ?? '✅ تم التثبيت والتفعيل')
        if (!targetUrl) setUrl('')
        await load()
      }
    } finally {
      setBusy(null)
    }
  }

  const updateRepo = async (id: string): Promise<void> => {
    setBusy('upd:' + id)
    setMsg('')
    try {
      const r = await window.api.repos.update(id)
      setMsg(r.ok ? (r.summary ?? '✅ تم التحديث') : '❌ ' + (r.error ?? 'فشل التحديث'))
      if (r.ok) await load()
    } finally {
      setBusy(null)
    }
  }

  const removeRepo = async (repo: InstalledRepoInfo): Promise<void> => {
    if (!(await askConfirm(`بدك تحذف المستودع ${repo.id} وكل السيرفرات والسكيلز المرتبطة فيه؟`))) return
    setBusy('del:' + repo.id)
    setMsg('')
    try {
      const r = await window.api.repos.remove(repo.id)
      setMsg(r.ok ? `🗑️ تم حذف ${repo.id} بنظافة.` : '❌ ' + (r.error ?? 'فشل الحذف'))
      await load()
    } finally {
      setBusy(null)
    }
  }

  const testMcp = async (repo: InstalledRepoInfo): Promise<void> => {
    const srv = repo.mcpServers[0]
    if (!srv) return
    setBusy('test:' + repo.id)
    try {
      const r = await window.api.mcp.test(srv)
      setMcpNotes((p) => ({ ...p, [repo.id]: { ok: r.ok, text: r.message } }))
    } finally {
      setBusy(null)
    }
  }

  const openWs = async (repo: InstalledRepoInfo): Promise<void> => {
    const r = await window.api.repos.openWorkspace(repo.id)
    setMsg(r.ok ? `📁 تمت إضافة «${r.project?.name ?? repo.name}» وتفعيله في مساحات العمل` : '❌ ' + (r.error ?? 'فشل الفتح'))
    if (r.ok) await load()
  }

  return (
    <div className="space-y-4">
      <div className={cardCls + ' space-y-3'}>
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <FolderGit2 size={16} className="text-primary" />
            <span>تثبيت وتشغيل مستودع من GitHub</span>
          </div>
          <p className="mt-0.5 text-xs text-muted">
            الصق رابط أي مستودع (مثل <span dir="ltr" className="font-mono">https://github.com/morluto/rea</span> أو <span dir="ltr" className="font-mono">owner/repo</span>) — نيرف بينسخو بمجلد معزول، بيثبّت اعتماداتو وبيفعّل الـ MCP والسكيلز تلقائياً.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            dir="ltr"
            className={inputCls + ' min-w-[240px] flex-1 font-mono text-xs'}
            placeholder="https://github.com/morluto/rea"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && url.trim() && busy === null) void install()
            }}
          />
          <button type="button" className={primaryBtn + ' flex items-center gap-1.5 text-xs'} disabled={busy !== null || !url.trim()} onClick={() => void install()}>
            {busy === 'install' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            {busy === 'install' ? 'جاري التثبيت…' : 'تثبيت وتفعيل'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>مثال سريع:</span>
          <button
            type="button"
            dir="ltr"
            className={ghostBtn + ' border border-outline px-2.5 py-0.5 font-mono text-[11px]'}
            disabled={busy !== null}
            onClick={() => setUrl('https://github.com/morluto/rea')}
          >
            morluto/rea
          </button>
        </div>
      </div>

      {msg && <div className="rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs">{msg}</div>}

      {repos.length === 0 ? (
        <Empty text="ما في مستودعات GitHub مثبّتة بعد. الصق رابط مستودع فوق واضغط «تثبيت وتفعيل»." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {repos.map((repo) => {
            const meta = REPO_KIND_META[repo.kind]
            const testNote = mcpNotes[repo.id]
            const mcpReady = repo.mcpServers.filter((s) => enabledMcps.has(s)).length
            const skillsReady = repo.skills.filter((s) => enabledSkills.has(s)).length
            const hasAddons = repo.mcpServers.length + repo.skills.length > 0
            const allReady = hasAddons && mcpReady === repo.mcpServers.length && skillsReady === repo.skills.length
            const partialReady = hasAddons && !allReady && mcpReady + skillsReady > 0
            const usageHint = repo.mcpServers.length
              ? `يشتغل تلقائياً بالمحادثة عبر MCP (${repo.mcpServers.join('، ')})`
              : repo.skills.length
                ? `يشتغل تلقائياً بالمحادثة عند طلب مهمة تطابق السكيل (${repo.skills[0]})`
                : 'افتحه كمساحة عمل لتشغّله وتعدّل ملفاته بالمحادثة'
            return (
              <div key={repo.id} className={cardCls + ' flex flex-col justify-between gap-3'}>
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <FolderGit2 size={15} className="shrink-0 text-primary" />
                        <span dir="ltr" className="truncate font-mono text-sm">
                          {repo.id}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <Chip cls={meta.cls}>{meta.label}</Chip>
                        {allReady && <Chip cls="bg-success/15 text-success">✓ شغّال ومفعّل</Chip>}
                        {partialReady && <Chip cls="bg-warning/15 text-warning">⚠️ مفعّل جزئياً</Chip>}
                        {repo.commit && <Chip>#{repo.commit}</Chip>}
                        <span className="text-[11px] text-muted">آخر مزامنة: {formatSyncTime(repo.updatedAt)}</span>
                      </div>
                    </div>
                  </div>

                  {repo.description && <p className="text-xs text-muted">{repo.description}</p>}

                  <div className="space-y-1 text-xs text-muted">
                    <div>🔌 MCP: {repo.mcpServers.length ? repo.mcpServers.join('، ') : '—'}</div>
                    <div>⚡ السكيلز: {repo.skills.length ? repo.skills.slice(0, 5).join('، ') + (repo.skills.length > 5 ? ` (+${repo.skills.length - 5})` : '') : '—'}</div>
                    <div className="text-[11px] text-primary">💡 {usageHint}</div>
                    {repo.cliCommand && (
                      <div className="flex items-center gap-1 truncate">
                        <Terminal size={12} className="shrink-0" />
                        <span dir="ltr" className="truncate font-mono text-[11px]">
                          {repo.cliCommand}
                        </span>
                      </div>
                    )}
                    {repo.setupNote && <div className="text-[11px] text-warning">⚠️ {repo.setupNote}</div>}
                    {testNote && (
                      <div className={'rounded-lg px-2 py-1 text-[11px] ' + (testNote.ok ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger')}>
                        {testNote.ok ? '✅ ' : '❌ '}
                        {testNote.text}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    className={primaryBtn + ' flex items-center gap-1 px-3 py-1 text-xs'}
                    disabled={busy !== null}
                    onClick={() => window.dispatchEvent(new CustomEvent('nerve:open-chat', { detail: { prompt: buildRepoPrompt(repo) } }))}
                  >
                    <MessageSquare size={12} /> 🚀 جرّب بالمحادثة
                  </button>
                  <button type="button" className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} disabled={busy !== null} onClick={() => void updateRepo(repo.id)}>
                    <RefreshCw size={12} className={busy === 'upd:' + repo.id ? 'animate-spin' : ''} /> تحديث
                  </button>
                  {repo.mcpServers.length > 0 && (
                    <button type="button" className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} disabled={busy !== null} onClick={() => void testMcp(repo)}>
                      <Play size={12} /> فحص MCP
                    </button>
                  )}
                  <button type="button" className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} disabled={busy !== null} onClick={() => void openWs(repo)}>
                    <FolderOpen size={12} /> مساحة عمل
                  </button>
                  <button
                    type="button"
                    className={ghostBtn + ' border border-outline text-xs text-danger'}
                    disabled={busy !== null}
                    onClick={() => void removeRepo(repo)}
                    title="حذف المستودع وإضافاته"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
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
      subtitle="مركز موحّد لربط حساباتك بالمنصات، تثبيت مستودعات GitHub، وحزم Plugins والسكيلز وسيرفرات MCP"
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
        { id: 'repos', label: '🐙 مستودعات GitHub', node: <GitHubReposTab /> },
        { id: 'bundles', label: '📦 حزم Plugins الجاهزة', node: <PluginBundlesTab onOpenConnect={openConnect} /> },
        { id: 'skills', label: '⚡ السكيلز (Skills)', node: <SkillsPage /> },
        { id: 'mcp', label: '🔌 سيرفرات MCP', node: <MCPPage /> }
      ]}
    />
  )
}
