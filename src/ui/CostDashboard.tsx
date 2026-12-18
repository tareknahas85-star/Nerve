import { Chip } from './components/ui'
import { useLang } from './language-context'

export function CostDashboard({ messages }: { messages: { meta?: string }[] }) {
  const { tr } = useLang()
  const replies = messages.filter((m) => m.meta)
  const free = replies.filter((m) => m.meta?.includes('مجاني')).length
  const cheap = replies.filter((m) => m.meta?.includes('رخيص')).length
  return (
    <div className="flex flex-wrap justify-center gap-2">
      <Chip cls="bg-success/15 text-success">{tr(`وفرت ${free} طلبات مجانية`, `Saved ${free} free requests`)}</Chip>
      <Chip cls="bg-primary/15 text-primary">{tr(`${cheap} رخيصة`, `${cheap} cheap`)}</Chip>
      <Chip>{tr(`${replies.length} ردود`, `${replies.length} replies`)}</Chip>
    </div>
  )
}
