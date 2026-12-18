import { useEffect, useState, type ReactElement } from 'react'
import { describeUpdate, type UpdateResult } from '../core/update-state'
import { useLang } from './language-context'

function describeUpdateEn(r: UpdateResult): string {
  switch (r.status) {
    case 'current':
      return 'You are on the latest version'
    case 'available':
      return `Newer version available: ${r.latest}`
    case 'no-release':
      return 'No releases published on GitHub yet'
    case 'rate-limited':
      return r.retryAt
        ? 'GitHub rate limit reached. Try again after ' + new Date(r.retryAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
        : 'GitHub rate limit reached. Try again shortly'
    case 'offline':
      return 'No internet connection. Check your network and try again'
    case 'timeout':
      return 'GitHub timed out. Please try again'
    case 'error':
      return 'An error occurred while checking. Please try again'
  }
}

export function UpdatePanel(): ReactElement {
  const { isEn, tr } = useLang()
  const [st, setSt] = useState({ enabled: true, version: '' })
  const [r, setR] = useState<UpdateResult | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    window.api.update.get().then(setSt)
  }, [])
  const isAvailable = r?.status === 'available'
  return (
    <section className="mt-4 rounded-card border border-outline bg-surface p-4 shadow-card">
      <h3 className="text-base font-semibold">{tr('التحديثات', 'Updates')}</h3>
      <p className="mt-1 text-xs text-muted">
        {tr(
          `إصدارك الحالي: ${st.version}. بيفحص GitHub Releases مرة باليوم (طلب واحد مجهول، ما بيبعت شي عنك). إذا لقى إصدار أجدد بيسألك: "حدّث هلأ" أو "بعدين". ما بيركّب شي إلا إذا وافقت.`,
          `Your current version: ${st.version}. Checks GitHub Releases once a day (one anonymous request, sends nothing about you). If a newer version is found, it asks: "Update now" or "Later". Nothing is installed unless you agree.`
        )}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={st.enabled} onChange={async (e) => setSt(await window.api.update.set(e.target.checked))} />
          {tr('افحص تلقائياً', 'Check automatically')}
        </label>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setR(await window.api.update.check())
            setBusy(false)
          }}
          className="rounded-full border border-outline px-3 py-1.5 hover:bg-surface2 disabled:opacity-50"
        >
          {busy ? tr('عم يفحص…', 'Checking…') : tr('افحص هلأ', 'Check now')}
        </button>
        {r && (
          <span
            role="status"
            className={r.status === 'available' ? 'text-warning' : r.status === 'current' || r.status === 'no-release' ? 'text-muted' : 'text-danger'}
          >
            {isEn ? describeUpdateEn(r) : describeUpdate(r)}
          </span>
        )}
        {isAvailable && r.url && (
          <button onClick={() => void window.api.update.open(r.url!)} className="rounded-full bg-primary px-3 py-1.5 text-white">
            {tr('افتح صفحة التنزيل', 'Open download page')}
          </button>
        )}
      </div>
    </section>
  )
}
