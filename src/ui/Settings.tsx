import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { cardCls, ghostBtn, PageShell } from './components/ui'
import { PALETTES, useTheme } from './ThemeContext'
import syriaEagle from '../renderer/src/assets/syria-eagle.svg'
import tanalabMarkDark from '../renderer/src/assets/tanalab-mark-dark.svg'
import tanalabMarkLight from '../renderer/src/assets/tanalab-mark-light.svg'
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
          <ThemePanel />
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

function ThemePanel() {
  const { theme, setTheme, palette, setPalette } = useTheme()
  return (
    <div className={cardCls + ' mb-4 space-y-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">المظهر والهوية (Theme)</div>
          <div className="text-xs text-muted">اختر بين الوضع الفاتح والداكن أو بدّل بين ثيمات نيرف و«ثيم tana lap» بنقرة.</div>
        </div>
        <div className="flex items-center gap-1.5 rounded-full border border-outline bg-bg p-1 text-xs">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={'flex items-center gap-1 rounded-full px-3 py-1 transition ' + (theme === 'light' ? 'bg-primary text-white' : 'text-muted hover:text-fg')}
          >
            <Sun size={13} /> فاتح
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={'flex items-center gap-1 rounded-full px-3 py-1 transition ' + (theme === 'dark' ? 'bg-primary text-white' : 'text-muted hover:text-fg')}
          >
            <Moon size={13} /> داكن
          </button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {PALETTES.map((p) => {
          const active = palette === p.id
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPalette(p.id)}
              className={
                'flex items-center gap-2.5 rounded-xl border px-3 py-2 text-start text-xs transition ' +
                (active ? 'border-primary bg-primary/10 font-semibold text-primary' : 'border-outline bg-surface2/50 hover:bg-surface2')
              }
            >
              {p.id === 'tanalab' ? (
                <img src={theme === 'dark' ? tanalabMarkDark : tanalabMarkLight} alt="" className="h-5 w-5 shrink-0 object-contain" />
              ) : p.id === 'syrian' ? (
                <img src={syriaEagle} alt="" className="h-5 w-5 shrink-0 object-contain" />
              ) : (
                <span className="h-4 w-4 shrink-0 rounded-full border border-outline" style={{ background: p.color }} />
              )}
              <span className="truncate">{p.label}</span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-outline/60 pt-2 text-xs">
        <span className="text-muted">اختصار سريع:</span>
        <button
          type="button"
          className={ghostBtn + ' flex items-center gap-1.5 border border-outline text-xs'}
          onClick={() => {
            setPalette('tanalab')
            setTheme('light')
          }}
        >
          <img src={tanalabMarkLight} alt="" className="h-4 w-4 object-contain" />
          ثيم tana lap · فاتح
        </button>
        <button
          type="button"
          className={ghostBtn + ' flex items-center gap-1.5 border border-outline text-xs'}
          onClick={() => {
            setPalette('tanalab')
            setTheme('dark')
          }}
        >
          <img src={tanalabMarkDark} alt="" className="h-4 w-4 object-contain" />
          ثيم tana lap · داكن
        </button>
      </div>
    </div>
  )
}
