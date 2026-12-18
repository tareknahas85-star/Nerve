import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { Chip, Toggle, cardCls, ghostBtn, primaryBtn } from './components/ui'
import { useLang } from './language-context'

type St = Awaited<ReturnType<typeof window.api.claudeAcct.get>>
type EngSt = Awaited<ReturnType<typeof window.api.engineAccounts.status>>
type EngKey = 'claude' | 'codex' | 'gemini'

export function ClaudeAccountsPanel({ onChanged }: { onChanged?: () => void } = {}) {
  const { tr } = useLang()
  const [s, setS] = useState<St | null>(null)
  const [ac, setAc] = useState<EngSt | null>(null)
  const [msg, setMsg] = useState('')
  const [full, setFull] = useState(false)
  const [subOn, setSubOn] = useState(true)
  const [testing, setTesting] = useState<EngKey | null>(null)
  const [testRes, setTestRes] = useState<Partial<Record<EngKey, { ok: boolean; message: string }>>>({})

  const loadAc = useCallback(async () => {
    const res = await window.api.engineAccounts.status()
    setAc(res)
    onChanged?.()
  }, [onChanged])

  const load = useCallback(() => window.api.claudeAcct.get().then(setS), [])

  const refreshAll = useCallback(() => {
    void load()
    void loadAc()
  }, [load, loadAc])

  useEffect(() => {
    void load()
    void loadAc()
    void window.api.agentMode.get().then(setFull)
    void window.api.prefs.get().then((p) => setSubOn(p.subscriptionEngines !== false))
  }, [load, loadAc])

  const pollRefresh = (): void => {
    let n = 0
    const t = setInterval(() => {
      void load()
      void loadAc()
      if (++n > 40) clearInterval(t)
    }, 3000)
  }

  const launchLogin = async (kind: EngKey, personal = false): Promise<void> => {
    const r = personal ? await window.api.claudeAcct.login() : await window.api.engineAccounts.login(kind)
    setMsg(
      r.ok
        ? tr('انفتحت نافذة تسجيل الدخول بالمتصفح — كمّل التسجيل وبعدها اضغط «تحديث».', 'Browser sign-in window opened — finish signing in, then click "Refresh Status".')
        : (r.error ?? tr('تعذّر فتح تسجيل الدخول', 'Could not open sign-in'))
    )
    if (r.ok) pollRefresh()
  }

  const runTest = async (kind: EngKey): Promise<void> => {
    setTesting(kind)
    try {
      const r = await window.api.engineAccounts.test(kind)
      setTestRes((prev) => ({ ...prev, [kind]: r }))
    } finally {
      setTesting(null)
    }
  }

  if (!s) return null

  const claudeRow = (id: 'work' | 'personal', title: string, st: St['work']): ReactElement => (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-outline p-3">
      <label className="flex flex-1 cursor-pointer items-center gap-3">
        <input
          type="radio"
          name="claude-acct"
          checked={s.cfg.active === id}
          disabled={!st.loggedIn}
          onChange={() => window.api.claudeAcct.set({ active: id }).then(() => { void load(); onChanged?.() })}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
            <span>{title}</span>
            {st.loggedIn ? (
              <Chip cls="bg-success/15 text-success">{tr('متصل ✓', 'Connected ✓')}</Chip>
            ) : (
              <Chip cls="bg-surface2 text-muted">{st.installed ? tr('غير مسجّل', 'Not signed in') : tr('الأداة غير مثبّتة', 'CLI not installed')}</Chip>
            )}
          </div>
          <div dir="auto" className="truncate text-start text-xs text-muted">
            {st.loggedIn
              ? [st.email, st.plan].filter(Boolean).join(' · ') || tr('اشتراك مفعّل عبر Claude Code', 'Subscription active via Claude Code')
              : tr('سجّل الدخول لتشغيل المحادثات والوكيل من رصيد اشتراكك', 'Sign in to run chats and agents from your subscription quota')}
          </div>
        </div>
      </label>
      <button
        type="button"
        className={(st.loggedIn ? ghostBtn : primaryBtn) + ' border border-outline text-xs'}
        disabled={!st.installed}
        onClick={() => void launchLogin('claude', id === 'personal')}
      >
        {st.loggedIn ? tr('تبديل / إعادة تسجيل', 'Switch / Re-sign in') : tr('تسجيل الدخول', 'Sign In')}
      </button>
    </div>
  )

  const gemMode = ac?.gemini?.mode ?? (ac?.gemini?.loggedIn ? 'subscription' : 'none')

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 rounded-card border border-primary/30 bg-primary/5 p-4">
        <div>
          <div className="text-sm font-semibold">{tr('تفعيل محركات الاشتراك (Claude / ChatGPT / Google)', 'Enable Subscription Engines (Claude / ChatGPT / Google)')}</div>
          <div className="text-xs text-muted">
            {tr(
              'تظهر نماذج اشتراكاتك في القائمة وتعمل مباشرة من رصيد الاشتراك الأسبوعي/الشهري دون سحب من مفاتيح API.',
              'Your subscription models appear in the list and run directly on your weekly/monthly quota without using API key credits.'
            )}
          </div>
        </div>
        <Toggle
          checked={subOn}
          label={tr('تفعيل محركات الاشتراك', 'Enable subscription engines')}
          onChange={() => {
            const v = !subOn
            void window.api.prefs.set({ subscriptionEngines: v }).then((next) => {
              setSubOn(next.subscriptionEngines !== false)
              setMsg(
                next.subscriptionEngines !== false
                  ? tr('تم تفعيل حسابات الاشتراك في قائمة النماذج.', 'Subscription accounts enabled in the model list.')
                  : tr('تم إيقاف محركات الاشتراك مؤقتاً.', 'Subscription engines paused.')
              )
            })
          }}
        />
      </div>

      {/* 1. Claude */}
      <section className={cardCls + ' space-y-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">{tr('1. Claude (حساب الاشتراك — الشغل والشخصي)', '1. Claude (Subscription Account — Work & Personal)')}</h3>
            <p className="text-xs text-muted">
              {tr(
                'اختر الحساب الأساسي (Pro / Max / Team). يمكنك إضافة مفتاح API احتياطي من تبويب «Anthropic».',
                'Choose your primary account (Pro / Max / Team). You can add a fallback API key in the "Anthropic" tab.'
              )}
            </p>
          </div>
          <button
            type="button"
            className={ghostBtn + ' border border-outline text-xs'}
            disabled={testing !== null || (!s.work.loggedIn && !s.personal.loggedIn)}
            onClick={() => void runTest('claude')}
          >
            {testing === 'claude' ? tr('جاري الاختبار…', 'Testing…') : tr('اختبار الاتصال', 'Test Connection')}
          </button>
        </div>
        <div className="space-y-2">
          {claudeRow('work', tr('الحساب الافتراضي (الشغل)', 'Default Account (Work)'), s.work)}
          {claudeRow('personal', tr('الحساب الثاني (معزول / شخصي)', 'Second Account (Isolated / Personal)'), s.personal)}
        </div>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={s.cfg.auto} onChange={(e) => window.api.claudeAcct.set({ auto: e.target.checked }).then(load)} />
          {tr(
            'إذا انتهى الحد الأسبوعي أو رصيد الحساب المختار، حوّل تلقائياً للحساب الثاني (إن كان مسجّلاً)',
            'If the selected account hits its weekly limit or quota, automatically switch to the second account (if signed in)'
          )}
        </label>
        {testRes.claude && (
          <div className={`text-xs ${testRes.claude.ok ? 'text-success' : 'text-danger'}`}>{testRes.claude.message}</div>
        )}
      </section>

      {/* 2. ChatGPT / Codex */}
      <section className={cardCls + ' space-y-2.5'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold">{tr('2. ChatGPT / OpenAI (تسجيل دخول عبر Codex)', '2. ChatGPT / OpenAI (Sign in via Codex)')}</h3>
              {ac?.codex?.loggedIn ? (
                <Chip cls="bg-success/15 text-success">{tr('متصل ✓', 'Connected ✓')}</Chip>
              ) : (
                <Chip cls="bg-surface2 text-muted">{ac?.codex?.installed ? tr('غير مسجّل', 'Not signed in') : tr('أداة codex غير مثبّتة', 'codex CLI not installed')}</Chip>
              )}
            </div>
            <div dir="auto" className="mt-0.5 text-start text-xs text-muted">
              {ac?.codex?.loggedIn
                ? [ac.codex.email, ac.codex.plan ? tr('خطة ' + ac.codex.plan, ac.codex.plan + ' plan') : ''].filter(Boolean).join(' · ') ||
                  tr('مسجّل الدخول بحساب ChatGPT', 'Signed in with ChatGPT account')
                : tr(
                    'سجّل الدخول بحسابك للاستفادة من رصيد ChatGPT Plus / Pro، وبجانبه يعمل مفتاح OpenAI API',
                    'Sign in to use your ChatGPT Plus / Pro quota alongside your OpenAI API key'
                  )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={(ac?.codex?.loggedIn ? ghostBtn : primaryBtn) + ' border border-outline text-xs'}
              disabled={!ac?.codex?.installed}
              onClick={() => void launchLogin('codex')}
            >
              {ac?.codex?.loggedIn ? tr('تبديل / إعادة تسجيل', 'Switch / Re-sign in') : tr('تسجيل الدخول', 'Sign In')}
            </button>
            <button
              type="button"
              className={ghostBtn + ' border border-outline text-xs'}
              disabled={testing !== null || !ac?.codex?.loggedIn}
              onClick={() => void runTest('codex')}
            >
              {testing === 'codex' ? tr('جاري الاختبار…', 'Testing…') : tr('اختبار الاتصال', 'Test Connection')}
            </button>
          </div>
        </div>
        {testRes.codex && (
          <div className={`text-xs ${testRes.codex.ok ? 'text-success' : 'text-danger'}`}>{testRes.codex.message}</div>
        )}
      </section>

      {/* 3. Google Gemini */}
      <section className={cardCls + ' space-y-2.5'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold">{tr('3. Google Gemini (تسجيل دخول بحساب Google)', '3. Google Gemini (Sign in with Google)')}</h3>
              {gemMode === 'subscription' ? (
                <Chip cls="bg-success/15 text-success">{tr('اشتراك Google متصل ✓', 'Google Subscription Connected ✓')}</Chip>
              ) : gemMode === 'key' ? (
                <Chip cls="bg-warning/15 text-warning">{tr('يعمل بمفتاح API فقط', 'Using API Key Only')}</Chip>
              ) : (
                <Chip cls="bg-surface2 text-muted">{ac?.gemini?.installed ? tr('غير مسجّل', 'Not signed in') : tr('أداة agy غير مثبّتة', 'agy CLI not installed')}</Chip>
              )}
            </div>
            <div dir="auto" className="mt-0.5 text-start text-xs text-muted">
              {gemMode === 'subscription'
                ? [ac?.gemini?.email, ac?.gemini?.plan].filter(Boolean).join(' · ') || tr('متصل بحساب Google (Antigravity)', 'Connected to Google account (Antigravity)')
                : tr(
                    'سجّل الدخول بحساب Google لتشغيل نماذج Gemini بدون مفتاح، ويمكن إضافة مفتاح API بجانبه من تبويب Gemini',
                    'Sign in with Google to run Gemini models without an API key; you can also add an API key in the Gemini tab'
                  )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={(gemMode === 'subscription' ? ghostBtn : primaryBtn) + ' border border-outline text-xs'}
              disabled={!ac?.gemini?.installed}
              onClick={() => void launchLogin('gemini')}
            >
              {gemMode === 'subscription' ? tr('تبديل / إعادة تسجيل', 'Switch / Re-sign in') : tr('تسجيل الدخول بحساب Google', 'Sign in with Google')}
            </button>
            <button
              type="button"
              className={ghostBtn + ' border border-outline text-xs'}
              disabled={testing !== null || !ac?.gemini?.loggedIn}
              onClick={() => void runTest('gemini')}
            >
              {testing === 'gemini' ? tr('جاري الاختبار…', 'Testing…') : tr('اختبار الاتصال', 'Test Connection')}
            </button>
          </div>
        </div>
        {testRes.gemini && (
          <div className={`text-xs ${testRes.gemini.ok ? 'text-success' : 'text-danger'}`}>{testRes.gemini.message}</div>
        )}
      </section>

      <label className="flex items-center gap-2 px-1 text-xs text-muted">
        <input type="checkbox" checked={full} onChange={(e) => void window.api.agentMode.set(e.target.checked).then(setFull)} />
        {tr(
          'وضع الاستقلال الكامل للوكلاء: Claude وCodex وGemini ينفّذون مهام المشاريع بدون سؤال صلاحيات (مطفي = محدود بمجلد المشروع)',
          'Full Agent Autonomy: Claude, Codex, and Gemini run project tasks without permission prompts (off = restricted to project folder)'
        )}
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={ghostBtn + ' border border-outline'} onClick={refreshAll}>
          {tr('تحديث الحالة', 'Refresh Status')}
        </button>
        {msg && <span className="text-xs text-primary">{msg}</span>}
      </div>
    </div>
  )
}
