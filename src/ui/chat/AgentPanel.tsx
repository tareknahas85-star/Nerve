import { useEffect, useState, type ReactElement } from 'react'
import { engineName, type AgentCard } from './chat-helpers'
import { useLang } from '../language-context'

/** لوحة حيّة: مين النموذج الشغّال، شو دورو، آخر عملية، ومن أي وقت (لونها بيتحوّل إذا سكت كتير). */
export function AgentPanel({ agents }: { agents: AgentCard[] }): ReactElement | null {
  const { tr } = useLang()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  if (!agents.length) return null
  return (
    <div className="mt-2 w-full max-w-xl space-y-1.5">
      {agents.map((a) => {
        const idle = Math.max(0, Math.round((now - a.at) / 1000))
        const tone = idle < 60 ? 'bg-green-500' : idle < 180 ? 'bg-amber-500' : 'bg-red-500'
        return (
          <div key={a.key} className="flex items-start gap-2 rounded-xl border border-outline bg-surface px-3 py-1.5 text-[11px]">
            <span className={'mt-1 h-2 w-2 shrink-0 rounded-full ' + tone} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2">
                <b>{engineName(a.engine)}</b>
                <span className="text-muted">{a.role}</span>
                <span className="text-muted" dir="ltr">
                  {Math.round((now - a.started) / 60000)}m · {a.n} {tr('عملية', a.n === 1 ? 'op' : 'ops')}
                </span>
                <span className={idle >= 180 ? 'text-warning' : 'text-muted'}>{tr(`آخر نشاط قبل ${idle}s`, `Last active ${idle}s ago`)}</span>
              </div>
              <div className="truncate text-muted" dir="auto">
                {a.last}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
