import { useEffect, useState } from 'react'
import { Check, Globe, X } from 'lucide-react'
import { DONE_KEY, NAME_KEY } from './onboarding-storage'
import { useLang } from './language-context'

type Msg = { ok: boolean; text: string } | null

// First-run wizard: name, OpenRouter key (free tier is enough), pull + enable models, then done.
export function Onboarding({ onClose }: { onClose: () => void }) {
  const { lang, setLang, isEn, tr, dir } = useLang()
  const STEPS = isEn ? ['Welcome', 'OpenRouter Key', 'Models', 'Ready'] : ['أهلاً', 'مفتاح OpenRouter', 'الموديلات', 'جاهز']
  const [step, setStep] = useState(0)
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) ?? ''
    } catch {
      return ''
    }
  })
  const [key, setKey] = useState('')
  const [msg, setMsg] = useState<Msg>(null)
  const [busy, setBusy] = useState(false)
  const [keyOk, setKeyOk] = useState(false)
  const [modelsOk, setModelsOk] = useState(false)
  const [freeOnly, setFreeOnly] = useState(true)
  const [st, setSt] = useState<{ key: boolean; ollama: boolean; localMaster: boolean } | null>(null)

  useEffect(() => {
    window.api.spend.get().then(setFreeOnly).catch(() => undefined)
    window.api.status().then(setSt).catch(() => undefined)
  }, [])

  const finish = (): void => {
    try {
      localStorage.setItem(DONE_KEY, '1')
      if (name.trim()) localStorage.setItem(NAME_KEY, name.trim())
    } catch {
      /* storage unavailable: the wizard just shows again next time */
    }
    onClose()
  }

  const saveKey = async (): Promise<void> => {
    const v = key.trim()
    if (v.length < 10) {
      setMsg({ ok: false, text: tr('الصق المفتاح كامل (بيبدأ بـ sk-or-).', 'Paste the full key (starts with sk-or-).') })
      return
    }
    setBusy(true)
    setMsg(null)
    try {
      await window.api.setKey('OPENROUTER_API_KEY', v)
      const r = await window.api.catalog.test()
      setMsg({ ok: r.ok, text: r.message })
      setKeyOk(r.ok)
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  const pullModels = async (): Promise<void> => {
    setBusy(true)
    setMsg(null)
    try {
      const r = await window.api.catalog.fetch()
      setMsg({ ok: r.ok, text: r.ok ? tr(`جبت ${r.total} موديل وفعّلت الموديلات الافتراضية.`, `Fetched ${r.total} models and enabled the defaults.`) : r.message })
      setModelsOk(r.ok)
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  const toggleFree = async (): Promise<void> => {
    const next = !freeOnly
    setFreeOnly(await window.api.spend.set(next))
  }

  const oauthConnect = async (): Promise<void> => {
    setBusy(true)
    setMsg(null)
    try {
      const r = await window.api.openrouterOauth()
      if (!r.ok) {
        setMsg({ ok: false, text: r.error ?? tr('تعذّر تسجيل الدخول عبر OpenRouter', 'Could not sign in via OpenRouter') })
        return
      }
      setKey('connected-via-oauth')
      setKeyOk(true)
      setMsg({ ok: true, text: tr('✅ تم ربط حساب OpenRouter تلقائياً!', '✅ OpenRouter account connected automatically!') })
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  const go = (n: number): void => {
    setMsg(null)
    setStep(n)
  }

  const btn = 'rounded-full px-5 py-2 text-sm disabled:opacity-50'
  const primary = btn + ' bg-primary text-white'
  const ghost = btn + ' border border-outline hover:bg-surface2'

  return (
    <div data-side-overlay dir={dir} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-[480px] max-w-[94vw] rounded-card border border-outline bg-surface p-6 shadow-card">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs text-muted">
            {STEPS.map((s, i) => (
              <span key={s} className={i === step ? 'font-semibold text-primary' : i < step ? 'text-fg' : ''}>
                {i + 1}. {s}
                {i < STEPS.length - 1 ? ' ›' : ''}
              </span>
            ))}
          </div>
          <button onClick={finish} title={tr('تخطي', 'Skip')} className="rounded-full p-1 text-muted hover:bg-surface2">
            <X size={16} />
          </button>
        </div>

        {step === 0 && (
          <div className="space-y-3 text-sm">
            <div className="text-lg font-semibold">{tr('أهلاً فيك في Nerve', 'Welcome to Nerve')}</div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                <Globe size={14} className="text-primary" />
                <span>اختار اللغة · Choose Language</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLang('ar')}
                  className={
                    'rounded-xl border px-3 py-2.5 text-start transition ' +
                    (lang === 'ar' ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary/30' : 'border-outline bg-surface2/50 hover:bg-surface2')
                  }
                >
                  <div className="font-semibold">العربية (الشامية)</div>
                  <div className="mt-0.5 text-[11px] text-muted">RTL · واجهة عربية وردود شامية</div>
                </button>
                <button
                  type="button"
                  dir="ltr"
                  onClick={() => setLang('en')}
                  className={
                    'rounded-xl border px-3 py-2.5 text-start transition ' +
                    (lang === 'en' ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary/30' : 'border-outline bg-surface2/50 hover:bg-surface2')
                  }
                >
                  <div className="font-semibold">English</div>
                  <div className="mt-0.5 text-[11px] text-muted">LTR · English UI &amp; replies</div>
                </button>
              </div>
            </div>
            <p className="text-muted">
              {tr(
                'البرنامج بيشتغل بمفاتيح API من حسابك انت (OpenRouter أو Google أو Claude أو ChatGPT). كل شي بيبقى على جهازك.',
                'Nerve runs on API keys from your own accounts (OpenRouter, Google, Claude, or ChatGPT). Everything stays on your device.'
              )}
            </p>
            <p className="rounded-card border border-warning/40 bg-warning/10 p-2 text-[11px] text-muted">
              {tr(
                'البرنامج ما يستعمل حسابات الاشتراك الشخصية لتسجيل الدخول، لأن شروط هالخدمات تمنع ذلك. أنت مسؤول عن الالتزام بشروط كل مزوّد وبقوانين بلدك.',
                'The app does not use personal subscription logins where provider terms prohibit it. You are responsible for complying with each provider’s terms and your local laws.'
              )}
            </p>
            <label className="block">
              <span className="mb-1 block text-muted">{tr('شو بدك نناديك؟ (اختياري)', 'What should we call you? (optional)')}</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tr('اسمك', 'Your name')}
                className="w-full rounded-xl border border-outline bg-bg px-3 py-2 outline-none focus:border-primary"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={finish} className={ghost}>
                {tr('تخطي', 'Skip')}
              </button>
              <button onClick={() => go(1)} className={primary}>
                {tr('يلا نبدأ', "Let's start")}
              </button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3 text-sm">
            <div className="text-lg font-semibold">{tr('اربط حسابك بضغطة واحدة (OpenRouter)', 'Connect your account in one click (OpenRouter)')}</div>
            <p className="text-muted">
              {tr(
                'سجّل دخول بحساب Google أو GitHub عبر OpenRouter، وبيفتحلك Nerve تلقائياً عشرات النماذج المجانية والقوية بدون ما تنسخ أي مفتاح بإيدك!',
                'Sign in with Google or GitHub via OpenRouter, and Nerve will automatically unlock dozens of free and powerful models without copying any key manually!'
              )}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void oauthConnect()}
              className="w-full rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-white shadow-card transition hover:opacity-90 disabled:opacity-50"
            >
              {busy ? tr('بانتظار إتمام تسجيل الدخول بالمتصفح…', 'Waiting for browser sign-in to complete…') : tr('🚀 سجّل دخول بحساب Google / GitHub عبر OpenRouter', '🚀 Sign in with Google / GitHub via OpenRouter')}
            </button>
            <div className="border-t border-outline pt-3 text-xs text-muted">
              {tr(
                'أو لو عندك مفتاح OpenRouter جاهز (أو بدك تضيف Google / ChatGPT / Claude لاحقاً من الإعدادات):',
                'Or if you already have an OpenRouter key (or want to add Google / ChatGPT / Claude later in Settings):'
              )}
            </div>
            <input
              type="password"
              dir="ltr"
              value={key}
              onChange={(e) => {
                setKey(e.target.value)
                setKeyOk(false)
              }}
              placeholder={tr('اختياري: الصق مفتاح sk-or-v1-…', 'Optional: paste sk-or-v1-… key')}
              className="w-full rounded-xl border border-outline bg-bg px-3 py-2 outline-none focus:border-primary"
            />
            {msg && <div className={msg.ok ? 'text-success' : 'text-warning'}>{msg.text}</div>}
            <div className="flex justify-between gap-2 pt-2">
              <button onClick={() => go(0)} className={ghost}>
                {tr('رجوع', 'Back')}
              </button>
              <div className="flex gap-2">
                {!keyOk && (
                  <button onClick={finish} className={ghost}>
                    {tr('تخطي، بضيفها لاحقاً', "Skip, I'll add it later")}
                  </button>
                )}
                <button disabled={busy || !key.trim()} onClick={saveKey} className={keyOk ? ghost : primary}>
                  {busy ? tr('عم أفحص…', 'Testing…') : tr('حفظ واختبار', 'Save & Test')}
                </button>
                {keyOk && (
                  <button onClick={() => go(2)} className={primary}>
                    {tr('التالي', 'Next')}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3 text-sm">
            <div className="text-lg font-semibold">{tr('الموديلات', 'Models')}</div>
            <p className="text-muted">
              {tr(
                'بنجيب قائمة الموديلات من OpenRouter ونفعّل الافتراضية منها. بتقدر تغيّرها بعدين من صفحة «الموديلات».',
                'We’ll fetch the model list from OpenRouter and enable the default models. You can change them anytime from the Models page.'
              )}
            </p>
            <button disabled={busy} onClick={pullModels} className={modelsOk ? ghost : primary}>
              {busy ? tr('عم أجلب…', 'Fetching…') : modelsOk ? tr('جيب من جديد', 'Fetch again') : tr('جيب الموديلات وفعّلها', 'Fetch & Enable Models')}
            </button>
            {msg && <div className={msg.ok ? 'text-success' : 'text-warning'}>{msg.text}</div>}
            <label className="flex cursor-pointer items-center gap-2 pt-1">
              <input type="checkbox" checked={freeOnly} onChange={toggleFree} />
              <span>{tr('استعمل الموديلات المجانية بس (بدون أي مصروف)', 'Use free models only (zero spend)')}</span>
            </label>
            <div className="flex justify-between gap-2 pt-2">
              <button onClick={() => go(1)} className={ghost}>
                {tr('رجوع', 'Back')}
              </button>
              <button disabled={!modelsOk} onClick={() => go(3)} className={primary}>
                {tr('التالي', 'Next')}
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-2 text-lg font-semibold">
              <Check size={20} className="text-success" /> {tr('جاهز', 'Ready')}
              {name.trim() ? (isEn ? ', ' + name.trim() : ' يا ' + name.trim()) : ''}
            </div>
            <ul className="list-disc space-y-1 ps-5 text-muted">
              <li>
                {tr('المايسترو: ', 'Orchestrator: ')}
                {st?.localMaster ? tr('محلي (Ollama)', 'Local (Ollama)') : tr('سحابي تلقائي', 'Automatic Cloud')}
                {st && !st.ollama ? tr(' — Ollama مو مثبّت، وما بتحتاجه.', " — Ollama isn't installed, and you don't need it.") : ''}
              </li>
              <li>{tr('اكتب أي طلب بالدردشة وبيختار الموديل المناسب لحاله.', 'Type any request in chat and Nerve will automatically pick the right model.')}</li>
              <li>{tr('لربط حساباتك (Google وGitHub وغيرهم): الإعدادات وبعدين الموصلات.', 'To connect your accounts (Google, GitHub, and more): Settings → Connectors.')}</li>
              <li>{tr('بتقدر ترجّع هالمعالج من نافذة «عن البرنامج» (كبسة على اسم التطبيق).', 'You can reopen this wizard anytime from "About Nerve" (click the app name).')}</li>
            </ul>
            <div className="flex justify-end pt-2">
              <button onClick={finish} className={primary}>
                {tr('ابدأ', 'Get Started')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
