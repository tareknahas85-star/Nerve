import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { AudioLines, ExternalLink, FolderOpen, Image as ImageIcon, Loader2, Sparkles, Video as VideoIcon } from 'lucide-react'
import { Chip, PageShell, cardCls, ghostBtn, inputCls, primaryBtn } from './components/ui'
import type { MediaKind, ModelStatus } from '../core/media-registry'

const PRESETS: Record<MediaKind, { label: string; prompt: string }[]> = {
  image: [
    { label: '🏛️ واجهة معمارية واقعية', prompt: 'واجهة فيلا معمارية عصرية من الخرسانة البيضاء والخشب الطبيعي والزجاج الواسع، إضاءة غروب دافئة، حدائق أمامية، تصوير معماري واقعي 8k' },
    { label: '🛋️ تصميم داخلي مودرن', prompt: 'غرفة معيشة تصميم داخلي مودرن دافئ بألوان ترابية هادئة، إضاءة غير مباشرة مخفية، رخام وخشب جوز، لقطة واسعة واقعية' },
    { label: '🎯 شعار وهوية بصرية', prompt: 'تصميم شعار وهوية بصرية مينيمال عصري لشركة تقنية بخلفية داكنة وخطوط سيان مضيئة نظيفة' },
    { label: '📦 تصوير منتج إعلاني', prompt: 'تصوير منتج فاخر على قاعدة حجرية سوداء مع إضاءة استوديو درامية وانعكاس زجاجي حاد' },
    { label: '🌆 لوحة رقمية سينمائية', prompt: 'مشهد مدينة مستقبلية هادئة عند الفجر بأضواء نيون ناعمة وسماء صافية بأسلوب فني رقمي عالي التفاصيل' }
  ],
  video: [
    { label: '🎬 درون معماري حديث', prompt: 'لقطة كاميرا درون بطيئة وناعمة تتحرك حول مبنى معماري زجاجي حديث وسط طبيعة خضراء وقت الغروب' },
    { label: '🌊 مشهد طبيعي بضوء ذهبي', prompt: 'حركة كاميرا سينمائية هادئة فوق أمواج بحر صافية مع انعكاس أشعة الشمس الذهبية' },
    { label: '✨ عرض منتج ثلاثي الأبعاد', prompt: 'دوران استوديو بطيء واحترافي حول منتج تقني أنيق مع إضاءة نيون سيان ناعمة' }
  ],
  audio: [
    { label: '🎙️ تعليق صوتي وثائقي', prompt: 'مرحباً بكم في عالم Nerve، حيث تلتقي الأفكار بسرعة التنفيذ في استوديو ذكاء اصطناعي متكامل.' },
    { label: '🎹 موسيقى خلفية للتركيز', prompt: 'موسيقى أمبينت هادئة وإلكترونية ناعمة للتركيز والعمل الإبداعي مع بيانو خفيف وإيقاع بطيء' }
  ]
}

const KIND_TABS: { id: MediaKind; label: string; icon: typeof ImageIcon }[] = [
  { id: 'image', label: 'صور وتصاميم', icon: ImageIcon },
  { id: 'video', label: 'فيديو سينمائي', icon: VideoIcon },
  { id: 'audio', label: 'صوت وموسيقى', icon: AudioLines }
]

type SessionItem = {
  id: string
  kind: MediaKind
  prompt: string
  model: string
  path?: string
  preview?: string
  note: string
}

export function CreativeStudioPage(): ReactElement {
  const [kind, setKind] = useState<MediaKind>('image')
  const [models, setModels] = useState<ModelStatus[]>([])
  const [sel, setSel] = useState('auto')
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [enhancing, setEnhancing] = useState(false)
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [gallery, setGallery] = useState<SessionItem[]>([])

  const loadModels = useCallback(async (k: MediaKind) => {
    const l = await window.api.media.models(k)
    setModels(l)
  }, [])

  useEffect(() => {
    setSel('auto')
    setStatus(null)
    void loadModels(kind)
  }, [kind, loadModels])

  const enhance = async (): Promise<void> => {
    if (!prompt.trim() || enhancing || busy) return
    setEnhancing(true)
    setStatus(null)
    try {
      const r = await window.api.enhancePrompt(prompt, 'image')
      if (r.ok && r.text) setPrompt(r.text)
      else setStatus({ ok: false, text: r.error ?? 'تعذّر تحسين الوصف' })
    } finally {
      setEnhancing(false)
    }
  }

  const generate = async (): Promise<void> => {
    if (!prompt.trim() || busy) return
    const chosen = models.find((m) => m.id === sel)
    if (chosen?.route === 'site') {
      const url = await window.api.media.site(chosen.id, prompt)
      if (url) window.dispatchEvent(new CustomEvent('trl:open-side', { detail: url }))
      return
    }
    setBusy(true)
    setStatus(null)
    try {
      const r = await window.api.media.generate(kind, sel, prompt)
      if (!r.ok) {
        setStatus({ ok: false, text: r.note || 'تعذّر التوليد، تأكد من توفر مفتاح مناسب.' })
        return
      }
      const preview = r.path && kind === 'image' ? await window.api.media.preview(r.path).catch(() => '') : ''
      setGallery((g) => [
        {
          id: Date.now().toString(36),
          kind,
          prompt,
          model: r.model ?? sel,
          path: r.path,
          preview,
          note: r.note
        },
        ...g
      ])
      setStatus({ ok: true, text: '✅ تم التوليد بنجاح!' })
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
      void loadModels(kind)
    }
  }

  const chosen = models.find((m) => m.id === sel)
  const isSite = chosen?.route === 'site'

  return (
    <PageShell title="استوديو الإبداع" subtitle="توليد الصور، التصاميم المعمارية، الفيديو، والصوتيات من مكان واحد">
      <div className="mb-4 flex flex-wrap gap-2">
        {KIND_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setKind(id)}
            className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm transition ${
              kind === id ? 'bg-primary text-white shadow-card' : 'border border-outline bg-surface hover:bg-surface2'
            }`}
          >
            <Icon size={16} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className={cardCls + ' space-y-4 lg:col-span-2'}>
          <div>
            <div className="mb-2 text-xs font-semibold text-muted">قوالب سريعة للتصميم والعمارة والمحتوى:</div>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS[kind].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setPrompt(p.prompt)}
                  className="rounded-full border border-outline bg-bg px-3 py-1 text-xs hover:border-primary hover:bg-surface2"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-muted">وصف العمل المطلوب</label>
              <button
                type="button"
                disabled={!prompt.trim() || enhancing || busy}
                onClick={() => void enhance()}
                className="flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/20 disabled:opacity-40"
              >
                {enhancing ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                ✨ حسّن الوصف فنياً
              </button>
            </div>
            <textarea
              dir="auto"
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="اكتب فكرتك بكلمات بسيطة أو اختر قالباً جاهزاً ثم اضغط «✨ حسّن الوصف فنياً»…"
              className={inputCls + ' resize-y'}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted">المحرك:</span>
              <select className="rounded-full border border-outline bg-bg px-3 py-1.5 text-xs outline-none focus:border-primary" value={sel} onChange={(e) => setSel(e.target.value)}>
                <option value="auto">✨ تلقائي ذكي (الأقوى المتاح)</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id} disabled={!m.available}>
                    {m.label}
                    {m.route === 'site' ? ' (متصفح جانبي)' : ''}
                    {!m.available ? ' — غير متاح' : ''}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={!prompt.trim() || busy}
              onClick={() => void generate()}
              className={primaryBtn + ' flex items-center gap-2 px-6'}
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : isSite ? <ExternalLink size={15} /> : <Sparkles size={15} />}
              <span>{busy ? 'عم يولّد…' : isSite ? 'فتح بالموقع' : '🚀 ولّد الآن'}</span>
            </button>
          </div>

          {status && (
            <div className={`rounded-xl px-3 py-2 text-xs ${status.ok ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger'}`}>
              {status.text}
            </div>
          )}
        </div>

        <div className={cardCls + ' space-y-2'}>
          <div className="text-sm font-semibold">المحركات المتوفرة ({models.filter((m) => m.available).length})</div>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {models.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={!m.available}
                onClick={() => setSel(m.id)}
                className={`w-full rounded-xl border p-2.5 text-start text-xs transition disabled:opacity-45 ${
                  sel === m.id ? 'border-primary bg-primary/10' : 'border-outline hover:bg-surface2'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-medium">
                  <span>{m.label}</span>
                  <Chip>{m.limitText}</Chip>
                </div>
                <div className="mt-1 text-[11px] text-muted">{m.best}</div>
                {!m.available && <div className="mt-1 text-[11px] text-warning">{m.reason}</div>}
              </button>
            ))}
          </div>
        </div>
      </div>

      {gallery.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-3 text-base font-semibold">معرض أعمال الجلسة ({gallery.length})</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {gallery.map((item) => (
              <div key={item.id} className={cardCls + ' flex flex-col gap-3'}>
                {item.preview && (
                  <img src={item.preview} alt={item.prompt} className="h-48 w-full rounded-xl border border-outline object-cover" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                    <Chip cls="bg-primary/15 text-primary">{item.model}</Chip>
                    <span>{item.kind === 'image' ? '🖼️ صورة' : item.kind === 'video' ? '🎬 فيديو' : '🎵 صوت'}</span>
                  </div>
                  <p className="line-clamp-2 text-xs">{item.prompt}</p>
                  {item.note && <p className="text-[11px] text-muted">{item.note}</p>}
                </div>
                {item.path && (
                  <div className="flex gap-2">
                    <button type="button" className={ghostBtn + ' flex-1 border border-outline text-xs'} onClick={() => void window.api.media.open(item.path!, false)}>
                      <ExternalLink size={13} className="inline me-1" /> فتح الملف
                    </button>
                    <button type="button" className={ghostBtn + ' flex-1 border border-outline text-xs'} onClick={() => void window.api.media.open(item.path!, true)}>
                      <FolderOpen size={13} className="inline me-1" /> بالمجلد
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </PageShell>
  )
}
