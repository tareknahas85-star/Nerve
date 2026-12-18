import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Toggle, cardCls, ghostBtn, inputCls } from './components/ui'
import { useLang } from './language-context'

export function ComputerPanel() {
  const { dir, tr } = useLang()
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
    <div className={cardCls + ' mb-4 space-y-3 border-primary/30 bg-primary/5'} dir={dir}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck size={16} className="text-primary" />
            {tr('التحكم بالجهاز (Computer Control)', 'Computer Control')}
          </h3>
          <p className="mt-1 text-xs text-muted">
            {tr(
              'يخلي الموديلات تشغّل أوامر PowerShell، تقرأ الملفات، تفتح البرامج، وتضغط وتكتب على الشاشة. مطفي افتراضي وكل إجراء بيطلب موافقتك.',
              'Lets models run PowerShell commands, read files, open apps, and click or type on screen. Off by default and every action asks your approval.'
            )}
          </p>
        </div>
        <Toggle checked={st.enabled} label={st.enabled ? tr('مفعّل ✓', 'Enabled ✓') : tr('معطّل', 'Disabled')} onChange={() => !unsupported && void toggle()} />
      </div>

      {unsupported && <p className="text-xs text-warning">{tr('التحكم بالجهاز خاص بويندوز هلق، مش متاح على هالنظام.', 'Computer Control is currently Windows-only and not available on this OS.')}</p>}

      <div className={'flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-2 text-xs ' + (st.fullAccess ? 'border-danger/40 bg-danger/10 text-danger' : 'border-outline bg-surface2 text-muted')}>
        <span className="flex-1">
          {st.fullAccess
            ? tr(
                '⚠ الصلاحية الكاملة شغالة: التيرمينال، تثبيت وتنزيل، الخدمات، الريجستري، والتحكم بالماوس والكيبورد بدون أسئلة. الأوامر المدمّرة تبقى بموافقتك.',
                '⚠ Full access enabled: terminal, installs/downloads, services, registry, and mouse/keyboard control without prompts. Destructive commands still require approval.'
              )
            : tr(
                'الصلاحية الكاملة: تنفيذ مباشر للأوامر القرائية والآمنة بدون ما يسألك عن كل خطوة. الأوامر الحساسة والمدمّرة تبقى بموافقتك.',
                'Full access: runs read-only and safe commands directly without asking at every step. Sensitive and destructive commands still require approval.'
              )}
        </span>
        <Toggle checked={st.fullAccess} label={st.fullAccess ? tr('كاملة ✓', 'Full ✓') : tr('تلقائي آمن', 'Safe auto')} onChange={() => !unsupported && void window.api.computer.setFull(!st.fullAccess).then(setSt)} />
      </div>

      {st.enabled && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
          <span className="flex-1">
            {st.autoApprove
              ? tr('موافقة تلقائية مفعّلة: البرنامج بينفّذ بدون ما يسألك (المحجوب يبقى محجوب).', 'Auto-approve enabled: executes without asking (blocked actions remain blocked).')
              : st.sessionAllowed
                ? tr('الموافقة لكل الجلسة مفعّلة (ما رح يسألك مرة تانية).', 'Session-wide approval enabled (will not ask again).')
                : tr('كل إجراء بيطلب موافقتك.', 'Every action requires your approval.')}
          </span>
          <div className="flex items-center gap-2">
            <button onClick={() => void window.api.computer.setAuto(!st.autoApprove).then(setSt)} className={ghostBtn + ' !py-1 !text-xs'}>
              {st.autoApprove ? tr('رجّع السؤال', 'Ask again') : tr('فعّل الموافقة التلقائية', 'Enable auto-approve')}
            </button>
            {st.sessionAllowed && (
              <button onClick={() => void reset()} className={ghostBtn + ' !py-1 !text-xs'}>
                {tr('إلغاء موافقة الجلسة', 'Revoke session approval')}
              </button>
            )}
          </div>
        </div>
      )}

      {(st.alwaysAllow?.length ?? 0) > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
          <span>{tr('موافق عليها دايماً (ما بنسألك عنها): ', 'Always allowed (no prompts): ')}{st.alwaysAllow?.join(tr('، ', ', '))}</span>
          <button onClick={() => void window.api.computer.clearAlways().then(setSt)} className={ghostBtn + ' !py-1 !text-xs'}>
            {tr('رجّع السؤال عنها', 'Reset prompts')}
          </button>
        </div>
      )}

      <div className="rounded-xl border border-outline bg-surface2 px-3 py-2.5 text-xs">
        <div className="font-medium text-fg">{tr('التطبيقات المسموحة للكتابة والضغط', 'Apps allowed for typing & clicking')}</div>
        <p className="mt-0.5 text-[11px] text-muted">
          {tr(
            'أي تطبيق مو بالقائمة بيسألك قبل ما الوكيل يكتب أو يضغط فيه. تطبيقات كلمات السر وregedit ممنوعة دايماً.',
            'Any app not on the list will ask before the agent types or clicks in it. Password managers and regedit are always blocked.'
          )}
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
              <button onClick={() => void delApp(a)} aria-label={tr('حذف ', 'Remove ') + a} className="hover:text-danger">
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
            placeholder={tr('اسم التطبيق (مثلاً telegram)', 'App name (e.g. telegram)')}
            className={inputCls + ' !py-1 !text-xs'}
          />
          <button onClick={() => void addApp()} className={ghostBtn + ' shrink-0 !py-1 !text-xs'}>
            {tr('ضيف', 'Add')}
          </button>
        </div>
      </div>

      <ul className="list-disc space-y-1 ps-5 text-[11px] text-muted">
        <li>{tr('الأوامر للقراءة بس (Get-*, dir...) بتشتغل مباشرة، وغيرها بيسألك.', 'Read-only commands (Get-*, dir...) run directly; others ask first.')}</li>
        <li>
          {tr(
            'بدون الصلاحية الكاملة محجوب: الحذف، حذف الريجستري، التنزيل، وتغيير سياسات النظام. الإطفاء وإعادة التشغيل والسكون بأداة الطاقة وبتسألك قبل التنفيذ.',
            'Without full access, deletes, registry removal, downloads, and system policy changes are blocked. Shutdown, restart, and sleep use the power tool and ask before running.'
          )}
        </li>
        <li>{tr('ما بيتعامل مع نوافذ UAC وكلمات السر وأمان ويندوز، ولا بيقرأ ملفات المفاتيح.', 'Never interacts with UAC prompts, passwords, or Windows Security, and never reads key files.')}</li>
      </ul>
    </div>
  )
}
