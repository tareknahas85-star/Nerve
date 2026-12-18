import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { Download, Loader2, Plug, RefreshCw, Sparkles, Zap, CheckCircle2, Link2, FolderGit2, Terminal, FolderOpen, Trash2, Play, MessageSquare } from 'lucide-react'
import { Chip, Empty, Hub, cardCls, ghostBtn, inputCls, primaryBtn } from './components/ui'
import { askConfirm } from './components/confirm-bus'
import { AccountsPanel } from './AccountsPanel'
import { SkillsPage } from './SkillsPage'
import { MCPPage } from './MCPPage'
import { formatSyncTime } from './provider-models-utils'
import { useLang } from './language-context'

type EngStatus = Awaited<ReturnType<typeof window.api.engineAccounts.status>>
type DiscoveredPlugin = Awaited<ReturnType<typeof window.api.mcp.scanPlugins>>[number]

function QuickAiConnections({ onOpenModels }: { onOpenModels: () => void }): ReactElement {
  const { tr } = useLang()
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
      setMsg(
        r.ok
          ? tr(
              `انفتحت نافذة تسجيل الدخول لـ ${title} — كمّل التسجيل وبعدين اضغط تحديث.`,
              `Sign-in window opened for ${title} — finish signing in, then click Refresh.`
            )
          : (r.error ?? tr('تعذّر فتح نافذة الدخول', 'Could not open sign-in window'))
      )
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
      setMsg(
        r.ok
          ? tr('✅ تم ربط OpenRouter تلقائياً!', '✅ OpenRouter connected automatically!')
          : '❌ ' + (r.error ?? tr('فشل الربط', 'Connection failed'))
      )
      await refresh()
    } finally {
      setBusy(null)
    }
  }

  const cards = [
    {
      id: 'claude',
      title: tr('Claude (اشتراك)', 'Claude (Subscription)'),
      desc: eng?.claude.email || eng?.claude.plan || tr('ربط اشتراك Pro / Max مباشرة', 'Connect Pro / Max subscription directly'),
      ok: !!eng?.claude.loggedIn,
      action: () => void connectEngine('claude', 'Claude')
    },
    {
      id: 'codex',
      title: 'ChatGPT / Codex',
      desc:
        eng?.codex.email ||
        (eng?.codex.plan ? tr('خطة ' + eng.codex.plan, eng.codex.plan + ' plan') : tr('ربط حساب ChatGPT Plus / Pro', 'Connect ChatGPT Plus / Pro account')),
      ok: !!eng?.codex.loggedIn,
      action: () => void connectEngine('codex', 'ChatGPT')
    },
    {
      id: 'gemini',
      title: 'Google Gemini',
      desc: eng?.gemini.email || eng?.gemini.plan || tr('ربط حساب Google وAntigravity', 'Connect Google & Antigravity account'),
      ok: eng?.gemini.mode === 'subscription',
      action: () => void connectEngine('gemini', 'Google Gemini')
    },
    {
      id: 'openrouter',
      title: 'OpenRouter OAuth',
      desc: hasOR ? tr('مربوط وجاهز للنماذج المجانية والسحابية', 'Connected and ready for free & cloud models') : tr('ربط بنقرة واحدة عبر Google / GitHub', 'One-click connect via Google / GitHub'),
      ok: hasOR,
      action: () => void connectOR()
    },
    {
      id: 'huggingface',
      title: 'Hugging Face',
      desc: hasHF ? tr('مفتاح HF محفوظ وجاهز', 'HF key saved and ready') : tr('نماذج مجانية ووصف وتوليد صور', 'Free models, captioning & image generation'),
      ok: hasHF,
      action: () => onOpenModels()
    }
  ] as const

  return (
    <section className={cardCls + ' mb-5 space-y-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles size={15} className="text-primary" /> {tr('ربط حسابات الذكاء الاصطناعي بنقرة', 'One-Click AI Account Connect')}
          </h3>
          <p className="text-xs text-muted">
            {tr(
              'اتصل مباشرة بحسابات اشتراكك أو مزوّدات النماذج من هنا، أو افتح «إدارة النماذج» لضبط المفاتيح.',
              'Connect directly to your subscription accounts or model providers here, or open "Manage Keys & Models" to configure API keys.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} onClick={() => void refresh()}>
            <RefreshCw size={12} /> {tr('تحديث', 'Refresh')}
          </button>
          <button type="button" className={ghostBtn + ' border border-primary/40 text-xs text-primary'} onClick={onOpenModels}>
            {tr('إدارة المفاتيح والموديلات', 'Manage Keys & Models')}
          </button>
        </div>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((c) => (
          <div key={c.id} className="flex flex-col justify-between gap-2 rounded-xl border border-outline bg-surface2/50 p-3">
            <div>
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold">{c.title}</span>
                <Chip cls={c.ok ? 'bg-success/15 text-success' : 'bg-surface2 text-muted'}>{c.ok ? tr('متصل ✓', 'Connected ✓') : tr('غير متصل', 'Not connected')}</Chip>
              </div>
              <p dir="auto" className="mt-1 line-clamp-2 text-[11px] text-muted">{c.desc}</p>
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={c.action}
              className={(c.ok ? ghostBtn : primaryBtn) + ' w-full border border-outline py-1 text-center text-xs'}
            >
              {busy === c.id ? (
                <Loader2 size={12} className="mx-auto animate-spin" />
              ) : c.id === 'huggingface' ? (
                c.ok ? tr('إدارة', 'Manage') : tr('إضافة مفتاح', 'Add Key')
              ) : c.ok ? (
                tr('تبديل / تحديث', 'Switch / Refresh')
              ) : (
                'Connect'
              )}
            </button>
          </div>
        ))}
      </div>
      {msg && <div className="text-xs text-primary">{msg}</div>}
    </section>
  )
}

function PluginBundlesTab({ onOpenConnect }: { onOpenConnect: () => void }): ReactElement {
  const { tr } = useLang()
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
      if (r.skills.length) parts.push(tr(`+${r.skills.length} سكيل`, `+${r.skills.length} skill${r.skills.length > 1 ? 's' : ''}`))
      if (r.mcp.length) parts.push(tr(`+${r.mcp.length} MCP (مفعّل)`, `+${r.mcp.length} MCP (enabled)`))
      if (r.enabledExistingMcp?.length) parts.push(tr(`تفعّل ${r.enabledExistingMcp.length} MCP`, `enabled ${r.enabledExistingMcp.length} MCP`))
      const summary = parts.length
        ? tr(`✅ تم التثبيت والتفعيل (${parts.join(' · ')})`, `✅ Installed & enabled (${parts.join(' · ')})`)
        : tr(
            `✓ كل العناصر (${r.skippedSkills.length} سكيل${r.skippedMcp.length ? ` · ${r.skippedMcp.length} MCP` : ''}) مثبّتة ومفعّلة مسبقاً`,
            `✓ All items (${r.skippedSkills.length} skills${r.skippedMcp.length ? ` · ${r.skippedMcp.length} MCP` : ''}) already installed & enabled`
          )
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
          <div className="text-sm font-semibold">{tr('حزم الإضافات المكتشفة من أدواتك على الجهاز', 'Discovered Plugin Bundles on Your Device')}</div>
          <p className="text-xs text-muted">
            {tr(
              'يفحص حزم Plugins من Claude وChatGPT (Codex) وGoogle Gemini ويستورد ما فيها من Skills وسيرفرات MCP بنقرة.',
              'Scans plugin bundles from Claude, ChatGPT (Codex), and Google Gemini and imports their Skills and MCP servers in one click.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} disabled={loading} onClick={() => void scan()}>
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> {tr('إعادة فحص', 'Rescan')}
          </button>
          {shown.length > 0 && (
            <button
              type="button"
              className={primaryBtn + ' flex items-center gap-1 text-xs'}
              disabled={busyId !== null}
              onClick={() => void installOne(shown.map((p) => p.id), tr('تثبيت الكل', 'Install All'))}
            >
              <Zap size={13} /> {busyId === '__all__' ? tr('جاري التثبيت…', 'Installing…') : tr(`تثبيت الكل (${shown.length})`, `Install All (${shown.length})`)}
            </button>
          )}
          <button
            type="button"
            className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'}
            onClick={() => window.dispatchEvent(new CustomEvent('nerve:hub-tab', { detail: { key: 'nerve.plugins.tab', id: 'repos' } }))}
          >
            <FolderGit2 size={13} /> {tr('تثبيت من GitHub', 'Install from GitHub')}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        {(
          [
            ['all', tr(`الكل (${list.length})`, `All (${list.length})`)],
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
          <Loader2 size={16} className="animate-spin" /> {tr('جاري البحث عن الإضافات على جهازك…', 'Scanning your device for plugins…')}
        </div>
      ) : shown.length === 0 ? (
        <Empty text={tr('ما لقيت حزم Plugins بهالفئة على جهازك.', 'No plugin bundles found in this category on your device.')} />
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
                        {p.installed && <Chip cls="bg-success/15 text-success">{tr('✓ مثبّت ومفعّل', '✓ Installed & enabled')}</Chip>}
                        {cloudOnly && <Chip cls="bg-primary/10 text-primary">{tr('سيرفر سحابي (OAuth)', 'Cloud Server (OAuth)')}</Chip>}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2.5 space-y-1 text-xs text-muted">
                    <div>
                      ⚡ {tr('السكيلز:', 'Skills:')}{' '}
                      {p.skills.length ? p.skills.slice(0, 4).join(tr('، ', ', ')) + (p.skills.length > 4 ? ` (+${p.skills.length - 4})` : '') : '—'}
                    </div>
                    <div>
                      🔌 {tr('سيرفرات MCP:', 'MCP Servers:')}{' '}
                      {p.mcp.length ? p.mcp.join(tr('، ', ', ')) : p.remoteMcp ? tr(`${p.remoteMcp} عن بُعد (ربط OAuth)`, `${p.remoteMcp} remote (OAuth)`) : '—'}
                    </div>
                  </div>
                  {note && <div className="mt-2 rounded-lg bg-success/10 px-2.5 py-1.5 text-[11px] font-medium text-success">{note}</div>}
                </div>
                {cloudOnly ? (
                  <button
                    type="button"
                    onClick={onOpenConnect}
                    className={ghostBtn + ' flex w-full items-center justify-center gap-1 border border-outline text-xs'}
                  >
                    <Link2 size={13} /> {tr('فتح ربط الحسابات', 'Open Account Connections')}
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
                    {busyId === p.id
                      ? tr('جاري التثبيت…', 'Installing…')
                      : p.installed
                        ? tr('مثبّت ومفعّل (تحديث)', 'Installed & enabled (Update)')
                        : tr('تثبيت وتفعيل', 'Install & Enable')}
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

const REPO_KIND_META: Record<InstalledRepoInfo['kind'], { labelAr: string; labelEn: string; cls: string }> = {
  mcp: { labelAr: '🔌 MCP', labelEn: '🔌 MCP', cls: 'bg-primary/15 text-primary' },
  plugin: { labelAr: '⚡ حزمة Skills', labelEn: '⚡ Skills Bundle', cls: 'bg-success/15 text-success' },
  cli: { labelAr: '🛠️ أداة CLI', labelEn: '🛠️ CLI Tool', cls: 'bg-warning/15 text-warning' },
  app: { labelAr: '🚀 مشروع / تطبيق', labelEn: '🚀 Project / App', cls: 'bg-surface2 text-muted' }
}

function formatRepoSyncTime(ts: number | undefined, isEn: boolean): string {
  if (!isEn) return formatSyncTime(ts)
  if (!ts || !Number.isFinite(ts) || ts <= 0) return 'Not synced yet'
  const diffMs = Date.now() - ts
  const d = new Date(ts)
  const timeStr = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  if (diffMs >= 0 && diffMs < 60_000) return `Just now (${timeStr})`
  const mins = Math.floor(diffMs / 60_000)
  if (diffMs >= 0 && mins < 60) return `${mins}m ago (${timeStr})`
  const today = new Date()
  if (d.toDateString() === today.toDateString()) return `Today ${timeStr}`
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · ${timeStr}`
}

function buildRepoPrompt(repo: InstalledRepoInfo, isEn: boolean): string {
  if (isEn) {
    if (repo.skills.includes('security-audit')) return 'Use the security-audit skill and run a full security scan on the open project'
    if (repo.mcpServers.includes('rea')) return 'Use the MCP tool (rea) and list its available tools and how we can analyze a program'
    if (repo.mcpServers.length) return `Use the MCP tool (${repo.mcpServers[0]}) and list its available tools and how to use it`
    if (repo.skills.length) return `Use the ${repo.skills[0]} skill and run a quick check for the current task`
    return `Inspect the ${repo.id} repository and explain how I can use it`
  }
  if (repo.skills.includes('security-audit')) return 'استخدم سكيل security-audit واعمل فحص أمني شامل للمشروع المفتوح'
  if (repo.mcpServers.includes('rea')) return 'استخدم أداة MCP (rea) واعرضلي الأدوات المتاحة فيها وكيف نقدر نحلل برنامج'
  if (repo.mcpServers.length) return `استخدم أداة MCP (${repo.mcpServers[0]}) واعرضلي الأدوات المتاحة فيها وكيف أستخدمها`
  if (repo.skills.length) return `استخدم سكيل ${repo.skills[0]} ونفّذ فحص سريع للمهمة الحالية`
  return `افحص المستودع ${repo.id} واشرحلي كيف أستفيد منو`
}

function GitHubReposTab(): ReactElement {
  const { tr, isEn } = useLang()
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
        setMsg('❌ ' + (r.error ?? tr('فشل تثبيت المستودع', 'Failed to install repository')))
      } else {
        setMsg(r.summary ?? tr('✅ تم التثبيت والتفعيل', '✅ Installed & enabled'))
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
      setMsg(r.ok ? (r.summary ?? tr('✅ تم التحديث', '✅ Updated')) : '❌ ' + (r.error ?? tr('فشل التحديث', 'Update failed')))
      if (r.ok) await load()
    } finally {
      setBusy(null)
    }
  }

  const removeRepo = async (repo: InstalledRepoInfo): Promise<void> => {
    if (
      !(await askConfirm(
        tr(
          `بدك تحذف المستودع ${repo.id} وكل السيرفرات والسكيلز المرتبطة فيه؟`,
          `Delete repository ${repo.id} and all its linked servers and skills?`
        )
      ))
    )
      return
    setBusy('del:' + repo.id)
    setMsg('')
    try {
      const r = await window.api.repos.remove(repo.id)
      setMsg(r.ok ? tr(`🗑️ تم حذف ${repo.id} بنظافة.`, `🗑️ Removed ${repo.id} cleanly.`) : '❌ ' + (r.error ?? tr('فشل الحذف', 'Delete failed')))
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
    setMsg(
      r.ok
        ? tr(
            `📁 تمت إضافة «${r.project?.name ?? repo.name}» وتفعيله في مساحات العمل`,
            `📁 Added "${r.project?.name ?? repo.name}" and activated it in Workspaces`
          )
        : '❌ ' + (r.error ?? tr('فشل الفتح', 'Failed to open'))
    )
    if (r.ok) await load()
  }

  return (
    <div className="space-y-4">
      <div className={cardCls + ' space-y-3'}>
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <FolderGit2 size={16} className="text-primary" />
            <span>{tr('تثبيت وتشغيل مستودع من GitHub', 'Install & Run a GitHub Repository')}</span>
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {isEn ? (
              <>
                Paste any repository URL (e.g. <span dir="ltr" className="font-mono">https://github.com/morluto/rea</span> or{' '}
                <span dir="ltr" className="font-mono">owner/repo</span>) — Nerve clones it into an isolated folder, installs dependencies, and activates MCP &amp; skills automatically.
              </>
            ) : (
              <>
                الصق رابط أي مستودع (مثل <span dir="ltr" className="font-mono">https://github.com/morluto/rea</span> أو{' '}
                <span dir="ltr" className="font-mono">owner/repo</span>) — نيرف بينسخو بمجلد معزول، بيثبّت اعتماداتو وبيفعّل الـ MCP والسكيلز تلقائياً.
              </>
            )}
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
            {busy === 'install' ? tr('جاري التثبيت…', 'Installing…') : tr('تثبيت وتفعيل', 'Install & Enable')}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>{tr('مثال سريع:', 'Quick example:')}</span>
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
        <Empty
          text={tr(
            'ما في مستودعات GitHub مثبّتة بعد. الصق رابط مستودع فوق واضغط «تثبيت وتفعيل».',
            'No GitHub repositories installed yet. Paste a repo URL above and click "Install & Enable".'
          )}
        />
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
              ? tr(`يشتغل تلقائياً بالمحادثة عبر MCP (${repo.mcpServers.join('، ')})`, `Runs automatically in chat via MCP (${repo.mcpServers.join(', ')})`)
              : repo.skills.length
                ? tr(`يشتغل تلقائياً بالمحادثة عند طلب مهمة تطابق السكيل (${repo.skills[0]})`, `Runs automatically in chat when a task matches skill (${repo.skills[0]})`)
                : tr('افتحه كمساحة عمل لتشغّله وتعدّل ملفاته بالمحادثة', 'Open as a workspace to run it and edit its files in chat')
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
                        <Chip cls={meta.cls}>{tr(meta.labelAr, meta.labelEn)}</Chip>
                        {allReady && <Chip cls="bg-success/15 text-success">{tr('✓ شغّال ومفعّل', '✓ Active & enabled')}</Chip>}
                        {partialReady && <Chip cls="bg-warning/15 text-warning">{tr('⚠️ مفعّل جزئياً', '⚠️ Partially enabled')}</Chip>}
                        {repo.commit && <Chip>#{repo.commit}</Chip>}
                        <span className="text-[11px] text-muted">{tr('آخر مزامنة:', 'Last synced:')} {formatRepoSyncTime(repo.updatedAt, isEn)}</span>
                      </div>
                    </div>
                  </div>

                  {repo.description && <p dir="auto" className="text-xs text-muted">{repo.description}</p>}

                  <div className="space-y-1 text-xs text-muted">
                    <div>🔌 MCP: {repo.mcpServers.length ? repo.mcpServers.join(tr('، ', ', ')) : '—'}</div>
                    <div>
                      ⚡ {tr('السكيلز:', 'Skills:')}{' '}
                      {repo.skills.length ? repo.skills.slice(0, 5).join(tr('، ', ', ')) + (repo.skills.length > 5 ? ` (+${repo.skills.length - 5})` : '') : '—'}
                    </div>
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
                    onClick={() => window.dispatchEvent(new CustomEvent('nerve:open-chat', { detail: { prompt: buildRepoPrompt(repo, isEn) } }))}
                  >
                    <MessageSquare size={12} /> {tr('🚀 جرّب بالمحادثة', '🚀 Try in Chat')}
                  </button>
                  <button type="button" className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} disabled={busy !== null} onClick={() => void updateRepo(repo.id)}>
                    <RefreshCw size={12} className={busy === 'upd:' + repo.id ? 'animate-spin' : ''} /> {tr('تحديث', 'Update')}
                  </button>
                  {repo.mcpServers.length > 0 && (
                    <button type="button" className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} disabled={busy !== null} onClick={() => void testMcp(repo)}>
                      <Play size={12} /> {tr('فحص MCP', 'Test MCP')}
                    </button>
                  )}
                  <button type="button" className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'} disabled={busy !== null} onClick={() => void openWs(repo)}>
                    <FolderOpen size={12} /> {tr('مساحة عمل', 'Workspace')}
                  </button>
                  <button
                    type="button"
                    className={ghostBtn + ' border border-outline text-xs text-danger'}
                    disabled={busy !== null}
                    onClick={() => void removeRepo(repo)}
                    title={tr('حذف المستودع وإضافاته', 'Remove repository and its add-ons')}
                    aria-label={tr('حذف المستودع وإضافاته', 'Remove repository and its add-ons')}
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
  const { tr } = useLang()
  const openConnect = (): void => {
    window.dispatchEvent(new CustomEvent('nerve:hub-tab', { detail: { key: 'nerve.plugins.tab', id: 'connect' } }))
  }
  return (
    <Hub
      title={tr('الإضافات وربط الحسابات (Plugins)', 'Plugins & Account Connections')}
      subtitle={tr(
        'مركز موحّد لربط حساباتك بالمنصات، تثبيت مستودعات GitHub، وحزم Plugins والسكيلز وسيرفرات MCP',
        'Unified hub to connect platform accounts, install GitHub repos, plugin bundles, Skills, and MCP servers'
      )}
      storageKey="nerve.plugins.tab"
      tabs={[
        {
          id: 'connect',
          label: tr('🔗 ربط الحسابات والخدمات', '🔗 Accounts & Services'),
          node: (
            <div>
              <QuickAiConnections onOpenModels={onOpenModels} />
              <AccountsPanel />
            </div>
          )
        },
        { id: 'repos', label: tr('🐙 مستودعات GitHub', '🐙 GitHub Repos'), node: <GitHubReposTab /> },
        { id: 'bundles', label: tr('📦 حزم Plugins الجاهزة', '📦 Plugin Bundles'), node: <PluginBundlesTab onOpenConnect={openConnect} /> },
        { id: 'skills', label: tr('⚡ السكيلز (Skills)', '⚡ Skills'), node: <SkillsPage /> },
        { id: 'mcp', label: tr('🔌 سيرفرات MCP', '🔌 MCP Servers'), node: <MCPPage /> }
      ]}
    />
  )
}
