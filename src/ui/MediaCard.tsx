import { useEffect, useState } from 'react'
import { FolderOpen, Play, RotateCcw } from 'lucide-react'
import type { MediaRef } from '../core/media-msg'
import { useLang } from './language-context'

// A generated image / audio / video shown inside the chat (the message text only carries a small marker).
export function MediaCard({ mediaRef, text, onRetry }: { mediaRef: MediaRef; text: string; onRetry: (r: MediaRef) => void }) {
  const { tr } = useLang()
  const [src, setSrc] = useState('')
  const [gone, setGone] = useState(false)
  const [file, setFile] = useState<{ name: string; size: number } | null>(null)

  useEffect(() => {
    let live = true
    if (mediaRef.k === 'video') {
      // Video is not embedded in the chat: the card names the file and hands it to the system player.
      void window.api.media.info(mediaRef.p).then((i) => {
        if (!live) return
        if (i) setFile(i)
        else setGone(true)
      })
      return () => {
        live = false
      }
    }
    void window.api.media.preview(mediaRef.p).then((d) => {
      if (!live) return
      if (d) setSrc(d)
      else setGone(true)
    })
    return () => {
      live = false
    }
  }, [mediaRef.p, mediaRef.k])

  return (
    <div>
      <div className="mb-2 flex items-center gap-2 text-xs text-muted">
        <span aria-hidden className="h-3 w-3 rounded-full" style={{ background: mediaRef.c ?? '#888' }} />
        <span>{text || tr('ناتج توليد', 'Generated output')}</span>
      </div>
      {mediaRef.k === 'image' && src && <img src={src} alt={mediaRef.q} className="max-h-96 w-full rounded-lg object-contain" />}
      {mediaRef.k === 'audio' && src && <audio controls src={src} className="w-full" />}
      {mediaRef.k === 'video' && file && (
        <p dir="ltr" className="rounded-lg border border-outline px-3 py-2 text-start text-xs">
          🎬 {file.name} · {(file.size / 1048576).toFixed(1)} MB
        </p>
      )}
      {gone && <p className="text-xs text-warning">{tr('الملف انحذف أو انتقل من مكانو.', 'File was deleted or moved.')}</p>}
      <p dir="auto" className="mt-2 text-xs text-muted">
        {tr('الوصف:', 'Prompt:')} {mediaRef.q}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button onClick={() => void window.api.media.open(mediaRef.p)} className="flex items-center gap-1 rounded-full border border-outline px-3 py-1 text-[11px] hover:bg-surface2">
          <Play size={12} /> {tr('افتح', 'Open')}
        </button>
        <button onClick={() => void window.api.media.open(mediaRef.p, true)} className="flex items-center gap-1 rounded-full border border-outline px-3 py-1 text-[11px] hover:bg-surface2">
          <FolderOpen size={12} /> {tr('بالمجلد', 'In folder')}
        </button>
        <button onClick={() => onRetry(mediaRef)} className="flex items-center gap-1 rounded-full border border-outline px-3 py-1 text-[11px] text-muted hover:bg-surface2">
          <RotateCcw size={12} /> {tr('جرّب غيرو', 'Try another')}
        </button>
      </div>
    </div>
  )
}
