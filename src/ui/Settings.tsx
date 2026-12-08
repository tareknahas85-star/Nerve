import { useState } from 'react'
import { PageShell } from './components/ui'
import { MemoryPanel } from './MemoryPanel'
import { MasterMemoryPanel } from './MasterMemoryPanel'
import { LocationPanel } from './LocationPanel'
import { SecurityPanel } from './SecurityPanel'
import { LearningPanel } from './LearningPanel'
import { TransferPanel } from './TransferPanel'
import { UpdatePanel } from './UpdatePanel'
import { ProviderHealthPanel } from './ProviderHealthPanel'

const TABS = [
  { id: 'general', label: 'عام' },
  { id: 'memory', label: 'الذاكرة' }
] as const
type TabId = (typeof TABS)[number]['id']

export function Settings({ variant: _variant = 'page' }: { onClose?: () => void; variant?: 'modal' | 'page' | 'inline' } = {}) {
  const [tab, setTab] = useState<TabId>(() => {
    try {
      const v = localStorage.getItem('air.settings.tab')
      return TABS.some((t) => t.id === v) ? (v as TabId) : 'general'
    } catch {
      return 'general'
    }
  })
  const pickTab = (id: TabId): void => {
    setTab(id)
    try {
      localStorage.setItem('air.settings.tab', id)
    } catch {
      /* storage unavailable */
    }
  }

  return (
    <PageShell title="الإعدادات" subtitle="عام • الذاكرة">
      <div className="mb-4 flex gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => pickTab(t.id)}
            className={'rounded-full px-4 py-1.5 text-sm ' + (tab === t.id ? 'bg-primary text-white' : 'border border-outline hover:bg-surface2')}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'general' && (
        <>
          <LocationPanel />
          <SecurityPanel />
          <TransferPanel />
          <UpdatePanel />
          <ProviderHealthPanel />
        </>
      )}
      {tab === 'memory' && (
        <>
          <LearningPanel />
          <MasterMemoryPanel />
          <MemoryPanel />
        </>
      )}
    </PageShell>
  )
}
