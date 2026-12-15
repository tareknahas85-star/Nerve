import { useCallback, useEffect, useState, type ReactElement, type ReactNode } from 'react'
import { UsageChart } from './UsageChart'
import { UsagePanel } from './UsagePanel'
import { askConfirm } from './components/confirm-bus'
import { FolderPlus, Loader2, Plug, Plus, Trash2, Zap } from 'lucide-react'
import type { CustomModelInfo, Tier } from '../preload/index.d'
import { KeyField, type KeyName } from './KeyField'
import { CapIcons } from './Caps'
import { guessCaps, type Caps } from './caps-utils'
import { ProviderModelsCard } from './ProviderModelsCard'
import { formatSyncTime } from './provider-models-utils'
import { guessKind } from '../core/media-custom'
import { nameColor } from './brandColor'
import { HostField } from './HostField'
import { toneOf } from '../core/check-soften'
import { CheckButton, CheckPanel } from './FullCheck'
import { useFullCheck } from './use-full-check'
import { Chip, Empty, Modal, PageShell, Toggle, cardCls, ghostBtn, inputCls, primaryBtn } from './components/ui'
import { TIER_LABEL, useTab } from './components/ui-shared'
import { curateModels } from '../core/model-curator'
import { PlatformsPage } from './PlatformsPage'
import { SpendPanel } from './SpendPanel'
import { ClaudeAccountsPanel } from './ClaudeAccountsPanel'
import { HfPanel } from './HfPanel'

const BUILTIN: { tier: Tier; models: string[] }[] = [
  { tier: 'TIER_1_FREE', models: ['qwen/qwen3.8-27b:free', 'google/gemma-4-31b-it:free', 'nvidia/nemotron-3-super-120b-a12b:free', 'nvidia/nemotron-3.5-lightning:free'] },
  { tier: 'TIER_2_CHEAP', models: ['deepseek/deepseek-v4.1-flash', 'google/gemini-3.5-flash-lite', 'openai/gpt-4o-mini'] },
  { tier: 'TIER_3_EXPENSIVE', models: ['anthropic/claude-sonnet-5', 'openai/gpt-4o'] }
]
const PROVIDERS = [
  { id: 'claude', name: '🔑 الحسابات الأساسية (تسجيل دخول)' },
  { id: 'general', name: 'عام: المجاني والتكلفة' },
  { id: 'openrouter', name: 'OpenRouter', key: 'OPENROUTER_API_KEY' },
  { id: 'apinex', name: 'APInex', key: 'APINEX_API_KEY' },
  { id: 'nvidia', name: 'NVIDIA', key: 'NVIDIA_API_KEY' },
  { id: 'huggingface', name: 'Hugging Face', key: 'HUGGINGFACE_API_KEY' },
  { id: 'gemini', name: 'Gemini', key: 'GEMINI_API_KEY' },
  { id: 'openai', name: 'OpenAI', key: 'OPENAI_API_KEY' },
  { id: 'anthropic', name: 'Anthropic', key: 'ANTHROPIC_API_KEY' },
  { id: 'local', name: 'محلي (Ollama / LM Studio)' },
  { id: 'ranking', name: '📊 الترتيب الشامل للمنصات' },
  { id: 'custom', name: 'موديلات مخصصة' }
] as const

type DirectUiModel = { id: string; model: string; label: string; tier: Tier; enabled: boolean }

function DirectModelList({
  providerName,
  list,
  syncedAt,
  syncBusy,
  syncMsg,
  onSync,
  onToggle
}: {
  providerName: string
  list: DirectUiModel[]
  syncedAt: number
  syncBusy?: boolean
  syncMsg?: string
  onSync: () => Promise<void>
  onToggle: (model: string) => Promise<void>
}): ReactElement {
  return (
    <ProviderModelsCard
      title={`الموديلات المتاحة من ${providerName}`}
      syncLabel="اسحب الموديلات"
      countUnit="موديل"
      items={list.map((m) => ({
        id: m.model,
        displayId: m.model,
        enabled: m.enabled,
        extraBadge: TIER_LABEL[m.tier]?.label
      }))}
      syncedAt={syncedAt}
      busy={syncBusy}
      onSync={onSync}
      msg={syncMsg}
      emptyText={`اضغط «اسحب الموديلات» بعد حفظ مفتاح ${providerName} لتحميل القائمة والمقترحات.`}
      onToggleModel={onToggle}
    />
  )
}

function CuratedChecklist<T extends { id: string; added: boolean; free?: boolean }>({
  items,
  sel,
  onToggle,
  extraChip
}: {
  items: T[]
  sel: Set<string>
  onToggle: (id: string, checked: boolean) => void
  extraChip?: (item: T) => ReactNode
}): ReactElement {
  const [showAll, setShowAll] = useState(false)
  const [q, setQ] = useState('')
  const { recommended, others } = curateModels(items)
  const filteredOthers = q.trim() ? others.filter((x) => x.id.toLowerCase().includes(q.trim().toLowerCase())) : others
  const renderRow = (x: T & { badge?: string }): ReactNode => (
    <label key={x.id} className="flex items-center gap-2 text-xs">
      <input type="checkbox" disabled={x.added} checked={x.added || sel.has(x.id)} onChange={(e) => onToggle(x.id, e.target.checked)} />
      <span dir="ltr" className="font-mono">{x.id}</span>
      {x.badge && <Chip cls="bg-primary/15 text-primary">{x.badge}</Chip>}
      {x.added && <Chip>مضاف</Chip>}
      {extraChip?.(x)}
    </label>
  )
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1 text-xs font-semibold text-primary">⭐ المقترح إلك (النخبة)</div>
        <div className="space-y-1.5">{recommended.map((x) => renderRow(x))}</div>
      </div>
      {others.length > 0 && (
        <div>
          <button type="button" className={ghostBtn + ' border border-outline text-xs'} onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'إخفاء الباقي' : `➕ عرض وإضافة باقي النماذج المتوفرة (${others.length})`}
          </button>
          {showAll && (
            <div className="mt-2 space-y-2">
              <input className={inputCls} dir="ltr" placeholder="ابحث…" value={q} onChange={(e) => setQ(e.target.value)} />
              <div className="max-h-56 space-y-1 overflow-y-auto">{filteredOthers.map((x) => renderRow(x))}</div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
// APInex: unified model list card + priority radio selector + persisted last sync time.
function ApinexPanel(): ReactElement {
  const [first, setFirst] = useState<'openrouter' | 'apinex'>('openrouter')
  const [ids, setIds] = useState<string[]>([])
  const [syncedAt, setSyncedAt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const loadStatus = useCallback(async () => {
    const [f, st] = await Promise.all([window.api.freeFirst.get(), window.api.apinex.status()])
    setFirst(f)
    setIds(st.ids)
    setSyncedAt(st.syncedAt || 0)
  }, [])

  useEffect(() => {
    void loadStatus()
  }, [loadStatus])

  const choose = (v: 'openrouter' | 'apinex'): void => {
    setFirst(v)
    void window.api.freeFirst.set(v)
  }

  const refresh = async (): Promise<void> => {
    setBusy(true)
    setMsg('')
    try {
      const nextIds = await window.api.apinex.refresh()
      setIds(nextIds)
      const st = await window.api.apinex.status()
      setSyncedAt(st.syncedAt || Date.now())
      setMsg(`✅ تم تحديث قائمة APInex (${nextIds.length} موديل مجاني)`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <ProviderModelsCard
      title="الموديلات المجانية من APInex"
      syncLabel="اسحب الموديلات"
      countUnit="موديل مجاني"
      items={ids.map((id) => ({
        id: id.replace(/^apinex:/, ''),
        free: true,
        tools: true
      }))}
      syncedAt={syncedAt}
      busy={busy}
      onSync={refresh}
      msg={msg}
      footerNote="القائمة بتتحدث تلقائياً كل 6 ساعات. الموديلات اللي عليها اشتراك مستبعدة."
      headerExtra={
        <div className="border-b border-outline/60 pb-3">
          <h4 className="mb-2 text-xs font-semibold text-muted">أيّ مزوّد يبدأ في المحادثة العادية؟</h4>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="freeFirst" checked={first === 'openrouter'} onChange={() => choose('openrouter')} />
              OpenRouter أولاً (الافتراضي)
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="freeFirst" checked={first === 'apinex'} onChange={() => choose('apinex')} />
              APInex أولاً
            </label>
          </div>
        </div>
      }
    />
  )
}

// NVIDIA NIM: unified card matching OpenRouter style + persisted last sync timestamp.
function NvidiaPanel({ refreshKey }: { refreshKey: number }): ReactElement {
  const [ids, setIds] = useState<string[]>([])
  const [syncedAt, setSyncedAt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const loadStatus = useCallback(async () => {
    const st = await window.api.nvidia.status()
    setIds(st.ids)
    setSyncedAt(st.syncedAt || 0)
  }, [])

  useEffect(() => {
    void loadStatus()
  }, [loadStatus, refreshKey])

  const pull = async (): Promise<void> => {
    setBusy(true)
    setMsg('')
    try {
      const r = await window.api.nvidia.refresh()
      setIds(r.ids)
      const st = await window.api.nvidia.status()
      setSyncedAt(st.syncedAt || 0)
      setMsg(r.ok ? `✅ تم سحب ${r.ids.length} موديل من NVIDIA` : '❌ ' + (r.error ?? 'فشل السحب'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ProviderModelsCard
      title="الموديلات المجانية من NVIDIA"
      syncLabel="اسحب الموديلات"
      countUnit="موديل مجاني"
      items={ids.map((id) => ({
        id: id.replace(/^nvidia:/, ''),
        free: true,
        tools: true
      }))}
      syncedAt={syncedAt}
      busy={busy}
      onSync={pull}
      msg={msg}
      emptyText="أضف مفتاح build.nvidia.com فوق واضغط «اسحب الموديلات»."
      footerNote="مجاني بمفتاحك (حد سرعة ~40 طلب/دقيقة). بيدعم الأدوات وبيدخل تلقائياً بسلسلة التوجيه."
    />
  )
}

// OpenRouter: تسجيل دخول بنقرة + عرض النماذج المجانية المقترحة مع آخر وقت مزامنة.
function OpenRouterSimplePanel({ onOAuthDone }: { onOAuthDone: () => void }): ReactElement {
  const [models, setModels] = useState<{ id: string; name: string; pricePerM: number; vision?: boolean; tools?: boolean }[]>([])
  const [syncedAt, setSyncedAt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [oauthBusy, setOauthBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    const c = await window.api.catalog.list()
    setSyncedAt(c.fetchedAt || 0)
    setModels((c.models as typeof models).filter((m) => m.pricePerM === 0))
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const pull = async (): Promise<void> => {
    setBusy(true)
    try {
      const r = await window.api.catalog.fetch()
      setMsg(r.ok ? `✅ ${r.total} موديل مسحوب` : '❌ ' + r.message)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const oauth = async (): Promise<void> => {
    setOauthBusy(true)
    setMsg('')
    try {
      const r = await window.api.openrouterOauth()
      setMsg(r.ok ? '✅ تم تسجيل الدخول وربط OpenRouter تلقائياً!' : '❌ ' + (r.error ?? 'فشل الربط'))
      if (r.ok) {
        onOAuthDone()
        await load()
      }
    } finally {
      setOauthBusy(false)
    }
  }

  return (
    <ProviderModelsCard
      title="الموديلات المجانية من OpenRouter"
      syncLabel="اسحب الموديلات"
      countUnit="موديل مجاني"
      items={models.map((m) => ({
        id: m.id,
        label: m.name,
        free: true,
        vision: m.vision,
        tools: m.tools
      }))}
      syncedAt={syncedAt}
      busy={busy}
      onSync={pull}
      msg={msg}
      headerExtra={
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
          <div>
            <div className="text-sm font-semibold">🚀 ربط سريع بحساب Google / GitHub</div>
            <div className="text-xs text-muted">سجّل دخول عبر OpenRouter بضغطة واحدة بدون ما تنسخ أي مفتاح بإيدك.</div>
          </div>
          <button type="button" className={primaryBtn} onClick={() => void oauth()} disabled={oauthBusy}>
            {oauthBusy ? 'بانتظار المتصفح…' : 'سجّل دخول بضغطة'}
          </button>
        </div>
      }
    />
  )
}
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/openai/'
const empty = { name: '', model: '', baseURL: '', apiKey: '', tier: 'TIER_2_CHEAP' as Tier, kind: 'chat' as 'chat' | 'image' | 'audio' | 'video', desc: '', limit: '' }
const KIND_LABEL = { chat: 'محادثة', image: 'توليد صور', audio: 'توليد صوت', video: 'توليد فيديو' } as const

// شرح نظام الحساب المزدوج + المفاتيح: حساب اشتراك أساسي (Claude / ChatGPT / Google) + مفاتيح API إضافية.
function KeysNotice(): ReactElement {
  return (
    <div className={`${cardCls} mb-4 space-y-2 p-4 text-[12px] leading-6`}>
      <div className="font-semibold">نظام الحساب المزدوج والمفاتيح في Nerve</div>
      <ul className="list-disc space-y-1 ps-5">
        <li><b>١. الحسابات الأساسية (تسجيل دخول بالاشتراك):</b> لـ <b>Claude</b> و<b>ChatGPT</b> و<b>Google Gemini</b> — للاستفادة من رصيد اشتراكك الأسبوعي أو الشهري مباشرة بدون صرف رصيد API.</li>
        <li><b>٢. حسابات المفاتيح الإضافية (API Keys):</b> يمكنك وضع مفتاح API بجانب الحساب الأساسي لكل مزوّد، أو استخدام مفاتيح OpenRouter وNVIDIA وAPInex.</li>
      </ul>
    </div>
  )
}

// Manual price (USD per 1M tokens) for a custom model; empty = use the built-in table (Gemini...) or OpenRouter's price.
function PriceRow({ m, onSaved }: { m: CustomModelInfo; onSaved: () => void }): ReactElement {
  const [pin, setPin] = useState(m.priceIn !== undefined ? String(m.priceIn) : '')
  const [pout, setPout] = useState(m.priceOut !== undefined ? String(m.priceOut) : '')
  const auto = m.autoPrice
  const cls = 'w-16 rounded-lg border border-outline bg-surface px-2 py-0.5 text-xs'
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
      <span>سعر $ لكل مليون توكن:</span>
      <label className="flex items-center gap-1">دخل <input dir="ltr" className={cls} value={pin} placeholder={auto ? String(auto.in) : '—'} onChange={(e) => setPin(e.target.value)} /></label>
      <label className="flex items-center gap-1">خرج <input dir="ltr" className={cls} value={pout} placeholder={auto ? String(auto.out) : '—'} onChange={(e) => setPout(e.target.value)} /></label>
      <button
        className="rounded-full border border-outline px-2 py-0.5 text-primary hover:bg-surface2"
        onClick={async () => {
          await window.api.models.setPrice(m.id, pin, pout)
          onSaved()
        }}
      >
        حفظ
      </button>
      {m.priceIn === undefined && auto && <span>(تلقائي من أسعار Google)</span>}
      {m.priceIn === undefined && !auto && <span>(بدون سعر: بتظهر «غير معروفة» بالتقرير)</span>}
    </div>
  )
}

export function ModelsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const chk = useFullCheck('models')
  const [prov, pickProv] = useTab('air.models.prov', PROVIDERS.map((x) => x.id), 'claude')
  const [has, setHas] = useState<Record<string, boolean>>({})
  const [engStatus, setEngStatus] = useState<Awaited<ReturnType<typeof window.api.engineAccounts.status>> | null>(null)
  const loadEngStatus = useCallback(() => {
    void window.api.engineAccounts.status().then(setEngStatus)
  }, [])
  useEffect(() => {
    for (const p of PROVIDERS) if ('key' in p) void window.api.getKey(p.key).then((v) => setHas((h) => ({ ...h, [p.key]: !!v.trim() })))
    loadEngStatus()
  }, [loadEngStatus])
  const setKeyHas = (k: KeyName) => (v: boolean): void => setHas((h) => ({ ...h, [k]: v }))
  const [capMap, setCapMap] = useState<Record<string, Caps>>({})
  useEffect(() => {
    void window.api.catalog.list().then((c) => setCapMap(Object.fromEntries(c.models.map((x) => [x.id, { vision: x.vision, tools: x.tools, reasoning: x.reasoning }]))))
  }, [])
  const [models, setModels] = useState<CustomModelInfo[]>([])
  const [openaiList, setOpenaiList] = useState<DirectUiModel[]>([])
  const [anthropicList, setAnthropicList] = useState<DirectUiModel[]>([])
  const [syncTimes, setSyncTimes] = useState<Record<string, number>>({})
  const [directBusy, setDirectBusy] = useState<'openai' | 'anthropic' | null>(null)
  const [directMsg, setDirectMsg] = useState<Record<string, string>>({})
  const [nvidiaRev, setNvidiaRev] = useState(0)
  const [hfRev, setHfRev] = useState(0)
  const [localMsg, setLocalMsg] = useState('')
  const loadSyncTimes = useCallback(() => {
    void window.api.providerSync.get().then(setSyncTimes)
  }, [])
  const loadDirect = useCallback(() => {
    void window.api.models.directList('openai').then(setOpenaiList)
    void window.api.models.directList('anthropic').then(setAnthropicList)
    loadSyncTimes()
  }, [loadSyncTimes])
  useEffect(() => {
    loadDirect()
  }, [loadDirect])
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState(empty)
  const [kindAuto, setKindAuto] = useState(true)
  const [error, setError] = useState('')
  const [mq, setMq] = useState('')
  const [testing, setTesting] = useState<string | null>(null)
  const [keyFor, setKeyFor] = useState<CustomModelInfo | null>(null)
  const [keyVal, setKeyVal] = useState('')
  const [results, setResults] = useState<Record<string, { ok: boolean; message: string }>>({})
  const [local, setLocal] = useState<{ runtime: string; baseURL: string; models: string[] }[] | null>(null)
  const [scanning, setScanning] = useState(false)
  const scan = useCallback(async (): Promise<void> => {
    setScanning(true)
    try {
      setLocal(await window.api.models.detectLocal())
      loadSyncTimes()
    } finally {
      setScanning(false)
    }
  }, [loadSyncTimes])
  const syncLocalAll = async (): Promise<void> => {
    setScanning(true)
    setLocalMsg('')
    try {
      const r = await window.api.models.syncLocal()
      setLocal(r.runtimes)
      loadSyncTimes()
      await window.api.models.list().then(setModels)
      setLocalMsg(
        r.added > 0
          ? `✅ تمت إضافة وتفعيل ${r.added} موديل محلي داخل نيرف.`
          : r.runtimes.length
            ? '✓ كل الموديلات المحمّلة على جهازك مضافة مسبقاً.'
            : '⚠️ ما لقيت سيرفر محلي شغّال (Ollama / LM Studio / llama.cpp / Jan).'
      )
    } finally {
      setScanning(false)
    }
  }
  const importGgufFile = async (): Promise<void> => {
    setScanning(true)
    setLocalMsg('')
    try {
      const r = await window.api.models.ollama.importGguf()
      if (r.cancelled) return
      if (!r.ok) {
        setLocalMsg('❌ ' + (r.error ?? 'فشل إضافة ملف GGUF'))
      } else {
        setLocalMsg(`✅ تم استيراد الموديل ${r.modelName} وتفعيله في نيرف!`)
        await scan()
        await window.api.models.list().then(setModels)
      }
    } finally {
      setScanning(false)
    }
  }
  const addLocal = async (baseURL: string, model: string, runtime: string): Promise<void> => {
    const r = await window.api.models.add({ name: `${model} (${runtime})`, model, baseURL, tier: 'TIER_1_FREE' })
    if (!r.ok) setError(r.error ?? 'خطأ')
    else setLocalMsg(`✅ تمت إضافة ${model} لقائمة نيرف`)
    load()
  }
  const [remote, setRemote] = useState<{ src: CustomModelInfo; list: { id: string; recommended: boolean; added: boolean; free: boolean }[]; sel: Set<string>; all: boolean } | null>(null)
  const [remoteBusy, setRemoteBusy] = useState<string | null>(null)
  const [gem, setGem] = useState<{ list: { id: string; added: boolean }[]; sel: Set<string> } | null>(null)
  const [gemMsg, setGemMsg] = useState('')
  const fetchGem = async (): Promise<void> => {
    setGemMsg('عم أجلب…')
    const r = await window.api.gemini.list()
    loadSyncTimes()
    if (!r.ok) return setGemMsg('✗ ' + (r.error ?? 'فشل'))
    setGemMsg('')
    const rec = curateModels(r.models).recommended.filter((x) => !x.added).map((x) => x.id)
    setGem({ list: r.models, sel: new Set(rec) })
  }
  const fetchRemote = async (m: CustomModelInfo, all = false): Promise<void> => {
    setRemoteBusy(m.id)
    const r = await window.api.models.fetchRemote(m.id, all)
    setRemoteBusy(null)
    if (!r.ok || !r.models) return setResults((p) => ({ ...p, [m.id]: { ok: false, message: r.error ?? 'فشل الجلب' } }))
    const rec = curateModels(r.models).recommended.filter((x) => !x.added).map((x) => x.id)
    setRemote({ src: m, all, list: r.models, sel: new Set(rec.length ? rec : r.models.filter((x) => x.recommended && x.free && !x.added).map((x) => x.id)) })
  }
  const load = useCallback(() => window.api.models.list().then(setModels), [])
  useEffect(() => {
    load()
  }, [load])

  const add = async (): Promise<void> => {
    const r = await window.api.models.add({
      name: form.name.trim(),
      model: form.model.trim(),
      baseURL: form.baseURL.trim(),
      apiKey: form.apiKey,
      tier: form.tier,
      kind: form.kind,
      desc: form.desc,
      limit: form.limit
    })
    if (!r.ok) return setError(r.error ?? 'خطأ')
    setAdding(false)
    setForm(empty)
    setError('')
    load()
    // 5.21.8: موديل على عنوان محلي (127.0.0.1/localhost) بينعرض بتبويب «محلي»، فمنروح عليه لحتى ما يبيّن إنو ما انحفظ.
    if (/localhost|127\.0\.0\.1|:11434|:1234/i.test(form.baseURL)) pickProv('local')
  }

  const isGem = (m: CustomModelInfo): boolean => /generativelanguage|googleapis/i.test(m.baseURL ?? '')
  const isLocal = (m: CustomModelInfo): boolean => /localhost|127\.0\.0\.1|:11434|:1234/i.test(m.baseURL ?? '')
  const gemModels = models.filter(isGem)
  const localModels = models.filter(isLocal)
  const otherModels = models.filter((m) => !isGem(m) && !isLocal(m))
  const openAdd = (baseURL = ''): void => {
    setForm({ ...empty, baseURL })
    setError('')
    setAdding(true)
  }
  const dot = (id: string): boolean => {
    if (id === 'claude') return !!(engStatus?.claude.loggedIn || engStatus?.codex.loggedIn || engStatus?.gemini.mode === 'subscription')
    const p = PROVIDERS.find((x) => x.id === id)
    if (p && 'key' in p) return !!has[p.key]
    if (id === 'custom') return otherModels.length > 0
    if (id === 'local') return localModels.length > 0
    return false
  }
  const subBanner = (kind: 'claude' | 'codex' | 'gemini', label: string): ReactNode => {
    const st = engStatus?.[kind]
    const active = kind === 'gemini' ? st && 'mode' in st && st.mode === 'subscription' : !!st?.loggedIn
    const detail = st && 'email' in st && st.email ? st.email : st && 'plan' in st && st.plan ? st.plan : ''
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-card border border-primary/30 bg-primary/5 p-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <span>١. الحساب الأساسي ({label} — اشتراك)</span>
            {active ? <Chip cls="bg-success/15 text-success">متصل ✓</Chip> : <Chip cls="bg-surface2 text-muted">غير مسجّل</Chip>}
          </div>
          <div className="text-xs text-muted">{active ? detail || 'يعمل عبر اشتراكك المسجّل في «الحسابات الأساسية».' : 'سجّل الدخول بحساب اشتراكك للاستعمال بدون صرف من مفتاح API.'}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={ghostBtn + ' border border-outline text-xs'} onClick={() => void window.api.engineAccounts.login(kind).then(() => setTimeout(loadEngStatus, 3000))}>
            {active ? 'تبديل الحساب' : 'تسجيل الدخول'}
          </button>
          <button type="button" className={ghostBtn + ' border border-outline text-xs'} onClick={() => pickProv('claude')}>
            إدارة الحسابات
          </button>
        </div>
      </div>
    )
  }
  const customList = (list: CustomModelInfo[]): ReactNode => (
    <>
      {list.length === 0 ? (
        <Empty text="ما في موديلات مخصصة - ضيف موديل خارجي (OpenAI-compatible أو OpenRouter)" />
      ) : (
        <div className="space-y-2">
          {list.length > 4 && <input className={inputCls} value={mq} onChange={(e) => setMq(e.target.value)} placeholder="ابحث عن موديل بالاسم…" dir="auto" />}
          {list.filter((m) => !mq.trim() || (m.name + ' ' + m.model + ' ' + (m.baseURL ?? '')).toLowerCase().includes(mq.trim().toLowerCase())).map((m) => {
            const r = results[m.id]
            return (
              <div key={m.id} className={cardCls + ' flex flex-wrap items-center justify-between gap-3'}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={'font-semibold' + (isLocal(m) ? ' text-success' : '')} style={isLocal(m) ? undefined : { color: nameColor(m.model + ' ' + m.name) }}>{m.name}</span>
                    {isLocal(m) && <Chip cls="bg-success/15 text-success">محلي</Chip>}
                    {m.kind && m.kind !== 'chat' ? <Chip cls="bg-primary/15 text-primary">{KIND_LABEL[m.kind]}</Chip> : <Chip cls={TIER_LABEL[m.tier].cls}>{TIER_LABEL[m.tier].label}</Chip>}
                    {m.hasKey && <Chip>مفتاح محفوظ</Chip>}
                    <CapIcons caps={capMap[m.model] ?? guessCaps(m.model)} />
                  </div>
                  <div dir="ltr" className="truncate text-start font-mono text-xs text-muted">
                    {m.model} · {m.baseURL || 'openrouter.ai'}
                  </div>
                  <PriceRow key={m.id + String(m.priceIn) + String(m.priceOut)} m={m} onSaved={load} />
                  {r && (() => { const t = toneOf(r.ok, r.message); return <div className={`mt-1 text-xs ${t.tone === 'ok' ? 'text-success' : t.tone === 'soft' ? 'text-muted' : 'text-danger'}`}>{t.tone === 'ok' ? '✓ ' : t.tone === 'soft' ? '➖ ' : '✗ '}{t.message}</div> })()}
                </div>
                <div className="flex items-center gap-1">
                  {isLocal(m) && (
                    <button
                      className={ghostBtn + ' text-danger'}
                      aria-label={`حذف ${m.name}`}
                      onClick={async () => {
                        if (await askConfirm(`بدك تحذف الموديل ${m.name}؟`)) {
                          await window.api.models.remove(m.id)
                          load()
                        }
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                  <button
                    className={ghostBtn + ' flex items-center gap-1'}
                    disabled={testing === m.id}
                    onClick={async () => {
                      setTesting(m.id)
                      const res = await window.api.models.test(m.id)
                      setResults((p) => ({ ...p, [m.id]: res }))
                      setTesting(null)
                    }}
                  >
                    {testing === m.id ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />} اختبار
                  </button>
                  <button
                    className={ghostBtn}
                    title="ترتيب التجربة داخل طبقته: قبل أو بعد موديلات OpenRouter"
                    onClick={async () => { await window.api.models.setPosition(m.id, !m.last); load() }}
                  >
                    {m.last ? 'بينجرّب: بعد' : 'بينجرّب: أول'}
                  </button>
                  {m.baseURL && m.hasKey && !m.baseURL.includes('11434') && (
                    <button className={ghostBtn} disabled={remoteBusy === m.id} onClick={() => fetchRemote(m)}>{remoteBusy === m.id ? 'عم أجلب…' : 'جلب المجانية'}</button>
                  )}
                  <button className={ghostBtn} onClick={() => { setKeyVal(''); setKeyFor(m) }}>المفتاح</button>
                  {!isLocal(m) && (
                  <button
                    className={ghostBtn + ' text-danger'}
                    aria-label={`حذف ${m.name}`}
                    onClick={async () => {
                      if (await askConfirm(`بدك تحذف الموديل ${m.name}؟`)) {
                        await window.api.models.remove(m.id)
                        load()
                      }
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                  )}
                  <Toggle checked={m.enabled} label={`تفعيل ${m.name}`} onChange={async () => { await window.api.models.toggle(m.id); load() }} />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
  const head = (title: string): ReactNode => <h2 className="mb-4 text-lg font-semibold">{title}</h2>

  const content = (
    <>
      {embedded && <div className="mb-3 flex justify-end"><CheckButton c={chk} label="فحص المفاتيح والموديلات" /></div>}
      <KeysNotice />
      <UsagePanel />
      <CheckPanel c={chk} />
      <div className="flex items-start gap-5">
        <aside className="w-56 shrink-0 space-y-1">
          {PROVIDERS.map((p) => (
            <button
              key={p.id}
              onClick={() => pickProv(p.id)}
              className={'flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-start text-sm ' + (prov === p.id ? 'bg-primary/15 font-medium text-primary' : 'hover:bg-surface2')}
            >
              <span className="truncate">{p.name}</span>
              {dot(p.id) && <span className="h-2 w-2 shrink-0 rounded-full bg-success" aria-label="جاهز" />}
            </button>
          ))}
          <button className={ghostBtn + ' mt-2 flex w-full items-center justify-center gap-1 border border-primary text-primary'} onClick={() => openAdd()}>
            <Plus size={14} /> إضافة
          </button>
        </aside>

        <section className="min-w-0 flex-1">
          {prov === 'general' && (
            <>
              {head('عام: المجاني والتكلفة')}
              <SpendPanel />
              <UsageChart />
              <p className="mt-3 text-xs text-muted">الراوتر بيجرّب الموديلات حسب الطبقة (مجاني، رخيص، قوي) وبينتقل للتالي إذا فشل واحد.</p>
            </>
          )}
          {prov === 'apinex' && (
            <>
              {head('APInex')}
              <p className="mb-3 text-xs text-muted">
                بوابة ثانية فيها موديلات مجانية بدون اشتراك. تضيف مفتاحها هون، وبتقدر تختار إذا تبدأ قبل OpenRouter أو بعده.
              </p>
              <KeyField name="APINEX_API_KEY" onChange={setKeyHas('APINEX_API_KEY')} />
              <ApinexPanel />
            </>
          )}
          {prov === 'nvidia' && (
            <>
              {head('NVIDIA')}
              <p className="mb-3 text-xs text-muted">
                مجاني بمفتاحك من build.nvidia.com (حد سرعة حوالي 40 طلب بالدقيقة ورصيد محدود). بيدخل بآخر المجاني، وبتقدر تختار موديلاتو من قائمة «الموديل».
              </p>
              <KeyField
                name="NVIDIA_API_KEY"
                onChange={setKeyHas('NVIDIA_API_KEY')}
                verifyLabel="جرّب المفتاح + اسحب الموديلات"
                verify={async () => {
                  const r = await window.api.platforms.pull('nvidia')
                  setNvidiaRev((n) => n + 1)
                  return r
                }}
              />
              <NvidiaPanel refreshKey={nvidiaRev} />
            </>
          )}
          {prov === 'huggingface' && (
            <>
              {head('Hugging Face (نماذج مجانية + وصف وتوليد صور)')}
              <div className={cardCls + ' mb-3 flex flex-wrap items-center justify-between gap-2 text-xs'}>
                <span className="text-muted">
                  احصل على Access Token مجاني (<span dir="ltr" className="font-mono">hf_...</span>) من إعدادات حسابك على Hugging Face والصقه تحت لسحب الموديلات المجانية ونماذج الصور.
                </span>
                <a
                  href="https://huggingface.co/settings/tokens"
                  target="_blank"
                  rel="noreferrer"
                  className={ghostBtn + ' border border-primary/40 text-primary'}
                >
                  فتح صفحة التوكن ↗
                </a>
              </div>
              <KeyField
                name="HUGGINGFACE_API_KEY"
                onChange={setKeyHas('HUGGINGFACE_API_KEY')}
                verifyLabel="جرّب المفتاح + اسحب الموديلات"
                verify={async () => {
                  const r = await window.api.hf.free(true)
                  setHfRev((n) => n + 1)
                  return { ok: r.ok, message: r.ok ? 'المفتاح شغّال ✓ — ' + r.models.length + ' موديل مجاني' : (r.error ?? 'فشل التحقق') }
                }}
              />
              <HfPanel refreshKey={hfRev} />
            </>
          )}
          {prov === 'openrouter' && (
            <>
              {head('OpenRouter')}
              <KeyField name="OPENROUTER_API_KEY" verify={() => window.api.catalog.test()} onChange={setKeyHas('OPENROUTER_API_KEY')} />
              <OpenRouterSimplePanel onOAuthDone={() => setKeyHas('OPENROUTER_API_KEY')(true)} />
              <UsageChart />
              <h3 className="mb-2 mt-6 text-sm font-semibold text-muted">الموديلات المدمجة (حسب الطبقة)</h3>
              <div className="grid gap-3 md:grid-cols-3">
                {BUILTIN.map((t) => (
                  <div key={t.tier} className={cardCls}>
                    <Chip cls={TIER_LABEL[t.tier].cls}>{TIER_LABEL[t.tier].label}</Chip>
                    <ul dir="ltr" className="mt-3 space-y-1 text-start font-mono text-xs text-muted">
                      {t.models.map((x) => <li key={x} className="flex items-center justify-between gap-2"><span className="truncate">{x}</span><CapIcons caps={capMap[x]} /></li>)}
                    </ul>
                  </div>
                ))}
              </div>
            </>
          )}
          {prov === 'gemini' && (
            <>
              {head('Gemini (الحساب الأساسي + المفتاح)')}
              {subBanner('gemini', 'Google Gemini')}
              <h3 className="mb-2 text-sm font-semibold">٢. المفتاح الإضافي (Gemini API Key)</h3>
              <KeyField
                name="GEMINI_API_KEY"
                onChange={setKeyHas('GEMINI_API_KEY')}
                verify={async () => {
                  const r = await window.api.providers.check('gemini')
                  loadSyncTimes()
                  return r
                }}
              />
              <HostField id="gemini" />
              <GoogleAccountPanel onChanged={() => { load(); loadSyncTimes() }} />
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-muted">موديلات Gemini المضافة</h3>
                  <span className="text-[11px] text-muted">· آخر مزامنة: {formatSyncTime(syncTimes.gemini)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button className={ghostBtn + ' border border-outline'} onClick={fetchGem}>اسحب الموديلات</button>
                  <button className={ghostBtn + ' border border-outline'} onClick={() => openAdd(GEMINI_BASE)}>+ جديد</button>
                </div>
              </div>
              {gemMsg && <p className="mb-2 text-xs text-danger">{gemMsg}</p>}
              {customList(gemModels)}
            </>
          )}
          {prov === 'openai' && (
            <>
              {head('OpenAI / ChatGPT (الحساب الأساسي + المفتاح)')}
              {subBanner('codex', 'ChatGPT / Codex')}
              <h3 className="mb-2 text-sm font-semibold">٢. المفتاح الإضافي (OpenAI API Key)</h3>
              <KeyField
                name="OPENAI_API_KEY"
                onChange={(v) => {
                  setKeyHas('OPENAI_API_KEY')(v)
                  loadDirect()
                }}
                verify={async () => {
                  const r = await window.api.providers.check('openai')
                  loadDirect()
                  return r
                }}
              />
              <DirectModelList
                providerName="OpenAI"
                list={openaiList}
                syncedAt={syncTimes.openai ?? 0}
                syncBusy={directBusy === 'openai'}
                syncMsg={directMsg.openai}
                onSync={async () => {
                  setDirectBusy('openai')
                  try {
                    const r = await window.api.providers.check('openai')
                    setDirectMsg((p) => ({ ...p, openai: (r.ok ? '✅ ' : '❌ ') + r.message }))
                    loadDirect()
                  } finally {
                    setDirectBusy(null)
                  }
                }}
                onToggle={async (model) => {
                  await window.api.models.toggleDirect('openai', model)
                  loadDirect()
                }}
              />
            </>
          )}
          {prov === 'anthropic' && (
            <>
              {head('Anthropic / Claude (الحساب الأساسي + المفتاح)')}
              {subBanner('claude', 'Claude Code')}
              <h3 className="mb-2 text-sm font-semibold">٢. المفتاح الإضافي (Anthropic API Key)</h3>
              <KeyField
                name="ANTHROPIC_API_KEY"
                onChange={(v) => {
                  setKeyHas('ANTHROPIC_API_KEY')(v)
                  loadDirect()
                }}
                verify={async () => {
                  const r = await window.api.providers.check('anthropic')
                  loadDirect()
                  return r
                }}
              />
              <DirectModelList
                providerName="Anthropic"
                list={anthropicList}
                syncedAt={syncTimes.anthropic ?? 0}
                syncBusy={directBusy === 'anthropic'}
                syncMsg={directMsg.anthropic}
                onSync={async () => {
                  setDirectBusy('anthropic')
                  try {
                    const r = await window.api.providers.check('anthropic')
                    setDirectMsg((p) => ({ ...p, anthropic: (r.ok ? '✅ ' : '❌ ') + r.message }))
                    loadDirect()
                  } finally {
                    setDirectBusy(null)
                  }
                }}
                onToggle={async (model) => {
                  await window.api.models.toggleDirect('anthropic', model)
                  loadDirect()
                }}
              />
            </>
          )}
          {prov === 'claude' && (
            <>
              {head('الحسابات الأساسية (Claude / ChatGPT / Google)')}
              <ClaudeAccountsPanel onChanged={loadEngStatus} />
            </>
          )}
          {prov === 'local' && (() => {
            const discoveredItems = (local ?? []).flatMap((rt) =>
              rt.models.map((m) => ({
                id: `${rt.baseURL}::${m}`,
                displayId: m,
                label: rt.runtime,
                free: true,
                extraBadge: rt.runtime,
                added: models.some((x) => x.model === m && x.baseURL === rt.baseURL)
              }))
            )
            return (
              <>
                {head('محلي (Ollama / LM Studio)')}
                <ProviderModelsCard
                  title="الموديلات المحلية المنزّلة على جهازك"
                  syncLabel="اسحب الموديلات المحلية"
                  countUnit="موديل محلي"
                  items={discoveredItems}
                  syncedAt={syncTimes.local ?? 0}
                  busy={scanning}
                  onSync={scan}
                  msg={localMsg}
                  emptyText="اضغط «اسحب الموديلات المحلية» لاكتشاف الموديلات المنزّلة بـ Ollama أو LM Studio أو llama.cpp، أو استورد ملف .gguf من جهازك."
                  extraActions={
                    <>
                      <button
                        type="button"
                        className={primaryBtn + ' flex items-center gap-1 text-xs'}
                        disabled={scanning}
                        onClick={() => void syncLocalAll()}
                      >
                        <Zap size={12} /> ضيف الكل لنيرف
                      </button>
                      <button
                        type="button"
                        className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'}
                        disabled={scanning}
                        onClick={() => void importGgufFile()}
                      >
                        <FolderPlus size={12} /> إضافة ملف (.gguf)
                      </button>
                    </>
                  }
                  onAddModel={async (compoundId) => {
                    const sep = compoundId.indexOf('::')
                    const baseURL = compoundId.slice(0, sep)
                    const m = compoundId.slice(sep + 2)
                    const rt = (local ?? []).find((x) => x.baseURL === baseURL)?.runtime ?? 'محلي'
                    await addLocal(baseURL, m, rt)
                  }}
                />
                <div className="mt-4">
                  <OllamaPanel onChanged={() => void scan()} />
                </div>
                {customList(localModels)}
              </>
            )
          })()}
          {prov === 'ranking' && (
            <>
              {head('الترتيب الشامل للمنصات')}
              <PlatformsPage embedded />
            </>
          )}
          {prov === 'custom' && (
            <>
              {head('موديلات مخصصة')}
              <p className="mb-3 text-xs text-muted">أي سيرفر بيدعم واجهة OpenAI (chat/completions): Groq، Together، Mistral، سيرفرك الخاص…</p>
              {customList(otherModels)}
            </>
          )}
        </section>
      </div>
      {adding && (
        <Modal title="ضيف موديل خارجي" onClose={() => setAdding(false)}>
          <div className="space-y-3">
            <input className={inputCls} placeholder="اسم للعرض (e.g. Llama محلي)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input
              dir="ltr"
              className={inputCls + ' font-mono'}
              placeholder="Model ID (e.g. gpt-4o-mini)"
              value={form.model}
              onChange={(e) => {
                const g = guessKind(e.target.value, form.name)
                setForm({ ...form, model: e.target.value, kind: form.kind === 'chat' || kindAuto ? g : form.kind })
                setKindAuto(true)
              }}
            />
            <input dir="ltr" className={inputCls + ' font-mono'} placeholder="Base URL (فاضي = OpenRouter) e.g. http://localhost:11434/v1" value={form.baseURL} onChange={(e) => setForm({ ...form, baseURL: e.target.value })} />
            <input dir="ltr" type="password" className={inputCls} placeholder="API Key (اختياري للسيرفرات المحلية)" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} />
            <select
              className={inputCls}
              value={form.kind}
              onChange={(e) => {
                setKindAuto(false)
                setForm({ ...form, kind: e.target.value as 'chat' | 'image' | 'audio' | 'video' })
              }}
            >
              {(Object.keys(KIND_LABEL) as (keyof typeof KIND_LABEL)[]).map((k) => <option key={k} value={k}>نوع الموديل: {KIND_LABEL[k]}</option>)}
            </select>
            {form.kind === 'chat' ? (
              <select className={inputCls} value={form.tier} onChange={(e) => setForm({ ...form, tier: e.target.value as Tier })}>
                {(Object.keys(TIER_LABEL) as Tier[]).map((t) => <option key={t} value={t}>الطبقة: {TIER_LABEL[t].label}</option>)}
              </select>
            ) : (
              <>
                <input className={inputCls} placeholder="بيفيد بشو أكتر؟ (بيظهر جنبو بالقايمة)" value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} />
                <input className={inputCls} placeholder="الحد اليومي (مثلاً: 50 صورة باليوم)" value={form.limit} onChange={(e) => setForm({ ...form, limit: e.target.value })} />
                <p className="text-xs text-muted">
                  {form.kind === 'image' ? 'بيشتغل مع السيرفرات اللي بتدعم /images/generations (OpenAI وأمثالو)، أو مع OpenRouter إذا الموديل بيطلّع صور.' : form.kind === 'video' ? 'بيشتغل مع السيرفرات اللي بتدعم واجهة /videos (إنشاء مهمة ثم متابعتها، متل OpenAI Sora). الفيديو بينحفظ كملف وبيفتح بمشغّل النظام.' : 'بيشتغل مع السيرفرات اللي بتدعم /audio/speech (OpenAI وأمثالو).'}
                  {' '}بعد الحفظ بيطلع لحالو تحت زر «{form.kind === 'image' ? 'توليد صورة' : form.kind === 'video' ? 'توليد فيديو' : 'توليد صوت'}» بالشات.
                </p>
              </>
            )}
            <p className="text-xs text-muted">أي سيرفر بيدعم واجهة OpenAI (chat/completions) بيشتغل: OpenAI, Groq, Together, Ollama, LM Studio…</p>
            {error && <p className="text-sm text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setAdding(false)}>إلغاء</button>
              <button className={primaryBtn} disabled={!form.name.trim() || !form.model.trim()} onClick={add}>حفظ</button>
            </div>
          </div>
        </Modal>
      )}
      {gem && (
        <Modal title="موديلات Gemini" onClose={() => setGem(null)}>
          <div className="space-y-3">
            <p className="text-xs text-muted">النخبة مقترحة تلقائياً بالأعلى. اختار ما يناسبك ({gem.list.length} متوفر).</p>
            <CuratedChecklist
              items={gem.list}
              sel={gem.sel}
              onToggle={(id, checked) => {
                const s2 = new Set(gem.sel)
                if (checked) s2.add(id)
                else s2.delete(id)
                setGem({ ...gem, sel: s2 })
              }}
            />
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setGem(null)}>إلغاء</button>
              <button className={primaryBtn} disabled={!gem.sel.size} onClick={async () => { await window.api.gemini.import([...gem.sel]); setGem(null); load() }}>ضيف المحدد ({gem.sel.size})</button>
            </div>
          </div>
        </Modal>
      )}
      {remote && (
        <Modal title={`موديلات من ${remote.src.baseURL}`} onClose={() => setRemote(null)}>
          <div className="space-y-3">
            <p className="text-xs text-muted">النخبة مبرزة أولاً ({remote.list.length} متوفر).</p>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={remote.all} onChange={(e) => fetchRemote(remote.src, e.target.checked)} />
              عرض كل الموديلات (بما فيها المدفوعة)
            </label>
            <CuratedChecklist
              items={remote.list}
              sel={remote.sel}
              onToggle={(id, checked) => {
                const s = new Set(remote.sel)
                if (checked) s.add(id)
                else s.delete(id)
                setRemote({ ...remote, sel: s })
              }}
              extraChip={(x) => (!x.free ? <Chip>مدفوع</Chip> : null)}
            />
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setRemote(null)}>إلغاء</button>
              <button className={primaryBtn} disabled={!remote.sel.size} onClick={async () => { await window.api.models.importRemote(remote.src.id, remote.list.filter((x) => remote.sel.has(x.id)).map((x) => ({ id: x.id, free: x.free }))); setRemote(null); load() }}>ضيف المحدد ({remote.sel.size})</button>
            </div>
          </div>
        </Modal>
      )}
      {keyFor && (
        <Modal title={`مفتاح ${keyFor.name}`} onClose={() => setKeyFor(null)}>
          <div className="space-y-3">
            <input dir="ltr" type="password" className={inputCls} placeholder="API Key الجديد (فاضي = مسح المفتاح)" value={keyVal} onChange={(e) => setKeyVal(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setKeyFor(null)}>إلغاء</button>
              <button className={primaryBtn} onClick={async () => { await window.api.models.setKey(keyFor.id, keyVal); setKeyFor(null); load() }}>حفظ</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )

  return embedded ? content : (
    <PageShell title="الموديلات" subtitle="اختار المزوّد من القائمة: المفتاح، الموديلات، والتجربة بمكان واحد." action={<CheckButton c={chk} label="فحص المفاتيح والموديلات" />}>
      {content}
    </PageShell>
  )
}

// 5.21.27: دخول بحساب غوغل لـ Gemini (OAuth). المفتاح فوق ما بينلمس؛ هاد طريق تاني بجنبو.
function GoogleAccountPanel({ onChanged }: { onChanged: () => void }): ReactElement {
  const [st, setSt] = useState<{ client: boolean; connected: boolean; project: string; wide: boolean } | null>(null)
  const [id, setId] = useState('')
  const [secret, setSecret] = useState('')
  const [wide, setWide] = useState(false)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [list, setList] = useState<{ list: { id: string; added: boolean }[]; sel: Set<string> } | null>(null)
  const refresh = useCallback(() => void window.api.gauth.status().then(setSt), [])
  useEffect(() => {
    refresh()
  }, [refresh])
  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, okText: string): Promise<void> => {
    setBusy(key)
    setMsg(null)
    const r = await fn()
    setBusy('')
    setMsg({ ok: r.ok, text: r.ok ? (r.message ?? okText) : '✗ ' + (r.error ?? r.message ?? 'فشل') })
    refresh()
    if (r.ok && (key === 'login' || key === 'test')) onChanged()
  }
  return (
    <div className={cardCls + ' mb-4 space-y-3 p-4'}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">الدخول بحساب غوغل (بدون مفتاح)</h3>
        <Chip>{st?.client ? 'العميل محفوظ' : 'ما في عميل'}</Chip>
        <Chip>{st?.connected ? 'متصل ✓' : 'مش متصل'}</Chip>
      </div>
      <p className="text-xs text-muted">بتسجّل دخول بحسابك وبتستعمل Gemini من حصة حسابك. بتحتاج Desktop client من مشروعك على Google Cloud (مرة وحدة). المفتاح اللي فوق بيضل شغّال متل ما هو.</p>
      {!st?.client ? (
        <div className="space-y-2">
          <input dir="ltr" className={inputCls} placeholder="Client ID (…apps.googleusercontent.com)" value={id} onChange={(e) => setId(e.target.value)} />
          <input dir="ltr" type="password" className={inputCls} placeholder="Client Secret" value={secret} onChange={(e) => setSecret(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button className={primaryBtn} disabled={!id.trim() || !secret.trim() || !!busy} onClick={() => void run('save', () => window.api.gauth.saveClient(id, secret).then((r) => { if (r.ok) { setId(''); setSecret('') } return r }), 'انحفظ العميل')}>احفظ</button>
            <button className={ghostBtn + ' border border-outline'} disabled={!!busy} onClick={() => void run('file', () => window.api.gauth.importFile(), 'انحفظ العميل من الملف')}>استورد ملف client_secret.json</button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button className={primaryBtn} disabled={!!busy} onClick={() => void run('login', () => window.api.gauth.login(wide), 'تمام، انربط الحساب')}>
              {busy === 'login' ? 'بانتظار موافقتك بالمتصفح…' : st.connected ? 'سجّل دخول من جديد' : 'سجّل دخول بحساب غوغل'}
            </button>
            <button className={ghostBtn + ' border border-outline'} disabled={!!busy || !st.connected} onClick={() => void run('test', () => window.api.gauth.test(), 'اشتغل')}>{busy === 'test' ? 'عم أجرّب…' : 'اختبار'}</button>
            <button
              className={ghostBtn + ' border border-outline'}
              disabled={!!busy || !st.connected}
              onClick={async () => {
                setBusy('list')
                const r = await window.api.gauth.list()
                setBusy('')
                if (!r.ok) return setMsg({ ok: false, text: '✗ ' + (r.error ?? 'فشل') })
                const rec = curateModels(r.models).recommended.filter((x) => !x.added).map((x) => x.id)
                setList({ list: r.models, sel: new Set(rec) })
              }}
            >
              {busy === 'list' ? 'عم أجلب…' : 'اسحب الموديلات'}
            </button>
            {st.connected && <button className={ghostBtn + ' border border-outline'} disabled={!!busy} onClick={() => void run('out', () => window.api.gauth.logout().then((r) => ({ ok: r.ok })), 'انفصل')}>قطع</button>}
            <button className={ghostBtn + ' border border-outline'} disabled={!!busy} onClick={() => void run('reset', () => window.api.gauth.saveClient('', ''), 'انمسح العميل، حط الجديد')} title="غيّر الـ Client ID والـ Secret">غيّر العميل</button>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted">
            <input type="checkbox" checked={wide} onChange={(e) => setWide(e.target.checked)} />
            صلاحية أوسع (cloud-platform): فعّلها بس إذا الاختبار قال إنو الصلاحية ما كفت
          </label>
          {st.project && <p className="text-xs text-muted" dir="ltr">project number: {st.project}</p>}
        </div>
      )}
      {msg && <p className={'text-xs ' + (msg.ok ? 'text-success' : 'text-danger')}>{msg.text}</p>}
      {list && (
        <Modal title="موديلات Gemini (حساب غوغل)" onClose={() => setList(null)}>
          <div className="space-y-3">
            <p className="text-xs text-muted">النخبة مقترحة تلقائياً بالأعلى ({list.list.length} متوفر).</p>
            <CuratedChecklist
              items={list.list}
              sel={list.sel}
              onToggle={(id, checked) => {
                const s2 = new Set(list.sel)
                if (checked) s2.add(id)
                else s2.delete(id)
                setList({ ...list, sel: s2 })
              }}
            />
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setList(null)}>إلغاء</button>
              <button className={primaryBtn} disabled={!list.sel.size} onClick={async () => { await window.api.gauth.import([...list.sel]); setList(null); onChanged() }}>ضيف المحدد ({list.sel.size})</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
type OllamaInfo = {
  state: 'missing' | 'stopped' | 'running'
  models: string[]
  suggested: string[]
  downloadUrl: string
  chatModel: string | null
}

// Manages Ollama from inside the app: detect, start, download and delete models.
function OllamaPanel({ onChanged }: { onChanged: () => void }): ReactElement | null {
  const [st, setSt] = useState<OllamaInfo | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [prog, setProg] = useState<{ model: string; status: string; percent: number } | null>(null)
  const [custom, setCustom] = useState('')
  const refresh = useCallback(async (): Promise<void> => {
    setSt(await window.api.models.ollama.status())
  }, [])
  useEffect(() => {
    let alive = true
    void window.api.models.ollama.status().then((s) => { if (alive) setSt(s) })
    const off = window.api.models.ollama.onProgress((p) => setProg(p))
    return () => { alive = false; off() }

    }, [])

  const run = async (key: string, fn: () => Promise<void>): Promise<void> => {
    setBusy(key)
    setMsg('')
    try {
      await fn()
    } finally {
      setBusy(null)
      setProg(null)
    }
    await refresh()
    onChanged()
  }
  const start = (): Promise<void> =>
    run('start', async () => {
      const ok = await window.api.models.ollama.start()
      setMsg(ok ? '✓ Ollama اشتغل' : '✗ ما قدرت شغّله، تأكد إنه مثبّت')
    })
  const pull = (name: string): Promise<void> =>
    run('pull:' + name, async () => {
      const r = await window.api.models.ollama.pull(name)
      setMsg(r.ok ? '✓ تم تحميل ' + name : '✗ ' + (r.error ?? 'فشل التحميل'))
    })
  const del = (name: string): Promise<void> =>
    run('del:' + name, async () => {
      if (!(await askConfirm(`بدك تحذف ${name} من الجهاز؟`))) return
      const r = await window.api.models.ollama.delete(name)
      setMsg(r.ok ? '✓ تم حذف ' + name : '✗ ' + (r.error ?? 'فشل الحذف'))
    })

  if (!st) return null
  const notice = msg && <p className={'text-xs ' + (msg.startsWith('✗') ? 'text-danger' : 'text-success')}>{msg}</p>

  // Case 1: Ollama is not installed. Open the official page, never download silently.
  if (st.state === 'missing') {
    return (
      <div className={cardCls + ' mb-4 space-y-2'}>
        <p className="text-sm">Ollama مش مثبّت على جهازك.</p>
        <div className="flex flex-wrap gap-2">
          <button className={ghostBtn} onClick={() => void window.api.models.ollama.openDownload()}>تنزيل Ollama</button>
          <button className={ghostBtn} onClick={() => void refresh()}>ثبّته، افحص الآن</button>
        </div>
        {notice}
      </div>
    )
  }

  // Case 2: installed but not running.
  if (st.state === 'stopped') {
    return (
      <div className={cardCls + ' mb-4 space-y-2'}>
        <p className="text-sm">Ollama مثبّت بس مش شغّال.</p>
        <div className="flex flex-wrap gap-2">
          <button className={ghostBtn} disabled={busy !== null} onClick={() => void start()}>
            {busy === 'start' ? 'عم شغّل…' : 'شغّل Ollama'}
          </button>
        </div>
        {notice}
      </div>
    )
  }

  // Case 3: running. Download, delete, and list installed models.
  const installed = new Set(st.models)
  return (
    <div className={cardCls + ' mb-4 space-y-4'}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-success">Ollama شغّال</span>
        <button className={ghostBtn} disabled={busy !== null} onClick={() => void refresh()}>فحص</button>
      </div>

      <div className="space-y-1">
        <div className="text-xs text-muted">موديل المحادثة الخفيفة (تحية، تاريخ، طقس)</div>
        <select
          dir="ltr"
          className="w-full rounded-md border border-border bg-transparent px-2 py-1 font-mono text-xs"
          value={st.chatModel === 'auto' || (st.chatModel && st.models.includes(st.chatModel)) ? st.chatModel! : ''}
          disabled={busy !== null}
          onChange={(e) => void window.api.models.ollama.setChatModel(e.target.value || null).then(() => refresh())}
        >
          <option value="">بدون محلي: أول موديل مجاني شغّال (الافتراضي)</option>
          <option value="auto">تلقائي: البرنامج بيقيس وبيختار الأسرع من موديلاتك</option>
          {st.models.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted">الموديلات المحلية الصغيرة (1–2B) أضعف بالعربي وبتغلط بالمعلومات، وممكن تتأخر على كرت صغير. إذا فعّلت محلي وكان بطيء أو رد غلط، البرنامج بيكمل لأول موديل مجاني تلقائياً.</p>
      </div>

      <div className="space-y-2">
        <div className="text-xs text-muted">تحميل موديل</div>
        <div className="flex flex-wrap gap-2">
          <input
            dir="ltr"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="مثال: qwen3:1.7b"
            className="min-w-[12rem] flex-1 rounded-md border border-border bg-transparent px-2 py-1 font-mono text-xs"
          />
          <button
            className={ghostBtn}
            disabled={busy !== null || !custom.trim()}
            onClick={() => void pull(custom.trim())}
          >
            تحميل
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {st.suggested.map((s) => (
            <button
              key={s}
              dir="ltr"
              className={ghostBtn + ' font-mono text-xs'}
              disabled={busy !== null || installed.has(s)}
              onClick={() => void pull(s)}
            >
              {installed.has(s) ? s + ' ✓' : s}
            </button>
          ))}
        </div>
      </div>

      {prog && (
        <div className="space-y-1">
          <div dir="ltr" className="text-xs text-muted">
            {prog.model} · {prog.status} · {prog.percent}%
          </div>
          <div className="h-2 w-full overflow-hidden rounded bg-surface-2">
            <div className="h-full bg-success transition-all" style={{ width: prog.percent + '%' }} />
          </div>
        </div>
      )}

      <div className="space-y-2">
        <div className="text-xs text-muted">الموديلات المحمّلة على جهازك</div>
        {st.models.length === 0 ? (
          <p className="text-xs text-muted">ما في موديلات محمّلة بعد.</p>
        ) : (
          <ul className="space-y-1">
            {st.models.map((name) => (
              <li key={name} className="flex items-center gap-3">
                <button
                  className={ghostBtn + ' text-danger'}
                  aria-label={`حذف ${name}`}
                  disabled={busy !== null}
                  onClick={() => void del(name)}
                >
                  <Trash2 size={14} />
                </button>
                <span dir="ltr" className="truncate font-mono text-xs text-success">{name}</span>
                <Chip cls="bg-success/15 text-success">محلي</Chip>
              </li>
            ))}
          </ul>
        )}
      </div>
      {notice}
    </div>
  )
}
