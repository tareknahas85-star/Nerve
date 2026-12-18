import type { ReactElement } from 'react'
import { useLang } from '../language-context'

export type TimelineTurn = {
  msgIndex: number
  stageNum: number
  preview: string
  at?: number
  hasReply: boolean
}

type Props = {
  turns: TimelineTurn[]
  activeTurnIndex: number | null
  onJump: (msgIndex: number) => void
}

function formatDotTime(at: number | undefined, locale: string): string {
  if (!at || !Number.isFinite(at)) return ''
  try {
    return new Date(at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

export function ChatTimelineDots({ turns, activeTurnIndex, onJump }: Props): ReactElement | null {
  const { isEn, dir, tr } = useLang()
  if (turns.length < 2) return null

  const locale = isEn ? 'en-US' : 'ar'

  return (
    <nav
      aria-label={tr('مراحل المحادثة', 'Conversation stages')}
      className="pointer-events-auto absolute left-2 top-1/2 z-20 hidden max-h-[65%] -translate-y-1/2 sm:flex flex-col items-center gap-1 rounded-full border border-outline/60 bg-surface/80 px-1 py-2 shadow-sm backdrop-blur-sm"
    >
      {turns.map((t) => {
        const active = activeTurnIndex === t.msgIndex
        const time = formatDotTime(t.at, locale)
        const label = t.preview || tr('طلب', 'Prompt')
        return (
          <button
            key={t.msgIndex}
            type="button"
            onClick={() => onJump(t.msgIndex)}
            aria-label={tr(`المرحلة ${t.stageNum}: ${label}`, `Stage ${t.stageNum}: ${label}`)}
            className="group/dot relative flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full focus:outline-none"
          >
            <span
              className={
                active
                  ? 'h-2 w-2 rounded-full bg-primary ring-2 ring-primary/30 transition-all'
                  : t.hasReply
                    ? 'h-1.5 w-1.5 rounded-full bg-muted/55 transition-all group-hover/dot:scale-125 group-hover/dot:bg-primary/80 group-focus-visible/dot:scale-125 group-focus-visible/dot:bg-primary'
                    : 'h-1.5 w-1.5 rounded-full bg-muted/30 transition-all group-hover/dot:scale-125 group-hover/dot:bg-primary/70'
              }
            />
            <span
              role="tooltip"
              dir={dir}
              className="pointer-events-none absolute left-full top-1/2 ml-2 hidden w-56 -translate-y-1/2 flex-col gap-0.5 rounded-xl border border-outline bg-surface px-2.5 py-1.5 text-start text-[11px] shadow-lg group-hover/dot:flex group-focus-visible/dot:flex"
            >
              <span className="flex items-center justify-between gap-2 text-[10px] font-medium text-primary">
                <span>{tr(`مرحلة ${t.stageNum}`, `Stage ${t.stageNum}`)}</span>
                {time && <span className="text-muted">{time}</span>}
              </span>
              <span className="truncate text-fg">{label}</span>
            </span>
          </button>
        )
      })}
    </nav>
  )
}
