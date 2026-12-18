import type { CSSProperties, ReactElement } from 'react'
import { Check, ChevronDown, ChevronRight, X } from 'lucide-react'
import type { PlanStepInfo } from '../../preload/index.d'
import { useLang } from '../language-context'

const fmtElapsed = (sec: number): string => {
  const s = Math.max(0, Math.floor(sec))
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`
}

function ActiveDots(): ReactElement {
  return (
    <span className="grid h-4 w-4 shrink-0 grid-cols-2 place-items-center gap-[2px] p-[2px]" aria-hidden="true">
      <span className="h-[4px] w-[4px] animate-pulse rounded-full bg-primary" style={{ animationDelay: '0ms' }} />
      <span className="h-[4px] w-[4px] animate-pulse rounded-full bg-highlight" style={{ animationDelay: '150ms' }} />
      <span className="h-[4px] w-[4px] animate-pulse rounded-full bg-secondary" style={{ animationDelay: '300ms' }} />
      <span className="h-[4px] w-[4px] animate-pulse rounded-full bg-primary" style={{ animationDelay: '450ms' }} />
    </span>
  )
}

function StepNode({ status }: { status: PlanStepInfo['status'] }): ReactElement {
  if (status === 'done') {
    return (
      <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-secondary bg-secondary/15 text-secondary shadow-glowSecondary">
        <Check size={14} strokeWidth={2.75} />
      </span>
    )
  }
  if (status === 'in_progress') {
    return (
      <span className="relative z-10 flex h-8 w-8 shrink-0 animate-pulse items-center justify-center rounded-full border-2 border-primary bg-primary/15 text-primary shadow-glow">
        <ActiveDots />
      </span>
    )
  }
  if (status === 'failed') {
    return (
      <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-danger bg-danger/15 text-danger">
        <X size={14} strokeWidth={2.75} />
      </span>
    )
  }
  return <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-outline bg-surface2 text-muted" />
}

function connectorStyle(cur: PlanStepInfo['status'], next: PlanStepInfo['status'], isEn: boolean): { className: string; style?: CSSProperties } {
  const dir = isEn ? 'to right' : 'to left'
  if (cur === 'done' && next === 'done') return { className: 'bg-secondary' }
  if (cur === 'done' && next === 'in_progress') {
    return { className: '', style: { background: `linear-gradient(${dir}, rgb(var(--secondary)), rgb(var(--primary)))` } }
  }
  if (next === 'failed') {
    return { className: '', style: { background: `linear-gradient(${dir}, rgb(var(--secondary)), rgb(var(--danger)))` } }
  }
  return { className: 'bg-outline/70' }
}

export function LiveStepCard({
  steps,
  activity,
  elapsedSec,
  detailsOpen,
  onToggleDetails,
  hasDetails
}: {
  steps: PlanStepInfo[]
  activity: string
  elapsedSec: number
  detailsOpen: boolean
  onToggleDetails: () => void
  hasDetails: boolean
}): ReactElement {
  const { isEn, tr } = useLang()
  const doneCount = steps.filter((s) => s.status === 'done').length
  const activeCount = steps.filter((s) => s.status === 'in_progress').length
  const pct = steps.length ? Math.min(100, Math.round(((doneCount + activeCount * 0.5) / steps.length) * 100)) : 0
  const singleRow = steps.length <= 4

  return (
    <div className="w-full max-w-3xl">
      {steps.length > 0 && (
        <div
          data-testid="live-step-card"
          className="overflow-hidden rounded-card border border-secondary/35 bg-surface/95 px-5 py-4 shadow-card backdrop-blur-sm"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-secondary shadow-glowSecondary" />
              <span dir="ltr" className="tracking-wide text-fg">
                Live Orchestrator
              </span>
            </div>
            <span className="rounded-full border border-primary/40 bg-primary/15 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-primary">
              {pct}%
            </span>
          </div>

          <div className="relative">
            <div className={singleRow ? 'grid grid-cols-2 gap-3 sm:flex sm:items-start sm:gap-0' : 'grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 md:grid-cols-4'}>
              {steps.map((step, i) => {
                const conn = singleRow && i < steps.length - 1 ? connectorStyle(step.status, steps[i + 1].status, isEn) : null
                return (
                  <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-2 px-1.5 text-center">
                    <div className="relative flex h-8 w-full items-center justify-center">
                      <StepNode status={step.status} />
                      {conn && (
                        <span
                          aria-hidden="true"
                          className={
                            'pointer-events-none absolute top-1/2 hidden h-1 -translate-y-1/2 rounded-full transition-all duration-300 sm:block start-[calc(50%+22px)] w-[calc(100%-44px)] ' +
                            conn.className
                          }
                          style={conn.style}
                        />
                      )}
                    </div>
                    <span
                      dir="auto"
                      title={step.title}
                      className={
                        'line-clamp-2 w-full break-words [overflow-wrap:anywhere] text-[12px] leading-snug ' +
                        (step.status === 'in_progress'
                          ? 'font-semibold text-fg'
                          : step.status === 'failed'
                            ? 'text-danger'
                            : step.status === 'done'
                              ? 'text-fg/90'
                              : 'text-muted')
                      }
                    >
                      {step.title}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      <div className={`${steps.length > 0 ? 'mt-2' : 'py-1'} flex items-center gap-2 px-1 text-xs text-muted`}>
        <span data-testid="live-activity-label" dir="auto" className="min-w-0 truncate">
          {activity || tr('عم يحلّل ويجهّز…', 'Analyzing & preparing…')}
        </span>
        <span dir="ltr" className="inline-flex shrink-0 items-center gap-1 tabular-nums text-muted/85">
          <span>{fmtElapsed(elapsedSec)}</span>
          {(hasDetails || steps.length > 0) && (
            <button
              type="button"
              data-testid="live-details-toggle"
              onClick={onToggleDetails}
              title={detailsOpen ? tr('إخفاء التفاصيل التقنية', 'Hide technical details') : tr('عرض التفاصيل والأدوات الحية', 'Show details & live tools')}
              aria-label={detailsOpen ? tr('إخفاء التفاصيل التقنية', 'Hide technical details') : tr('عرض التفاصيل والأدوات الحية', 'Show details & live tools')}
              className="inline-flex items-center rounded p-0.5 text-muted transition hover:bg-surface2 hover:text-fg"
            >
              {detailsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
          )}
        </span>
      </div>
    </div>
  )
}
