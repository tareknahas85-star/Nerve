import { Brain, Eye, Wrench } from 'lucide-react'
import type { Caps } from './caps-utils'

export function CapIcons({ caps }: { caps?: Caps }) {
  if (!caps) return null
  const sfx = caps.est ? ' (تقدير من الاسم)' : ''
  const items: [boolean | undefined, typeof Eye, string][] = [
    [caps.vision, Eye, 'بيقبل صور'],
    [caps.tools, Wrench, 'بيدعم الأدوات (tool calling)'],
    [caps.reasoning, Brain, 'بيفكّر قبل ما يجاوب (reasoning)']
  ]
  const on = items.filter((i) => i[0])
  if (!on.length) return null
  return (
    <span className="inline-flex items-center gap-1 text-muted">
      {on.map(([, Icon, label]) => (
        <span key={label} title={label + sfx} aria-label={label + sfx} className="inline-flex"><Icon size={13} /></span>
      ))}
    </span>
  )
}
