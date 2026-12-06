import { useState, type ReactElement } from 'react'
import { CheckCircle2, Loader2, XCircle, Wifi, WifiOff } from 'lucide-react'
import type { NetDiagnosisInfo } from '../preload/index.d'

const VERDICT: Record<NetDiagnosisInfo['verdict'], { label: string; cls: string }> = {
  ok: { label: 'النت والمزوّدين شغّالين', cls: 'text-success' },
  slow: { label: 'الاتصال بطيء', cls: 'text-warning' },
  'provider-down': { label: 'في مزوّد واقع', cls: 'text-danger' },
  'internet-down': { label: 'النت مقطوع عندك', cls: 'text-danger' }
}

// Provider health: tells "your internet is down" apart from "this provider is down" before you blame the keys.
// Runs only when the button is pressed; the probes send no API key and spend no quota.
export function ProviderHealthPanel(): ReactElement {
  const [d, setD] = useState<NetDiagnosisInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      setD(await window.api.net.probe(true))
    } finally {
      setBusy(false)
    }
  }
  const v = d ? VERDICT[d.verdict] : null
  return (
    <section className="mt-4 rounded-card border border-outline bg-surface p-4 shadow-card">
      <h3 className="text-base font-semibold">حالة المزوّدين والنت</h3>
      <p className="mt-1 text-xs text-muted">
        بيفحص إذا النت شغّال وإذا كل مزوّد (OpenRouter، Hugging Face، Gemini، Anthropic، APINEX) عم
        يردّ. ما بيبعت أي مفتاح وما بيصرف من الحصة، وما بيشتغل إلا لما تضغط الزر. إذا فشلت كل
        الموديلات بسبب الشبكة، رسالة الفشل بتقلك لحالها إذا المشكلة عندك أو عند المزوّد.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
        <button
          disabled={busy}
          onClick={() => void run()}
          className="flex items-center gap-1 rounded-full border border-outline px-3 py-1.5 hover:bg-surface2 disabled:opacity-50"
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Wifi size={14} />}
          {busy ? 'عم يفحص…' : 'افحص هلأ'}
        </button>
        {d && v && (
          <span role="status" className={'flex items-center gap-1 font-medium ' + v.cls}>
            {d.verdict === 'internet-down' ? <WifiOff size={14} /> : null}
            {v.label}
            {d.verdict === 'provider-down' && d.down.length ? ': ' + d.down.join('، ') : ''}
          </span>
        )}
      </div>
      {d && (
        <ul className="mt-3 grid gap-1 sm:grid-cols-2" dir="ltr">
          {d.results.map((r) => (
            <li key={r.id} className="flex items-center gap-1.5 text-xs">
              {r.ok ? (
                <CheckCircle2 size={14} className="shrink-0 text-success" />
              ) : (
                <XCircle size={14} className="shrink-0 text-danger" />
              )}
              <span className="font-medium">{r.name}</span>
              <span className="min-w-0 truncate text-muted" title={r.error ?? ''}>
                {r.ok
                  ? `${r.ms} ms${r.status ? ` · HTTP ${r.status}` : ''}`
                  : (r.error ?? 'failed')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
