import { useState } from 'react'
import { Globe, Moon, Sun } from 'lucide-react'
import { cardCls, ghostBtn, PageShell } from './components/ui'
import { PALETTES, useTheme } from './theme-context'
import { useLang } from './language-context'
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
  { id: 'general', label: 'عام', labelEn: 'General' },
  { id: 'memory', label: 'الذاكرة', labelEn: 'Memory' }
] as const
type TabId = (typeof TABS)[number]['id']

export function Settings(props: { onClose?: () => void; variant?: 'modal' | 'page' | 'inline' } = {}) {
  void props
  const { isEn, tr } = useLang()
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
    <PageShell title={tr('الإعدادات', 'Settings')} subtitle={tr('عام • الذاكرة', 'General • Memory')}>
      <div className="mb-4 flex gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => pickTab(t.id)}
            className={'rounded-full px-4 py-1.5 text-sm ' + (tab === t.id ? 'bg-primary text-white' : 'border border-outline hover:bg-surface2')}
          >
            {isEn ? t.labelEn : t.label}
          </button>
        ))}
      </div>
      {tab === 'general' && (
        <>
          <LanguagePanel />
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

function LanguagePanel() {
  const { lang, setLang, tr } = useLang()
  return (
    <div className={cardCls + ' mb-4 flex flex-wrap items-center justify-between gap-3'}>
      <div className="flex items-start gap-2.5">
        <Globe size={18} className="mt-0.5 shrink-0 text-primary" />
        <div>
          <div className="text-sm font-semibold">اللغة / Language</div>
          <div className="text-xs text-muted">
            {tr(
              'بدّل لغة الواجهة ولغة ردود الذكاء الاصطناعي الافتراضية.',
              'Switch the UI language and default AI reply language.'
            )}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1.5 rounded-full border border-outline bg-bg p-1 text-xs">
        <button
          type="button"
          onClick={() => setLang('ar')}
          className={'rounded-full px-3.5 py-1 transition ' + (lang === 'ar' ? 'bg-primary font-semibold text-white' : 'text-muted hover:text-fg')}
        >
          العربية (الشامية)
        </button>
        <button
          type="button"
          onClick={() => setLang('en')}
          className={'rounded-full px-3.5 py-1 transition ' + (lang === 'en' ? 'bg-primary font-semibold text-white' : 'text-muted hover:text-fg')}
        >
          English
        </button>
      </div>
    </div>
  )
}

function ThemePanel() {
  const { theme, setTheme, palette, setPalette } = useTheme()
  const { isEn, tr } = useLang()
  return (
    <div className={cardCls + ' mb-4 space-y-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">{tr('المظهر والهوية (Theme)', 'Appearance & Theme')}</div>
          <div className="text-xs text-muted">
            {tr(
              'اختر بين الوضع الفاتح والداكن أو بدّل بين ثيمات نيرف و«ثيم tana lab» بنقرة.',
              'Choose between light and dark mode or switch between Nerve and tana lab themes in one click.'
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 rounded-full border border-outline bg-bg p-1 text-xs">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={'flex items-center gap-1 rounded-full px-3 py-1 transition ' + (theme === 'light' ? 'bg-primary text-white' : 'text-muted hover:text-fg')}
          >
            <Sun size={13} /> {tr('فاتح', 'Light')}
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={'flex items-center gap-1 rounded-full px-3 py-1 transition ' + (theme === 'dark' ? 'bg-primary text-white' : 'text-muted hover:text-fg')}
          >
            <Moon size={13} /> {tr('داكن', 'Dark')}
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
              <span className="truncate">{isEn ? p.labelEn : p.label}</span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-outline/60 pt-2 text-xs">
        <span className="text-muted">{tr('اختصار سريع:', 'Quick shortcut:')}</span>
        <button
          type="button"
          className={ghostBtn + ' flex items-center gap-1.5 border border-outline text-xs'}
          onClick={() => {
            setPalette('tanalab')
            setTheme('light')
          }}
        >
          <img src={tanalabMarkLight} alt="" className="h-4 w-4 object-contain" />
          {tr('ثيم tana lab · فاتح', 'tana lab Theme · Light')}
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
          {tr('ثيم tana lab · داكن', 'tana lab Theme · Dark')}
        </button>
      </div>
    </div>
  )
}
