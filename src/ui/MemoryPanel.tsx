import { useEffect, useState } from 'react'
import { Chip, Empty, Toggle, cardCls, ghostBtn, inputCls, primaryBtn } from './components/ui'
import { useLang } from './language-context'

type Entry = { id: string; title: string; content: string; enabled: boolean; source?: string }

export function MemoryPanel() {
  const { tr } = useLang()
  const [items, setItems] = useState<Entry[]>([])
  const [editing, setEditing] = useState<{ id?: string; title: string; content: string } | null>(null)
  const [preview, setPreview] = useState<{ count: number; chars: number; truncated: boolean } | null>(null)
  const [err, setErr] = useState('')
  const [importing, setImporting] = useState(false)
  const [raw, setRaw] = useState('')
  const [auto, setAuto] = useState(true)
  const [extBusy, setExtBusy] = useState<string | null>(null)
  const [extMsg, setExtMsg] = useState('')

  const runExtMem = async (src: 'claude' | 'chatgpt' | 'gemini' | 'all'): Promise<void> => {
    setExtBusy(src)
    setExtMsg('')
    try {
      const r = await window.api.memory.importExternal(src)
      setExtMsg(r.message)
      await load()
    } finally {
      setExtBusy(null)
    }
  }

  const setAll = async (on: boolean): Promise<void> => {
    for (const m of items) if (m.enabled !== on) await window.api.memory.save({ id: m.id, title: m.title, content: m.content, enabled: on })
    await load()
  }

  // Accepts a JSON array [{title,content}] or plain text blocks separated by lines starting with "## title".
  const runImport = async (): Promise<void> => {
    let entries: { title: string; content: string }[] = []
    try {
      const j = JSON.parse(raw)
      if (Array.isArray(j)) entries = j.map((x) => ({ title: String(x.title ?? ''), content: String(x.content ?? '') }))
    } catch {
      entries = raw
        .split(/^##\s+/m)
        .map((b) => b.trim())
        .filter(Boolean)
        .map((b) => {
          const nl = b.indexOf('\n')
          return nl < 0 ? { title: b, content: b } : { title: b.slice(0, nl).trim(), content: b.slice(nl + 1).trim() }
        })
    }
    const n = await window.api.memory.import(entries, 'import')
    setErr(n ? '' : tr('ما انستورد أي مدخل — تأكد من الصيغة', 'No entries imported — check the format'))
    if (n) {
      setRaw('')
      setImporting(false)
    }
    await load()
  }

  const load = async (): Promise<void> => {
    setItems(await window.api.memory.list())
    const p = await window.api.memory.preview()
    setPreview({ count: p.count, chars: p.text.length, truncated: p.truncated })
    setAuto((await window.api.prefs.get()).autoMemoryEnabled)
  }
  useEffect(() => {
    void load()
  }, [])

  const save = async (): Promise<void> => {
    if (!editing) return
    const r = await window.api.memory.save(editing)
    if (!r.ok) return setErr(r.error ?? tr('خطأ', 'Error'))
    setErr('')
    setEditing(null)
    await load()
  }

  return (
    <div className="space-y-4">
      <div className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-medium">{tr('الذاكرة', 'Memory')}</div>
            <p className="mt-1 text-xs text-muted">
              {tr(
                'المدخلات المفعّلة بتنضاف لتعليمات الموديل مع كل رسالة (حد أقصى ~6000 حرف). ما بتنبعت للماستر، بس للموديل اللي بيجاوب.',
                'Enabled entries are appended to the model instructions with every message (~6,000 chars max). Not sent to the Master, only to the answering model.'
              )}
            </p>
            <div className="mt-2 flex items-center gap-2 text-xs">
              <Toggle
                checked={auto}
                label={tr('حفظ تلقائي', 'Auto-save')}
                onChange={async () => {
                  await window.api.prefs.set({ autoMemoryEnabled: !auto })
                  await load()
                }}
              />
              <span className="text-muted">
                {tr(
                  'بعد كل جواب، Nerve بيحفظ لحاله الأشياء الثابتة اللي حكيتها عن نفسك (بتظهر هون بعلامة «تلقائي» وبتقدر تعدّلها أو تحذفها). ما بيشتغل بالمشاريع السرّية ولا بالوضع الخاص.',
                  'After each reply, Nerve automatically saves persistent facts you shared about yourself (shown here tagged "auto", editable or deletable). Disabled in confidential projects and private mode.'
                )}
              </span>
            </div>
            {preview && (
              <p className="mt-1 text-xs text-muted">
                {tr(`داخل بالطلب هلق: ${preview.count} مدخل (${preview.chars} حرف)`, `Included in prompt now: ${preview.count} entries (${preview.chars} chars)`)}
                {preview.truncated ? tr(' — في مدخلات انقطعت بسبب الحد', ' — some entries were truncated due to the limit') : ''}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            <button className={ghostBtn} onClick={() => setAll(false)}>
              {tr('تعطيل الكل', 'Disable all')}
            </button>
            <button className={ghostBtn} onClick={() => setAll(true)}>
              {tr('تفعيل الكل', 'Enable all')}
            </button>
            <button className={ghostBtn} onClick={() => setImporting(!importing)}>
              {tr('استيراد يدوي', 'Manual import')}
            </button>
            <button className={primaryBtn} onClick={() => setEditing({ title: '', content: '' })}>
              {tr('+ ضيف', '+ Add')}
            </button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-outline pt-3 text-xs">
          <span className="font-medium text-muted">{tr('استيراد تلقائي من حساباتك:', 'Auto-import from your accounts:')}</span>
          <button className={ghostBtn + ' border border-outline py-1 text-xs'} disabled={extBusy !== null} onClick={() => void runExtMem('claude')}>
            📥 {extBusy === 'claude' ? tr('جاري…', 'Importing…') : 'Claude'}
          </button>
          <button className={ghostBtn + ' border border-outline py-1 text-xs'} disabled={extBusy !== null} onClick={() => void runExtMem('chatgpt')}>
            📥 {extBusy === 'chatgpt' ? tr('جاري…', 'Importing…') : 'ChatGPT'}
          </button>
          <button className={ghostBtn + ' border border-outline py-1 text-xs'} disabled={extBusy !== null} onClick={() => void runExtMem('gemini')}>
            📥 {extBusy === 'gemini' ? tr('جاري…', 'Importing…') : 'Gemini'}
          </button>
          <button className={ghostBtn + ' border border-primary/40 py-1 text-xs text-primary'} disabled={extBusy !== null} onClick={() => void runExtMem('all')}>
            ⚡ {extBusy === 'all' ? tr('جاري…', 'Importing…') : tr('استيراد الكل', 'Import all')}
          </button>
          {extMsg && <span className="text-xs text-primary" dir="auto">{extMsg}</span>}
        </div>
      </div>

      {importing && (
        <div className={cardCls}>
          <p className="mb-2 text-xs text-muted">{tr('الصق JSON (مصفوفة title/content) أو نص بكتل تبدأ بسطر «## العنوان».', 'Paste JSON (array of title/content) or plain text blocks starting with "## Title".')}</p>
          <textarea className={inputCls + ' h-40'} dir="ltr" value={raw} onChange={(e) => setRaw(e.target.value)} />
          {err && <p className="mt-2 text-xs text-red-500">{err}</p>}
          <div className="mt-2 flex gap-2">
            <button className={primaryBtn} onClick={runImport}>
              {tr('استيراد', 'Import')}
            </button>
            <button className={ghostBtn} onClick={() => setImporting(false)}>
              {tr('إلغاء', 'Cancel')}
            </button>
          </div>
        </div>
      )}

      {editing && (
        <div className={cardCls}>
          <input
            className={inputCls}
            dir="auto"
            placeholder={tr('العنوان', 'Title')}
            value={editing.title}
            onChange={(e) => setEditing({ ...editing, title: e.target.value })}
          />
          <textarea
            className={inputCls + ' mt-2 h-40'}
            dir="auto"
            placeholder={tr('المحتوى', 'Content')}
            value={editing.content}
            onChange={(e) => setEditing({ ...editing, content: e.target.value })}
          />
          {err && <p className="mt-2 text-xs text-red-500">{err}</p>}
          <div className="mt-2 flex gap-2">
            <button className={primaryBtn} onClick={save}>
              {tr('حفظ', 'Save')}
            </button>
            <button className={ghostBtn} onClick={() => setEditing(null)}>
              {tr('إلغاء', 'Cancel')}
            </button>
          </div>
        </div>
      )}

      {items.length === 0 && <Empty text={tr('ما في مدخلات ذاكرة.', 'No memory entries yet.')} />}
      {items.map((m) => (
        <div key={m.id} className={cardCls}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-medium" dir="auto">{m.title}</span>
                {m.source && <Chip>{m.source}</Chip>}
              </div>
              <p className="mt-1 whitespace-pre-wrap text-xs text-muted" dir="auto">{m.content}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Toggle
                checked={m.enabled}
                label={tr('تفعيل', 'Enable')}
                onChange={async () => {
                  await window.api.memory.toggle(m.id)
                  await load()
                }}
              />
              <button className={ghostBtn} onClick={() => setEditing({ id: m.id, title: m.title, content: m.content })}>
                {tr('تعديل', 'Edit')}
              </button>
              <button
                className={ghostBtn}
                onClick={async () => {
                  await window.api.memory.delete(m.id)
                  await load()
                }}
              >
                {tr('حذف', 'Delete')}
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
