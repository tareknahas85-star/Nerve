import { useContext, useEffect, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { EmbedCtx, useTab } from './ui-shared'
import { useLang } from '../language-context'

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { tr, dir } = useLang()
  useEffect(() => {
    const h = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div data-side-overlay dir={dir} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-card bg-surface p-6 text-fg shadow-card ring-1 ring-outline"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button onClick={onClose} aria-label={tr('سكّر', 'Close')} className="rounded-full p-1.5 hover:bg-surface2">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-primary' : 'bg-muted/40'}`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'start-[22px]' : 'start-0.5'}`}
      />
    </button>
  )
}

export const inputCls =
  'w-full rounded-2xl border border-outline bg-surface2/80 px-3.5 py-2.5 text-sm outline-none transition placeholder:text-muted focus:border-secondary focus:shadow-glow'
export const primaryBtn =
  'whitespace-nowrap rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white shadow-card transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40'
export const ghostBtn = 'rounded-full px-3.5 py-2 text-sm transition hover:bg-surface2 disabled:opacity-40'
export const cardCls = 'rounded-card border border-outline/90 bg-surface/95 p-5 shadow-card backdrop-blur-sm transition-colors'

export function PageShell({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  const embedded = useContext(EmbedCtx)
  if (embedded) {
    return (
      <div>
        {action && <div className="mb-3 flex justify-end">{action}</div>}
        {children}
      </div>
    )
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-6 py-6">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          </div>
          {action}
        </div>
        {children}
      </div>
    </div>
  )
}

export function TabBar<T extends string>({ tabs, value, onChange }: { tabs: readonly { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className="mb-5 inline-flex flex-wrap gap-1.5 rounded-full border border-outline bg-surface p-1.5 shadow-card">
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={
            'rounded-full px-4 py-1.5 text-sm transition ' +
            (value === t.id ? 'bg-primary font-medium text-white shadow-sm' : 'text-muted hover:bg-surface2 hover:text-fg')
          }
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

// One sidebar entry that groups several pages as tabs.
export function Hub({ title, subtitle, storageKey, tabs, keepAlive = [] }: { title: string; subtitle?: string; storageKey: string; tabs: { id: string; label: string; node: ReactNode }[]; keepAlive?: string[] }) {
  const ids = tabs.map((t) => t.id)
  const [tab, pick] = useTab(storageKey, ids, ids[0])
  const cur = tabs.find((t) => t.id === tab) ?? tabs[0]
  const [visited, setVisited] = useState<string[]>([])
  const onPick = (id: string): void => {
    setVisited((prev) => {
      const next = new Set(prev)
      if (keepAlive.includes(cur.id)) next.add(cur.id)
      if (keepAlive.includes(id)) next.add(id)
      return next.size === prev.length ? prev : [...next]
    })
    pick(id)
  }
  return (
    <PageShell title={title} subtitle={subtitle}>
      <TabBar tabs={tabs} value={cur.id} onChange={onPick} />
      <EmbedCtx.Provider value={true}>
        {tabs
          .filter((t) => keepAlive.includes(t.id) && (visited.includes(t.id) || t.id === cur.id))
          .map((t) => (
            <div key={t.id} className={cur.id === t.id ? '' : 'hidden'}>
              {t.node}
            </div>
          ))}
        {!keepAlive.includes(cur.id) && cur.node}
      </EmbedCtx.Provider>
    </PageShell>
  )
}
export function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-card border border-dashed border-outline py-16 text-center text-sm text-muted">{text}</div>
  )
}

export function Chip({ children, cls = 'bg-surface2 text-muted' }: { children: ReactNode; cls?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${cls}`}>{children}</span>
}
