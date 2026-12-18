import { useState, type ReactElement } from 'react'
import { CheckCircle2, Loader2, XCircle, Wifi, WifiOff } from 'lucide-react'
import type { NetDiagnosisInfo } from '../preload/index.d'
import { useLang } from './language-context'

const VERDICT: Record<NetDiagnosisInfo['verdict'], { ar: string; en: string; cls: string }> = {
  ok: { ar: 'النت والمزوّدين شغّالين', en: 'Internet and providers are working', cls: 'text-success' },
  slow: { ar: 'الاتصال بطيء', en: 'Connection is slow', cls: 'text-warning' },
  'provider-down': { ar: 'في مزوّد واقع', en: 'A provider is down', cls: 'text-danger' },
  'internet-down': { ar: 'النت مقطوع عندك', en: 'Your internet is disconnected', cls: 'text-danger' }
}

// Provider health: tells "your internet is down" apart from "this provider is down" before you blame the keys.
// Runs only when the button is pressed; the probes send no API key and spend no quota.
export function ProviderHealthPanel(): ReactElement {
  const { tr } = useLang()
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
      <h3 className="text-base font-semibold">{tr('حالة المزوّدين والنت', 'Providers & Network Status')}</h3>
      <p className="mt-1 text-xs text-muted">
        {tr(
          'بيفحص إذا النت شغّال وإذا كل مزوّد (OpenRouter، Hugging Face، Gemini، Anthropic، APINEX) عم يردّ. ما بيبعت أي مفتاح وما بيصرف من الحصة، وما بيشتغل إلا لما تضغط الزر. إذا فشلت كل الموديلات بسبب الشبكة، رسالة الفشل بتقلك لحالها إذا المشكلة عندك أو عند المزوّد.',
          "Checks whether your internet works and whether each provider (OpenRouter, Hugging Face, Gemini, Anthropic, APINEX) responds. Sends no API keys, uses no quota, and only runs when you press the button. If all models fail due to a network error, the failure message automatically tells you whether the issue is on your side or the provider's."
        )}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
        <button
          disabled={busy}
          onClick={() => void run()}
          className="flex items-center gap-1 rounded-full border border-outline px-3 py-1.5 hover:bg-surface2 disabled:opacity-50"
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Wifi size={14} />}
          {busy ? tr('عم يفحص…', 'Checking…') : tr('افحص هلأ', 'Check now')}
        </button>
        {d && v && (
          <span role="status" className={'flex items-center gap-1 font-medium ' + v.cls}>
            {d.verdict === 'internet-down' ? <WifiOff size={14} /> : null}
            {tr(v.ar, v.en)}
            {d.verdict === 'provider-down' && d.down.length ? ': ' + d.down.join(tr('، ', ', ')) : ''}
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
