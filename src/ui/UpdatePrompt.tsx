import { useEffect, useState, type ReactElement } from 'react'
import { getCurrentLang, useLang } from './language-context'

type Prompt = { latest?: string; current: string; url?: string }
type Progress = { stage: string; percent?: number; message?: string }

// Asks "update now or later" when a newer version exists. Nothing installs without the "now" click.
export function UpdatePrompt(): ReactElement | null {
  const { isEn, tr, dir } = useLang()
  const [prompt, setPrompt] = useState<Prompt | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    const offPrompt = window.api.update.onPrompt((p) => {
      setErr(null)
      setProgress(null)
      setPrompt(p)
    })
    const offProgress = window.api.update.onProgress((p) => {
      setProgress(p)
      const en = getCurrentLang() === 'en'
      if (p.stage === 'error') setErr(p.message ?? (en ? 'An error occurred during the update' : 'صار خطأ أثناء التحديث'))
      if (p.stage === 'none') setErr(en ? 'No new update found right now' : 'ما لقينا تحديث جديد هلأ')
    })
    return () => {
      offPrompt()
      offProgress()
    }
  }, [])

  if (!prompt) return null

  const busy = progress !== null && progress.stage !== 'error' && progress.stage !== 'none'
  const later = async (): Promise<void> => {
    await window.api.update.later()
    setPrompt(null)
    setProgress(null)
  }
  const now = async (): Promise<void> => {
    setErr(null)
    const r = await window.api.update.now()
    if (!r.ok) setErr(r.note ?? tr('ما قدرنا نبدأ التحديث', 'Could not start the update'))
  }

  const label =
    progress?.stage === 'checking'
      ? tr('عم يفحص…', 'Checking…')
      : progress?.stage === 'downloading'
        ? tr(`عم ينزّل التحديث… ${progress.percent ?? 0}%`, `Downloading update… ${progress.percent ?? 0}%`)
        : progress?.stage === 'installing'
          ? tr('عم يركّب، البرنامج رح يعيد التشغيل…', 'Installing, the app will restart…')
          : null

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4" data-side-overlay>
      <div role="dialog" aria-modal="true" dir={dir} className="w-full max-w-md rounded-card bg-surface p-6 text-fg shadow-card ring-1 ring-outline">
        <h3 className="text-base font-semibold">{tr('في تحديث جديد', 'Update Available')}</h3>
        <p className="mt-2 text-sm leading-relaxed">
          {isEn ? (
            <>
              Version <span dir="ltr">{prompt.latest}</span> is available (you are on <span dir="ltr">{prompt.current}</span>). Would you like to update now?
            </>
          ) : (
            <>
              الإصدار <span dir="ltr">{prompt.latest}</span> متوفر (إنت على <span dir="ltr">{prompt.current}</span>). تبي تحدّث هلأ؟
            </>
          )}
        </p>
        <p className="mt-1 text-xs text-muted">
          {tr(
            'إذا قلت "هلأ"، بينزّل التحديث وبيعيد تشغيل البرنامج. إذا قلت "بعدين"، بيسألك مرة تانية بعد 24 ساعة.',
            'If you choose "Update Now", the update will download and restart the app. If you choose "Later", you will be asked again in 24 hours.'
          )}
        </p>

        {label && <p className="mt-3 text-sm text-primary">{label}</p>}
        {err && <p role="alert" className="mt-3 text-sm text-danger">{err}</p>}

        <div className="mt-5 flex items-center justify-start gap-2">
          <button onClick={() => void now()} disabled={busy} className="rounded-full bg-primary px-4 py-2 text-sm text-white disabled:opacity-50">
            {tr('حدّث هلأ', 'Update Now')}
          </button>
          <button onClick={() => void later()} disabled={busy} className="rounded-full border border-outline px-4 py-2 text-sm hover:bg-surface2 disabled:opacity-50">
            {tr('بعدين', 'Later')}
          </button>
        </div>
      </div>
    </div>
  )
}
