import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Toggle, cardCls, ghostBtn, inputCls } from './components/ui'

export function ComputerPanel() {
  const [st, setSt] = useState<{ enabled: boolean; sessionAllowed: boolean; autoApprove: boolean; fullAccess: boolean; alwaysAllow?: string[] }>({
    enabled: false,
    sessionAllowed: false,
    autoApprove: true,
    fullAccess: false
  })
  const [apps, setApps] = useState<{ defaults: string[]; extra: string[] }>({ defaults: [], extra: [] })
  const [newApp, setNewApp] = useState('')

  useEffect(() => {
    void window.api.computer.get().then(setSt)
    void window.api.computer.appsGet().then(setApps)
  }, [])

  const addApp = async (): Promise<void> => {
    const v = newApp.trim()
    if (!v) return
    setApps(await window.api.computer.appsSet([...apps.extra, v]))
    setNewApp('')
  }
  const delApp = async (a: string): Promise<void> => setApps(await window.api.computer.appsSet(apps.extra.filter((x) => x !== a)))

  const unsupported = !navigator.userAgent.includes('Windows')
  const toggle = async (): Promise<void> => setSt(await window.api.computer.set(!st.enabled))
  const reset = async (): Promise<void> => setSt(await window.api.computer.reset())

  return (
    <div className={cardCls + ' mb-4 space-y-3 border-primary/30 bg-primary/5'} dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck size={16} className="text-primary" />
            التحكم بالجهاز (Computer Control)
          </h3>
          <p className="mt-1 text-xs text-muted">
            يخلي الموديلات تشغّل أوامر PowerShell، تقرأ الملفات، تفتح البرامج، وتضغط وتكتب على الشاشة. مطفي افتراضي وكل إجراء بيطلب موافقتك.
          </p>
        </div>
        <Toggle checked={st.enabled} label={st.enabled ? 'مفعّل ✓' : 'معطّل'} onChange={() => !unsupported && void toggle()} />
      </div>

      {unsupported && <p className="text-xs text-warning">التحكم بالجهاز خاص بويندوز هلق، مش متاح على هالنظام.</p>}

      <div className={'flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-2 text-xs ' + (st.fullAccess ? 'border-danger/40 bg-danger/10 text-danger' : 'border-outline bg-surface2 text-muted')}>
        <span className="flex-1">
          {st.fullAccess
            ? '⚠ الصلاحية الكاملة شغالة: التيرمينال، تثبيت وتنزيل، الخدمات، الريجستري، والتحكم بالماوس والكيبورد بدون أسئلة. الأوامر المدمّرة تبقى بموافقتك.'
            : 'الصلاحية الكاملة: تنفيذ مباشر للأوامر القرائية والآمنة بدون ما يسألك عن كل خطوة. الأوامر الحساسة والمدمّرة تبقى بموافقتك.'}
        </span>
        <Toggle checked={st.fullAccess} label={st.fullAccess ? 'كاملة ✓' : 'تلقائي آمن'} onChange={() => !unsupported && void window.api.computer.setFull(!st.fullAccess).then(setSt)} />
      </div>

      {st.enabled && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
          <span className="flex-1">
            {st.autoApprove
              ? 'موافقة تلقائية مفعّلة: البرنامج بينفّذ بدون ما يسألك (المحجوب يبقى محجوب).'
              : st.sessionAllowed
                ? 'الموافقة لكل الجلسة مفعّلة (ما رح يسألك مرة تانية).'
                : 'كل إجراء بيطلب موافقتك.'}
          </span>
          <div className="flex items-center gap-2">
            <button onClick={() => void window.api.computer.setAuto(!st.autoApprove).then(setSt)} className={ghostBtn + ' !py-1 !text-xs'}>
              {st.autoApprove ? 'رجّع السؤال' : 'فعّل الموافقة التلقائية'}
            </button>
            {st.sessionAllowed && (
              <button onClick={() => void reset()} className={ghostBtn + ' !py-1 !text-xs'}>
                إلغاء موافقة الجلسة
              </button>
            )}
          </div>
        </div>
      )}

      {(st.alwaysAllow?.length ?? 0) > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
          <span>موافق عليها دايماً (ما بنسألك عنها): {st.alwaysAllow?.join('، ')}</span>
          <button onClick={() => void window.api.computer.clearAlways().then(setSt)} className={ghostBtn + ' !py-1 !text-xs'}>
            رجّع السؤال عنها
          </button>
        </div>
      )}

      <div className="rounded-xl border border-outline bg-surface2 px-3 py-2.5 text-xs">
        <div className="font-medium text-fg">التطبيقات المسموحة للكتابة والضغط</div>
        <p className="mt-0.5 text-[11px] text-muted">
          أي تطبيق مو بالقائمة بيسألك قبل ما الوكيل يكتب أو يضغط فيه. تطبيقات كلمات السر وregedit ممنوعة دايماً.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {apps.defaults.map((a) => (
            <span key={a} dir="ltr" className="rounded-full border border-outline bg-surface px-2 py-0.5 text-[11px] text-muted">
              {a}
            </span>
          ))}
          {apps.extra.map((a) => (
            <span key={a} dir="ltr" className="flex items-center gap-1 rounded-full border border-success/40 bg-success/10 px-2 py-0.5 text-[11px] text-success">
              {a}
              <button onClick={() => void delApp(a)} aria-label={'حذف ' + a} className="hover:text-danger">
                ×
              </button>
            </span>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <input
            value={newApp}
            onChange={(e) => setNewApp(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void addApp()
            }}
            placeholder="اسم التطبيق (مثلاً telegram)"
            className={inputCls + ' !py-1 !text-xs'}
          />
          <button onClick={() => void addApp()} className={ghostBtn + ' shrink-0 !py-1 !text-xs'}>
            ضيف
          </button>
        </div>
      </div>

      <ul className="list-disc space-y-1 pr-5 text-[11px] text-muted">
        <li>الأوامر للقراءة بس (Get-*, dir...) بتشتغل مباشرة، وغيرها بيسألك.</li>
        <li>بدون الصلاحية الكاملة محجوب: الحذف، حذف الريجستري، التنزيل، وتغيير سياسات النظام. الإطفاء وإعادة التشغيل والسكون بأداة الطاقة وبتسألك قبل التنفيذ.</li>
        <li>ما بيتعامل مع نوافذ UAC وكلمات السر وأمان ويندوز، ولا بيقرأ ملفات المفاتيح.</li>
      </ul>
    </div>
  )
}
