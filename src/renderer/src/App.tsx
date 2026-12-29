import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { askConfirm } from '../../ui/components/confirm-bus'
import {
  Command, Download, FolderKanban, FolderOpen, FolderPlus, Globe, MessageSquare, Moon, Palette as PaletteIcon,
  PanelLeftClose, PanelLeftOpen, Pencil, Pin, PinOff, Plug, Plus, Search, Settings as SettingsIcon, Sparkles, Sun, Trash2, X, Bell, BellOff
} from 'lucide-react'
import appIcon from './assets/icon.png'
import nerveBanner from './assets/nerve-banner.png'
import syriaEagle from './assets/syria-eagle.svg'
import tanalabMarkDark from './assets/tanalab-mark-dark.svg'
import tanalabMarkLight from './assets/tanalab-mark-light.svg'
import { ChatWindow } from '../../ui/ChatWindow'
import { SideBrowserPanel } from '../../ui/SideBrowserPanel'
import { Onboarding } from '../../ui/Onboarding'
import { DONE_KEY, readName } from '../../ui/onboarding-storage'
import { InterestsModal } from '../../ui/InterestsModal'
import { CommandPalette } from '../../ui/CommandPalette'
import { WhatsNew } from '../../ui/WhatsNew'
import { UpdatePrompt } from '../../ui/UpdatePrompt'
import { ThemeProvider } from '../../ui/ThemeContext'
import { PALETTES, useTheme } from '../../ui/theme-context'
import { getCurrentLang, useLang } from '../../ui/language-context'
import { Hub } from '../../ui/components/ui'
import type { ChatMode, ConversationSummary, ProjectInfo, StoredMessage } from '../../preload/index.d'

const CreativeStudioPage = lazy(() => import('../../ui/CreativeStudioPage').then((m) => ({ default: m.CreativeStudioPage })))
const ModelsPage = lazy(() => import('../../ui/ModelsPage').then((m) => ({ default: m.ModelsPage })))
const ProjectsPage = lazy(() => import('../../ui/ProjectsPage').then((m) => ({ default: m.ProjectsPage })))
const StandupRoomPage = lazy(() => import('../../ui/StandupRoomPage').then((m) => ({ default: m.StandupRoomPage })))
const SchedulePage = lazy(() => import('../../ui/SchedulePage').then((m) => ({ default: m.SchedulePage })))
const TasksReportPage = lazy(() => import('../../ui/TasksReportPage').then((m) => ({ default: m.TasksReportPage })))
const Settings = lazy(() => import('../../ui/Settings').then((m) => ({ default: m.Settings })))
const ToolsPage = lazy(() => import('../../ui/ToolsPage').then((m) => ({ default: m.ToolsPage })))
const PluginsPage = lazy(() => import('../../ui/PluginsPage').then((m) => ({ default: m.PluginsPage })))
const TodoPage = lazy(() => import('../../ui/TodoPage').then((m) => ({ default: m.TodoPage })))
const NotebookPage = lazy(() => import('../../ui/NotebookPage').then((m) => ({ default: m.NotebookPage })))
const TranslatePage = lazy(() => import('../../ui/TranslatePage').then((m) => ({ default: m.TranslatePage })))
function PageFallback(): ReactElement {
  const { tr } = useLang()
  return <div className="flex h-full items-center justify-center p-8 text-sm text-muted">{tr('جاري التحميل…', 'Loading…')}</div>
}

const OWNER = { name: 'Tarek Nahas', email: 'tareknahas@live.com', github: 'https://github.com/tareknahas85-star/Nerve' }

function AboutBadge({ onSetup, collapsed }: { onSetup: () => void; collapsed?: boolean }): ReactElement {
  const { tr } = useLang()
  const [open, setOpen] = useState(false)
  const [info, setInfo] = useState<{ version: string; electron: string; chrome: string; node: string; platform: string } | null>(null)
  const [copied, setCopied] = useState('')
  useEffect(() => {
    if (open && !info) window.api.app.about().then(setInfo).catch(() => undefined)
  }, [open, info])
  const copy = (text: string, key: string): void => {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(key)
        setTimeout(() => setCopied(''), 1500)
      })
      .catch(() => undefined)
  }
  const sys = info ? `Nerve v${info.version} | Electron ${info.electron} | Chromium ${info.chrome} | Node ${info.node} | ${info.platform}` : ''
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title={tr('عن Nerve', 'About Nerve')}
        className={`flex items-center gap-2.5 rounded-2xl text-start transition hover:bg-surface2 ${collapsed ? 'h-10 w-10 justify-center p-1' : 'min-w-0 flex-1 px-2 py-1.5'}`}
      >
        <img src={appIcon} alt="Nerve" className="h-9 w-9 shrink-0 rounded-[27%] shadow-card" />
        {!collapsed && (
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-base font-bold tracking-tight">Nerve</span>
              <span className="rounded-full bg-secondary/15 px-2 py-0.5 text-[10px] font-semibold text-secondary">v1.6</span>
            </div>
            <div className="truncate text-[11px] text-muted">{tr('جهازك العصبي الرقمي', 'Your Digital Nervous System')}</div>
          </div>
        )}
      </button>
      {open && (
        <div data-side-overlay className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setOpen(false)}>
          <div className="w-[410px] max-w-[92vw] rounded-card border border-outline bg-surface p-5 shadow-card" onClick={(e) => e.stopPropagation()}>
            <img src={nerveBanner} alt="Nerve" className="mb-4 w-full rounded-2xl border border-outline object-cover shadow-card" />
            <div className="mb-3 flex items-start gap-3">
              <img src={appIcon} alt="Nerve" className="h-12 w-12 rounded-[27%] shadow-card" />
              <div className="flex-1">
                <div className="text-lg font-bold">Nerve</div>
                <div className="text-xs text-muted" dir="ltr">
                  {info ? 'v' + info.version : '…'}
                </div>
              </div>
              <button onClick={() => setOpen(false)} aria-label={tr('سكّر', 'Close')} className="rounded-full p-1 text-muted hover:bg-surface2">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted">{tr('المطوّر', 'Developer')}</span>
                <span dir="ltr">{OWNER.name}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted">{tr('البريد', 'Email')}</span>
                <span className="flex items-center gap-2" dir="ltr">
                  <a href={'mailto:' + OWNER.email} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                    {OWNER.email}
                  </a>
                  <button onClick={() => copy(OWNER.email, 'mail')} className="text-[11px] text-muted hover:text-fg">
                    {copied === 'mail' ? tr('اننسخ', 'Copied') : tr('نسخ', 'Copy')}
                  </button>
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted">GitHub</span>
                <a href={OWNER.github} target="_blank" rel="noreferrer" className="text-primary hover:underline" dir="ltr">
                  github.com/tareknahas85-star/Nerve
                </a>
              </div>
              {info && (
                <div className="rounded-xl bg-surface2 p-2 text-[11px] text-muted" dir="ltr">
                  Electron {info.electron} · Chromium {info.chrome} · Node {info.node} · {info.platform}
                </div>
              )}
            </div>
            <button
              onClick={() => {
                setOpen(false)
                onSetup()
              }}
              className="mt-4 w-full rounded-full border border-outline px-4 py-2 text-sm hover:bg-surface2"
            >
              {tr('معالج الإعداد (شغّله من جديد)', 'Setup Wizard (Run Again)')}
            </button>
            <button
              disabled={!info}
              onClick={() => copy(sys, 'sys')}
              className="mt-4 w-full rounded-full border border-outline px-4 py-2 text-sm hover:bg-surface2 disabled:opacity-50"
            >
              {copied === 'sys' ? tr('اننسخ', 'Copied') : tr('نسخ معلومات النظام (للدعم)', 'Copy System Info (for Support)')}
            </button>
          </div>
        </div>
      )}
    </>
  )
}

type Nav = 'chat' | 'studio' | 'spaces' | 'plugins' | 'settings'

const NAV_ITEMS: { id: Nav; label: string; labelEn: string; icon: typeof MessageSquare }[] = [
  { id: 'chat', label: 'المحادثة', labelEn: 'Chat', icon: MessageSquare },
  { id: 'studio', label: 'استوديو الإبداع', labelEn: 'Creative Studio', icon: Sparkles },
  { id: 'spaces', label: 'مساحات العمل', labelEn: 'Workspaces', icon: FolderKanban },
  { id: 'plugins', label: 'الإضافات (Plugins)', labelEn: 'Plugins', icon: Plug },
  { id: 'settings', label: 'الحسابات والإعدادات', labelEn: 'Accounts & Settings', icon: SettingsIcon }
]

type Tab = {
  id: string
  convId: string | null
  initial: StoredMessage[]
  projectId: string | null
  mode: ChatMode
  title: string
}

const TABS_KEY = 'air.tabs.v1'
const newId = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
const readSaved = (): { tabs: Omit<Tab, 'initial'>[]; active: string | null } | null => {
  try {
    const raw = localStorage.getItem(TABS_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function Shell(): ReactElement {
  const { theme, toggleTheme, palette, togglePalette } = useTheme()
  const { isEn, tr } = useLang()
  const [activeNav, setActiveNav] = useState<Nav>('chat')
  const [spacesMounted, setSpacesMounted] = useState(false)
  const openNav = useCallback((next: Nav): void => {
    if (next === 'spaces') setSpacesMounted(true)
    setActiveNav(next)
  }, [])
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('air.sidebar.collapsed') === '1'
    } catch {
      return false
    }
  })
  const toggleSidebar = useCallback((): void => {
    setCollapsed((c) => {
      const next = !c
      try {
        localStorage.setItem('air.sidebar.collapsed', next ? '1' : '0')
      } catch {
        /* ignore */
      }
      return next
    })
  }, [])
  const currentPalette = PALETTES.find((p) => p.id === palette) ?? PALETTES[0]
  // F28: side browser panel. Its width is kept in sync with the main process (which owns the native view).
  const [sidePanel, setSidePanel] = useState<{ open: boolean; width: number }>({ open: false, width: 420 })
  const toggleSidePanel = async (): Promise<void> => {
    if (sidePanel.open) {
      closeSidePanel()
      return
    }
    const s = await window.api.side.state()
    setSidePanel({ open: true, width: s.width })
  }
  const closeSidePanel = (): void => {
    void window.api.side.close()
    setSidePanel((p) => ({ ...p, open: false }))
  }
  // The side browser can also be opened (or closed) by the model: follow the main process so the chat makes room and the toolbar shows up.
  useEffect(
    () =>
      window.api.side.onChanged((s) => {
        setSidePanel((p) => (p.open === s.open && p.width === s.width ? p : { open: s.open, width: s.width }))
      }),
    []
  )
  // The media panel asks to open a generation site inside the side browser.
  const activeRef = useRef<{ tab: string | null; nav: Nav }>({ tab: null, nav: 'chat' })
  const tabsRef = useRef<Tab[]>([])
  useEffect(() => {
    const h = (e: Event): void => {
      const url = (e as CustomEvent<string>).detail
      if (typeof url !== 'string') return
      void (async () => {
        const s = await window.api.side.state()
        setSidePanel({ open: true, width: s.width })
        await window.api.side.open(url)
      })()
    }
    window.addEventListener('trl:open-side', h)
    return () => window.removeEventListener('trl:open-side', h)
  }, [])
  useEffect(() => {
    const h = (e: Event): void => {
      const prompt = (e as CustomEvent<{ prompt?: string }>).detail?.prompt
      setActiveNav('chat')
      if (typeof prompt === 'string' && prompt) {
        requestAnimationFrame(() => {
          window.dispatchEvent(new CustomEvent('nerve:chat-prefill', { detail: { tabId: activeRef.current.tab, text: prompt } }))
        })
      }
    }
    window.addEventListener('nerve:open-chat', h)
    return () => window.removeEventListener('nerve:open-chat', h)
  }, [])
  const [convs, setConvs] = useState<ConversationSummary[]>([])
  const [projects, setProjects] = useState<ProjectInfo[]>([])
  const [tabs, setTabs] = useState<Tab[]>([])
  const [activeTabId, setActiveTabId] = useState<string | null>(null)
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  const [ready, setReady] = useState(false)
  const [wizard, setWizard] = useState(false)
  const [askInterests, setAskInterests] = useState(false)
  useEffect(() => {
    void window.api.prefs.get().then((p) => setAskInterests(!p.onboardingDone))
  }, [])
  const [uname, setUname] = useState(readName)
  const [done, setDone] = useState<Record<string, boolean>>({})
  const [sound, setSound] = useState<boolean>(() => {
    try {
      return localStorage.getItem('air.sound') !== '0'
    } catch {
      return true
    }
  })
  const [ctx, setCtx] = useState<{ x: number; y: number; id: string; sub: boolean } | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null)
  const [flash, setFlash] = useState('')
  const prevBusy = useRef<Record<string, boolean>>({})
  useEffect(() => {
    window.api
      .status()
      .then((s) => {
        let done = false
        try {
          done = localStorage.getItem(DONE_KEY) === '1'
        } catch {
          /* ignore */
        }
        if (!s.key && !done) setWizard(true)
      })
      .catch(() => undefined)
  }, [])
  const defaultMode = useRef<ChatMode>({ kind: 'free' })
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<Record<string, string> | null>(null)

  useEffect(() => {
    const q = query.trim()
    if (!q) return
    const t = setTimeout(() => {
      window.api.conversations.search(q).then((r) => setHits(Object.fromEntries(r.map((x) => [x.id, x.snippet]))))
    }, 250)
    return () => clearTimeout(t)
  }, [query])
  const hitsNow = query.trim() ? hits : null
  const shownConvs = hitsNow ? convs.filter((c) => c.id in hitsNow) : convs

  const loadConvs = useCallback(() => window.api.conversations.list().then(setConvs), [])
  useEffect(() => window.api.conversations.onChanged(() => void loadConvs()), [loadConvs])
  const loadProjects = useCallback(async () => {
    const d = await window.api.projects.list()
    setProjects(d.projects)
  }, [])

  // Restore the tabs that were open last time (messages come from the saved conversations).
  useEffect(() => {
    let alive = true
    void (async () => {
      loadConvs()
      loadProjects()
      try {
        // New tabs start on free-only unless the user turned the global guard off.
        // 5.21.15: أي تبويب جديد بيفتح دايماً بوضع «محادثة عادية» (مش بناء مشروع).
        defaultMode.current = { kind: 'free' }
      } catch {
        /* keep free */
      }
      const saved = readSaved()
      const restored: Tab[] = []
      for (const t of saved?.tabs ?? []) {
        let initial: StoredMessage[] = []
        if (t.convId) {
          const c = await window.api.conversations.get(t.convId)
          if (!c) continue
          initial = c.messages
        }
        restored.push({ ...t, mode: t.mode ?? { kind: 'free' }, initial })
      }
      if (!alive) return
      if (!restored.length) restored.push({ id: newId(), convId: null, initial: [], projectId: null, mode: defaultMode.current, title: getCurrentLang() === 'en' ? 'New Chat' : 'محادثة جديدة' })
      setTabs(restored)
      setActiveTabId(restored.find((t) => t.id === saved?.active)?.id ?? restored[0].id)
      setReady(true)
    })()
    return () => {
      alive = false
    }
  }, [loadConvs, loadProjects])

  useEffect(() => {
    if (!ready) return
    try {
      localStorage.setItem(
        TABS_KEY,
        JSON.stringify({ tabs: tabs.map((t) => ({ id: t.id, convId: t.convId, projectId: t.projectId, mode: t.mode, title: t.title })), active: activeTabId })
      )
    } catch {
      /* storage unavailable */
    }
  }, [tabs, activeTabId, ready])

  const focusTab = (id: string): void => {
    setActiveTabId(id)
    setActiveNav('chat')
    setDone((d) => (d[id] ? { ...d, [id]: false } : d))
  }
  const newTab = (projectId: string | null = null, title = tr('محادثة جديدة', 'New Chat')): void => {
    const t: Tab = { id: newId(), convId: null, initial: [], projectId, mode: defaultMode.current, title }
    setTabs((ts) => [...ts, t])
    focusTab(t.id)
  }
  const openConv = async (id: string): Promise<void> => {
    const existing = tabs.find((t) => t.convId === id)
    if (existing) return focusTab(existing.id)
    const c = await window.api.conversations.get(id)
    if (!c) return
    const t: Tab = { id: newId(), convId: id, initial: c.messages, projectId: c.projectId, mode: defaultMode.current, title: c.title }
    setTabs((ts) => [...ts, t])
    focusTab(t.id)
  }
  const openForkedConv = (
    conv: { id: string; title: string; projectId: string | null; messages: StoredMessage[] },
    afterTabId: string,
    sourceMode: ChatMode
  ): void => {
    const nt: Tab = { id: newId(), convId: conv.id, initial: conv.messages, projectId: conv.projectId, mode: sourceMode, title: conv.title }
    setTabs((ts) => {
      const idx = ts.findIndex((x) => x.id === afterTabId)
      if (idx < 0) return [...ts, nt]
      return [...ts.slice(0, idx + 1), nt, ...ts.slice(idx + 1)]
    })
    focusTab(nt.id)
    loadConvs()
  }
  const openProject = (p: ProjectInfo): void => {
    const existing = tabs.find((t) => t.projectId === p.id)
    if (existing) return focusTab(existing.id)
    newTab(p.id, p.name)
  }
  const closeTab = (id: string): void => {
    if (busy[id]) {
      void askConfirm(tr('هالتبويب عم يشتغل على طلب. تسكيره بيوقف الطلب. تكمل؟', 'This tab is working on a request. Closing it will stop the request. Continue?')).then((ok) => {
        if (!ok) return
        void window.api.cancelChat(id)
        doCloseTab(id)
      })
      return
    }
    doCloseTab(id)
  }
  const doCloseTab = (id: string): void => {
    const idx = tabs.findIndex((t) => t.id === id)
    // F17: a closed tab's unsent draft goes with it.
    try {
      localStorage.removeItem('air.draft.v1.' + id)
    } catch {
      // storage unavailable: nothing to clean up
    }
    let next = tabs.filter((t) => t.id !== id)
    if (!next.length) next = [{ id: newId(), convId: null, initial: [], projectId: null, mode: { kind: 'free' }, title: tr('محادثة جديدة', 'New Chat') }]
    setTabs(next)
    if (activeTabId === id) setActiveTabId(next[Math.min(idx, next.length - 1)].id)
  }
  const patchTab = (id: string, patch: Partial<Tab>): void => setTabs((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)))

  // ---- completion alert: dot on the tab + sound + system notification + taskbar flash (only when you are not looking at that chat)
  const beep = (): void => {
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ac = new AC()
      ;[660, 880].forEach((f, i) => {
        const o = ac.createOscillator()
        const g = ac.createGain()
        o.frequency.value = f
        o.connect(g)
        g.connect(ac.destination)
        const t = ac.currentTime + i * 0.18
        g.gain.setValueAtTime(0.0001, t)
        g.gain.exponentialRampToValueAtTime(0.25, t + 0.02)
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16)
        o.start(t)
        o.stop(t + 0.18)
      })
      setTimeout(() => void ac.close().catch(() => undefined), 900)
    } catch {
      /* no audio available */
    }
  }
  const onBusyTab = (id: string, b: boolean): void => {
    setBusy((x) => (x[id] === b ? x : { ...x, [id]: b }))
    const was = prevBusy.current[id] === true
    prevBusy.current[id] = b
    if (!(was && !b)) return
    const here = activeRef.current.tab === id && activeRef.current.nav === 'chat' && document.hasFocus()
    if (here) return
    setDone((d) => ({ ...d, [id]: true }))
    if (sound) beep()
    try {
      const title = tabsRef.current.find((x) => x.id === id)?.title ?? tr('محادثة', 'Chat')
      const n = new Notification('Nerve', { body: title + tr(' — خلصت المهمة', ' — Task finished'), silent: true })
      n.onclick = () => {
        void window.api.app.show()
        focusTab(id)
      }
    } catch {
      /* notifications unavailable */
    }
    void window.api.app.flash()
  }

  const flashMsg = (m: string): void => {
    setFlash(m)
    setTimeout(() => setFlash(''), 3500)
  }
  const moveToProject = async (convId: string, projectId: string | null): Promise<void> => {
    setCtx(null)
    const ok = await window.api.conversations.setProject(convId, projectId)
    if (!ok) return flashMsg(tr('ما قدرت أنقل المحادثة', 'Could not move conversation'))
    setTabs((ts) => ts.map((t) => (t.convId === convId ? { ...t, projectId } : t)))
    const p = projects.find((x) => x.id === projectId)
    flashMsg(projectId ? tr('انضافت لمشروع «', 'Added to project "') + (p?.name ?? '') + tr('»', '"') + (p?.confidential ? ' 🔒' : '') : tr('انشالت من المشروع', 'Removed from project'))
    void loadConvs()
  }
  const commitRename = async (): Promise<void> => {
    const r = renaming
    setRenaming(null)
    if (!r || !r.value.trim()) return
    const title = r.value.trim()
    await window.api.conversations.rename(r.id, title)
    setTabs((ts) => ts.map((t) => (t.convId === r.id && !t.projectId ? { ...t, title: title } : t)))
    void loadConvs()
  }

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null

  useEffect(() => {
    activeRef.current = { tab: activeTabId, nav: activeNav }
    tabsRef.current = tabs
  })
  // Ctrl+Tab / Ctrl+Shift+Tab: next / previous chat tab. Esc closes the context menu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Tab' && e.ctrlKey && !e.altKey) {
        e.preventDefault()
        const ts = tabsRef.current
        if (ts.length < 2) return
        const i = ts.findIndex((t) => t.id === activeRef.current.tab)
        const n = ts[(i + (e.shiftKey ? -1 : 1) + ts.length) % ts.length]
        setActiveTabId(n.id)
        setActiveNav('chat')
        setDone((d) => (d[n.id] ? { ...d, [n.id]: false } : d))
      } else if ((e.key === 'b' || e.key === 'B') && e.ctrlKey && !e.altKey && !e.shiftKey) {
        e.preventDefault()
        toggleSidebar()
      } else if (e.key === 'Escape') {
        setCtx(null)
        setRenaming(null)
      }
    }
    const onFocus = (): void => {
      const id = activeRef.current.tab
      if (id && activeRef.current.nav === 'chat') setDone((d) => (d[id] ? { ...d, [id]: false } : d))
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('focus', onFocus)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('focus', onFocus)
    }
  }, [toggleSidebar])

  return (
    <div className="flex h-screen w-full gap-2.5 overflow-hidden bg-transparent p-2.5 text-fg" style={sidePanel.open ? { paddingLeft: sidePanel.width + 10 } : undefined}>
      <aside className={`flex shrink-0 flex-col overflow-hidden rounded-card border border-outline/90 bg-surface/95 shadow-card backdrop-blur-sm transition-[width] duration-200 ${collapsed ? 'w-[64px] items-center px-1.5 py-2' : 'w-[276px] p-3.5'}`}>
        <div className={`shrink-0 flex w-full items-center ${collapsed ? 'mb-2 flex-col gap-1.5' : 'mb-3 justify-between gap-1'}`}>
          <AboutBadge collapsed={collapsed} onSetup={() => setWizard(true)} />
          <button
            onClick={toggleSidebar}
            title={collapsed ? tr('توسيع القائمة (Ctrl+B)', 'Expand sidebar (Ctrl+B)') : tr('طي القائمة (Ctrl+B)', 'Collapse sidebar (Ctrl+B)')}
            aria-label={collapsed ? tr('توسيع القائمة', 'Expand sidebar') : tr('طي القائمة', 'Collapse sidebar')}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface2 hover:text-fg"
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        <div className={`flex min-h-0 w-full flex-1 flex-col overflow-y-auto overflow-x-hidden ${collapsed ? 'items-center' : ''}`}>
        <nav className={`w-full shrink-0 ${collapsed ? 'flex flex-col items-center space-y-1' : 'space-y-1'}`}>
          {NAV_ITEMS.map(({ id, label, labelEn, icon: Icon }) => {
            const navLabel = isEn ? labelEn : label
            return (
              <button
                key={id}
                onClick={() => openNav(id)}
                title={navLabel}
                className={
                  collapsed
                    ? `flex h-9 w-9 items-center justify-center rounded-full transition ${activeNav === id ? 'border border-primary/40 bg-primary/15 text-primary shadow-sm' : 'text-muted hover:bg-surface2 hover:text-fg'}`
                    : `flex w-full items-center gap-3 rounded-full px-3.5 py-2 text-sm transition ${activeNav === id ? 'border border-primary/40 bg-primary/15 font-semibold text-primary shadow-sm' : 'text-fg/90 hover:bg-surface2'}`
                }
              >
                <Icon size={18} className="shrink-0" />
                {!collapsed && <span>{navLabel}</span>}
              </button>
            )
          })}
        </nav>

        {collapsed ? (
          <div className="mt-1.5 flex w-full shrink-0 flex-col items-center gap-1 border-t border-outline pt-1.5">
            <button onClick={() => newTab(null)} title={tr('محادثة جديدة', 'New chat')} aria-label={tr('محادثة جديدة', 'New chat')} className="flex h-9 w-9 items-center justify-center rounded-xl border border-outline hover:bg-surface2">
              <Plus size={16} />
            </button>
          </div>
        ) : (
        <div className="mt-3 flex min-h-[10rem] flex-1 flex-col border-t border-outline pt-3">
          <button onClick={() => newTab(null)} className="mb-2 flex items-center justify-between rounded-full border border-outline bg-surface2/70 px-4 py-2 text-sm transition hover:border-secondary/60 hover:bg-surface2">
            <span>{tr('محادثة جديدة', 'New chat')}</span>
            <Plus size={16} />
          </button>
          <div className="mb-2 flex items-center gap-2 rounded-full border border-outline bg-bg/50 px-3 py-1.5">
            <Search size={14} className="shrink-0 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr('بحث بالمحادثات…', 'Search chats…')}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
            />
          </div>
          <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
            {shownConvs.length === 0 && <p className="px-2 py-4 text-center text-xs text-muted">{hitsNow ? tr('ما في نتائج', 'No results') : tr('ما في محادثات بعد', 'No chats yet')}</p>}
            {shownConvs.map((c) => (
              <div
                key={c.id}
                onContextMenu={(e) => {
                  e.preventDefault()
                  setCtx({ x: e.clientX, y: e.clientY, id: c.id, sub: false })
                }}
                className={`group flex items-center gap-1 rounded-xl px-2 py-1.5 text-sm hover:bg-surface2 ${c.id === activeTab?.convId ? 'bg-surface2' : ''}`}
              >
                {renaming?.id === c.id ? (
                  <input
                    autoFocus
                    dir="auto"
                    value={renaming.value}
                    onChange={(e) => setRenaming({ id: c.id, value: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void commitRename()
                      if (e.key === 'Escape') setRenaming(null)
                    }}
                    onBlur={() => void commitRename()}
                    className="min-w-0 flex-1 rounded-lg border border-primary bg-bg px-2 py-1 text-sm outline-none"
                  />
                ) : (
                <button onClick={() => openConv(c.id)} className="min-w-0 flex-1 text-start">
                  <div className="truncate">{c.title}</div>
                  <div className="text-[11px] text-muted">
                    {hitsNow
                      ? hitsNow[c.id]
                      : `${new Date(c.updatedAt).toLocaleString(isEn ? 'en-US' : 'ar', { dateStyle: 'medium', timeStyle: 'short' })} · ${c.count} ${tr('رسالة', c.count === 1 ? 'message' : 'messages')}`}
                  </div>
                </button>
                )}
                <button
                  aria-label={c.pinned ? tr('شيل التثبيت', 'Unpin') : tr('تثبيت', 'Pin')}
                  className={`rounded-full p-1 hover:bg-outline ${c.pinned ? 'text-primary' : 'text-muted opacity-0 group-hover:opacity-100'}`}
                  onClick={async () => {
                    await window.api.conversations.pin(c.id)
                    loadConvs()
                  }}
                >
                  {c.pinned ? <Pin size={14} /> : <PinOff size={14} />}
                </button>
                <button
                  aria-label={tr('تصدير', 'Export')}
                  title={tr('تصدير كملف Markdown', 'Export as Markdown')}
                  className="rounded-full p-1 text-muted opacity-0 hover:bg-outline group-hover:opacity-100"
                  onClick={() => window.api.conversations.exportMd(c.id)}
                >
                  <Download size={14} />
                </button>
                <button
                  aria-label={tr('حذف', 'Delete')}
                  className="rounded-full p-1 text-muted opacity-0 hover:bg-outline hover:text-danger group-hover:opacity-100"
                  onClick={async () => {
                    if (!await askConfirm(tr('بدك تحذف هالمحادثة؟', 'Delete this chat?'))) return
                    await window.api.conversations.delete(c.id)
                    const t = tabs.find((x) => x.convId === c.id)
                    if (t) closeTab(t.id)
                    loadConvs()
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
        )}
        </div>

        {flash && !collapsed && <div className="mt-2 shrink-0 rounded-xl bg-primary/15 px-3 py-2 text-xs text-primary">{flash}</div>}
        <div className={`mt-2 shrink-0 flex items-center border-t border-outline/70 pt-1.5 ${collapsed ? 'flex-col gap-1' : 'w-full justify-around'}`} title={uname === 'أنت' && isEn ? 'You' : uname}>
          <button onClick={toggleTheme} title={theme === 'dark' ? tr('الوضع الفاتح', 'Light mode') : tr('الوضع الداكن', 'Dark mode')} aria-label={theme === 'dark' ? tr('الوضع الفاتح', 'Light mode') : tr('الوضع الداكن', 'Dark mode')} className={`flex items-center justify-center rounded-xl hover:bg-surface2 ${collapsed ? 'h-7 w-7' : 'h-8 w-8'}`}>
            {theme === 'dark' ? <Sun size={collapsed ? 15 : 17} /> : <Moon size={collapsed ? 15 : 17} />}
          </button>
          <button
            onClick={togglePalette}
            title={tr(`الثيم: ${currentPalette.label} (اضغط للتبديل)`, `Theme: ${currentPalette.labelEn} (click to switch)`)}
            aria-label={tr(`الثيم: ${currentPalette.label}`, `Theme: ${currentPalette.labelEn}`)}
            className={`flex items-center justify-center rounded-xl hover:bg-surface2 ${collapsed ? 'h-7 w-7' : 'h-8 w-8'} ` + (palette !== 'nerve' ? 'bg-surface2' : '')}
          >
            {palette === 'tanalab' ? (
              <img src={theme === 'dark' ? tanalabMarkDark : tanalabMarkLight} alt="" className={collapsed ? 'h-[18px] w-[18px] object-contain' : 'h-[20px] w-[20px] object-contain'} />
            ) : palette === 'syrian' ? (
              <img src={syriaEagle} alt="" className={collapsed ? 'h-[17px] w-[17px] object-contain' : 'h-[19px] w-[19px] object-contain'} />
            ) : (
              <span className="relative flex items-center justify-center">
                <PaletteIcon size={collapsed ? 15 : 17} style={{ color: currentPalette.color }} />
              </span>
            )}
          </button>
          <button onClick={() => void toggleSidePanel()} title={tr('المتصفح الجانبي وAI Dock', 'Side Browser & AI Dock')} aria-label={tr('المتصفح الجانبي', 'Side Browser')} aria-pressed={sidePanel.open} className={`flex items-center justify-center rounded-xl hover:bg-surface2 ${collapsed ? 'h-7 w-7' : 'h-8 w-8'} ` + (sidePanel.open ? 'bg-surface2 text-primary' : '')}>
            <Globe size={collapsed ? 15 : 17} />
          </button>
          <button
            onClick={() => {
              const v = !sound
              setSound(v)
              try {
                localStorage.setItem('air.sound', v ? '1' : '0')
              } catch {
                /* ignore */
              }
              if (v) beep()
            }}
            title={sound ? tr('صوت التنبيه: شغال', 'Notification sound: On') : tr('صوت التنبيه: مطفي', 'Notification sound: Off')}
            aria-label={sound ? tr('صوت التنبيه: شغال', 'Notification sound: On') : tr('صوت التنبيه: مطفي', 'Notification sound: Off')}
            className={`flex items-center justify-center rounded-xl hover:bg-surface2 ${collapsed ? 'h-7 w-7' : 'h-8 w-8'}`}
          >
            {sound ? <Bell size={collapsed ? 15 : 17} /> : <BellOff size={collapsed ? 15 : 17} />}
          </button>
          <button
            onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))}
            title={tr('لوحة الأوامر السريعة (Ctrl+K)', 'Command Palette (Ctrl+K)')}
            aria-label={tr('لوحة الأوامر السريعة', 'Command Palette')}
            className={`flex items-center justify-center rounded-xl hover:bg-surface2 ${collapsed ? 'h-7 w-7' : 'h-8 w-8'}`}
          >
            <Command size={collapsed ? 14 : 16} />
          </button>
        </div>
      </aside>

      {sidePanel.open && <SideBrowserPanel width={sidePanel.width} onWidthChange={(w) => setSidePanel((p) => ({ ...p, width: w }))} onClose={closeSidePanel} />}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-card border border-outline/90 bg-bg/85 shadow-card backdrop-blur-sm">

        {activeNav === 'chat' && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-outline/70 bg-surface/80 px-3 py-1.5" role="tablist">
          {tabs.map((t) => {
            const on = t.id === activeTabId && activeNav === 'chat'
            const tabTitle = !t.convId && !t.projectId && (t.title === 'محادثة جديدة' || t.title === 'New Chat') ? tr('محادثة جديدة', 'New Chat') : t.title
            return (
              <div
                key={t.id}
                role="tab"
                aria-selected={on}
                onMouseDown={(e) => { if (e.button === 1) e.preventDefault() }}
                onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); e.stopPropagation(); closeTab(t.id) } }}
                className={`group flex max-w-[200px] shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
                  on ? 'border-primary/40 bg-primary/15 font-medium text-primary shadow-sm' : 'border-transparent bg-transparent text-muted hover:bg-surface2 hover:text-fg'
                }`}
              >
                <button onClick={() => focusTab(t.id)} className="flex min-w-0 items-center gap-1.5">
                  {t.projectId ? <FolderOpen size={13} className="shrink-0 text-primary" /> : <MessageSquare size={13} className="shrink-0" />}
                  {t.projectId && (() => { const pn = projects.find((p) => p.id === t.projectId)?.name; return pn ? <span className="max-w-[90px] shrink-0 truncate rounded bg-primary/15 px-1 text-[10px] font-semibold text-primary" title={tr('المشروع: ', 'Project: ') + pn}>{pn}</span> : null })()}
                  <span className="truncate" title={tabTitle}>{tabTitle}</span>
                  {busy[t.id] && <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-primary" title={tr('عم يشتغل', 'Running')} />}
                  {done[t.id] && !busy[t.id] && <span className="h-2 w-2 shrink-0 rounded-full bg-success" title={tr('خلصت المهمة', 'Task finished')} />}
                </button>
                <button aria-label={tr('سكّر التبويب', 'Close tab')} onClick={() => closeTab(t.id)} className="rounded-full p-0.5 hover:bg-outline">
                  <X size={12} />
                </button>
              </div>
            )
          })}
          <button aria-label={tr('تبويب جديد', 'New tab')} title={tr('محادثة جديدة', 'New chat')} onClick={() => newTab(null)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface2 hover:text-fg">
            <Plus size={14} />
          </button>
        </div>
        )}

        {ready &&
          tabs.map((t) => (
            <ChatWindow
              key={t.id}
              tabId={t.id}
              active={activeNav === 'chat' && t.id === activeTabId}
              conversationId={t.convId}
              initialMessages={t.initial}
              project={projects.find((p) => p.id === t.projectId) ?? null}
              mode={t.mode}
              onModeChange={(m) => patchTab(t.id, { mode: m })}
              onBusy={(b) => onBusyTab(t.id, b)}
              onSaved={(id, title) => {
                patchTab(t.id, { convId: id, ...(t.projectId || !title ? {} : { title: title }) })
                loadConvs()
              }}
              onFork={(forked) => openForkedConv(forked, t.id, t.mode)}
            />
          ))}
        {activeNav === 'studio' && <Suspense fallback={<PageFallback />}><CreativeStudioPage /></Suspense>}
        {(activeNav === 'spaces' || spacesMounted) && (
          <div className={activeNav === 'spaces' ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'hidden'}>
            <Hub
              title={tr('مساحات العمل', 'Workspaces')}
              subtitle={tr('مشاريعك، اجتماع الفريق الصوتي، دفترك الذكي، الملاحظات، المهام المجدولة، والترجمة بمكان واحد', 'Your projects, voice team standup, smart notebook, notes, scheduled tasks, and live translation in one place')}
              storageKey="nerve.spaces.tab"
              keepAlive={['standup']}
              tabs={[
                {
                  id: 'projects',
                  label: tr('📁 المشاريع', '📁 Projects'),
                  node: <Suspense fallback={<PageFallback />}><ProjectsPage onChanged={loadProjects} onOpen={openProject} openIds={tabs.map((t) => t.projectId).filter(Boolean) as string[]} convs={convs} onOpenConv={(id) => void openConv(id)} onNewInProject={(pr) => newTab(pr.id, pr.name)} /></Suspense>
                },
                { id: 'standup', label: tr('🎙️ اجتماع الفريق', '🎙️ Team Standup'), node: <Suspense fallback={<PageFallback />}><StandupRoomPage onOpenConv={(id) => void openConv(id)} /></Suspense> },
                { id: 'notebook', label: tr('📘 الدفتر الذكي', '📘 Smart Notebook'), node: <Suspense fallback={<PageFallback />}><NotebookPage /></Suspense> },
                { id: 'todo', label: tr('✅ الملاحظات والمهام', '✅ Notes & Tasks'), node: <Suspense fallback={<PageFallback />}><TodoPage /></Suspense> },
                { id: 'schedule', label: tr('⏰ المهام المجدولة', '⏰ Scheduled Tasks'), node: <Suspense fallback={<PageFallback />}><SchedulePage onOpenConv={(id) => void openConv(id)} /></Suspense> },
                { id: 'translate', label: tr('🌐 الترجمة الفورية', '🌐 Live Translate'), node: <Suspense fallback={<PageFallback />}><TranslatePage /></Suspense> }
              ]}
            />
          </div>
        )}
        {activeNav === 'plugins' && (
          <Suspense fallback={<PageFallback />}>
            <PluginsPage
              onOpenModels={() => {
                try { localStorage.setItem('nerve.settings.tab', 'models') } catch { /* ignore */ }
                setActiveNav('settings')
              }}
            />
          </Suspense>
        )}
        {activeNav === 'settings' && (
          <Hub
            title={tr('الحسابات والإعدادات', 'Accounts & Settings')}
            subtitle={tr('ربط حسابات الاشتراك والمفاتيح، الذاكرة، وإعدادات النظام', 'Connect subscription accounts & keys, memory, and system settings')}
            storageKey="nerve.settings.tab"
            tabs={[
              { id: 'models', label: tr('🧠 الذكاء والحسابات', '🧠 AI & Accounts'), node: <Suspense fallback={<PageFallback />}><ModelsPage embedded /></Suspense> },
              { id: 'general', label: tr('⚙️ الإعدادات والذاكرة', '⚙️ Settings & Memory'), node: <Suspense fallback={<PageFallback />}><Settings variant="page" /></Suspense> },
              { id: 'tools', label: tr('🛠️ أدوات النظام', '🛠️ System Tools'), node: <Suspense fallback={<PageFallback />}><ToolsPage /></Suspense> },
              { id: 'report', label: tr('📋 سجل التنفيذ والاستهلاك', '📋 Execution & Usage Log'), node: <Suspense fallback={<PageFallback />}><TasksReportPage onOpenConv={(id) => void openConv(id)} /></Suspense> }
            ]}
          />
        )}
        <CommandPalette
          pages={[...NAV_ITEMS.map((n) => ({ id: n.id, label: isEn ? n.labelEn : n.label })), { id: 'standup', label: tr('🎙️ غرفة اجتماع الفريق', '🎙️ Team Standup Room') }]}
          convs={convs.map((c) => ({ id: c.id, title: c.title }))}
          onPage={(id) => {
            if (id === 'standup') {
              try {
                localStorage.setItem('nerve.spaces.tab', 'standup')
              } catch {
                /* ignore */
              }
              window.dispatchEvent(new CustomEvent('nerve:hub-tab', { detail: { key: 'nerve.spaces.tab', id: 'standup' } }))
              openNav('spaces')
              return
            }
            openNav(id as Nav)
          }}
          onOpenConv={(id) => void openConv(id)}
          onNewChat={() => { newTab(null); setActiveNav('chat') }}
        />
        <WhatsNew />
        <UpdatePrompt />
      </main>
      {ctx &&
        (() => {
          const c = convs.find((x) => x.id === ctx.id)
          if (!c) return null
          const item = 'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start hover:bg-surface2'
          return (
            <div data-side-overlay className="fixed inset-0 z-50" onClick={() => setCtx(null)} onContextMenu={(e) => { e.preventDefault(); setCtx(null) }}>
              <div
                className="absolute w-56 rounded-xl border border-outline bg-surface p-1 text-sm shadow-card"
                style={{ left: Math.max(4, Math.min(ctx.x, window.innerWidth - 232)), top: Math.max(4, Math.min(ctx.y, window.innerHeight - 300)), maxHeight: window.innerHeight - Math.max(4, Math.min(ctx.y, window.innerHeight - 300)) - 8, overflowY: 'auto' }}
                onClick={(e) => e.stopPropagation()}
              >
                <button className={item} onClick={() => setCtx({ ...ctx, sub: !ctx.sub })}>
                  <FolderPlus size={14} /> {tr('إضافة لمشروع', 'Add to project')} {ctx.sub ? '▴' : '▾'}
                </button>
                {ctx.sub && (
                  <div className="max-h-48 overflow-y-auto border-y border-outline py-1">
                    {projects.length === 0 && <div className="px-3 py-2 text-xs text-muted">{tr('ما في مشاريع. ضيف مشروع من صفحة المشاريع.', 'No projects yet. Add one from the Projects page.')}</div>}
                    {projects.map((p) => (
                      <button key={p.id} className={item} onClick={() => void moveToProject(c.id, p.id)}>
                        📁 <span className="truncate">{p.name}</span>
                        {p.confidential ? ' 🔒' : ''}
                        {c.projectId === p.id ? ' ✓' : ''}
                      </button>
                    ))}
                    {c.projectId && (
                      <button className={item} onClick={() => void moveToProject(c.id, null)}>
                        {tr('✖ بدون مشروع', '✖ No project')}
                      </button>
                    )}
                  </div>
                )}
                <button
                  className={item}
                  onClick={() => {
                    setCtx(null)
                    setRenaming({ id: c.id, value: c.title })
                  }}
                >
                  <Pencil size={14} /> {tr('إعادة تسمية', 'Rename')}
                </button>
                <button
                  className={item}
                  onClick={async () => {
                    setCtx(null)
                    await window.api.conversations.pin(c.id)
                    void loadConvs()
                  }}
                >
                  {c.pinned ? <PinOff size={14} /> : <Pin size={14} />} {c.pinned ? tr('شيل التثبيت', 'Unpin') : tr('تثبيت', 'Pin')}
                </button>
                <button
                  className={item}
                  onClick={() => {
                    setCtx(null)
                    void window.api.conversations.exportMd(c.id)
                  }}
                >
                  <Download size={14} /> {tr('تصدير Markdown', 'Export Markdown')}
                </button>
                <button
                  className={item + ' text-danger'}
                  onClick={async () => {
                    setCtx(null)
                    if (!await askConfirm(tr('بدك تحذف هالمحادثة؟', 'Delete this chat?'))) return
                    await window.api.conversations.delete(c.id)
                    const t = tabs.find((x) => x.convId === c.id)
                    if (t) closeTab(t.id)
                    void loadConvs()
                  }}
                >
                  <Trash2 size={14} /> {tr('حذف', 'Delete')}
                </button>
              </div>
            </div>
          )
        })()}
      {askInterests && !wizard && <InterestsModal onDone={() => setAskInterests(false)} />}
      {wizard && (
        <Onboarding
          onClose={() => {
            setUname(readName())
            setWizard(false)
          }}
        />
      )}
    </div>
  )
}

function App(): ReactElement {
  return (
    <ThemeProvider>
      <Shell />
    </ThemeProvider>
  )
}
export default App
