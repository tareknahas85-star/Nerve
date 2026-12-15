import type { ReactElement } from 'react'
import { Check, ChevronDown, ChevronRight, X } from 'lucide-react'
import type { PlanStepInfo } from '../../preload/index.d'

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
      <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-secondary bg-secondary/20 text-secondary shadow-glowSecondary">
        <Check size={14} strokeWidth={2.75} />
      </span>
    )
  }
  if (status === 'in_progress') {
    return (
      <span className="relative z-10 flex h-8 w-8 shrink-0 animate-pulse items-center justify-center rounded-full border-2 border-primary bg-primary/20 text-primary shadow-glow">
        <ActiveDots />
      </span>
    )
  }
  if (status === 'failed') {
    return (
      <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-danger bg-danger/20 text-danger">
        <X size={14} strokeWidth={2.75} />
      </span>
    )
  }
  return <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-outline bg-surface2 text-muted" />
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
            {steps.length > 1 && singleRow && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-6 top-4 hidden h-1 rounded-full sm:block"
                style={{
                  background: 'linear-gradient(to left, rgb(var(--secondary) / 0.55), rgb(var(--highlight) / 0.55), rgb(var(--primary) / 0.55))'
                }}
              />
            )}
            <div className={singleRow ? 'grid grid-cols-2 gap-3 sm:flex sm:items-start sm:justify-between' : 'grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 md:grid-cols-4'}>
              {steps.map((step, i) => (
                <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
                  <StepNode status={step.status} />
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
              ))}
            </div>
          </div>
        </div>
      )}

      <div className={`${steps.length > 0 ? 'mt-2' : 'py-1'} flex items-center gap-2 px-1 text-xs text-muted`}>
        <span data-testid="live-activity-label" dir="auto" className="min-w-0 truncate">
          {activity || 'عم يحلّل ويجهّز…'}
        </span>
        <span dir="ltr" className="inline-flex shrink-0 items-center gap-1 tabular-nums text-muted/85">
          <span>{fmtElapsed(elapsedSec)}</span>
          {(hasDetails || steps.length > 0) && (
            <button
              type="button"
              data-testid="live-details-toggle"
              onClick={onToggleDetails}
              title={detailsOpen ? 'إخفاء التفاصيل التقنية' : 'عرض التفاصيل والأدوات الحية'}
              aria-label={detailsOpen ? 'إخفاء التفاصيل التقنية' : 'عرض التفاصيل والأدوات الحية'}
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
