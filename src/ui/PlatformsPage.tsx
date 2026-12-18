import { useCallback, useEffect, useState } from 'react'
import { Check, ChevronDown, ChevronLeft, ChevronRight, KeyRound, Loader2, Plus, Trash2, X } from 'lucide-react'
import { Chip, PageShell, cardCls, ghostBtn, inputCls, primaryBtn } from './components/ui'
import { useLang } from './language-context'

type Ov = Awaited<ReturnType<typeof window.api.platforms.overview>>

const bar = (s: number): string => (s >= 85 ? 'bg-success' : s >= 65 ? 'bg-primary' : s >= 50 ? 'bg-warning' : 'bg-muted')

// 5.18.0: كل المنصات والموديلات المحمّلة منها + ترتيب عام من الأقوى للأضعف (تقدير من الاسم والحجم، مو قياس فعلي).
export function PlatformsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { tr, isEn } = useLang()
  const [ov, setOv] = useState<Ov | null>(null)
  const [freeOnly, setFreeOnly] = useState(true)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<Record<string, string>>({})
  const [showAll, setShowAll] = useState(false)
  const [form, setForm] = useState({ name: '', baseURL: '', key: '' })
  const [addMsg, setAddMsg] = useState('')
  const [editHost, setEditHost] = useState<string | null>(null)
  const [editKey, setEditKey] = useState('')
  const [confirmDel, setConfirmDel] = useState<string | null>(null)

  const load = useCallback(() => window.api.platforms.overview(freeOnly).then(setOv), [freeOnly])
  useEffect(() => {
    void load()
    // تحديث تلقائي: كل 20 ثانية وكل ما ترجع للنافذة.
    const t = setInterval(() => void load(), 20000)
    const onFocus = (): void => void load()
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(t)
      window.removeEventListener('focus', onFocus)
    }
  }, [load])

  const toggle = (id: string): void => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const pull = async (id: string): Promise<void> => {
    setBusy(id)
    const r = await window.api.platforms.pull(id)
    setMsg((m) => ({ ...m, [id]: r.message }))
    setBusy(null)
    await load()
  }
  const add = async (): Promise<void> => {
    setBusy('add')
    const r = await window.api.platforms.add(form.name, form.baseURL, form.key)
    setAddMsg(r.message)
    if (r.ok) setForm({ name: '', baseURL: '', key: '' })
    setBusy(null)
    await load()
  }
  const saveKey = async (id: string): Promise<void> => {
    setBusy('key:' + id)
    const r = await window.api.platforms.setKey(id, editKey)
    setMsg((m) => ({ ...m, [id]: r.message }))
    if (r.ok) {
      setEditHost(null)
      setEditKey('')
    }
    setBusy(null)
    await load()
  }
  const deletePlatformKey = async (id: string): Promise<void> => {
    setBusy('del:' + id)
    const r = await window.api.platforms.deleteKey(id)
    setMsg((m) => ({ ...m, [id]: r.message }))
    setConfirmDel(null)
    setEditHost(null)
    setBusy(null)
    await load()
  }
  const removeModel = async (platformId: string, modelId: string): Promise<void> => {
    setBusy('rm:' + modelId)
    await window.api.platforms.removeModel(platformId, modelId)
    setBusy(null)
    await load()
  }

  const ranking = ov?.ranking ?? []
  const shown = showAll ? ranking : ranking.slice(0, 25)
  const CollapsedChevron = isEn ? ChevronRight : ChevronLeft

  const inner = (
    <>
      <label className="mb-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} />
        {tr('المجاني فقط', 'Free only')}
        <button
          disabled={busy !== null}
          onClick={() => void (async () => { setBusy('all'); for (const pl of (ov?.platforms ?? []).filter((x) => x.hasKey)) { try { await window.api.platforms.pull(pl.id) } catch { /* next */ } } setBusy(null); await load() })()}
          className={ghostBtn + ' ms-3'}
        >
          {busy === 'all' ? tr('عم بحدّث…', 'Updating…') : tr('🔄 حدّث الكل', '🔄 Refresh all')}
        </button>
      </label>

      <div className={cardCls + ' mb-4'}>
        <div className="mb-2 font-semibold">{tr(`الترتيب العام (${ranking.length})`, `Overall ranking (${ranking.length})`)}</div>
        <div className="space-y-1">
          {shown.map((m, i) => (
            <div key={m.platform + m.id} className="flex items-center gap-2 text-xs">
              <span className="w-6 shrink-0 text-muted">{i + 1}</span>
              <span dir="ltr" className="min-w-0 flex-1 truncate text-start font-mono">{m.label}</span>
              <Chip>{m.platformName}</Chip>
              {m.tools && <Chip cls="bg-primary/15 text-primary">{tr('أدوات', 'Tools')}</Chip>}
              {m.image && <Chip cls="bg-success/15 text-success">{tr('صور', 'Vision')}</Chip>}
              {m.dup > 0 && <span className="text-muted" title={tr('نفس الموديل موجود بمنصات تانية', 'Same model is available on other platforms')}>+{m.dup}</span>}
              <span className="flex w-24 shrink-0 items-center gap-1">
                <span className="h-1.5 flex-1 rounded-full bg-surface2"><span className={`block h-1.5 rounded-full ${bar(m.score)}`} style={{ width: m.score + '%' }} /></span>
                <span className="w-7 text-end tabular-nums">{Math.round(m.score)}</span>
              </span>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void removeModel(['openrouter', 'apinex', 'nvidia', 'huggingface'].includes(m.platform) ? m.platform : 'custom:' + m.platform, m.id)}
                aria-label={tr('حذف الموديل', 'Remove model')}
                title={tr('حذف الموديل', 'Remove model')}
                className="shrink-0 rounded p-1 text-muted transition-colors hover:bg-danger/10 hover:text-danger"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          {ranking.length === 0 && <p className="text-xs text-muted">{tr('ما في موديلات بعد. اسحب من المنصات تحت.', 'No models yet. Pull from the platforms below.')}</p>}
        </div>
        {ranking.length > 25 && (
          <button className={ghostBtn + ' mt-2'} onClick={() => setShowAll((v) => !v)}>{showAll ? tr('اعرض أقل', 'Show less') : tr(`اعرض كل ${ranking.length}`, `Show all ${ranking.length}`)}</button>
        )}
      </div>

      <div className="space-y-2">
        {(ov?.platforms ?? []).map((p) => {
          const list = (freeOnly ? p.models.filter((m) => m.free) : p.models).slice().sort((a, b) => b.score - a.score)
          const isOpen = open.has(p.id)
          const isLocal = /^(?:custom:)?(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(p.id)
          return (
            <div key={p.id} className={cardCls}>
              <div className="flex flex-wrap items-center gap-2">
                <button className="flex items-center gap-1 font-semibold" aria-expanded={isOpen} onClick={() => toggle(p.id)}>
                  {isOpen ? <ChevronDown size={14} /> : <CollapsedChevron size={14} />} {p.name}
                </button>
                <Chip cls={p.hasKey ? 'bg-success/15 text-success' : 'bg-warning/20 text-warning'}>{p.hasKey ? tr('المفتاح موجود', 'Key saved') : tr('ما في مفتاح', 'No key')}</Chip>
                <span className="text-xs text-muted">{tr(`${list.length} موديل${freeOnly ? ' مجاني' : ''}`, `${list.length} ${freeOnly ? 'free ' : ''}models`)}</span>
                <span className="flex-1" />
                {!isLocal && (
                  <button
                    type="button"
                    className={ghostBtn + ' flex items-center gap-1'}
                    disabled={busy !== null}
                    onClick={() => {
                      setConfirmDel(null)
                      setEditHost((cur) => (cur === p.id ? null : p.id))
                      setEditKey('')
                    }}
                    title={p.hasKey ? tr('تعديل المفتاح', 'Edit key') : tr('إضافة مفتاح', 'Add key')}
                  >
                    <KeyRound size={13} /> {p.hasKey ? tr('تعديل المفتاح', 'Edit key') : tr('إضافة مفتاح', 'Add key')}
                  </button>
                )}
                {(p.hasKey || list.length > 0) &&
                  (confirmDel === p.id ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-danger/40 bg-danger/10 px-2 py-0.5 text-xs">
                      <span className="text-danger">{isLocal ? tr('حذف موديلاتها؟', 'Delete its models?') : tr('حذف المفتاح وموديلاته؟', 'Delete key & models?')}</span>
                      <button type="button" disabled={busy !== null} onClick={() => void deletePlatformKey(p.id)} className="rounded p-0.5 text-danger hover:bg-danger/20" title={tr('تأكيد الحذف', 'Confirm delete')}>
                        <Check size={13} />
                      </button>
                      <button type="button" onClick={() => setConfirmDel(null)} className="rounded p-0.5 text-muted hover:bg-surface2" title={tr('إلغاء', 'Cancel')}>
                        <X size={13} />
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={ghostBtn + ' flex items-center gap-1 text-danger hover:bg-danger/10'}
                      disabled={busy !== null}
                      onClick={() => {
                        setEditHost(null)
                        setConfirmDel(p.id)
                      }}
                      title={isLocal ? tr('حذف كل موديلات المنصة', 'Delete all models for this platform') : tr('حذف المفتاح وكل موديلاته', 'Delete key and all its models')}
                    >
                      <Trash2 size={13} /> {isLocal ? tr('حذف الموديلات', 'Delete models') : tr('حذف المفتاح', 'Delete key')}
                    </button>
                  ))}
                <button className={ghostBtn} disabled={busy !== null} onClick={() => void pull(p.id)}>
                  {busy === p.id ? <Loader2 size={14} className="animate-spin" /> : tr('اختبر المفتاح واسحب المجاني', 'Test key & pull free')}
                </button>
              </div>
              {editHost === p.id && (
                <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-outline bg-surface2/40 p-2">
                  <input
                    dir="ltr"
                    type="password"
                    autoComplete="off"
                    value={editKey}
                    onChange={(e) => setEditKey(e.target.value)}
                    placeholder={tr('الصق المفتاح الجديد هون…', 'Paste new key here…')}
                    className={inputCls + ' min-w-[200px] flex-1 font-mono text-xs'}
                  />
                  <button type="button" className={primaryBtn} disabled={busy !== null || !editKey.trim()} onClick={() => void saveKey(p.id)}>
                    {busy === 'key:' + p.id ? <Loader2 size={13} className="animate-spin" /> : tr('حفظ', 'Save')}
                  </button>
                  <button type="button" className={ghostBtn} onClick={() => { setEditHost(null); setEditKey('') }}>
                    {tr('إلغاء', 'Cancel')}
                  </button>
                </div>
              )}
              {p.note && <p className="mt-1 text-xs text-muted" dir="auto">{p.note}</p>}
              {msg[p.id] && <p className="mt-1 text-xs" dir="auto">{msg[p.id]}</p>}
              {isOpen && (
                <div className="mt-2 max-h-80 space-y-0.5 overflow-auto">
                  {list.map((m) => (
                    <div key={m.id} className="flex items-center gap-2 text-xs">
                      <span dir="ltr" className="min-w-0 flex-1 truncate text-start font-mono">{m.label}</span>
                      {m.tools && <Chip cls="bg-primary/15 text-primary">{tr('أدوات', 'Tools')}</Chip>}
                      {m.image && <Chip cls="bg-success/15 text-success">{tr('صور', 'Vision')}</Chip>}
                      <span className="w-8 text-end tabular-nums text-muted">{Math.round(m.score)}</span>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void removeModel(p.id, m.id)}
                        aria-label={tr('حذف الموديل', 'Remove model')}
                        title={tr('حذف الموديل', 'Remove model')}
                        className="shrink-0 rounded p-0.5 text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                  {list.length === 0 && <p className="text-xs text-muted">{tr('ما في موديلات بهالعرض.', 'No models in this view.')}</p>}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className={cardCls + ' mt-4 space-y-2'}>
        <div className="font-semibold">{tr('إضافة منصة', 'Add platform')}</div>
        <p className="text-xs text-muted">{tr('أي منصة متوافقة مع OpenAI: بنختبر المفتاح وبنسحب موديلاتها المجانية ونضيفها.', 'Any OpenAI-compatible platform: we test the key, pull its free models, and add them.')}</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <input dir="auto" className={inputCls} placeholder={tr('الاسم', 'Name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input dir="ltr" className={inputCls + ' font-mono'} placeholder="https://api.example.com/v1" value={form.baseURL} onChange={(e) => setForm({ ...form, baseURL: e.target.value })} />
          <input dir="ltr" type="password" className={inputCls + ' font-mono'} placeholder="API key" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} />
        </div>
        <button className={primaryBtn + ' flex items-center gap-1'} disabled={busy !== null || !form.name.trim() || !form.baseURL.trim() || !form.key.trim()} onClick={() => void add()}>
          {busy === 'add' ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} {tr('أضف واسحب المجاني', 'Add & pull free')}
        </button>
        {addMsg && <p className="text-xs" dir="auto">{addMsg}</p>}
      </div>
    </>
  )
  return embedded ? inner : (
    <PageShell
      title={tr('المنصات', 'Platforms')}
      subtitle={tr(
        'كل المنصات بموديلاتها المحمّلة، وترتيب عام من الأقوى للأضعف بغض النظر عن المنصة. الدرجة تقدير من الاسم والحجم (مو قياس فعلي).',
        'All platforms with their loaded models, and an overall strength ranking across providers. Scores are estimated from model name and size (not benchmarks).'
      )}
    >
      {inner}
    </PageShell>
  )
}
