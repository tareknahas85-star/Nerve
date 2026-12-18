import { CheckCircle2, ListChecks, Loader2, MinusCircle, Square, XCircle } from 'lucide-react'
import type { CheckItemInfo } from '../preload/index.d'
import { ghostBtn } from './components/ui'
import type { FullCheck } from './use-full-check'
import { useLang } from './language-context'

export function CheckButton({ c, label }: { c: FullCheck; label?: string }) {
  const { tr } = useLang()
  const btnLabel = label ?? tr('فحص كامل', 'Full Check')
  return c.running ? (
    <button className={ghostBtn + ' flex items-center gap-1 border border-outline'} onClick={c.cancel}>
      <Square size={14} /> {tr('إلغاء الفحص', 'Cancel Check')}
    </button>
  ) : (
    <button className={ghostBtn + ' flex items-center gap-1 border border-outline'} onClick={() => void c.start()}>
      <ListChecks size={16} /> {btnLabel}
    </button>
  )
}

const ICON = {
  ok: <CheckCircle2 size={14} className="shrink-0 text-success" />,
  fail: <XCircle size={14} className="shrink-0 text-danger" />,
  skip: <MinusCircle size={14} className="shrink-0 text-muted" />
}

export function CheckBadge({ item }: { item?: CheckItemInfo }) {
  if (!item) return null
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${item.state === 'ok' ? 'text-success' : item.state === 'fail' ? 'text-danger' : 'text-muted'}`} title={item.message}>
      {ICON[item.state]}
      {item.message.slice(0, 40)}
    </span>
  )
}

// Summary line ("12 تمام، 2 بدها مراجعة") + the list of results.
export function CheckPanel({ c, onItemAction, actionLabel }: { c: FullCheck; onItemAction?: (id: string) => void; actionLabel?: (item: CheckItemInfo) => string | null }) {
  const { tr } = useLang()
  if (!c.touched) return null
  const list = Object.values(c.items)
  const ok = list.filter((i) => i.state === 'ok').length
  const fail = list.filter((i) => i.state === 'fail').length
  const skip = list.filter((i) => i.state === 'skip').length
  const order = { fail: 0, ok: 1, skip: 2 } as const
  const sorted = [...list].sort((a, b) => order[a.state] - order[b.state] || a.label.localeCompare(b.label))
  return (
    <div className="mb-4 rounded-card border border-outline p-3 text-sm">
      <div className="flex items-center gap-2 font-medium">
        {c.running ? <Loader2 size={15} className="animate-spin" /> : <ListChecks size={15} />}
        {c.running ? tr('عم يفحص…', 'Checking…') : c.done?.cancelled ? tr('انلغى الفحص', 'Check cancelled') : tr('انتهى الفحص', 'Check complete')}
        <span className="text-muted">
          — {ok} {tr('تمام', 'OK')}
          {fail ? tr(`، ${fail} بدها مراجعة`, `, ${fail} need review`) : ''}
          {skip ? tr(`، ${skip} ما انفحصت (مطفية، مو مفعّلة، أو مو مجانية)`, `, ${skip} skipped (off, disabled, or non-free)`) : ''}
        </span>
      </div>
      {sorted.length > 0 && (
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">
          {sorted.map((i) => {
            const lbl = actionLabel?.(i)
            return (
              <li key={i.id} className="flex items-start gap-1.5 text-xs">
                {ICON[i.state]}
                <span className="font-medium">{i.label}</span>
                <span className="min-w-0 flex-1 truncate text-muted" title={i.message}>
                  {i.message}
                </span>
                {lbl && onItemAction && (
                  <button type="button" onClick={() => onItemAction(i.id)} className="shrink-0 rounded-full border border-primary/40 px-2 py-0.5 text-[10px] font-medium text-primary hover:bg-primary/10">
                    {lbl}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
