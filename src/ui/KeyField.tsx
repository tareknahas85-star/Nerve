import { useEffect, useState } from 'react'
import { Eye, EyeOff, Loader2, Trash2 } from 'lucide-react'
import { ghostBtn, inputCls } from './components/ui'
import { useLang } from './language-context'

export type KeyName = 'OPENROUTER_API_KEY' | 'APINEX_API_KEY' | 'NVIDIA_API_KEY' | 'GEMINI_API_KEY' | 'OPENAI_API_KEY' | 'ANTHROPIC_API_KEY' | 'HUGGINGFACE_API_KEY' | 'VIRUSTOTAL_API_KEY'

// One API key: stored encrypted in main process, displayed only as masked preview; paste a new key to replace or click Trash to remove.
export function KeyField({ name, verify, onChange, verifyLabel }: { name: KeyName; verify?: () => Promise<{ ok: boolean; message: string; models?: string[] }>; onChange?: (has: boolean) => void; verifyLabel?: string }) {
  const { tr } = useLang()
  const [savedMask, setSavedMask] = useState('')
  const [draft, setDraft] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [res, setRes] = useState<{ ok: boolean; message: string; models?: string[] } | null>(null)

  useEffect(() => {
    setDraft('')
    void window.api.getKey(name).then(setSavedMask)
  }, [name])

  const hasKey = Boolean(savedMask || draft.trim())

  const save = async (v: string): Promise<void> => {
    setDraft(v)
    setRes(null)
    if (v.trim() && !v.includes('•')) {
      await window.api.setKey(name, v)
      onChange?.(true)
      const mask = await window.api.getKey(name)
      setSavedMask(mask)
    }
  }
  const removeKey = async (): Promise<void> => {
    setConfirmDel(false)
    setDraft('')
    setSavedMask('')
    await window.api.setKey(name, '')
    onChange?.(false)
    setRes({ ok: true, message: tr('تم حذف المفتاح وجميع الموديلات التابعة له.', 'Key and all associated models removed.') })
  }
  const check = async (): Promise<void> => {
    if (!verify) return
    setBusy(true)
    setRes(await verify())
    setBusy(false)
  }

  return (
    <div className="mb-5">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-sm font-semibold">{tr('مفتاح API', 'API Key')}</span>
        {savedMask && !draft.trim() && (
          <span className="rounded-md bg-success/10 px-2 py-0.5 font-mono text-[11px] text-success">
            {tr('محفوظ:', 'Saved:')} <span dir="ltr">{savedMask}</span>
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <div className="relative flex-1" dir="ltr">
          <input
            dir="ltr"
            type={show ? 'text' : 'password'}
            autoComplete="off"
            value={draft}
            onChange={(e) => void save(e.target.value)}
            placeholder={savedMask ? tr(`محفوظ (${savedMask}) — الصق مفتاح جديد للتغيير`, `Saved (${savedMask}) — paste a new key to replace`) : name}
            className={inputCls + ' pe-10'}
          />
          <button type="button" aria-label={show ? tr('إخفاء', 'Hide') : tr('إظهار', 'Show')} className="absolute end-3 top-1/2 -translate-y-1/2 text-muted hover:text-fg" onClick={() => setShow(!show)}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        {hasKey &&
          (confirmDel ? (
            <span className="inline-flex items-center gap-1 rounded-xl border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-xs">
              <span className="text-danger">{tr('حذف المفتاح وموديلاته؟', 'Delete key and its models?')}</span>
              <button type="button" onClick={() => void removeKey()} className="font-semibold text-danger hover:underline">
                {tr('حذف', 'Delete')}
              </button>
              <button type="button" onClick={() => setConfirmDel(false)} className="text-muted hover:text-fg">
                {tr('إلغاء', 'Cancel')}
              </button>
            </span>
          ) : (
            <button type="button" className={ghostBtn + ' border border-outline text-danger hover:bg-danger/10'} onClick={() => setConfirmDel(true)} title={tr('حذف المفتاح والموديلات التابعة له', 'Delete key and all associated models')}>
              <Trash2 size={14} />
            </button>
          ))}
        {verify && (
          <button className={ghostBtn + ' border border-outline'} disabled={busy || !hasKey} onClick={() => void check()}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : (verifyLabel ?? tr('اختبار وكشف الموديلات', 'Test & detect models'))}
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-muted">{tr('بتنحفظ مشفّرة على جهازك بس، وما تنعرض كاملة بالواجهة.', 'Stored encrypted on your device only, and never displayed in full in the UI.')}</p>
      {res && <p className={'mt-1 text-xs ' + (res.ok ? 'text-success' : 'text-danger')}>{res.ok ? '✓ ' : '✗ '}{res.message}</p>}
      {res?.models && res.models.length > 0 && (
        <details className="mt-2 rounded-xl border border-outline p-3">
          <summary className="cursor-pointer text-xs font-semibold text-muted">{tr(`الموديلات المتاحة بمفتاحك (${res.models.length})`, `Available models on your key (${res.models.length})`)}</summary>
          <ul dir="ltr" className="mt-2 grid max-h-64 grid-cols-1 gap-1 overflow-auto text-start font-mono text-xs text-muted md:grid-cols-2">
            {res.models.map((m) => <li key={m} className="truncate">{m}</li>)}
          </ul>
        </details>
      )}
    </div>
  )
}