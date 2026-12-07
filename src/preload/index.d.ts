import { ElectronAPI } from '@electron-toolkit/preload'

export type SideStateInfo = { open: boolean; url: string | null; width: number; canGoBack: boolean }
export type SideViewInfo = { open: boolean; host: string; zoom: number; font: string; reader: boolean; bookmarked: boolean; local: boolean }
export type SideImportSource = { id: string; browser: string; label: string; profile: string; name: string; hasHistory: boolean; hasBookmarks: boolean }
export type CheckItemInfo = { id: string; label: string; state: 'ok' | 'fail' | 'skip'; message: string; ms: number }
export type NetResultInfo = { id: string; name: string; ok: boolean; ms: number; status?: number; error?: string; anchor?: boolean }
export type NetDiagnosisInfo = { verdict: 'ok' | 'slow' | 'provider-down' | 'internet-down'; down: string[]; message: string; results: NetResultInfo[]; at: number }
export type CheckResultInfo = { kind: string; items: CheckItemInfo[]; ok: number; fail: number; skipped: number; cancelled: boolean }
export type PrefsInfo = { locationEnabled: boolean; learningEnabled: boolean; learningPaused: boolean; onboardingDone: boolean; interests: string[]; catalogEnabled: string[]; askBeforeNewTools: boolean; approvedTools: string[]; securityToolsEnabled: boolean; autoMemoryEnabled: boolean; subscriptionEngines: boolean }
export type ToolEventInfo = { tabId: string; id: string; name: string; status: 'start' | 'done' | 'error'; argsPreview?: string; resultPreview?: string; ms?: number }
export type LearnRing = { id: string; label: string; pct: number; detail: string; editable?: { kind: 'lang' | 'length' | 'tone'; options: { value: string; label: string }[]; current: string } }
export type LearnViewInfo = {
  enabled: boolean
  paused: boolean
  turns: number
  since: number
  level: number
  rings: LearnRing[]
  tools: { key: string; n: number }[]
  topics: { id: string; label: string; n: number; pct: number }[]
  summary: { text: string; at: number }
  history: { at: number; level: number }[]
}
export type SkillInfo = { name: string; description: string; content: string; enabled: boolean }
export type MCPServerInfo = {
  name: string
  command: string
  args?: string[]
  env?: Record<string, string>
  enabled?: boolean
}
export type ToolInfo = { name: string; description: string; enabled: boolean; custom?: boolean; command?: string }
export type Tier = 'TIER_1_FREE' | 'TIER_2_CHEAP' | 'TIER_3_EXPENSIVE'
export type CustomModelInfo = {
  id: string
  name: string
  model: string
  baseURL: string
  tier: Tier
  enabled: boolean
  hasKey: boolean
  auth?: 'google'
  last?: boolean
  kind?: 'chat' | 'image' | 'audio' | 'video'
  desc?: string
  limit?: string
  priceIn?: number
  priceOut?: number
  autoPrice?: { in: number; out: number } | null
}
export type ChatMode = { kind: 'free' } | { kind: 'auto' } | { kind: 'council'; author?: string; critic?: string } | { kind: 'model'; id: string }
export type MasterScanInfo = { qualified: boolean; parsed: number; tools: number; avgMs: number; at: number }
export type MasterCandidate = { value: string; label: string; tier: string; scan: MasterScanInfo | null }
export type MasterScanStatus = {
  running: boolean
  cancelled: boolean
  total: number
  done: number
  current: string
  error?: string
  at: number
  entries: { id: string; label: string; total: number; parsed: number; tools: number; type: number; errors: number; avgMs: number; at: number; qualified: boolean; error?: string }[]
}
export type ChatOpts = { tabId: string; projectId: string | null; mode: ChatMode; allowWeaker?: boolean; master?: boolean; orchestrator?: 'auto' | 'deep' | 'off'; persona?: string }
export type ChatResult = { content: string; meta?: string; cancelled?: boolean; failed?: boolean; needsChoice?: boolean; policyRefused?: boolean; freeOnly?: boolean; waitSec?: number; waitKind?: string; skillHint?: { tools: string[] } }
export type ProjectMemoryInfo = { id: string; name: string; path: string; summary: string; tech: string[]; ports: number[]; decisions: string[]; updatedAt: number }
export type MasterMemoryView = { projects: ProjectMemoryInfo[]; general: { text: string; at: number }[]; conflicts: { kind: string; detail: string }[] }
export type ProjectInfo = { id: string; name: string; path: string; confidential?: boolean }
export type ScheduleInfo = {
  id: string
  name: string
  prompt: string
  projectId: string | null
  mode: 'free' | 'auto'
  kind: 'daily' | 'weekly' | 'interval' | 'once'
  tz?: string
  runAt?: number
  time: string
  days: number[]
  everyMin: number
  enabled: boolean
  createdAt: number
  lastRun?: number
  lastStatus?: 'ok' | 'failed' | 'running'
  lastResult?: string
  lastConversationId?: string
}
export type StoredMessage = { role: 'user' | 'assistant'; content: string; meta?: string; at?: number; pin?: boolean }
export type ConversationSummary = {
  id: string
  title: string
  projectId: string | null
  pinned: boolean
  createdAt: number
  updatedAt: number
  count: number
}
export type ConversationFull = Omit<ConversationSummary, 'count'> & { messages: StoredMessage[] }

export type FilePreviewInfo = { ok: boolean; kind?: string; name?: string; size?: number; text?: string; dataUrl?: string; mime?: string; note?: string }
export type RemoteDevice = { id: string; name: string; createdAt: number; lastSeen: number; online: boolean }
export type RemoteInfo = { enabled: boolean; port: number; relayUrl: string; approveFromPhone: boolean; destructiveFromPhone: boolean; lan: string[]; listening: boolean; pairing: { exp: number } | null; devices: RemoteDevice[] }
export type RemoteEvent = { type: 'sas'; sas: string; name: string } | { type: 'paired'; name: string } | { type: 'pair-end'; reason: string } | { type: 'status' }
export type AgentSchedule = { time: string; days: 'all' | 'work'; task: string; tz: string }
export type AgentInfo = { id: string; name: string; prompt: string; runOn: 'local' | 'cloud' | 'auto'; memory: 'basic' | 'none'; model: string; tool: 'text' | 'image' | 'video'; schedule: AgentSchedule | null; sources: string[] }
export type AgentMemInfo = { blocked: string[]; projects: string[]; text: string; used: number; dropped: number }
export type NbSourceInfo = { id: string; name: string; kind: 'file' | 'text' | 'link'; chars: number; ref?: string }
export type NbNoteInfo = { id: string; kind: string; title: string; body: string; at: number }
export type NbViewInfo = { id: string; title: string; at: number; sources: NbSourceInfo[]; notes: NbNoteInfo[] }
export type NbResult = { ok: boolean; nb?: NbViewInfo | null; error?: string; added?: number; skipped?: string[] }
export type TodoInfo = { id: string; text: string; done: boolean; at: number }
export type GateInfo = { enabled: boolean; url: string; hasKey: boolean }
export type GateFeedItem = { n: number; job: string; agent: string; task: string; kind: 'done' | 'fail'; text: string; ts: number }
export type TelegramInfo = { enabled: boolean; chatId: string; minSeconds: number; inbound: boolean; hasToken: boolean }
export type TaskRowInfo = {
  at: number
  convId: string
  convTitle: string
  projectId: string | null
  cost: number
  costKnown: boolean
  model: string
  tried: string[]
  escalated: boolean
  failures: number
  tools: string[]
  totalMs: number
  tokens: number
  tier: 'free' | 'cheap' | 'sub' | 'custom' | 'other'
  prompt: string
}
export type AttachmentInfo = {
  path: string
  name: string
  kind: 'text' | 'office' | 'pdf' | 'image' | 'audio' | 'video' | 'other'
  size: number
  text?: string
  note?: string
  previewUrl?: string
  pending?: boolean
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: {
      net: {
        probe: (force?: boolean) => Promise<NetDiagnosisInfo>
      }
      check: {
        run: (kind: 'mcp' | 'tools' | 'connectors' | 'models') => Promise<CheckResultInfo | null>
        cancel: (kind: string) => Promise<boolean>
        onItem: (cb: (kind: string, item: CheckItemInfo) => void) => () => void
      }
      prefs: {
        get: () => Promise<PrefsInfo>
        set: (patch: Partial<PrefsInfo>) => Promise<PrefsInfo>
        testLocation: () => Promise<{ ok: boolean; message: string; source?: string; accuracyM?: number | null; address?: string; note?: string }>
        testVirusTotal: () => Promise<{ ok: boolean; message: string }>
      }
      learn: {
        get: () => Promise<LearnViewInfo>
        forget: (kind: 'tool' | 'topic', key: string) => Promise<boolean>
        correct: (kind: 'lang' | 'length' | 'tone', value: string) => Promise<boolean>
        reset: () => Promise<boolean>
        refreshSummary: () => Promise<string>
      }
      chat: (userInput: string, history: { role: 'user' | 'assistant'; content: string }[] | undefined, opts: ChatOpts) => Promise<ChatResult>
      retryChat: (opts: ChatOpts) => Promise<ChatResult>
      enhancePrompt: (text: string, domain?: string) => Promise<{ ok: boolean; text?: string; error?: string }>
      openrouterOauth: () => Promise<{ ok: boolean; error?: string }>
      cancelChat: (tabId: string) => Promise<boolean>
      injectChat: (tabId: string, text: string) => Promise<boolean>
      takeLeftover: (tabId: string) => Promise<string[]>
      modelPicker: () => Promise<{ value: string; label: string; tier: string; keyed?: boolean }[]>
      roleCandidates: () => Promise<{ value: string; label: string; tier: string; keyed?: boolean }[]>
      media: {
        models: (kind: 'image' | 'video' | 'audio') => Promise<import('../core/media-registry').ModelStatus[]>
        generate: (kind: 'image' | 'video' | 'audio', modelId: string, prompt: string) => Promise<{ ok: boolean; path?: string; model?: string; modelId?: string; color?: string; note: string }>
        site: (id: string, prompt?: string, external?: boolean) => Promise<string | null>
        geminiLogin: () => Promise<boolean>
        info: (p: string) => Promise<{ name: string; size: number } | null>
        accounts: () => Promise<{ id: string; label: string; url: string; state: 'yes' | 'maybe' | 'no'; where: string; manual: boolean }[]>
        accountVerify: (id: string) => Promise<'yes' | 'no' | 'unknown'>
        accountLogin: (id: string) => Promise<string | null>
        accountLogout: (id: string) => Promise<boolean>
  accountMark: (id: string, state: 'yes' | 'no' | null) => Promise<boolean>
        preview: (p: string) => Promise<string>
        open: (p: string, reveal?: boolean) => Promise<boolean>
      }
      spend: {
        get: () => Promise<boolean>
        set: (on: boolean) => Promise<boolean>
      }
      master: {
        get: () => Promise<{ value: string; recommended: string }>
        candidates: () => Promise<MasterCandidate[]>
        set: (v: string) => Promise<string>
        probe: () => Promise<{ chosen: string; source: string; masterModel: string; masterError: string; ms: number }>
      }
      freeFirst: {
        get: () => Promise<'openrouter' | 'apinex'>
        set: (v: 'openrouter' | 'apinex') => Promise<'openrouter' | 'apinex'>
      }
      apinex: {
        refresh: () => Promise<string[]>
      }
      computer: {
        get: () => Promise<{ enabled: boolean; sessionAllowed: boolean; autoApprove: boolean; fullAccess: boolean; alwaysAllow?: string[] }>
        clearAlways: () => Promise<{ enabled: boolean; sessionAllowed: boolean; autoApprove: boolean; fullAccess: boolean; alwaysAllow?: string[] }>
        set: (on: boolean) => Promise<{ enabled: boolean; sessionAllowed: boolean; autoApprove: boolean; fullAccess: boolean }>
        reset: () => Promise<{ enabled: boolean; sessionAllowed: boolean; autoApprove: boolean; fullAccess: boolean }>
        setAuto: (on: boolean) => Promise<{ enabled: boolean; sessionAllowed: boolean; autoApprove: boolean; fullAccess: boolean }>
        appsGet: () => Promise<{ defaults: string[]; extra: string[] }>
      appsSet: (l: string[]) => Promise<{ defaults: string[]; extra: string[] }>
      setFull: (on: boolean) => Promise<{ enabled: boolean; sessionAllowed: boolean; autoApprove: boolean; fullAccess: boolean }>
      }
      android: {
        status: () => Promise<{ ok: boolean; data?: { connected: boolean; serial?: string; size?: { w: number; h: number }; error?: string }; error?: string }>
        start: () => Promise<{ ok: boolean; data?: boolean; error?: string }>
        screenshot: () => Promise<{ ok: boolean; data?: string; error?: string }>
        tap: (x: number, y: number) => Promise<{ ok: boolean; error?: string }>
        swipe: (x1: number, y1: number, x2: number, y2: number, ms: number) => Promise<{ ok: boolean; error?: string }>
        streamStart: () => Promise<{ ok: boolean; data?: boolean; error?: string }>
        streamStop: () => Promise<{ ok: boolean }>
        touch: (action: number, x: number, y: number) => void
        scroll: (x: number, y: number, dy: number) => void
        onVideo: (cb: (chunk: Uint8Array) => void) => () => void
        onVideoEnd: (cb: () => void) => () => void
        key: (k: string) => Promise<{ ok: boolean; error?: string }>
        text: (t: string) => Promise<{ ok: boolean; error?: string }>
      }
      onStream: (cb: (tabId: string, kind: 'chunk' | 'reset', text?: string) => void) => () => void
      status: () => Promise<{ key: boolean; ollama: boolean; localMaster: boolean; mcpOn: number; mcpTotal: number; free: { count: number; limit: number; limited: boolean } }>
      onProgress: (cb: (tabId: string, text: string) => void) => () => void
      onTool: (cb: (ev: ToolEventInfo) => void) => () => void
      getKey: (key: string) => Promise<string>
      setKey: (key: string, value: string) => Promise<boolean>
      skills: {
        list: () => Promise<SkillInfo[]>
        get: (name: string) => Promise<SkillInfo | null>
        create: (name: string, content: string) => Promise<{ ok: boolean; skill?: SkillInfo; error?: string }>
        delete: (name: string) => Promise<boolean>
        lint: (content: string) => Promise<{ id: string; message: string }[]>
        toggle: (name: string) => Promise<boolean | null>
        importExternal: (source: 'claude' | 'chatgpt' | 'gemini' | 'all') => Promise<{ ok: boolean; added: string[]; skipped: string[]; totalFound: number }>
      }
      mcp: {
        list: () => Promise<MCPServerInfo[]>
        get: (name: string) => Promise<MCPServerInfo | null>
        add: (server: MCPServerInfo) => Promise<{ ok: boolean; server?: MCPServerInfo; error?: string }>
        remove: (name: string) => Promise<boolean>
        test: (name: string) => Promise<{ ok: boolean; message: string }>
        toggle: (name: string) => Promise<boolean | null>
        scan: () => Promise<{ source: string; file: string; servers: MCPServerInfo[] }[]>
        scanPlugins: () => Promise<{ id: string; name: string; origin: string; version: string; skills: string[]; mcp: string[]; remoteMcp: number }[]>
        importPlugins: (ids: string[]) => Promise<{ skills: string[]; skippedSkills: string[]; mcp: string[]; skippedMcp: string[] }>
        parse: (text: string) => Promise<MCPServerInfo[]>
        import: (servers: MCPServerInfo[]) => Promise<{ added: string[]; skipped: string[] }>
      }
      schedules: {
        list: () => Promise<{ tasks: ScheduleInfo[]; running: string[] }>
        add: (t: Partial<ScheduleInfo>) => Promise<{ ok: boolean; task?: ScheduleInfo; error?: string }>
        update: (id: string, p: Partial<ScheduleInfo>) => Promise<{ ok: boolean; error?: string }>
        remove: (id: string) => Promise<boolean>
        run: (id: string) => Promise<boolean>
      }
      tools: {
        list: () => Promise<ToolInfo[]>
        toggle: (name: string) => Promise<boolean | null>
        add: (tool: { name: string; description: string; command: string }) => Promise<{ ok: boolean; error?: string }>
        remove: (name: string) => Promise<boolean>
      }
      models: {
        list: () => Promise<CustomModelInfo[]>
        detectLocal: () => Promise<{ runtime: string; baseURL: string; models: string[] }[]>
        directList: (p: 'openai' | 'anthropic') => Promise<{ id: string; model: string; label: string; tier: Tier; enabled: boolean }[]>
        toggleDirect: (p: 'openai' | 'anthropic', model: string) => Promise<boolean>
        fetchRemote: (id: string, all?: boolean) => Promise<{ ok: boolean; models?: { id: string; recommended: boolean; added: boolean; free: boolean }[]; error?: string }>
        importRemote: (id: string, items: (string | { id: string; free: boolean })[]) => Promise<number>
  ollama: {
    status: () => Promise<{ state: 'missing' | 'stopped' | 'running'; models: string[]; suggested: string[]; downloadUrl: string; chatModel: string | null }>
    setChatModel: (name: string | null) => Promise<string | null>
    start: () => Promise<boolean>
    openDownload: () => Promise<void>
    pull: (name: string) => Promise<{ ok: boolean; error?: string }>
    delete: (name: string) => Promise<{ ok: boolean; error?: string }>
    onProgress: (cb: (p: { model: string; status: string; percent: number; total?: number; completed?: number }) => void) => () => void
  }
        setPosition: (id: string, last: boolean) => Promise<boolean>
        setPrice: (id: string, pin: string, pout: string) => Promise<boolean>
        setKey: (id: string, key: string) => Promise<boolean>
        add: (m: {
          name: string
          model: string
          baseURL?: string
          apiKey?: string
          tier: Tier
          kind?: 'chat' | 'image' | 'audio' | 'video'
          desc?: string
          limit?: string
        }) => Promise<{ ok: boolean; error?: string }>
        remove: (id: string) => Promise<boolean>
        toggle: (id: string) => Promise<boolean | null>
        test: (id: string) => Promise<{ ok: boolean; message: string }>
      }
      providers: {
        check: (p: 'openai' | 'anthropic' | 'gemini' | 'openrouter') => Promise<{ ok: boolean; message: string; models: string[] }>
      }
      platforms: {
        overview: (freeOnly?: boolean) => Promise<{ platforms: { id: string; name: string; hasKey: boolean; note?: string; models: { id: string; label: string; platform: string; score: number; free: boolean; tools?: boolean; image?: boolean; enabled?: boolean }[] }[]; ranking: { id: string; label: string; platform: string; platformName: string; score: number; free: boolean; tools?: boolean; image?: boolean; dup: number }[] }>
        pull: (id: string) => Promise<{ ok: boolean; message: string; count?: number }>
        add: (name: string, baseURL: string, apiKey: string) => Promise<{ ok: boolean; message: string; count?: number }>
      }
      hf: {
        free: (force?: boolean) => Promise<{ ok: boolean; error?: string; pricingKnown: boolean; total: number; models: { id: string; image: boolean; tools: boolean; providers: string[] }[] }>
        models: () => Promise<{ ok: boolean; error?: string; total: number; models: { id: string; providers: string[]; recommended: boolean }[] }>
        getModel: () => Promise<string>
        setModel: (id: string) => Promise<boolean>
        testModel: (id: string) => Promise<{ ok: boolean; message: string }>
      }
      freeProbe: {
        list: () => Promise<{ ok: boolean; error?: string; models: { id: string; ctx: number; created: string }[] }>
        results: () => Promise<{ id: string; ok: boolean; score: number; secs: number; tool: boolean; arabic: boolean | null; note: string; at: string }[]>
        test: (id: string) => Promise<{ id: string; ok: boolean; score: number; secs: number; tool: boolean; arabic: boolean | null; note: string; at: string } | null>
        status: () => Promise<{ pinned: string | null; since: string | null; suggestion: { model: string; current: string; newScore: number; oldScore: number; at: string } | null; lastCheck: number; current: string }>
        evaluate: () => Promise<unknown>
        apply: (id: string) => Promise<boolean>
        dismiss: () => Promise<boolean>
        unpin: () => Promise<boolean>
        checkNow: () => Promise<boolean>
      }
      connectors: {
        active: (load?: boolean) => Promise<{ id: string; title: string; prefix: string; running: boolean; tools: number; names: string[] }[]>
        list: () => Promise<
          { id: string; title: string; subtitle: string; group: 'accounts' | 'device'; kind: 'remote' | 'local' | 'special' | 'token'; hint: string; fields?: string[]; connected: boolean; write: boolean; unavailable: string | null; cat: string; needs: string }[]
        >
        connect: (id: string) => Promise<{ ok: boolean; message: string }>
        setup: (id: string, values: string[]) => Promise<{ ok: boolean; message: string }>
        test: (id: string) => Promise<{ ok: boolean; message: string }>
        disconnect: (id: string) => Promise<{ ok: boolean; message: string }>
        onCode: (cb: (id: string, code: string, url: string) => void) => () => void
      }
      app: {
        about: () => Promise<{ version: string; electron: string; chrome: string; node: string; platform: string }>
        show: () => Promise<void>
        flash: () => Promise<void>
        onFocusInput: (cb: () => void) => () => void
      }
      side: {
        open: (url: string) => Promise<{ ok: true; url: string } | { ok: false; error: string }>
        navigate: (url: string) => Promise<{ ok: true; url: string } | { ok: false; error: string }>
        close: () => Promise<SideStateInfo>
        back: () => Promise<SideStateInfo>
        reload: () => Promise<SideStateInfo>
        setWidth: (w: number) => Promise<SideStateInfo>
        setOverlay: (on: boolean) => Promise<SideStateInfo>
        clearData: () => Promise<boolean>
      clearService: (id: string) => Promise<boolean>
  openFile: () => Promise<{ ok: boolean; error?: string; cancelled?: boolean }>
  savePage: (kind: 'html' | 'pdf' | 'png') => Promise<{ ok: boolean; error?: string; cancelled?: boolean; path?: string }>
  viewInfo: () => Promise<SideViewInfo>
  zoom: (dir: 1 | -1 | 0) => Promise<SideViewInfo>
  setFont: (font: string) => Promise<SideViewInfo>
  toggleReader: () => Promise<SideViewInfo>
  toggleBookmark: () => Promise<SideViewInfo>
  importList: () => Promise<SideImportSource[]>
  importRun: (id: string, what: { history: boolean; bookmarks: boolean }) => Promise<{ ok: boolean; error?: string; history?: number; bookmarks?: number }>
  suggest: (q: string) => Promise<Array<{ url: string; title: string; bookmark: boolean }>>
  libraryStats: () => Promise<{ history: number; bookmarks: number; importedAt: number }>
  libraryClear: () => Promise<boolean>
        state: () => Promise<SideStateInfo>
        onChanged: (cb: (s: SideStateInfo) => void) => () => void
      }
      files: {
        exists: (paths: string[]) => Promise<boolean[]>
        preview: (p: string) => Promise<FilePreviewInfo>
        open: (p: string) => Promise<{ ok: boolean; error?: string }>
        reveal: (p: string) => Promise<boolean>
      }
      report: {
        tasks: () => Promise<TaskRowInfo[]>
        export: (csv: string) => Promise<{ ok: boolean; path?: string }>
        budget: (v?: number) => Promise<number>
      }
      update: {
        get: () => Promise<{ enabled: boolean; version: string }>
        set: (enabled: boolean) => Promise<{ enabled: boolean; version: string }>
        check: () => Promise<import('../core/update-state').UpdateResult>
        now: () => Promise<{ ok: boolean; note?: string }>
        later: () => Promise<boolean>
        onPrompt: (cb: (p: { latest?: string; current: string; url?: string }) => void) => () => void
        onProgress: (cb: (p: { stage: string; percent?: number; message?: string }) => void) => () => void
        open: (url: string) => Promise<boolean>
      }
      transfer: {
        export: (sel: { keys: boolean; skills: boolean; memory: boolean; mcp: boolean; conversations: boolean }, password: string) => Promise<{ ok: boolean; error?: string; path?: string; files?: number; skills?: number }>
        import: (password: string) => Promise<{ ok: boolean; error?: string; files?: number; skills?: number; at?: string }>
        importAlto: () => Promise<{ ok: boolean; copied: number; source: string | null }>
      }
      security: { status: () => Promise<{ keyStorage: 'os-protected' | 'legacy' | 'memory'; phoneApproval: boolean }> }
    orb: { state: (s: string) => void }
    wake: {
      start: () => Promise<{ ok: boolean; error?: string }>
      audio: (b: Uint8Array) => void
      stop: () => Promise<boolean>
      onEvent: (cb: (ev: { type: string }) => void) => () => void
    }
    live: {
      available: () => Promise<boolean>
      start: (projectId?: string | null) => Promise<{ ok: boolean; model?: string; error?: string }>
      audio: (b64: string) => void
      toolResponse: (id: string, name: string, result: string) => void
      stop: () => Promise<boolean>
      onEvent: (cb: (ev: { type: string; [k: string]: unknown }) => void) => () => void
    }
    translate: {
      text: (text: string, target: string) => Promise<{ ok: boolean; text?: string; error?: string }>
      available: () => Promise<boolean>
      start: (target: string, echo: boolean) => Promise<{ ok: boolean; error?: string }>
      audio: (b64: string) => void
      stop: () => Promise<boolean>
      onEvent: (cb: (ev: { type: string; [k: string]: unknown }) => void) => () => void
    }
    voice: {
      speak: (text: string) => Promise<{ ok: boolean; url?: string; note?: string; error?: string }>
      suaadStart: (text: string) => Promise<{ ok: boolean; id?: string; url?: string; done?: boolean; error?: string }>
      suaadNext: (id: string) => Promise<{ ok: boolean; id?: string; url?: string; done?: boolean; error?: string }>
      suaadStop: (id: string) => Promise<boolean>
      transcribe: (data: ArrayBuffer) => Promise<{ ok: boolean; text?: string; error?: string }>
      warm: () => Promise<boolean>
    }
    nb: {
      list: () => Promise<{ id: string; title: string; at: number; sources: number; notes: number }[]>
      get: (id: string) => Promise<NbViewInfo | null>
      create: (title: string) => Promise<NbViewInfo>
      rename: (id: string, title: string) => Promise<boolean>
      remove: (id: string) => Promise<boolean>
      addFiles: (id: string, paths?: string[]) => Promise<NbResult>
      addText: (id: string, name: string, text: string) => Promise<NbResult>
      addLink: (id: string, url: string) => Promise<NbResult>
      removeSource: (id: string, sid: string) => Promise<NbViewInfo | null>
      driveStatus: () => Promise<{ client: boolean; connected: boolean }>
      driveImportClient: () => Promise<{ ok: boolean; error?: string }>
      driveConnect: () => Promise<{ ok: boolean; error?: string }>
      driveDisconnect: () => Promise<{ ok: boolean }>
      driveSearch: (q: string) => Promise<{ ok: boolean; error?: string; files: { id: string; name: string; mime: string; modified: string }[] }>
      driveAdd: (id: string, f: { id: string; name: string; mime: string }) => Promise<NbResult>
      ask: (id: string, question: string) => Promise<NbResult>
      generate: (id: string, kind: string, focus: string) => Promise<NbResult>
      deleteNote: (id: string, noteId: string) => Promise<NbViewInfo | null>
      exportNote: (id: string, noteId: string) => Promise<{ ok: boolean; path?: string; error?: string }>
      audio: (id: string, noteId: string) => Promise<{ ok: boolean; url?: string; error?: string }>
      slideAudio: (id: string, noteId: string) => Promise<{ ok: boolean; urls?: string[]; engine?: string; error?: string }>
      saveVideo: (name: string, b64: string) => Promise<{ ok: boolean; path?: string; error?: string }>
    }
    todo: {
      list: () => Promise<TodoInfo[]>
      op: (op: unknown) => Promise<TodoInfo[]>
      onChanged: (cb: () => void) => () => void
    }
    agentMem: {
      get: () => Promise<AgentMemInfo>
      set: (list: string[]) => Promise<AgentMemInfo>
    }
    agents: {
      list: () => Promise<AgentInfo[]>
      save: (p: { id?: string; name: string; prompt: string; runOn: string; memory?: string; model?: string; tool?: string; schedule?: AgentSchedule | null; sources?: string[] }) => Promise<AgentInfo[]>
      remove: (id: string) => Promise<AgentInfo[]>
      run: (id: string, task: string) => Promise<{ content: string; failed?: boolean }>
    }
    gate: {
      get: () => Promise<GateInfo>
      set: (p: { enabled?: boolean; url?: string; key?: string }) => Promise<GateInfo>
      test: () => Promise<{ ok: boolean; error?: string }>
      feed: () => Promise<GateFeedItem[] | null>
      linkMail: (src: string) => Promise<{ ok: boolean; script?: string; error?: string }>
    }
      telegram: {
        get: () => Promise<TelegramInfo>
        set: (p: { enabled?: boolean; chatId?: string; minSeconds?: number; token?: string; inbound?: boolean }) => Promise<TelegramInfo>
        clearToken: () => Promise<TelegramInfo>
        detect: () => Promise<{ ok: boolean; chatId?: string; name?: string; error?: string }>
        test: () => Promise<{ ok: boolean; error?: string }>
      }
      remote: {
        get: () => Promise<RemoteInfo>
        set: (p: { enabled?: boolean; port?: number; relayUrl?: string; approveFromPhone?: boolean; destructiveFromPhone?: boolean }) => Promise<RemoteInfo>
        pairStart: () => Promise<{ ok: true; qr: string; text: string; exp: number; urls: string[] } | { ok: false; error: string }>
        pairAnswer: (ok: boolean) => Promise<void>
        pairCancel: () => Promise<void>
        revoke: (id: string) => Promise<RemoteInfo>
        benchApprove?: (title: string, detail: string) => Promise<boolean | null>
        onEvent: (cb: (e: RemoteEvent) => void) => () => void
      }
      attach: {
        pick: (projectId?: string | null) => Promise<AttachmentInfo[]>
        prepare: (paths: string[], projectId?: string | null) => Promise<AttachmentInfo[]>
        savePasted: (name: string, data: ArrayBuffer, projectId?: string | null) => Promise<AttachmentInfo[]>
        describe: (path: string, projectId?: string | null) => Promise<{ text?: string; note?: string }>
        pathFor: (file: File) => string
      }
      accounts: {
        get: () => Promise<{ googleEmail: string; writeServers: string[]; connected: string[] }>
        setEmail: (v: string) => Promise<{ ok: boolean; error?: string }>
        setWrite: (server: string, on: boolean) => Promise<string[]>
        google: (action: 'connect' | 'test') => Promise<{ ok: boolean; message: string }>
        googleDisconnect: () => Promise<{ ok: boolean }>
        googleCreds: () => Promise<{ hasCreds: boolean; clientTail: string }>
        googleSetup: (idOrJson: string, secret: string) => Promise<{ ok: boolean; error?: string }>
      }
      masterMemory: {
        get: () => Promise<MasterMemoryView>
        update: (id: string, patch: Partial<Pick<ProjectMemoryInfo, 'summary' | 'tech' | 'ports' | 'decisions'>>) => Promise<boolean>
        clearGeneral: () => Promise<boolean>
      }
      memory: {
        list: () => Promise<{ id: string; title: string; content: string; enabled: boolean; source?: string }[]>
        save: (e: { id?: string; title: string; content: string; enabled?: boolean }) => Promise<{ ok: boolean; error?: string }>
        delete: (id: string) => Promise<boolean>
        toggle: (id: string) => Promise<boolean | null>
        import: (entries: { title: string; content: string }[], source?: string) => Promise<number>
        importExternal: (source: 'claude' | 'chatgpt' | 'gemini' | 'all') => Promise<{ ok: boolean; added: number; found: number; message: string }>
        preview: () => Promise<{ text: string; count: number; truncated: boolean }>
      }
      masterTest: { run: () => Promise<{ ok: boolean; file?: string; summary?: string; error?: string }> },
      masterScan: {
        start: () => Promise<{ ok: boolean; error?: string }>
        cancel: () => Promise<void>
        status: () => Promise<MasterScanStatus>
        clear: () => Promise<void>
      },
      catalog: {
        list: () => Promise<{
          fetchedAt: number
          models: {
            id: string
            name: string
            tier: 'TIER_1_FREE' | 'TIER_2_CHEAP' | 'TIER_3_EXPENSIVE'
            pricePerM: number
            context: number
            vision: boolean
            tools?: boolean
            reasoning?: boolean
            enabled: boolean
          }[]
        }>
        test: () => Promise<{ ok: boolean; message: string }>
        fetch: () => Promise<{ ok: boolean; message: string; added: number; total: number }>
        setEnabled: (ids: string[], on: boolean) => Promise<number>
        move: (id: string, dir: 'up' | 'down') => Promise<boolean>
        reset: () => Promise<number>
      }
      gemini: {
        list: () => Promise<{ ok: boolean; error?: string; models: { id: string; added: boolean }[] }>
        import: (ids: string[]) => Promise<number>
      }
      gauth: {
        status: () => Promise<{ client: boolean; connected: boolean; project: string; wide: boolean }>
        saveClient: (id: string, secret: string) => Promise<{ ok: boolean; error?: string }>
        importFile: () => Promise<{ ok: boolean; error?: string }>
        login: (wide?: boolean) => Promise<{ ok: boolean; error?: string }>
        logout: () => Promise<{ ok: boolean }>
        test: () => Promise<{ ok: boolean; message: string; steps: string[] }>
        list: () => Promise<{ ok: boolean; error?: string; models: { id: string; added: boolean }[] }>
        import: (ids: string[]) => Promise<number>
      }
      hosts: {
        get: () => Promise<Record<string, { value: string; default: string; custom: boolean }>>
        set: (id: string, url: string) => Promise<{ ok: boolean; error?: string; value: string }>
      }
      engineAccounts: {
        status: () => Promise<{
          gemini: { installed: boolean; loggedIn: boolean; email?: string; plan?: string; mode?: 'subscription' | 'key' | 'none' }
          codex: { installed: boolean; loggedIn: boolean; email?: string; plan?: string }
          claude: { installed: boolean; loggedIn: boolean; email?: string; plan?: string }
        }>
        login: (k: string) => Promise<{ ok: boolean; error?: string }>
        test: (k: 'gemini' | 'codex' | 'claude') => Promise<{ ok: boolean; message: string }>
      }
      agentMode: { get: () => Promise<boolean>; set: (v: boolean) => Promise<boolean> }
      claudeAcct: {
        get: () => Promise<{ cfg: { active: 'work' | 'personal'; auto: boolean }; work: { installed: boolean; loggedIn: boolean; email?: string; plan?: string }; personal: { installed: boolean; loggedIn: boolean; email?: string; plan?: string } }>
        set: (p: { active?: string; auto?: boolean }) => Promise<{ active: 'work' | 'personal'; auto: boolean }>
        login: () => Promise<{ ok: boolean; error?: string }>
      }
      roles: {
        get: () => Promise<{ manager: string; executor: string; reviewer: string }>
        set: (v: Record<string, string>) => Promise<{ manager: string; executor: string; reviewer: string }>
      },
      usage: {
        series: () => Promise<{ days: string[]; engines: { engine: string; points: { day: string; runs: number; minutes: number }[]; totalRuns: number; totalMinutes: number }[] }>
      },
      claudeUsage: {
        get: () => Promise<{ runs: number; minutes: number; capRuns: number; capMinutes: number; pct: number | null }>
        cap: (v: { capRuns?: number; capMinutes?: number }) => Promise<{ runs: number; minutes: number; capRuns: number; capMinutes: number; pct: number | null }>
      },
      effort: {
    get: () => Promise<string>
    set: (v: string) => Promise<string>
  }
  projects: {
    setConfidential: (id: string, on: boolean) => Promise<boolean>
    costPolicies: () => Promise<Record<string, 'ask' | 'free-only'>>
    setCostPolicy: (id: string, policy: 'ask' | 'free-only') => Promise<Record<string, 'ask' | 'free-only'>>
        list: () => Promise<{ projects: ProjectInfo[]; activeId: string | null }>
        files: (id: string) => Promise<{ ok: boolean; items: { n: string; d: boolean; s?: number }[] }>
        add: (dir: string) => Promise<{ ok: boolean; project?: ProjectInfo; error?: string }>
        pick: () => Promise<{ ok: boolean; project?: ProjectInfo; error?: string }>
        remove: (id: string) => Promise<boolean>
        setActive: (id: string | null) => Promise<boolean>
      }
      conversations: {
        search: (q: string) => Promise<{ id: string; snippet: string }[]>
        exportMd: (id: string) => Promise<{ ok: boolean; error?: string; path?: string }>
        list: () => Promise<ConversationSummary[]>
        get: (id: string) => Promise<ConversationFull | null>
        save: (conv: { id?: string; messages: StoredMessage[]; projectId?: string | null }) => Promise<ConversationSummary>
        delete: (id: string) => Promise<boolean>
        pin: (id: string) => Promise<boolean | null>
        setProject: (id: string, projectId: string | null) => Promise<boolean>
        rename: (id: string, title: string) => Promise<boolean>
        onChanged: (cb: () => void) => () => void
      }
    }
  }
}
