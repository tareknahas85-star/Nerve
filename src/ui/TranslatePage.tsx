import { useEffect, useRef, useState, type ReactElement } from 'react'
import { TRANSLATE_LANGS } from '../core/live-translate'
import { startTranslate } from './translate-audio'
import { useLang } from './language-context'

const field = 'rounded-lg border border-outline bg-bg px-3 py-1.5 outline-none focus:border-primary'

export function TranslatePage(): ReactElement {
  const { dir, tr } = useLang()
  const [hasKey, setHasKey] = useState<boolean | null>(null)
  const [target, setTarget] = useState('ar')
  const [echo, setEcho] = useState(false)
  const [speak, setSpeak] = useState(true)
  const [running, setRunning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [msg, setMsg] = useState('')
  const [orig, setOrig] = useState('')
  const [trans, setTrans] = useState('')
  const stopRef = useRef<(() => void) | null>(null)
  const [tab, setTab] = useState<'text' | 'voice'>('text')
  const [src, setSrc] = useState('')
  const [out, setOut] = useState('')
  const [tbusy, setTbusy] = useState(false)
  const [tmsg, setTmsg] = useState('')
  const doText = async (): Promise<void> => {
    setTbusy(true); setTmsg(''); setOut('')
    const r = await window.api.translate.text(src, target)
    setTbusy(false)
    if (r.ok) setOut(r.text ?? ''); else setTmsg(r.error ?? tr('فشلت الترجمة', 'Translation failed'))
  }

  useEffect(() => {
    let off = false
    void window.api.translate.available().then((v) => { if (!off) setHasKey(v) })
    return () => { off = true; stopRef.current?.() }
  }, [])

  const stop = (): void => {
    stopRef.current?.()
    stopRef.current = null
    setRunning(false)
    setSpeaking(false)
  }

  const start = async (): Promise<void> => {
    setBusy(true)
    setMsg('')
    const r = await startTranslate(target, echo, speak, {
      onOriginal: (t) => setOrig((o) => (o + t).slice(-4000)),
      onTranslated: (t) => setTrans((o) => (o + t).slice(-4000)),
      onSpeaking: setSpeaking,
      onClose: (m) => { setMsg(m); stopRef.current?.(); stopRef.current = null; setRunning(false); setSpeaking(false) }
    })
    setBusy(false)
    if (!r.ok) { setMsg(r.error ?? tr('ما اشتغلت', 'Failed to start')); return }
    stopRef.current = r.stop
    setRunning(true)
  }

  const copy = (t: string): void => { void navigator.clipboard.writeText(t).catch(() => undefined) }

  return (
    <div className="h-full overflow-y-auto p-6" dir={dir}>
      <h2 className="text-lg font-semibold">{tr('ترجمة فورية', 'Live Translation')}</h2>
      <p className="mt-1 text-xs text-muted">
        {tr(
          'احكي بأي لغة وبتسمع الترجمة لحظة بلحظة، ومعها نص الأصل ونص الترجمة. بتستعمل موديل الترجمة تبع Gemini بمفتاحك (إعدادات ← المفاتيح).',
          'Speak in any language and hear live translation in real time, along with the original and translated transcripts. Uses Gemini’s translation model with your API key (Settings → Keys).'
        )}
      </p>

      <div className="mt-3 flex gap-2 text-sm">
        <button onClick={() => setTab('text')} className={'rounded-full border border-outline px-4 py-1.5 ' + (tab === 'text' ? 'bg-primary text-white' : 'hover:bg-surface2')}>{tr('✍️ نص', '✍️ Text')}</button>
        <button onClick={() => setTab('voice')} className={'rounded-full border border-outline px-4 py-1.5 ' + (tab === 'voice' ? 'bg-primary text-white' : 'hover:bg-surface2')}>{tr('🎙 صوت فوري', '🎙 Live Voice')}</button>
      </div>

      {tab === 'text' && (
        <section className="mt-4 rounded-card border border-outline bg-surface p-4 shadow-card">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2">
              {tr('ترجم إلى', 'Translate to')}
              <select className={field} value={target} onChange={(e) => setTarget(e.target.value)}>
                {TRANSLATE_LANGS.map((l) => (<option key={l.code} value={l.code}>{l.label}</option>))}
              </select>
            </label>
            <button disabled={tbusy || !src.trim() || hasKey === false} onClick={() => void doText()} className="rounded-full bg-primary px-4 py-1.5 text-white disabled:opacity-50">{tbusy ? tr('عم بترجم…', 'Translating…') : tr('ترجم', 'Translate')}</button>
          </div>
          {hasKey === false && <p className="mt-2 text-xs text-danger">{tr('ما في مفتاح Gemini محفوظ. حطّو من الإعدادات أول شي.', 'No Gemini API key saved. Add one in Settings first.')}</p>}
          {tmsg && <p className="mt-2 text-xs text-danger">{tmsg}</p>}
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <textarea dir="auto" className={field + ' min-h-40 w-full text-sm'} placeholder={tr('الصق النص هون…', 'Paste text here…')} value={src} onChange={(e) => setSrc(e.target.value)} />
            <div dir="auto" className="min-h-40 whitespace-pre-wrap rounded-lg border border-outline bg-bg p-3 text-sm">
              {out || <span className="text-muted">{tr('الترجمة بتطلع هون.', 'Translation will appear here.')}</span>}
              {out && <button onClick={() => copy(out)} className="mt-2 block rounded-full border border-outline px-3 py-1 text-xs hover:bg-surface2">{tr('نسخ', 'Copy')}</button>}
            </div>
          </div>
        </section>
      )}

      {tab === 'voice' && <>
      <section className="mt-4 rounded-card border border-outline bg-surface p-4 shadow-card">
        {hasKey === false && <p className="mb-3 text-xs text-danger">{tr('ما في مفتاح Gemini محفوظ. حطّو من الإعدادات أول شي.', 'No Gemini API key saved. Add one in Settings first.')}</p>}
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            {tr('ترجم إلى', 'Translate to')}
            <select className={field} value={target} disabled={running || busy} onChange={(e) => setTarget(e.target.value)}>
              {TRANSLATE_LANGS.map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1 text-xs">
            <input type="checkbox" checked={speak} disabled={running || busy} onChange={(e) => setSpeak(e.target.checked)} />
            {tr('شغّل الصوت المترجم', 'Play translated audio')}
          </label>
          <label className="flex items-center gap-1 text-xs" title={tr('إذا الكلام أصلاً باللغة الهدف، بيعيدو بدل ما يسكت', 'If speech is already in the target language, repeats it instead of staying silent')}>
            <input type="checkbox" checked={echo} disabled={running || busy} onChange={(e) => setEcho(e.target.checked)} />
            {tr('كرّر الكلام اللي هو أصلاً باللغة الهدف', 'Echo speech already in target language')}
          </label>
          {running ? (
            <button onClick={stop} className="rounded-full bg-danger px-4 py-1.5 text-white">{tr('⏹ وقّف', '⏹ Stop')}</button>
          ) : (
            <button disabled={busy || hasKey === false} onClick={() => void start()} className="rounded-full bg-primary px-4 py-1.5 text-white disabled:opacity-50">
              {busy ? tr('عم وصّل…', 'Connecting…') : tr('🎙 ابدأ', '🎙 Start')}
            </button>
          )}
          {running && <span className="text-xs text-muted">{speaking ? tr('🔊 عم بترجم…', '🔊 Translating…') : tr('👂 عم بسمع…', '👂 Listening…')}</span>}
        </div>
        <p className="mt-2 text-xs text-muted">{tr('لا تشغّل الصوت المترجم على سماعات الجهاز نفسو والمايك مفتوح، لأن المايك بيلتقطو. الأفضل سماعة رأس.', 'Do not play translated audio over device speakers while the mic is open, as the mic will pick it up. Headphones are recommended.')}</p>
        {msg && <p className="mt-2 text-xs text-danger">{msg}</p>}
      </section>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {[
          { key: 'orig', title: tr('الأصل', 'Original'), text: orig, clear: () => setOrig('') },
          { key: 'trans', title: tr('الترجمة', 'Translation'), text: trans, clear: () => setTrans('') }
        ].map((b) => (
          <section key={b.key} className="rounded-card border border-outline bg-surface p-4 shadow-card">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">{b.title}</h3>
              <div className="flex gap-2 text-xs">
                <button disabled={!b.text} onClick={() => copy(b.text)} className="rounded-full border border-outline px-3 py-1 hover:bg-surface2 disabled:opacity-50">{tr('نسخ', 'Copy')}</button>
                <button disabled={!b.text} onClick={b.clear} className="rounded-full border border-outline px-3 py-1 hover:bg-surface2 disabled:opacity-50">{tr('مسح', 'Clear')}</button>
              </div>
            </div>
            <p dir="auto" className="mt-2 min-h-24 whitespace-pre-wrap text-sm">{b.text || <span className="text-muted">{tr('لسا ما في كلام.', 'No speech yet.')}</span>}</p>
          </section>
        ))}
      </div>
      </>}
    </div>
  )
}