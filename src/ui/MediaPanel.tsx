import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, FolderOpen, Loader2, Play, Sparkles } from 'lucide-react'
import { Modal, inputCls, primaryBtn } from './components/ui'
import type { MediaKind, ModelStatus } from '../core/media-registry'
import { nextModelId } from '../core/media-msg'
import { useLang } from './language-context'

const TITLE_TEXT: Record<MediaKind, { ar: string; en: string }> = {
  image: { ar: 'توليد صورة', en: 'Generate Image' },
  video: { ar: 'توليد فيديو', en: 'Generate Video' },
  audio: { ar: 'توليد صوت', en: 'Generate Audio' }
}
const HINT_TEXT: Record<MediaKind, { ar: string; en: string }> = {
  image: {
    ar: 'وصف الصورة (بالعربي أو الإنجليزي، الإنجليزي غالباً أدق)…',
    en: 'Image description (Arabic or English; English is often more accurate)…'
  },
  video: { ar: 'وصف الفيديو القصير…', en: 'Short video description…' },
  audio: {
    ar: 'النص اللي بدك ياه يتحوّل لصوت، أو وصف الموسيقى لو اخترت Lyria…',
    en: 'Text to convert to speech, or music description if you selected Lyria…'
  }
}

function Badge({ m }: { m: ModelStatus }) {
  return (
    <span
      aria-hidden
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
      style={{ background: m.color }}
    >
      {m.label.replace(/[^A-Za-z؀-ۿ]/g, '').slice(0, 1).toUpperCase()}
    </span>
  )
}

export function MediaPanel({
  kind,
  onClose,
  initialPrompt = '',
  excludeId,
  onResult
}: {
  kind: MediaKind
  onClose: () => void
  initialPrompt?: string
  /** Model that was just used: the panel preselects the next available one ('try another'). */
  excludeId?: string
  onResult?: (kind: MediaKind, prompt: string, r: { ok: boolean; path?: string; model?: string; modelId?: string; color?: string; note: string }) => void
}) {
  const { isEn, tr } = useLang()
  const [models, setModels] = useState<ModelStatus[]>([])
  const [sel, setSel] = useState('auto')
  const [prompt, setPrompt] = useState(initialPrompt)
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<{ ok: boolean; path?: string; model?: string; modelId?: string; color?: string; note: string } | null>(null)
  const [img, setImg] = useState('')

  const load = useCallback(
    (first = false): void =>
      void window.api.media.models(kind).then((l) => {
        setModels(l)
        if (first && excludeId) setSel(nextModelId(l.filter((m) => m.available && m.route !== 'site').map((m) => m.id), excludeId))
      }),
    [kind, excludeId]
  )
  useEffect(() => load(true), [load])

  async function go(): Promise<void> {
    if (!prompt.trim() || busy) return
    setBusy(true)
    setRes(null)
    setImg('')
    try {
      const r = await window.api.media.generate(kind, sel, prompt)
      if (r.ok && onResult) {
        onResult(kind, prompt, r)
        onClose()
        return
      }
      setRes(r)
      if (r.ok && r.path && kind === 'image') setImg(await window.api.media.preview(r.path))
    } catch (e) {
      setRes({ ok: false, note: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
      load()
    }
  }

  const chosen = models.find((m) => m.id === sel)
  const isSite = chosen?.route === 'site'

  return (
    <Modal title={isEn ? TITLE_TEXT[kind].en : TITLE_TEXT[kind].ar} onClose={onClose}>
      <div className="space-y-2">
        <button
          onClick={() => setSel('auto')}
          className={'flex w-full items-center gap-3 rounded-xl border p-3 text-start ' + (sel === 'auto' ? 'border-primary bg-surface2' : 'border-outline hover:bg-surface2')}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-white">
            <Sparkles size={16} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{tr('تلقائي', 'Auto')}</span>
            <span className="block text-[11px] text-muted">{tr('بيجرّب الأقوى المتاح أول، وإذا فشل بينزل للتاني', 'Tries the strongest available model first, falls back if it fails')}</span>
          </span>
        </button>
        {models.map((m) => (
          <button
            key={m.id}
            onClick={() => setSel(m.id)}
            disabled={!m.available}
            className={
              'flex w-full items-center gap-3 rounded-xl border p-3 text-start disabled:opacity-50 ' +
              (sel === m.id ? 'border-primary bg-surface2' : 'border-outline hover:bg-surface2')
            }
          >
            <Badge m={m} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">
                {m.label}
                {m.route === 'site' && <span className="ms-2 text-[10px] text-muted">{tr('(بيتفتح بالمتصفح)', '(opens in browser)')}</span>}
              </span>
              <span className="block text-[11px] text-muted">{m.best}</span>
              <span className="block text-[11px] text-muted">
                {tr('الحد:', 'Limit:')} {m.limitText}
                {m.usedToday > 0 && tr(' · استخدمت اليوم: ', ' · Used today: ') + m.usedToday}
              </span>
              {!m.available && <span className="block text-[11px] text-warning">{m.reason}</span>}
            </span>
          </button>
        ))}
      </div>

      {isSite ? (
        <div className="mt-4 space-y-2">
          <textarea dir="auto" rows={2} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder={tr('اكتب وصفك هون، بينسخ للحافظة وبتلصقو بالموقع', 'Write your prompt here; it copies to clipboard to paste on the site')} className={inputCls + ' resize-none'} />
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() =>
                void window.api.media.site(sel, prompt).then((url) => {
                  if (!url) return
                  window.dispatchEvent(new CustomEvent('trl:open-side', { detail: url }))
                  onClose()
                })
              }
              className={primaryBtn + ' flex items-center gap-2'}
            >
              <ExternalLink size={15} /> {tr('افتح بالمتصفح الداخلي', 'Open in built-in browser')}
            </button>
            <button onClick={() => void window.api.media.site(sel, prompt, true)} className="rounded-full border border-outline px-3 py-2 text-xs hover:bg-surface2">
              {tr('بمتصفح النظام', 'System browser')}
            </button>
          </div>
          <p className="text-[11px] text-muted">{tr('المتصفح الداخلي بيمنع التنزيل لأسباب أمان؛ إذا بدك تحفظ الصورة افتح الموقع بمتصفح النظام.', 'The built-in browser blocks downloads for security; to save the image, open the site in your system browser.')}</p>
        </div>
      ) : (
        <>
          <textarea dir="auto" rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder={isEn ? HINT_TEXT[kind].en : HINT_TEXT[kind].ar} className={inputCls + ' mt-4 resize-none'} />
          {chosen?.id.startsWith('gemini-web') && (
            <p className="mt-2 text-[11px] text-muted">
              {tr('أول مرة؟ Google بيرفض الدخول من نافذة مدمجة، فسجّل دخول مرة وحدة من Chrome:', 'First time? Google blocks sign-in in embedded windows, so sign in once via Chrome:')}{' '}
              <button onClick={() => void window.api.media.geminiLogin()} className="text-primary underline">
                {tr('افتح Chrome لتسجيل الدخول', 'Open Chrome to sign in')}
              </button>
              .
            </p>
          )}
          <div className="mt-3 flex items-center gap-3">
            <button onClick={() => void go()} disabled={busy || !prompt.trim()} className={primaryBtn + ' flex items-center gap-2'}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} {busy ? tr('عم يولّد…', 'Generating…') : tr('ولّد', 'Generate')}
            </button>
            {busy && kind !== 'audio' && <span className="text-[11px] text-muted">{kind === 'video' ? tr('الفيديو ممكن ياخد لحد 8 دقايق', 'Video may take up to 8 minutes') : tr('ممكن ياخد حتى دقيقة', 'May take up to a minute')}</span>}
          </div>
        </>
      )}

      {res && (
        <div className={'mt-4 rounded-xl border p-3 text-sm ' + (res.ok ? 'border-outline' : 'border-danger')}>
          <p className={res.ok ? '' : 'text-danger'}>{res.note}</p>
          {img && <img src={img} alt={tr('النتيجة', 'Result')} className="mt-3 max-h-80 w-full rounded-lg object-contain" />}
          {res.ok && res.path && (
            <div className="mt-3 flex gap-2">
              <button onClick={() => void window.api.media.open(res.path as string)} className="flex items-center gap-1 rounded-full border border-outline px-3 py-1.5 text-xs hover:bg-surface2">
                <Play size={13} /> {tr('افتح', 'Open')}
              </button>
              <button onClick={() => void window.api.media.open(res.path as string, true)} className="flex items-center gap-1 rounded-full border border-outline px-3 py-1.5 text-xs hover:bg-surface2">
                <FolderOpen size={13} /> {tr('بالمجلد', 'In folder')}
              </button>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
