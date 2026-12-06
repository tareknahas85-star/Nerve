import { useState, type ReactElement } from 'react'
import { Check, ChevronDown, ChevronUp, Loader2, Terminal, X } from 'lucide-react'
import type { ToolEventInfo } from '../../preload/index.d'

export type LiveToolItem = {
  id: string
  name: string
  status: 'start' | 'done' | 'error'
  argsPreview?: string
  resultPreview?: string
  ms?: number
}

export function mergeToolEvent(list: LiveToolItem[], ev: ToolEventInfo): LiveToolItem[] {
  const idx = list.findIndex((x) => x.id === ev.id)
  if (idx < 0) {
    return [
      ...list,
      {
        id: ev.id,
        name: ev.name,
        status: ev.status,
        argsPreview: ev.argsPreview,
        resultPreview: ev.resultPreview,
        ms: ev.ms
      }
    ].slice(-25)
  }
  const next = list.slice()
  next[idx] = {
    ...next[idx],
    status: ev.status,
    argsPreview: ev.argsPreview ?? next[idx].argsPreview,
    resultPreview: ev.resultPreview ?? next[idx].resultPreview,
    ms: ev.ms ?? next[idx].ms
  }
  return next
}

export function LiveToolFeed({ tools }: { tools: LiveToolItem[] }): ReactElement | null {
  const [open, setOpen] = useState(true)
  const [expanded, setExpanded] = useState<string | null>(null)
  if (!tools.length) return null

  const running = tools.filter((t) => t.status === 'start').length
  const done = tools.filter((t) => t.status !== 'start').length

  return (
    <div className="mx-auto w-full max-w-2xl rounded-card border border-outline bg-surface/95 px-3 py-2 text-xs shadow-card">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 text-start font-medium"
      >
        <span className="flex items-center gap-2">
          <Terminal size={13} className="text-primary" />
          <span>تنفيذ الأدوات</span>
          <span className="rounded-full bg-surface2 px-2 py-0.5 text-[10px] text-muted">
            {running > 0 ? `${running} شغّال · ${done} خلص` : `${done} مكتمل`}
          </span>
        </span>
        {open ? <ChevronUp size={14} className="text-muted" /> : <ChevronDown size={14} className="text-muted" />}
      </button>

      {open && (
        <div className="mt-2 space-y-1 border-t border-outline pt-2">
          {tools.map((t) => {
            const isExp = expanded === t.id
            return (
              <div key={t.id} className="rounded-lg bg-surface2/60 px-2.5 py-1.5">
                <button
                  type="button"
                  onClick={() => setExpanded(isExp ? null : t.id)}
                  className="flex w-full items-center justify-between gap-2 text-start"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {t.status === 'start' ? (
                      <Loader2 size={12} className="shrink-0 animate-spin text-primary" />
                    ) : t.status === 'done' ? (
                      <Check size={12} className="shrink-0 text-success" />
                    ) : (
                      <X size={12} className="shrink-0 text-danger" />
                    )}
                    <span dir="ltr" className="truncate font-mono font-medium">
                      {t.name}
                    </span>
                    {t.argsPreview && (
                      <span dir="ltr" className="truncate font-mono text-[10px] text-muted">
                        {t.argsPreview}
                      </span>
                    )}
                  </span>
                  {t.ms !== undefined && (
                    <span dir="ltr" className="shrink-0 font-mono text-[10px] text-muted">
                      {t.ms}ms
                    </span>
                  )}
                </button>
                {isExp && t.resultPreview && (
                  <pre dir="ltr" className="mt-1.5 max-h-28 overflow-auto whitespace-pre-wrap rounded bg-bg p-2 font-mono text-[10px] text-muted">
                    {t.resultPreview}
                  </pre>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
