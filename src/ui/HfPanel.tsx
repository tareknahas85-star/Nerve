import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { Loader2 } from 'lucide-react'
import { toneOf } from '../core/check-soften'
import { ProviderModelsCard } from './ProviderModelsCard'
import { cardCls, ghostBtn, inputCls } from './components/ui'
import { useLang } from './language-context'

// Hugging Face: unified free model pull + optional vision picker.
export function HfPanel({ refreshKey = 0 }: { refreshKey?: number }): ReactElement {
  const { tr, dir } = useLang()
  const [hasKey, setHasKey] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [syncedAt, setSyncedAt] = useState(0)
  const [list, setList] = useState<{ id: string; providers: string[]; recommended: boolean }[]>([])
  const [info, setInfo] = useState('')
  const [chosen, setChosen] = useState('')
  const [res, setRes] = useState<{ ok: boolean; message: string } | null>(null)
  const [free, setFree] = useState<{ id: string; image: boolean; tools: boolean }[]>([])
  const [priced, setPriced] = useState(true)

  const loadCached = useCallback(async () => {
    const [k, st] = await Promise.all([window.api.getKey('HUGGINGFACE_API_KEY'), window.api.hf.status()])
    setHasKey(!!k.trim())
    setSyncedAt(st.syncedAt || 0)
    setFree(st.models)
    setPriced(st.pricingKnown)
    setChosen(st.visionChosen || '')
  }, [])

  useEffect(() => {
    void loadCached()
  }, [loadCached, refreshKey])

  const pull = async (): Promise<void> => {
    setBusy('pull')
    setRes(null)
    try {
      const k = await window.api.getKey('HUGGINGFACE_API_KEY')
      setHasKey(!!k.trim())
      const [r, fr] = await Promise.all([window.api.hf.models(), window.api.hf.free(true)])
      if (!fr.ok) {
        setInfo('❌ ' + (fr.error ?? tr('فشل السحب', 'Pull failed')))
        return
      }
      setList(r.ok ? r.models : [])
      setFree(fr.models)
      setPriced(fr.pricingKnown)
      if (fr.syncedAt) setSyncedAt(fr.syncedAt)
      const imgCount = fr.models.filter((m) => m.image).length
      setInfo(
        tr(
          `✅ المفتاح شغّال — ${fr.total} موديل: ${fr.models.length} مجاني (${imgCount} بتقبل صور)`,
          `✅ Key is working — ${fr.total} models: ${fr.models.length} free (${imgCount} support vision)`
        )
      )
    } finally {
      setBusy(null)
    }
  }

  const pick = async (id: string): Promise<void> => {
    setChosen(id)
    setRes(null)
    await window.api.hf.setModel(id)
  }

  const test = async (): Promise<void> => {
    if (!chosen) return
    setBusy('test')
    setRes(await window.api.hf.testModel(chosen))
    setBusy(null)
  }

  return (
    <div className="space-y-3">
      <ProviderModelsCard
        title={tr('الموديلات المجانية من Hugging Face', 'Free models from Hugging Face')}
        syncLabel={tr('اسحب الموديلات', 'Pull models')}
        countUnit={tr('موديل مجاني', 'free models')}
        items={free.map((m) => ({
          id: m.id,
          free: true,
          tools: m.tools,
          vision: m.image
        }))}
        syncedAt={syncedAt}
        busy={busy === 'pull'}
        onSync={pull}
        msg={info}
        emptyText={
          hasKey
            ? tr('اضغط «اسحب الموديلات» لتحميل قائمة Hugging Face المجانية.', 'Click "Pull models" to load the free Hugging Face list.')
            : tr('أضف مفتاح Hugging Face فوق ثم اضغط «اسحب الموديلات».', 'Add your Hugging Face key above, then click "Pull models".')
        }
        footerNote={
          !priced
            ? tr(
                'ملاحظة: ما وصلت بيانات أسعار من Hugging Face بهالسحبة، فالقائمة شاملة لكل الموديلات المتوفرة.',
                'Note: pricing data was not returned by Hugging Face in this sync, so the list includes all available models.'
              )
            : tr(
                'تعمل كمصدر احتياطي مجاني في المحادثات والمهام غير السرية.',
                'Works as a free fallback source for non-confidential chats and tasks.'
              )
        }
      />

      {list.length > 0 && (
        <div className={cardCls + ' space-y-2'}>
          <div className="text-sm font-semibold">{tr('اختيار موديل وصف الصور (Vision)', 'Select vision model')}</div>
          <div className="flex flex-wrap items-center gap-2">
            <select dir={dir} className={inputCls + ' max-w-xs'} value={chosen} onChange={(e) => void pick(e.target.value)}>
              <option value="">{tr('(تلقائي: gemma-4 ثم gemma-3 ثم Qwen)', '(Auto: gemma-4, then gemma-3, then Qwen)')}</option>
              {list.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.recommended ? '★ ' : ''}
                  {m.id}
                </option>
              ))}
            </select>
            {chosen && (
              <button type="button" className={ghostBtn} disabled={busy !== null} onClick={() => void test()}>
                {busy === 'test' ? <Loader2 size={14} className="animate-spin" /> : tr('جرّب الموديل المختار', 'Test selected model')}
              </button>
            )}
          </div>
          {res &&
            (() => {
              const t = toneOf(res.ok, res.message)
              return (
                <p className={'text-xs ' + (t.tone === 'ok' ? 'text-success' : t.tone === 'soft' ? 'text-muted' : 'text-danger')}>
                  {t.tone === 'ok' ? '✅ ' : t.tone === 'soft' ? '➖ ' : '❌ '}
                  {t.message}
                </p>
              )
            })()}
        </div>
      )}
    </div>
  )
}
