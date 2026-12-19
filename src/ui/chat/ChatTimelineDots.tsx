import { useEffect, useRef, useState, type ReactElement } from 'react'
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
  const wrapRef = useRef<HTMLDivElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const [hovered, setHovered] = useState<{ turn: TimelineTurn; top: number } | null>(null)

  useEffect(() => {
    const nav = navRef.current
    if (!nav || activeTurnIndex === null) return
    const btn = nav.querySelector<HTMLElement>(`[data-dot-turn="${activeTurnIndex}"]`)
    if (!btn) return
    const pad = 12
    const top = btn.offsetTop
    const bottom = top + btn.offsetHeight
    if (top < nav.scrollTop + pad) {
      nav.scrollTo({ top: Math.max(0, top - pad), behavior: 'smooth' })
    } else if (bottom > nav.scrollTop + nav.clientHeight - pad) {
      nav.scrollTo({ top: bottom - nav.clientHeight + pad, behavior: 'smooth' })
    }
  }, [activeTurnIndex])

  if (turns.length < 2) return null

  const locale = isEn ? 'en-US' : 'ar'
  const activeHover = hovered && turns.some((t) => t.msgIndex === hovered.turn.msgIndex) ? hovered : null

  const showTip = (turn: TimelineTurn, el: HTMLButtonElement): void => {
    const wrap = wrapRef.current
    if (!wrap) return
    const wRect = wrap.getBoundingClientRect()
    const bRect = el.getBoundingClientRect()
    const rawTop = bRect.top - wRect.top + bRect.height / 2
    const top = Math.max(16, Math.min(Math.max(16, wRect.height - 16), rawTop))
    setHovered({ turn, top })
  }

  return (
    <div
      ref={wrapRef}
      onMouseLeave={() => setHovered(null)}
      className={`pointer-events-none absolute top-1/2 z-20 hidden max-h-[65%] -translate-y-1/2 flex-col sm:flex ${isEn ? 'right-3' : 'left-3'}`}
    >
      <nav
        ref={navRef}
        aria-label={tr('مراحل المحادثة', 'Conversation stages')}
        onScroll={() => setHovered(null)}
        className="pointer-events-auto flex min-h-0 flex-col items-center gap-1 overflow-y-auto overscroll-contain rounded-full border border-outline/60 bg-surface/85 px-1.5 py-2 shadow-sm backdrop-blur-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {turns.map((t) => {
          const active = activeTurnIndex === t.msgIndex
          const label = t.preview || tr('طلب', 'Prompt')
          return (
            <button
              key={t.msgIndex}
              data-dot-turn={t.msgIndex}
              type="button"
              onClick={() => onJump(t.msgIndex)}
              onMouseEnter={(e) => showTip(t, e.currentTarget)}
              onFocus={(e) => showTip(t, e.currentTarget)}
              onBlur={() => setHovered((prev) => (prev?.turn.msgIndex === t.msgIndex ? null : prev))}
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
            </button>
          )
        })}
      </nav>
      {activeHover && (
        <span
          role="tooltip"
          dir={dir}
          style={{ top: activeHover.top }}
          className={`pointer-events-none absolute z-30 flex w-56 -translate-y-1/2 flex-col gap-0.5 rounded-xl border border-outline bg-surface px-2.5 py-1.5 text-start text-[11px] shadow-lg ${isEn ? 'right-full mr-2' : 'left-full ml-2'}`}
        >
          <span className="flex items-center justify-between gap-2 text-[10px] font-medium text-primary">
            <span>{tr(`مرحلة ${activeHover.turn.stageNum}`, `Stage ${activeHover.turn.stageNum}`)}</span>
            {formatDotTime(activeHover.turn.at, locale) && (
              <span className="text-muted">{formatDotTime(activeHover.turn.at, locale)}</span>
            )}
          </span>
          <span className="truncate text-fg">{activeHover.turn.preview || tr('طلب', 'Prompt')}</span>
        </span>
      )}
    </div>
  )
}
