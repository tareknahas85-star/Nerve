import { Brain, Eye, Wrench } from 'lucide-react'
import type { Caps } from './caps-utils'
import { useLang } from './language-context'

export function CapIcons({ caps }: { caps?: Caps }) {
  const { tr } = useLang()
  if (!caps) return null
  const sfx = caps.est ? tr(' (تقدير من الاسم)', ' (estimated from name)') : ''
  const items: [boolean | undefined, typeof Eye, string][] = [
    [caps.vision, Eye, tr('بيقبل صور', 'Supports vision / images')],
    [caps.tools, Wrench, tr('بيدعم الأدوات (tool calling)', 'Supports tools (tool calling)')],
    [caps.reasoning, Brain, tr('بيفكّر قبل ما يجاوب (reasoning)', 'Supports reasoning')]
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
