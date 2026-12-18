import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { UsageChart } from './UsageChart'
import { UsagePanel } from './UsagePanel'
import { askConfirm } from './components/confirm-bus'
import { FolderPlus, Loader2, Plug, Plus, Trash2, Zap } from 'lucide-react'
import type { CustomModelInfo, Tier } from '../preload/index.d'
import { KeyField, type KeyName } from './KeyField'
import { CapIcons } from './Caps'
import { guessCaps, type Caps } from './caps-utils'
import { ProviderModelsCard } from './ProviderModelsCard'
import { formatSyncTime, translateTierLabel } from './provider-models-utils'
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
import { useLang } from './language-context'
import {
  ApinexPanel,
  CuratedChecklist,
  DirectModelList,
  NvidiaPanel,
  OpenRouterSimplePanel,
  type DirectUiModel
} from './models/ProviderPanels'
import { GoogleAccountPanel, OllamaPanel } from './models/AccountAndLocalPanels'
import { KeysNotice, PriceRow } from './models/ModelAuxWidgets'

const BUILTIN: { tier: Tier; models: string[] }[] = [
  { tier: 'TIER_1_FREE', models: ['qwen/qwen3.8-27b:free', 'google/gemma-4-31b-it:free', 'nvidia/nemotron-3-super-120b-a12b:free', 'nvidia/nemotron-3.5-lightning:free'] },
  { tier: 'TIER_2_CHEAP', models: ['deepseek/deepseek-v4.1-flash', 'google/gemini-3.5-flash-lite', 'openai/gpt-4o-mini'] },
  { tier: 'TIER_3_EXPENSIVE', models: ['anthropic/claude-sonnet-5', 'openai/gpt-4o'] }
]
const PROVIDERS = [
  { id: 'claude', ar: '🔑 الحسابات الأساسية (تسجيل دخول)', en: '🔑 Primary Accounts (Sign in)' },
  { id: 'general', ar: 'عام: المجاني والتكلفة', en: 'General: Free & Cost' },
  { id: 'openrouter', ar: 'OpenRouter', en: 'OpenRouter', key: 'OPENROUTER_API_KEY' },
  { id: 'apinex', ar: 'APInex', en: 'APInex', key: 'APINEX_API_KEY' },
  { id: 'nvidia', ar: 'NVIDIA', en: 'NVIDIA', key: 'NVIDIA_API_KEY' },
  { id: 'huggingface', ar: 'Hugging Face', en: 'Hugging Face', key: 'HUGGINGFACE_API_KEY' },
  { id: 'gemini', ar: 'Gemini', en: 'Gemini', key: 'GEMINI_API_KEY' },
  { id: 'openai', ar: 'OpenAI', en: 'OpenAI', key: 'OPENAI_API_KEY' },
  { id: 'anthropic', ar: 'Anthropic', en: 'Anthropic', key: 'ANTHROPIC_API_KEY' },
  { id: 'local', ar: 'محلي (Ollama / LM Studio)', en: 'Local (Ollama / LM Studio)' },
  { id: 'ranking', ar: '📊 الترتيب الشامل للمنصات', en: '📊 Overall Platform Ranking' },
  { id: 'custom', ar: 'موديلات مخصصة', en: 'Custom Models' }
] as const

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/openai/'
const empty = { name: '', model: '', baseURL: '', apiKey: '', tier: 'TIER_2_CHEAP' as Tier, kind: 'chat' as 'chat' | 'image' | 'audio' | 'video', desc: '', limit: '' }
const KIND_LABEL = {
  chat: ['محادثة', 'Chat'],
  image: ['توليد صور', 'Image generation'],
  audio: ['توليد صوت', 'Audio generation'],
  video: ['توليد فيديو', 'Video generation']
} as const

export function ModelsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { tr, lang, isEn } = useLang()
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
          ? tr(`✅ تمت إضافة وتفعيل ${r.added} موديل محلي داخل نيرف.`, `✅ Added and enabled ${r.added} local models in Nerve.`)
          : r.runtimes.length
            ? tr('✓ كل الموديلات المحمّلة على جهازك مضافة مسبقاً.', '✓ All downloaded models on your device are already added.')
            : tr('⚠️ ما لقيت سيرفر محلي شغّال (Ollama / LM Studio / llama.cpp / Jan).', '⚠️ No running local server found (Ollama / LM Studio / llama.cpp / Jan).')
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
        setLocalMsg('❌ ' + (r.error ?? tr('فشل إضافة ملف GGUF', 'Failed to import GGUF file')))
      } else {
        setLocalMsg(tr(`✅ تم استيراد الموديل ${r.modelName} وتفعيله في نيرف!`, `✅ Imported model ${r.modelName} and enabled it in Nerve!`))
        await scan()
        await window.api.models.list().then(setModels)
      }
    } finally {
      setScanning(false)
    }
  }
  const addLocal = async (baseURL: string, model: string, runtime: string): Promise<void> => {
    const r = await window.api.models.add({ name: `${model} (${runtime})`, model, baseURL, tier: 'TIER_1_FREE' })
    if (!r.ok) setError(r.error ?? tr('خطأ', 'Error'))
    else setLocalMsg(tr(`✅ تمت إضافة ${model} لقائمة نيرف`, `✅ Added ${model} to Nerve`))
    load()
  }
  const [remote, setRemote] = useState<{ src: CustomModelInfo; list: { id: string; recommended: boolean; added: boolean; free: boolean }[]; sel: Set<string>; all: boolean } | null>(null)
  const [remoteBusy, setRemoteBusy] = useState<string | null>(null)
  const [gem, setGem] = useState<{ list: { id: string; added: boolean }[]; sel: Set<string> } | null>(null)
  const [gemMsg, setGemMsg] = useState('')
  const fetchGem = async (): Promise<void> => {
    setGemMsg(tr('عم أجلب…', 'Fetching…'))
    const r = await window.api.gemini.list()
    loadSyncTimes()
    if (!r.ok) return setGemMsg('✗ ' + (r.error ?? tr('فشل', 'Failed')))
    setGemMsg('')
    const rec = curateModels(r.models).recommended.filter((x) => !x.added).map((x) => x.id)
    setGem({ list: r.models, sel: new Set(rec) })
  }
  const fetchRemote = async (m: CustomModelInfo, all = false): Promise<void> => {
    setRemoteBusy(m.id)
    const r = await window.api.models.fetchRemote(m.id, all)
    setRemoteBusy(null)
    if (!r.ok || !r.models) return setResults((p) => ({ ...p, [m.id]: { ok: false, message: r.error ?? tr('فشل الجلب', 'Fetch failed') } }))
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
    if (!r.ok) return setError(r.error ?? tr('خطأ', 'Error'))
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
  const kindLabel = (k: keyof typeof KIND_LABEL): string => tr(KIND_LABEL[k][0], KIND_LABEL[k][1])
  const subBanner = (kind: 'claude' | 'codex' | 'gemini', label: string): ReactNode => {
    const st = engStatus?.[kind]
    const active = kind === 'gemini' ? st && 'mode' in st && st.mode === 'subscription' : !!st?.loggedIn
    const detail = st && 'email' in st && st.email ? st.email : st && 'plan' in st && st.plan ? st.plan : ''
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-card border border-primary/30 bg-primary/5 p-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <span>{tr(`١. الحساب الأساسي (${label} — اشتراك)`, `1. Primary Account (${label} — Subscription)`)}</span>
            {active ? <Chip cls="bg-success/15 text-success">{tr('متصل ✓', 'Connected ✓')}</Chip> : <Chip cls="bg-surface2 text-muted">{tr('غير مسجّل', 'Not signed in')}</Chip>}
          </div>
          <div className="text-xs text-muted">
            {active
              ? detail || tr('يعمل عبر اشتراكك المسجّل في «الحسابات الأساسية».', 'Running via your subscription signed in under "Primary Accounts".')
              : tr('سجّل الدخول بحساب اشتراكك للاستعمال بدون صرف من مفتاح API.', 'Sign in with your subscription account to use it without spending API key credits.')}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={ghostBtn + ' border border-outline text-xs'} onClick={() => void window.api.engineAccounts.login(kind).then(() => setTimeout(loadEngStatus, 3000))}>
            {active ? tr('تبديل الحساب', 'Switch account') : tr('تسجيل الدخول', 'Sign in')}
          </button>
          <button type="button" className={ghostBtn + ' border border-outline text-xs'} onClick={() => pickProv('claude')}>
            {tr('إدارة الحسابات', 'Manage accounts')}
          </button>
        </div>
      </div>
    )
  }
  const customList = (list: CustomModelInfo[]): ReactNode => (
    <>
      {list.length === 0 ? (
        <Empty text={tr('ما في موديلات مخصصة - ضيف موديل خارجي (OpenAI-compatible أو OpenRouter)', 'No custom models yet — add an external model (OpenAI-compatible or OpenRouter)')} />
      ) : (
        <div className="space-y-2">
          {list.length > 4 && <input className={inputCls} value={mq} onChange={(e) => setMq(e.target.value)} placeholder={tr('ابحث عن موديل بالاسم…', 'Search models by name…')} dir="auto" />}
          {list.filter((m) => !mq.trim() || (m.name + ' ' + m.model + ' ' + (m.baseURL ?? '')).toLowerCase().includes(mq.trim().toLowerCase())).map((m) => {
            const r = results[m.id]
            return (
              <div key={m.id} className={cardCls + ' flex flex-wrap items-center justify-between gap-3'}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={'font-semibold' + (isLocal(m) ? ' text-success' : '')} style={isLocal(m) ? undefined : { color: nameColor(m.model + ' ' + m.name) }}>{m.name}</span>
                    {isLocal(m) && <Chip cls="bg-success/15 text-success">{tr('محلي', 'Local')}</Chip>}
                    {m.kind && m.kind !== 'chat' ? <Chip cls="bg-primary/15 text-primary">{kindLabel(m.kind)}</Chip> : <Chip cls={TIER_LABEL[m.tier].cls}>{translateTierLabel(m.tier, TIER_LABEL[m.tier].label, tr)}</Chip>}
                    {m.hasKey && <Chip>{tr('مفتاح محفوظ', 'Key saved')}</Chip>}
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
                      aria-label={tr(`حذف ${m.name}`, `Delete ${m.name}`)}
                      onClick={async () => {
                        if (await askConfirm(tr(`بدك تحذف الموديل ${m.name}؟`, `Delete model ${m.name}?`))) {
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
                    {testing === m.id ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />} {tr('اختبار', 'Test')}
                  </button>
                  <button
                    className={ghostBtn}
                    title={tr('ترتيب التجربة داخل طبقته: قبل أو بعد موديلات OpenRouter', 'Fallback order within its tier: before or after OpenRouter models')}
                    onClick={async () => { await window.api.models.setPosition(m.id, !m.last); load() }}
                  >
                    {m.last ? tr('بينجرّب: بعد', 'Order: after') : tr('بينجرّب: أول', 'Order: first')}
                  </button>
                  {m.baseURL && m.hasKey && !m.baseURL.includes('11434') && (
                    <button className={ghostBtn} disabled={remoteBusy === m.id} onClick={() => fetchRemote(m)}>{remoteBusy === m.id ? tr('عم أجلب…', 'Fetching…') : tr('جلب المجانية', 'Pull free')}</button>
                  )}
                  <button className={ghostBtn} onClick={() => { setKeyVal(''); setKeyFor(m) }}>{tr('المفتاح', 'Key')}</button>
                  {!isLocal(m) && (
                  <button
                    className={ghostBtn + ' text-danger'}
                    aria-label={tr(`حذف ${m.name}`, `Delete ${m.name}`)}
                    onClick={async () => {
                      if (await askConfirm(tr(`بدك تحذف الموديل ${m.name}؟`, `Delete model ${m.name}?`))) {
                        await window.api.models.remove(m.id)
                        load()
                      }
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                  )}
                  <Toggle checked={m.enabled} label={tr(`تفعيل ${m.name}`, `Enable ${m.name}`)} onChange={async () => { await window.api.models.toggle(m.id); load() }} />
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
      {embedded && <div className="mb-3 flex justify-end"><CheckButton c={chk} label={tr('فحص المفاتيح والموديلات', 'Check keys & models')} /></div>}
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
              <span className="truncate">{tr(p.ar, p.en)}</span>
              {dot(p.id) && <span className="h-2 w-2 shrink-0 rounded-full bg-success" aria-label={tr('جاهز', 'Ready')} />}
            </button>
          ))}
          <button className={ghostBtn + ' mt-2 flex w-full items-center justify-center gap-1 border border-primary text-primary'} onClick={() => openAdd()}>
            <Plus size={14} /> {tr('إضافة', 'Add')}
          </button>
        </aside>

        <section className="min-w-0 flex-1">
          {prov === 'general' && (
            <>
              {head(tr('عام: المجاني والتكلفة', 'General: Free & Cost'))}
              <SpendPanel />
              <UsageChart />
              <p className="mt-3 text-xs text-muted">{tr('الراوتر بيجرّب الموديلات حسب الطبقة (مجاني، رخيص، قوي) وبينتقل للتالي إذا فشل واحد.', 'The router tries models by tier (Free, Budget, Pro) and falls back to the next one if a model fails.')}</p>
            </>
          )}
          {prov === 'apinex' && (
            <>
              {head('APInex')}
              <p className="mb-3 text-xs text-muted">
                {tr(
                  'بوابة ثانية فيها موديلات مجانية بدون اشتراك. تضيف مفتاحها هون، وبتقدر تختار إذا تبدأ قبل OpenRouter أو بعده.',
                  'A second gateway with free models and no subscription required. Add its key here, and choose whether it runs before or after OpenRouter.'
                )}
              </p>
              <KeyField name="APINEX_API_KEY" onChange={setKeyHas('APINEX_API_KEY')} />
              <ApinexPanel />
            </>
          )}
          {prov === 'nvidia' && (
            <>
              {head('NVIDIA')}
              <p className="mb-3 text-xs text-muted">
                {tr(
                  'مجاني بمفتاحك من build.nvidia.com (حد سرعة حوالي 40 طلب بالدقيقة ورصيد محدود). بيدخل بآخر المجاني، وبتقدر تختار موديلاتو من قائمة «الموديل».',
                  'Free with your build.nvidia.com key (~40 req/min rate limit and limited credits). Joins the end of the free tier, and you can pick its models from the Model menu.'
                )}
              </p>
              <KeyField
                name="NVIDIA_API_KEY"
                onChange={setKeyHas('NVIDIA_API_KEY')}
                verifyLabel={tr('جرّب المفتاح + اسحب الموديلات', 'Test key + pull models')}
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
              {head(tr('Hugging Face (نماذج مجانية + وصف وتوليد صور)', 'Hugging Face (Free models + Vision & Image gen)'))}
              <div className={cardCls + ' mb-3 flex flex-wrap items-center justify-between gap-2 text-xs'}>
                <span className="text-muted">
                  {isEn ? (
                    <>
                      Get a free Access Token (<span dir="ltr" className="font-mono">hf_...</span>) from your Hugging Face account settings and paste it below to pull free text and image models.
                    </>
                  ) : (
                    <>
                      احصل على Access Token مجاني (<span dir="ltr" className="font-mono">hf_...</span>) من إعدادات حسابك على Hugging Face والصقه تحت لسحب الموديلات المجانية ونماذج الصور.
                    </>
                  )}
                </span>
                <a
                  href="https://huggingface.co/settings/tokens"
                  target="_blank"
                  rel="noreferrer"
                  className={ghostBtn + ' border border-primary/40 text-primary'}
                >
                  {tr('فتح صفحة التوكن ↗', 'Open token page ↗')}
                </a>
              </div>
              <KeyField
                name="HUGGINGFACE_API_KEY"
                onChange={setKeyHas('HUGGINGFACE_API_KEY')}
                verifyLabel={tr('جرّب المفتاح + اسحب الموديلات', 'Test key + pull models')}
                verify={async () => {
                  const r = await window.api.hf.free(true)
                  setHfRev((n) => n + 1)
                  return {
                    ok: r.ok,
                    message: r.ok
                      ? tr('المفتاح شغّال ✓ — ' + r.models.length + ' موديل مجاني', 'Key is working ✓ — ' + r.models.length + ' free models')
                      : (r.error ?? tr('فشل التحقق', 'Verification failed'))
                  }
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
              <h3 className="mb-2 mt-6 text-sm font-semibold text-muted">{tr('الموديلات المدمجة (حسب الطبقة)', 'Built-in models (by tier)')}</h3>
              <div className="grid gap-3 md:grid-cols-3">
                {BUILTIN.map((t) => (
                  <div key={t.tier} className={cardCls}>
                    <Chip cls={TIER_LABEL[t.tier].cls}>{translateTierLabel(t.tier, TIER_LABEL[t.tier].label, tr)}</Chip>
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
              {head(tr('Gemini (الحساب الأساسي + المفتاح)', 'Gemini (Primary Account + Key)'))}
              {subBanner('gemini', 'Google Gemini')}
              <h3 className="mb-2 text-sm font-semibold">{tr('٢. المفتاح الإضافي (Gemini API Key)', '2. Additional API Key (Gemini API Key)')}</h3>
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
                  <h3 className="text-sm font-semibold text-muted">{tr('موديلات Gemini المضافة', 'Added Gemini models')}</h3>
                  <span className="text-[11px] text-muted">{tr('· آخر مزامنة:', '· Last synced:')} {formatSyncTime(syncTimes.gemini, lang)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button className={ghostBtn + ' border border-outline'} onClick={fetchGem}>{tr('اسحب الموديلات', 'Pull models')}</button>
                  <button className={ghostBtn + ' border border-outline'} onClick={() => openAdd(GEMINI_BASE)}>{tr('+ جديد', '+ New')}</button>
                </div>
              </div>
              {gemMsg && <p className="mb-2 text-xs text-danger">{gemMsg}</p>}
              {customList(gemModels)}
            </>
          )}
          {prov === 'openai' && (
            <>
              {head(tr('OpenAI / ChatGPT (الحساب الأساسي + المفتاح)', 'OpenAI / ChatGPT (Primary Account + Key)'))}
              {subBanner('codex', 'ChatGPT / Codex')}
              <h3 className="mb-2 text-sm font-semibold">{tr('٢. المفتاح الإضافي (OpenAI API Key)', '2. Additional API Key (OpenAI API Key)')}</h3>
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
              {head(tr('Anthropic / Claude (الحساب الأساسي + المفتاح)', 'Anthropic / Claude (Primary Account + Key)'))}
              {subBanner('claude', 'Claude Code')}
              <h3 className="mb-2 text-sm font-semibold">{tr('٢. المفتاح الإضافي (Anthropic API Key)', '2. Additional API Key (Anthropic API Key)')}</h3>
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
              {head(tr('الحسابات الأساسية (Claude / ChatGPT / Google)', 'Primary Accounts (Claude / ChatGPT / Google)'))}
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
                {head(tr('محلي (Ollama / LM Studio)', 'Local (Ollama / LM Studio)'))}
                <ProviderModelsCard
                  title={tr('الموديلات المحلية المنزّلة على جهازك', 'Local models downloaded on your device')}
                  syncLabel={tr('اسحب الموديلات المحلية', 'Scan local models')}
                  countUnit={tr('موديل محلي', 'local models')}
                  items={discoveredItems}
                  syncedAt={syncTimes.local ?? 0}
                  busy={scanning}
                  onSync={scan}
                  msg={localMsg}
                  emptyText={tr(
                    'اضغط «اسحب الموديلات المحلية» لاكتشاف الموديلات المنزّلة بـ Ollama أو LM Studio أو llama.cpp، أو استورد ملف .gguf من جهازك.',
                    'Click "Scan local models" to detect models downloaded in Ollama, LM Studio, or llama.cpp, or import a .gguf file from your device.'
                  )}
                  extraActions={
                    <>
                      <button
                        type="button"
                        className={primaryBtn + ' flex items-center gap-1 text-xs'}
                        disabled={scanning}
                        onClick={() => void syncLocalAll()}
                      >
                        <Zap size={12} /> {tr('ضيف الكل لنيرف', 'Add all to Nerve')}
                      </button>
                      <button
                        type="button"
                        className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'}
                        disabled={scanning}
                        onClick={() => void importGgufFile()}
                      >
                        <FolderPlus size={12} /> {tr('إضافة ملف (.gguf)', 'Import file (.gguf)')}
                      </button>
                    </>
                  }
                  onAddModel={async (compoundId) => {
                    const sep = compoundId.indexOf('::')
                    const baseURL = compoundId.slice(0, sep)
                    const m = compoundId.slice(sep + 2)
                    const rt = (local ?? []).find((x) => x.baseURL === baseURL)?.runtime ?? tr('محلي', 'Local')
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
              {head(tr('الترتيب الشامل للمنصات', 'Overall Platform Ranking'))}
              <PlatformsPage embedded />
            </>
          )}
          {prov === 'custom' && (
            <>
              {head(tr('موديلات مخصصة', 'Custom Models'))}
              <p className="mb-3 text-xs text-muted">{tr('أي سيرفر بيدعم واجهة OpenAI (chat/completions): Groq، Together، Mistral، سيرفرك الخاص…', 'Any server supporting the OpenAI API (chat/completions): Groq, Together, Mistral, your own server…')}</p>
              {customList(otherModels)}
            </>
          )}
        </section>
      </div>
      {adding && (
        <Modal title={tr('ضيف موديل خارجي', 'Add external model')} onClose={() => setAdding(false)}>
          <div className="space-y-3">
            <input dir="auto" className={inputCls} placeholder={tr('اسم للعرض (e.g. Llama محلي)', 'Display name (e.g. Local Llama)')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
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
            <input dir="ltr" className={inputCls + ' font-mono'} placeholder={tr('Base URL (فاضي = OpenRouter) e.g. http://localhost:11434/v1', 'Base URL (empty = OpenRouter) e.g. http://localhost:11434/v1')} value={form.baseURL} onChange={(e) => setForm({ ...form, baseURL: e.target.value })} />
            <input dir="ltr" type="password" className={inputCls} placeholder={tr('API Key (اختياري للسيرفرات المحلية)', 'API Key (optional for local servers)')} value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} />
            <select
              className={inputCls}
              value={form.kind}
              onChange={(e) => {
                setKindAuto(false)
                setForm({ ...form, kind: e.target.value as 'chat' | 'image' | 'audio' | 'video' })
              }}
            >
              {(Object.keys(KIND_LABEL) as (keyof typeof KIND_LABEL)[]).map((k) => <option key={k} value={k}>{tr('نوع الموديل:', 'Model type:')} {kindLabel(k)}</option>)}
            </select>
            {form.kind === 'chat' ? (
              <select className={inputCls} value={form.tier} onChange={(e) => setForm({ ...form, tier: e.target.value as Tier })}>
                {(Object.keys(TIER_LABEL) as Tier[]).map((t) => <option key={t} value={t}>{tr('الطبقة:', 'Tier:')} {translateTierLabel(t, TIER_LABEL[t].label, tr)}</option>)}
              </select>
            ) : (
              <>
                <input dir="auto" className={inputCls} placeholder={tr('بيفيد بشو أكتر؟ (بيظهر جنبو بالقايمة)', 'What is it best for? (shown next to it in the list)')} value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} />
                <input dir="auto" className={inputCls} placeholder={tr('الحد اليومي (مثلاً: 50 صورة باليوم)', 'Daily limit (e.g. 50 images/day)')} value={form.limit} onChange={(e) => setForm({ ...form, limit: e.target.value })} />
                <p className="text-xs text-muted">
                  {form.kind === 'image'
                    ? tr(
                        'بيشتغل مع السيرفرات اللي بتدعم /images/generations (OpenAI وأمثالو)، أو مع OpenRouter إذا الموديل بيطلّع صور.',
                        'Works with servers supporting /images/generations (OpenAI and compatible), or OpenRouter if the model outputs images.'
                      )
                    : form.kind === 'video'
                      ? tr(
                          'بيشتغل مع السيرفرات اللي بتدعم واجهة /videos (إنشاء مهمة ثم متابعتها، متل OpenAI Sora). الفيديو بينحفظ كملف وبيفتح بمشغّل النظام.',
                          'Works with servers supporting the /videos API (job creation & polling, like OpenAI Sora). The video is saved as a file and opens in your system player.'
                        )
                      : tr(
                          'بيشتغل مع السيرفرات اللي بتدعم /audio/speech (OpenAI وأمثالو).',
                          'Works with servers supporting /audio/speech (OpenAI and compatible).'
                        )}
                  {' '}
                  {tr(
                    `بعد الحفظ بيطلع لحالو تحت زر «${form.kind === 'image' ? 'توليد صورة' : form.kind === 'video' ? 'توليد فيديو' : 'توليد صوت'}» بالشات.`,
                    `After saving, it appears automatically under the "${form.kind === 'image' ? 'Generate image' : form.kind === 'video' ? 'Generate video' : 'Generate audio'}" button in chat.`
                  )}
                </p>
              </>
            )}
            <p className="text-xs text-muted">{tr('أي سيرفر بيدعم واجهة OpenAI (chat/completions) بيشتغل: OpenAI, Groq, Together, Ollama, LM Studio…', 'Any server supporting the OpenAI API (chat/completions) works: OpenAI, Groq, Together, Ollama, LM Studio…')}</p>
            {error && <p className="text-sm text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setAdding(false)}>{tr('إلغاء', 'Cancel')}</button>
              <button className={primaryBtn} disabled={!form.name.trim() || !form.model.trim()} onClick={add}>{tr('حفظ', 'Save')}</button>
            </div>
          </div>
        </Modal>
      )}
      {gem && (
        <Modal title={tr('موديلات Gemini', 'Gemini models')} onClose={() => setGem(null)}>
          <div className="space-y-3">
            <p className="text-xs text-muted">{tr(`النخبة مقترحة تلقائياً بالأعلى. اختار ما يناسبك (${gem.list.length} متوفر).`, `Top picks are pre-selected above. Choose what suits you (${gem.list.length} available).`)}</p>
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
              <button className={ghostBtn} onClick={() => setGem(null)}>{tr('إلغاء', 'Cancel')}</button>
              <button className={primaryBtn} disabled={!gem.sel.size} onClick={async () => { await window.api.gemini.import([...gem.sel]); setGem(null); load() }}>{tr(`ضيف المحدد (${gem.sel.size})`, `Add selected (${gem.sel.size})`)}</button>
            </div>
          </div>
        </Modal>
      )}
      {remote && (
        <Modal title={tr(`موديلات من ${remote.src.baseURL}`, `Models from ${remote.src.baseURL}`)} onClose={() => setRemote(null)}>
          <div className="space-y-3">
            <p className="text-xs text-muted">{tr(`النخبة مبرزة أولاً (${remote.list.length} متوفر).`, `Top picks are highlighted first (${remote.list.length} available).`)}</p>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={remote.all} onChange={(e) => fetchRemote(remote.src, e.target.checked)} />
              {tr('عرض كل الموديلات (بما فيها المدفوعة)', 'Show all models (including paid)')}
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
              extraChip={(x) => (!x.free ? <Chip>{tr('مدفوع', 'Paid')}</Chip> : null)}
            />
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setRemote(null)}>{tr('إلغاء', 'Cancel')}</button>
              <button className={primaryBtn} disabled={!remote.sel.size} onClick={async () => { await window.api.models.importRemote(remote.src.id, remote.list.filter((x) => remote.sel.has(x.id)).map((x) => ({ id: x.id, free: x.free }))); setRemote(null); load() }}>{tr(`ضيف المحدد (${remote.sel.size})`, `Add selected (${remote.sel.size})`)}</button>
            </div>
          </div>
        </Modal>
      )}
      {keyFor && (
        <Modal title={tr(`مفتاح ${keyFor.name}`, `Key for ${keyFor.name}`)} onClose={() => setKeyFor(null)}>
          <div className="space-y-3">
            <input dir="ltr" type="password" className={inputCls} placeholder={tr('API Key الجديد (فاضي = مسح المفتاح)', 'New API Key (empty = clear key)')} value={keyVal} onChange={(e) => setKeyVal(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button className={ghostBtn} onClick={() => setKeyFor(null)}>{tr('إلغاء', 'Cancel')}</button>
              <button className={primaryBtn} onClick={async () => { await window.api.models.setKey(keyFor.id, keyVal); setKeyFor(null); load() }}>{tr('حفظ', 'Save')}</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )

  return embedded ? content : (
    <PageShell
      title={tr('الموديلات', 'Models')}
      subtitle={tr('اختار المزوّد من القائمة: المفتاح، الموديلات، والتجربة بمكان واحد.', 'Choose a provider from the list: key, models, and testing in one place.')}
      action={<CheckButton c={chk} label={tr('فحص المفاتيح والموديلات', 'Check keys & models')} />}
    >
      {content}
    </PageShell>
  )
}
