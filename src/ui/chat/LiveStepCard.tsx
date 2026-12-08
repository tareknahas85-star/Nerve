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
      <span className="h-[4px] w-[4px] animate-pulse rounded-full bg-fg" style={{ animationDelay: '0ms' }} />
      <span className="h-[4px] w-[4px] animate-pulse rounded-full bg-muted" style={{ animationDelay: '150ms' }} />
      <span className="h-[4px] w-[4px] animate-pulse rounded-full bg-muted" style={{ animationDelay: '300ms' }} />
      <span className="h-[4px] w-[4px] animate-pulse rounded-full bg-fg" style={{ animationDelay: '450ms' }} />
    </span>
  )
}

function StepIcon({ status }: { status: PlanStepInfo['status'] }): ReactElement {
  if (status === 'done') {
    return (
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-muted/50 text-muted">
        <Check size={10} strokeWidth={2.5} />
      </span>
    )
  }
  if (status === 'in_progress') return <ActiveDots />
  if (status === 'failed') {
    return (
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-danger/60 text-danger">
        <X size={10} strokeWidth={2.5} />
      </span>
    )
  }
  return <span className="mx-[1px] h-3.5 w-3.5 shrink-0 rounded-full border border-muted/35" />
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
  return (
    <div className="w-full max-w-2xl">
      {steps.length > 0 && (
        <div
          data-testid="live-step-card"
          className="rounded-2xl border border-outline bg-surface px-4 py-3.5 shadow-card"
        >
          <div className="space-y-2">
            {steps.map((step, i) => (
              <div key={i} className="flex items-center gap-3 text-[13px] leading-snug">
                <StepIcon status={step.status} />
                <span
                  dir="auto"
                  className={
                    step.status === 'in_progress'
                      ? 'font-semibold text-fg'
                      : step.status === 'failed'
                        ? 'text-danger'
                        : step.status === 'done'
                          ? 'text-fg/80'
                          : 'text-muted'
                  }
                >
                  {step.title}
                </span>
              </div>
            ))}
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
