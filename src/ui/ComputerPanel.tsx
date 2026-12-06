import { useEffect, useState } from 'react'

export function ComputerPanel() {
  const [st, setSt] = useState<{ enabled: boolean; sessionAllowed: boolean; autoApprove: boolean; fullAccess: boolean; alwaysAllow?: string[] }>({ enabled: false, sessionAllowed: false, autoApprove: true, fullAccess: false })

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

  const unsupported = !navigator.userAgent.includes('Windows') // PowerShell-based: Windows only for now
  const toggle = async (): Promise<void> => setSt(await window.api.computer.set(!st.enabled))
  const reset = async (): Promise<void> => setSt(await window.api.computer.reset())

  return (
    <div className="mb-6 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900" dir="rtl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">التحكم بالجهاز (Computer Control)</h3>
          <p className="mt-1 text-sm text-gray-500">
            يخلي الموديلات تشغّل أوامر PowerShell، تقرأ الملفات، تفتح البرامج، وتضغط وتكتب على الشاشة. مطفي افتراضي وكل إجراء
            بيطلب موافقتك.
          </p>
        </div>
        <button
          onClick={toggle}
          disabled={unsupported}
          title={unsupported ? 'مش مدعوم على هالنظام هلق (ويندوز بس)' : undefined}
          className={`shrink-0 rounded-lg px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50 ${st.enabled ? 'bg-green-600 hover:bg-green-700' : 'bg-gray-500 hover:bg-gray-600'}`}
        >
          {st.enabled ? 'مفعّل' : 'معطّل'}
        </button>
      </div>
      {unsupported && (
        <p className="mt-2 text-xs text-amber-600">التحكم بالجهاز خاص بويندوز هلق، مش متاح على لينكس بهالنسخة.</p>
      )}
      <div className={'mt-3 flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm ' + (st.fullAccess ? 'bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-200' : 'bg-gray-50 dark:bg-gray-800')}>
        <span>
          {st.fullAccess
            ? '⚠ الصلاحية الكاملة شغالة: التيرمينال، تثبيت وتنزيل، الخدمات، الريجستري، الإطفاء، والتحكم بالماوس والكيبورد بدون أسئلة. الأوامر المدمّرة (حذف، فرمتة، حذف ريجستري) بتطلب تأكيدك كل مرة.'
            : 'الصلاحية الكاملة: بتفتح التيرمينال والتحكم بالجهاز وأدوات النظام بدون ما يسألك عن كل خطوة. الأوامر المدمّرة بتضل بتطلب تأكيدك.'}
        </span>
        <button
          onClick={async () => setSt(await window.api.computer.setFull(!st.fullAccess))}
          disabled={unsupported}
          className={'shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 ' + (st.fullAccess ? 'bg-red-600 hover:bg-red-700' : 'bg-gray-600 hover:bg-gray-700')}
        >
          {st.fullAccess ? 'طفّي الصلاحية الكاملة' : 'فعّل الصلاحية الكاملة'}
        </button>
      </div>
      {st.enabled && (
        <div className="mt-3 flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <span>{st.autoApprove ? 'موافقة تلقائية مفعّلة: البرنامج بينفّذ بدون ما يسألك (المحجوب يبقى محجوب).' : st.sessionAllowed ? 'الموافقة لكل الجلسة مفعّلة (ما رح يسألك مرة تانية).' : 'كل إجراء بيطلب موافقتك.'}</span>
          <button onClick={async () => setSt(await window.api.computer.setAuto(!st.autoApprove))} className="rounded border border-amber-400 px-2 py-1 text-xs hover:bg-amber-100">
            {st.autoApprove ? 'رجّع السؤال' : 'فعّل الموافقة التلقائية'}
          </button>
          {st.sessionAllowed && (
            <button onClick={reset} className="rounded border border-amber-400 px-2 py-1 text-xs hover:bg-amber-100">
              إلغاء موافقة الجلسة
            </button>
          )}
        </div>
      )}
      {(st.alwaysAllow?.length ?? 0) > 0 && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <span>موافق عليها دايماً (ما بنسألك عنها): {st.alwaysAllow?.join('، ')}</span>
          <button onClick={async () => setSt(await window.api.computer.clearAlways())} className="shrink-0 rounded border border-amber-400 px-2 py-1 text-xs hover:bg-amber-100">
            رجّع السؤال عنها
          </button>
        </div>
      )}
      <div className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-gray-800">
        <div className="font-medium">التطبيقات المسموحة للكتابة والضغط</div>
        <p className="mt-1 text-xs text-gray-500">أي تطبيق مو بالقائمة بيسألك قبل ما الوكيل يكتب أو يضغط فيه، حتى مع الصلاحية الكاملة. تطبيقات كلمات السر وregedit ممنوعة دايماً. اكتب اسم العملية (مثلاً telegram).</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {apps.defaults.map((a) => (
            <span key={a} className="rounded-full bg-gray-200 px-2 py-0.5 text-xs dark:bg-gray-700">{a}</span>
          ))}
          {apps.extra.map((a) => (
            <span key={a} className="flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-900 dark:bg-green-900 dark:text-green-100">
              {a}
              <button onClick={() => void delApp(a)} aria-label={'حذف ' + a} className="hover:text-red-600">×</button>
            </span>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <input value={newApp} onChange={(e) => setNewApp(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void addApp() }} placeholder="اسم التطبيق (مثلاً telegram)" className="flex-1 rounded border border-gray-300 bg-white px-2 py-1 text-xs dark:border-gray-600 dark:bg-gray-900" />
          <button onClick={() => void addApp()} className="rounded bg-gray-600 px-3 py-1 text-xs text-white hover:bg-gray-700">ضيف</button>
        </div>
      </div>
      <ul className="mt-3 list-disc space-y-1 pr-5 text-xs text-gray-500">
        <li>الأوامر للقراءة بس (Get-*, dir...) بتشتغل مباشرة، وغيرها بيسألك.</li>
        <li>بدون الصلاحية الكاملة محجوب: الحذف، حذف الريجستري، التنزيل، وتغيير سياسات النظام. الإطفاء وإعادة التشغيل والسكون بأداة الطاقة وبتسألك قبل التنفيذ.</li>
        <li>ما بيتعامل مع نوافذ UAC وكلمات السر وأمان ويندوز، ولا بيقرأ ملفات المفاتيح.</li>
        <li>يشتغل بشجرة عناصر الواجهة (UI Automation) فيمشي مع أي موديل نصي.</li>
      </ul>
    </div>
  )
}
