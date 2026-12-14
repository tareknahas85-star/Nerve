import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Clock,
  FileText,
  FolderOpen,
  Keyboard,
  Loader2,
  Lock,
  Mail,
  MessageSquarePlus,
  Mic,
  MicOff,
  PenTool,
  Pin,
  Plus,
  Radio,
  Search,
  Send,
  Settings2,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X
} from 'lucide-react'
import type { ProjectInfo, StandupMemoryFact, StandupProjectConfig } from '../preload/index.d'
import { cleanForSpeech } from '../core/voice'
import {
  STANDUP_AGENTS,
  buildSharedBoardContext,
  formatStandupTranscript,
  getStandupAgent,
  parseStandupDirectives,
  pickStandupAgent,
  type StandupActionCard,
  type StandupAgentId,
  type StandupEntry
} from '../core/standup-room'
import { Chip, Modal, PageShell, cardCls, ghostBtn, inputCls, primaryBtn } from './components/ui'
import { Markdown } from './Markdown'
import { FileChips } from './FileChips'

const AGENT_ICON: Record<StandupAgentId, typeof Mail> = {
  email: Mail,
  research: Search,
  meeting: Users,
  editor: PenTool
}

const WAVE_HEIGHTS = [10, 16, 24, 14, 28, 34, 20, 38, 26, 18, 32, 40, 22, 16, 30, 36, 24, 18, 28, 34, 20, 14, 26, 18]

type AgentLiveState = {
  latestText: string
  streamText: string
  progress: string
  tools: string[]
  updatedAt?: number
}

type ProjectBriefView = {
  projectName: string
  confidential: boolean
  hasState: boolean
  stateSummary: string
  pendingTasks: string[]
  gitBranch?: string
  gitDirtyCount?: number
  gitLastCommit?: string
}

const emptyTiles = (): Record<StandupAgentId, AgentLiveState> => ({
  email: { latestText: '', streamText: '', progress: '', tools: [] },
  research: { latestText: '', streamText: '', progress: '', tools: [] },
  meeting: { latestText: '', streamText: '', progress: '', tools: [] },
  editor: { latestText: '', streamText: '', progress: '', tools: [] }
})

const defaultRoomCfg = (): StandupProjectConfig => ({
  instructions: '',
  autoPrepEnabled: false,
  autoPrepTime: '08:30',
  memories: []
})

function agentFromTabId(tabId: string): StandupAgentId | null {
  if (!tabId.startsWith('standup-')) return null
  const id = tabId.slice('standup-'.length) as StandupAgentId
  return id === 'email' || id === 'research' || id === 'meeting' || id === 'editor' ? id : null
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function StandupRoomPage({ onOpenConv }: { onOpenConv?: (id: string) => void } = {}) {
  const [projects, setProjects] = useState<ProjectInfo[]>([])
  const [projectId, setProjectId] = useState<string>('')
  const [projectBrief, setProjectBrief] = useState<ProjectBriefView | null>(null)
  const [roomCfg, setRoomCfg] = useState<StandupProjectConfig>(defaultRoomCfg)

  const [runMode, setRunMode] = useState<'auto' | 'free'>('auto')
  const [autoSpeak, setAutoSpeak] = useState(true)
  const [pinnedTarget, setPinnedTarget] = useState<StandupAgentId | 'auto'>('auto')
  const [lastSpeaker, setLastSpeaker] = useState<StandupAgentId | null>(null)
  const [tiles, setTiles] = useState<Record<StandupAgentId, AgentLiveState>>(emptyTiles)
  const [entries, setEntries] = useState<StandupEntry[]>([])
  const [actions, setActions] = useState<StandupActionCard[]>([])
  const [doneActions, setDoneActions] = useState<Record<string, string>>({})

  const [busyAgent, setBusyAgent] = useState<StandupAgentId | null>(null)
  const [speakingAgent, setSpeakingAgent] = useState<StandupAgentId | null>(null)
  const [prepBusy, setPrepBusy] = useState(false)
  const [briefingVoiceBusy, setBriefingVoiceBusy] = useState(false)

  const [showTextDock, setShowTextDock] = useState(true)
  const [input, setInput] = useState('')
  const [pttRec, setPttRec] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [livePhase, setLivePhase] = useState<'' | 'listen' | 'think' | 'speak'>('')
  const [sessionSec, setSessionSec] = useState(0)

  const [prepModalOpen, setPrepModalOpen] = useState(false)
  const [draftInstructions, setDraftInstructions] = useState('')
  const [draftAutoPrep, setDraftAutoPrep] = useState(false)
  const [draftAutoTime, setDraftAutoTime] = useState('08:30')
  const [memKey, setMemKey] = useState('')
  const [memVal, setMemVal] = useState('')
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string; path?: string } | null>(null)

  const activeProject = useMemo(() => projects.find((p) => p.id === projectId) ?? null, [projects, projectId])

  const entriesRef = useRef<StandupEntry[]>(entries)
  entriesRef.current = entries
  const lastSpeakerRef = useRef<StandupAgentId | null>(lastSpeaker)
  lastSpeakerRef.current = lastSpeaker
  const roomCfgRef = useRef<StandupProjectConfig>(roomCfg)
  roomCfgRef.current = roomCfg
  const briefRef = useRef<ProjectBriefView | null>(projectBrief)
  briefRef.current = projectBrief
  const tilesRef = useRef(tiles)
  tilesRef.current = tiles
  const mountedRef = useRef(true)

  const pttRef = useRef<MediaRecorder | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const speechTokenRef = useRef(0)
  const briefingTokenRef = useRef(0)
  const cancelAudioRef = useRef<(() => void) | null>(null)
  const liveOnRef = useRef(false)
  const liveStreamRef = useRef<MediaStream | null>(null)
  const busyTabRef = useRef<string | null>(null)
  const liveToolsRef = useRef<Record<StandupAgentId, string[]>>({ email: [], research: [], meeting: [], editor: [] })
  const feedBottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void window.api.projects
      .list()
      .then((r) => {
        if (!mountedRef.current) return
        setProjects(r.projects)
        if (r.activeId) setProjectId(r.activeId)
      })
      .catch(() => undefined)
  }, [])

  // Load project brief + per-project standup config/memories whenever selected project changes
  useEffect(() => {
    let alive = true
    const pid = projectId || null
    void window.api.standup
      .getConfig(pid)
      .then((cfg) => {
        if (!alive || !mountedRef.current) return
        setRoomCfg(cfg)
      })
      .catch(() => undefined)
    if (projectId) {
      void window.api.projects
        .brief(projectId)
        .then((b) => {
          if (!alive || !mountedRef.current) return
          setProjectBrief(b)
        })
        .catch(() => setProjectBrief(null))
    } else {
      setProjectBrief(null)
    }
    return () => {
      alive = false
    }
  }, [projectId])

  // Session timer once meeting activity starts
  useEffect(() => {
    if (!entries.length && !busyAgent && !prepBusy) return
    const id = window.setInterval(() => setSessionSec((s) => s + 1), 1000)
    return () => window.clearInterval(id)
  }, [entries.length, busyAgent, prepBusy])

  // Keep feed scrolled smoothly
  useEffect(() => {
    feedBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [entries.length, busyAgent])

  const stopAudio = useCallback(() => {
    speechTokenRef.current += 1
    briefingTokenRef.current += 1
    if (audioRef.current) {
      try {
        audioRef.current.pause()
      } catch {
        /* ignore */
      }
      audioRef.current = null
    }
    const cancel = cancelAudioRef.current
    cancelAudioRef.current = null
    cancel?.()
    if (mountedRef.current) {
      setSpeakingAgent(null)
      setBriefingVoiceBusy(false)
    }
  }, [])

  const stopLive = useCallback(() => {
    liveOnRef.current = false
    liveStreamRef.current?.getTracks().forEach((t) => t.stop())
    liveStreamRef.current = null
    if (mountedRef.current) setLivePhase('')
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      try {
        pttRef.current?.stop()
      } catch {
        /* ignore */
      }
      pttRef.current = null
      if (busyTabRef.current) void window.api.cancelChat(busyTabRef.current).catch(() => undefined)
      stopLive()
      stopAudio()
    }
  }, [stopAudio, stopLive])

  // Scoped streaming + progress + tools per agent tile
  useEffect(() => {
    const offStream = window.api.onStream((tabId, kind, text) => {
      const id = agentFromTabId(tabId)
      if (!id) return
      setTiles((prev) => ({
        ...prev,
        [id]: { ...prev[id], streamText: kind === 'reset' ? '' : prev[id].streamText + (text ?? '') }
      }))
    })
    const offProgress = window.api.onProgress((tabId, text) => {
      const id = agentFromTabId(tabId)
      if (!id) return
      setTiles((prev) => ({
        ...prev,
        [id]: { ...prev[id], progress: text }
      }))
    })
    const offTool = window.api.onTool((ev) => {
      const id = agentFromTabId(ev.tabId)
      if (!id || ev.status !== 'start') return
      const cur = liveToolsRef.current[id]
      if (!cur.includes(ev.name)) liveToolsRef.current[id] = [...cur.slice(-4), ev.name]
      setTiles((prev) => ({ ...prev, [id]: { ...prev[id], tools: liveToolsRef.current[id] } }))
    })
    return () => {
      offStream()
      offProgress()
      offTool()
    }
  }, [])

  const speakForAgent = useCallback(
    async (agentId: StandupAgentId, rawText: string): Promise<void> => {
      const spec = getStandupAgent(agentId)
      const spoken = cleanForSpeech(rawText).slice(0, 900)
      if (!spoken) return
      stopAudio()
      const myToken = speechTokenRef.current
      if (mountedRef.current) setSpeakingAgent(agentId)
      try {
        const res = await window.api.voice.speak(spoken, {
          geminiVoice: spec.geminiVoice,
          edgeVoice: spec.edgeVoice,
          style: spec.voiceStyle,
          preferGemini: !activeProject?.confidential
        })
        if (!mountedRef.current || myToken !== speechTokenRef.current || !res.ok || !res.url) {
          if (mountedRef.current && myToken === speechTokenRef.current) setSpeakingAgent(null)
          return
        }
        await new Promise<void>((resolve) => {
          const a = new Audio(res.url)
          audioRef.current = a
          const done = (): void => {
            if (audioRef.current === a) audioRef.current = null
            if (cancelAudioRef.current === done) cancelAudioRef.current = null
            resolve()
          }
          cancelAudioRef.current = done
          a.onended = done
          a.onerror = done
          void a.play().catch(done)
        })
      } finally {
        if (mountedRef.current && myToken === speechTokenRef.current) {
          setSpeakingAgent((cur) => (cur === agentId ? null : cur))
        }
      }
    },
    [activeProject?.confidential, stopAudio]
  )

  const persistMemories = useCallback(
    async (deltas: { key: string; value: string }[], by: string): Promise<string[]> => {
      if (!deltas.length) return []
      const cur = roomCfgRef.current.memories ?? []
      const next = [...cur]
      const savedKeys: string[] = []
      for (const d of deltas) {
        const idx = next.findIndex((m) => m.key === d.key)
        const fact: StandupMemoryFact = {
          id: idx >= 0 ? next[idx].id : 'm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
          key: d.key,
          value: d.value,
          by,
          at: Date.now()
        }
        if (idx >= 0) next[idx] = fact
        else next.push(fact)
        savedKeys.push(d.key)
      }
      const savedCfg = await window.api.standup.saveConfig(projectId || null, { memories: next.slice(-30) })
      if (mountedRef.current) setRoomCfg(savedCfg)
      return savedKeys
    },
    [projectId]
  )

  const projectBriefContextText = useCallback((): string => {
    const b = briefRef.current
    if (!b) return ''
    const lines = [`المشروع: ${b.projectName}${b.confidential ? ' (سري 🔒)' : ''}`]
    if (b.gitBranch) lines.push(`الفرع: ${b.gitBranch}${b.gitLastCommit ? ' · آخر تعديل: ' + b.gitLastCommit : ''}`)
    if (b.stateSummary) lines.push(`ملخص STATE.md: ${b.stateSummary}`)
    if (b.pendingTasks.length) lines.push(`مهام عالقة: ${b.pendingTasks.slice(0, 5).join(' | ')}`)
    return lines.join('\n')
  }, [])

  const invokeSingleAgent = useCallback(
    async (
      agentId: StandupAgentId,
      promptText: string,
      opts?: { hop?: number; speakOverride?: boolean; recentHuddleOverride?: { by: string; text: string }[] }
    ): Promise<{ cleanText: string; canceled: boolean }> => {
      const spec = getStandupAgent(agentId)
      const tabId = `standup-${agentId}`
      const hop = opts?.hop ?? 0

      stopAudio()
      setLastSpeaker(agentId)
      setBusyAgent(agentId)
      busyTabRef.current = tabId
      liveToolsRef.current[agentId] = []
      setTiles((prev) => ({
        ...prev,
        [agentId]: { ...prev[agentId], streamText: '', progress: 'عم يفكّر وينفّذ…', tools: [] }
      }))

      const recentHuddle =
        opts?.recentHuddleOverride ??
        entriesRef.current
          .filter((e) => e.kind !== 'route' && e.kind !== 'handoff')
          .slice(-4)
          .map((e) => ({ by: e.speakerName, text: e.text }))

      const board = buildSharedBoardContext({
        projectBriefText: projectBriefContextText(),
        instructions: roomCfgRef.current.instructions,
        lastBrief: roomCfgRef.current.lastBrief,
        memories: roomCfgRef.current.memories,
        recentHuddle
      })

      const fullPrompt = board ? `${board}\n\nالطلب الحالي:\n${promptText}` : promptText

      const historyForModel = entriesRef.current
        .filter((e) => e.kind === 'user' || e.kind === 'agent')
        .slice(-6)
        .map((e) => ({
          role: (e.speaker === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
          content: e.speaker === 'user' ? e.text : `[${e.speakerName}]: ${e.text}`
        }))

      let cleanReply = ''
      let handoffTo: { to: StandupAgentId; task: string } | null = null
      let canceled = false

      try {
        const res = await window.api.chat(fullPrompt, historyForModel, {
          tabId,
          projectId: projectId || null,
          mode: runMode === 'free' ? { kind: 'free' } : { kind: 'auto' },
          orchestrator: 'auto',
          persona: spec.persona
        })
        if (!mountedRef.current) return { cleanText: '', canceled: true }
        if (res.cancelled) {
          setTiles((prev) => ({ ...prev, [agentId]: { ...prev[agentId], streamText: '', progress: '' } }))
          return { cleanText: '', canceled: true }
        }
        const raw = res.content?.trim() || 'ما وصل رد واضح، جرّب تعيد السؤال.'
        const parsed = parseStandupDirectives(raw, agentId)
        cleanReply = parsed.cleanText || raw
        handoffTo = parsed.handoff

        const usedTools = [...liveToolsRef.current[agentId]]
        const savedKeys = await persistMemories(parsed.memories, spec.nameAr)

        if (parsed.actions.length) {
          setActions((prev) => [...prev, ...parsed.actions].slice(-8))
        }

        setTiles((prev) => ({
          ...prev,
          [agentId]: {
            latestText: cleanReply,
            streamText: '',
            progress: '',
            tools: usedTools,
            updatedAt: Date.now()
          }
        }))

        const agentEntry: StandupEntry = {
          id: 'a-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          kind: 'agent',
          speaker: agentId,
          speakerName: spec.nameAr,
          text: cleanReply,
          at: Date.now(),
          tools: usedTools,
          savedMemoryKeys: savedKeys
        }
        setEntries((prev) => [...prev, agentEntry])
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        cleanReply = '❌ ' + msg
        setTiles((prev) => ({
          ...prev,
          [agentId]: { ...prev[agentId], latestText: cleanReply, streamText: '', progress: '' }
        }))
      } finally {
        if (busyTabRef.current === tabId) busyTabRef.current = null
        if (mountedRef.current) setBusyAgent(null)
      }

      if (cleanReply && !canceled && (opts?.speakOverride ?? autoSpeak) && mountedRef.current) {
        if (liveOnRef.current) setLivePhase('speak')
        await speakForAgent(agentId, cleanReply)
      }

      // Autonomous Agent-to-Agent Handoff (max 2 hops per user turn)
      if (!canceled && handoffTo && hop < 2 && mountedRef.current) {
        const nextSpec = getStandupAgent(handoffTo.to)
        setEntries((prev) => [
          ...prev,
          {
            id: 'h-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
            kind: 'handoff',
            speaker: agentId,
            toSpeaker: handoffTo!.to,
            speakerName: spec.nameAr,
            text: `${spec.nameAr} ← سلّم ${nextSpec.nameAr}: «${handoffTo!.task}»`,
            at: Date.now()
          }
        ])
        await invokeSingleAgent(
          handoffTo.to,
          `زميلك ${spec.nameAr} سلّمك هالمهمة بناءً على رده السابق:\n${handoffTo.task}`,
          { hop: hop + 1, speakOverride: opts?.speakOverride }
        )
      }

      return { cleanText: cleanReply, canceled }
    },
    [autoSpeak, persistMemories, projectBriefContextText, projectId, runMode, speakForAgent, stopAudio]
  )

  const handleSendText = useCallback(
    async (raw: string, displayOverride?: string): Promise<void> => {
      const clean = raw.trim()
      if (!clean || busyAgent || prepBusy) return
      const target = pinnedTarget === 'auto' ? pickStandupAgent(clean, lastSpeakerRef.current) : pinnedTarget
      const targetSpec = getStandupAgent(target)
      setInput('')

      const now = Date.now()
      const userEntry: StandupEntry = {
        id: 'u-' + now + '-' + Math.random().toString(36).slice(2, 6),
        kind: 'user',
        speaker: 'user',
        speakerName: 'أنت',
        text: (displayOverride ?? clean).trim(),
        at: now
      }
      const routeEntry: StandupEntry = {
        id: 'r-' + now + '-' + Math.random().toString(36).slice(2, 6),
        kind: 'route',
        speaker: target,
        speakerName: 'الموجّه',
        text: pinnedTarget === 'auto' ? `الموجّه ← حوّل الطلب إلى ${targetSpec.nameAr}` : `توجيه مباشر ← ${targetSpec.nameAr}`,
        at: now
      }
      setEntries((prev) => [...prev, userEntry, routeEntry])

      await invokeSingleAgent(target, clean)
    },
    [busyAgent, invokeSingleAgent, pinnedTarget, prepBusy]
  )

  // Coordinated 4-Agent Pre-Meeting Prep Pipeline
  const runCoordinatedPrep = async (): Promise<void> => {
    if (busyAgent || prepBusy) return
    setPrepBusy(true)
    setNotice(null)
    try {
      let todoSummary = ''
      try {
        const todos = await window.api.todo.list()
        const openTodos = todos.filter((t) => !t.done).slice(0, 6)
        if (openTodos.length) todoSummary = '\nالمهام الشخصية المفتوحة:\n' + openTodos.map((t) => '- ' + t.text).join('\n')
      } catch {
        /* todos optional */
      }

      const now = Date.now()
      setEntries((prev) => [
        ...prev,
        {
          id: 'u-prep-' + now,
          kind: 'user',
          speaker: 'user',
          speakerName: 'أنت',
          text: '☀️ حضّروا إحاطة الاجتماع الصباحي ونسّقوا مع بعض قبل ما نبدأ.',
          at: now
        }
      ])

      const emailRes = await invokeSingleAgent(
        'email',
        getStandupAgent('email').morningPrompt + ' اكتب خلاصة دقيقة على لوحة الفريق واستخدم [[MEMORY:...]] لأي موعد أو عميل مهم.',
        { hop: 2, speakOverride: false }
      )
      if (!mountedRef.current || emailRes.canceled) return

      const meetRes = await invokeSingleAgent(
        'meeting',
        getStandupAgent('meeting').morningPrompt + todoSummary + '\nقارن مواعيد اليوم مع ما وجده وكيل الإيميلات.',
        {
          hop: 2,
          speakOverride: false,
          recentHuddleOverride: [{ by: 'وكيل الإيميلات', text: emailRes.cleanText }]
        }
      )
      if (!mountedRef.current || meetRes.canceled) return

      const resRes = await invokeSingleAgent(
        'research',
        'بناءً على إيميلات ومواعيد اليوم، ابحث عن أي معلومة أو خبر تقني أو خلفية مهمة تساعد المستخدم باجتماعاته اليوم (3 نقاط سريعة مع المصادر).',
        {
          hop: 2,
          speakOverride: false,
          recentHuddleOverride: [
            { by: 'وكيل الإيميلات', text: emailRes.cleanText },
            { by: 'مساعد الاجتماعات', text: meetRes.cleanText }
          ]
        }
      )
      if (!mountedRef.current || resRes.canceled) return

      const edRes = await invokeSingleAgent(
        'editor',
        getStandupAgent('editor').morningPrompt + ' طلّع مسودات الإيميلات الضرورية عبر [[ACTION:email_draft|...]] وخطة البديل إذا في شي متأخر.',
        {
          hop: 2,
          speakOverride: false,
          recentHuddleOverride: [
            { by: 'وكيل الإيميلات', text: emailRes.cleanText },
            { by: 'مساعد الاجتماعات', text: meetRes.cleanText },
            { by: 'الباحث', text: resRes.cleanText }
          ]
        }
      )
      if (!mountedRef.current || edRes.canceled) return

      const digest = [
        `• الإيميلات: ${emailRes.cleanText.slice(0, 260)}`,
        `• المواعيد والأولويات: ${meetRes.cleanText.slice(0, 260)}`,
        `• البحث: ${resRes.cleanText.slice(0, 220)}`,
        `• التحرير والبدائل: ${edRes.cleanText.slice(0, 260)}`
      ].join('\n')

      const updatedCfg = await window.api.standup.saveConfig(projectId || null, {
        lastBrief: digest,
        lastBriefAt: Date.now()
      })
      if (mountedRef.current) {
        setRoomCfg(updatedCfg)
        setNotice({ kind: 'ok', text: '✅ الفريق خلّص التحضير والتنسيق! اضغط «🎙️ اسمع الإحاطة» أو اسأل أي سؤال.' })
      }
    } finally {
      if (mountedRef.current) setPrepBusy(false)
    }
  }

  // Play all populated agent tiles sequentially in each agent's own Shami voice
  const playTeamBriefing = async (): Promise<void> => {
    const readyAgents = STANDUP_AGENTS.filter((a) => tilesRef.current[a.id].latestText.trim())
    if (!readyAgents.length) {
      setNotice({ kind: 'err', text: 'اضغط «☀️ حضّر الاجتماع» أولاً لتجهيز تقارير الوكلاء.' })
      return
    }
    stopAudio()
    const myBriefToken = briefingTokenRef.current
    setBriefingVoiceBusy(true)
    try {
      for (const a of readyAgents) {
        if (!mountedRef.current || briefingTokenRef.current !== myBriefToken) break
        await speakForAgent(a.id, `${a.nameAr}: ${tilesRef.current[a.id].latestText}`)
      }
    } finally {
      if (mountedRef.current && briefingTokenRef.current === myBriefToken) setBriefingVoiceBusy(false)
    }
  }

  const togglePushToTalk = async (): Promise<void> => {
    if (pttRef.current) {
      pttRef.current.stop()
      return
    }
    if (liveOnRef.current) stopLive()
    stopAudio() // barge-in!
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      const mr = new MediaRecorder(stream)
      const chunks: Blob[] = []
      mr.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        pttRef.current = null
        if (mountedRef.current) setPttRec(false)
        if (!chunks.length) return
        if (mountedRef.current) setTranscribing(true)
        try {
          const blob = new Blob(chunks, { type: 'audio/webm' })
          const r = await window.api.voice.transcribe(await blob.arrayBuffer())
          const txt = r.ok ? (r.text ?? '').trim() : ''
          if (!txt) {
            setNotice({ kind: 'err', text: r.error || 'ما قدر يسمع كلام واضح، جرّب تاني.' })
            return
          }
          await handleSendText(txt)
        } finally {
          if (mountedRef.current) setTranscribing(false)
        }
      }
      pttRef.current = mr
      mr.start()
      setPttRec(true)
      setNotice(null)
    } catch {
      setNotice({ kind: 'err', text: 'تعذّر فتح الميكروفون. تأكد من صلاحية المايك.' })
    }
  }

  const listenOnce = async (): Promise<string> => {
    const stream = liveStreamRef.current
    if (!stream) return ''
    const ctx = new AudioContext()
    const an = ctx.createAnalyser()
    an.fftSize = 1024
    ctx.createMediaStreamSource(stream).connect(an)
    const buf = new Float32Array(an.fftSize)
    const level = (): number => {
      an.getFloatTimeDomainData(buf)
      let sum = 0
      for (const v of buf) sum += v * v
      return Math.sqrt(sum / buf.length)
    }
    const mr = new MediaRecorder(stream)
    const chunks: Blob[] = []
    mr.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    mr.start(250)
    const t0 = Date.now()
    let floor = 0
    let n = 0
    let voiced = 0
    let speechAt = 0
    let lastVoice = 0
    while (liveOnRef.current && mountedRef.current) {
      await new Promise((r) => setTimeout(r, 60))
      const lvl = level()
      const now = Date.now()
      if (now - t0 < 400) {
        floor = (floor * n + lvl) / (n + 1)
        n++
        continue
      }
      const thr = Math.max(0.02, floor * 2.5)
      if (lvl > thr) {
        voiced += 60
        lastVoice = now
        if (!speechAt && voiced >= 180) speechAt = now
      } else if (!speechAt) {
        voiced = 0
      }
      if (speechAt && now - lastVoice > 1250) break
      if (speechAt && now - speechAt > 45000) break
      if (!speechAt && now - t0 > 25000) break
    }
    await new Promise<void>((r) => {
      mr.onstop = () => r()
      try {
        mr.stop()
      } catch {
        r()
      }
    })
    void ctx.close()
    if (!speechAt || !liveOnRef.current || !chunks.length) return ''
    const blob = new Blob(chunks, { type: 'audio/webm' })
    const res = await window.api.voice.transcribe(await blob.arrayBuffer())
    return res.ok ? (res.text ?? '').trim() : ''
  }

  const toggleLiveMeeting = async (): Promise<void> => {
    if (liveOnRef.current) {
      stopLive()
      stopAudio()
      return
    }
    if (pttRef.current) pttRef.current.stop()
    stopAudio()
    try {
      liveStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch {
      setNotice({ kind: 'err', text: 'تعذّر فتح الميكروفون للاجتماع المستمر.' })
      return
    }
    liveOnRef.current = true
    void window.api.voice.warm()
    setNotice(null)
    while (liveOnRef.current && mountedRef.current) {
      setLivePhase('listen')
      const txt = await listenOnce()
      if (!liveOnRef.current || !mountedRef.current) break
      if (txt.length < 3) continue
      setLivePhase('think')
      await handleSendText(txt)
    }
    if (mountedRef.current) setLivePhase('')
  }

  const runActionCard = async (card: StandupActionCard): Promise<void> => {
    if (card.kind === 'todo') {
      await window.api.todo.op({ op: 'add', lines: [card.title] })
      setDoneActions((d) => ({ ...d, [card.id]: '✅ أضيفت لقائمة المهام' }))
      return
    }
    if (card.kind === 'email_draft') {
      setDoneActions((d) => ({ ...d, [card.id]: '📨 عم ينبعت عبر وكيل الإيميلات…' }))
      const prompt =
        `المستخدم وافق صراحة الآن على إرسال الإيميل التالي:\nالعنوان: ${card.title}\n` +
        (card.body ? `المحتوى المقترح:\n${card.body}\n` : '') +
        'نفّذ الإرسال فعلياً بأدوات البريد وأكّد للمستخدم النتيجة.'
      const prevPinned = pinnedTarget
      setPinnedTarget('email')
      await invokeSingleAgent('email', prompt)
      setPinnedTarget(prevPinned)
      setDoneActions((d) => ({ ...d, [card.id]: '✅ تم تسليم طلب الإرسال' }))
    }
  }

  const appendToProjectState = async (): Promise<void> => {
    if (!projectId) return
    const summaryLines = entries
      .filter((e) => e.kind === 'agent')
      .slice(-6)
      .map((e) => `- **${e.speakerName}**: ${e.text.replace(/\s+/g, ' ').trim().slice(0, 220)}`)
    const memLines = roomCfg.memories.slice(-6).map((m) => `- [${m.key}]: ${m.value}`)
    const block = [...summaryLines, ...(memLines.length ? ['\n**الذاكرة المشتركة:**', ...memLines] : [])].join('\n')
    if (!block.trim()) {
      setNotice({ kind: 'err', text: 'ما في نتائج اجتماع لحفظها بـ STATE.md بعد.' })
      return
    }
    const r = await window.api.standup.appendState(projectId, block)
    if (!r.ok) {
      setNotice({ kind: 'err', text: r.error || 'فشل تحديث STATE.md' })
      return
    }
    setNotice({ kind: 'ok', text: `تم إضافة ملخص الاجتماع إلى ${r.path}`, path: r.path })
  }

  const exportMinutes = async (format: 'docx' | 'md'): Promise<void> => {
    const transcript = formatStandupTranscript(entries)
    if (!transcript) {
      setNotice({ kind: 'err', text: 'ما في محادثة بعد لتصدير محضر الاجتماع.' })
      return
    }
    const res = await window.api.minutes.export({
      text: transcript,
      title: activeProject ? `اجتماع فريق — ${activeProject.name}` : 'اجتماع الفريق الصباحي',
      format,
      isTranscript: true
    })
    if (!res.ok || !res.path) {
      setNotice({ kind: 'err', text: res.error || 'تعذّر إنشاء محضر الاجتماع.' })
      return
    }
    setNotice({ kind: 'ok', text: `تم حفظ محضر الاجتماع: ${res.path}`, path: res.path })
  }

  const saveConversation = async (): Promise<void> => {
    if (!entries.length) {
      setNotice({ kind: 'err', text: 'ما في رسائل للحفظ بعد.' })
      return
    }
    const msgs = entries
      .filter((e) => e.kind === 'user' || e.kind === 'agent')
      .map((e) => ({
        role: (e.speaker === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
        content: e.speaker === 'user' ? e.text : `**${e.speakerName}:**\n${e.text}`,
        at: e.at
      }))
    const saved = await window.api.conversations.save({ messages: msgs, projectId: projectId || null })
    setNotice({ kind: 'ok', text: `انحفظت الجلسة في قائمة المحادثات (${saved.title}).` })
    onOpenConv?.(saved.id)
  }

  const addManualMemory = async (): Promise<void> => {
    if (!memKey.trim() || !memVal.trim()) return
    await persistMemories([{ key: memKey.trim(), value: memVal.trim() }], 'أنت')
    setMemKey('')
    setMemVal('')
  }

  const removeMemory = async (id: string): Promise<void> => {
    const next = roomCfg.memories.filter((m) => m.id !== id)
    const saved = await window.api.standup.saveConfig(projectId || null, { memories: next })
    if (mountedRef.current) setRoomCfg(saved)
  }

  const savePrepModal = async (): Promise<void> => {
    const saved = await window.api.standup.saveConfig(projectId || null, {
      instructions: draftInstructions,
      autoPrepEnabled: draftAutoPrep,
      autoPrepTime: draftAutoTime
    })
    setRoomCfg(saved)
    setPrepModalOpen(false)
    setNotice({
      kind: 'ok',
      text: saved.autoPrepEnabled
        ? `تم حفظ تعليمات الصباح وجدولة التحضير اليومي الساعة ${saved.autoPrepTime}.`
        : 'تم حفظ تعليمات التحضير الصباحي.'
    })
  }

  const cancelAll = (): void => {
    if (busyTabRef.current) void window.api.cancelChat(busyTabRef.current)
    stopAudio()
    stopLive()
    setBusyAgent(null)
    setPrepBusy(false)
  }

  const isWaveActive = pttRec || livePhase === 'listen' || !!speakingAgent
  const activeAgentSpec = speakingAgent ? getStandupAgent(speakingAgent) : busyAgent ? getStandupAgent(busyAgent) : null

  return (
    <PageShell
      title="غرفة اجتماع الفريق الصباحي"
      subtitle="فريق وكلاء مترابط بأدوات Nerve الفعلية: بينسّقوا مع بعض، بيقرأوا من ذاكرة المشروع المشتركة، وبيحكوا بأصوات شامية مختلفة."
      action={
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip cls={pttRec || livePhase === 'listen' ? 'bg-danger/15 text-danger' : 'bg-secondary/15 text-secondary'}>
            <span className={`h-2 w-2 rounded-full ${isWaveActive || !!busyAgent ? 'animate-pulse bg-current' : 'bg-current'}`} />
            {pttRec || livePhase === 'listen' ? 'مباشر · عم يسمع' : speakingAgent ? `يتكلم: ${getStandupAgent(speakingAgent).nameAr}` : busyAgent ? `يشتغل: ${getStandupAgent(busyAgent).nameAr}` : 'مباشر'}
          </Chip>
          <button
            type="button"
            disabled={!!busyAgent || prepBusy}
            onClick={() => void runCoordinatedPrep()}
            className={primaryBtn + ' flex items-center gap-1.5 py-1.5 text-xs'}
          >
            {prepBusy ? <Loader2 size={14} className="animate-spin" /> : <Sun size={14} />}
            حضّر الاجتماع
          </button>
          <button
            type="button"
            disabled={!!busyAgent || prepBusy}
            onClick={() => (briefingVoiceBusy || speakingAgent ? stopAudio() : void playTeamBriefing())}
            className={ghostBtn + ' flex items-center gap-1 border border-outline py-1.5 text-xs'}
          >
            <Volume2 size={13} />
            {briefingVoiceBusy || speakingAgent ? 'إيقاف الصوت' : 'اسمع الإحاطة'}
          </button>
          <button type="button" onClick={() => void exportMinutes('docx')} className={ghostBtn + ' flex items-center gap-1 border border-outline py-1.5 text-xs'}>
            <FileText size={13} /> Word
          </button>
          <button type="button" onClick={() => void exportMinutes('md')} className={ghostBtn + ' border border-outline py-1.5 text-xs'}>
            MD
          </button>
          {projectId && (
            <button type="button" onClick={() => void appendToProjectState()} className={ghostBtn + ' flex items-center gap-1 border border-outline py-1.5 text-xs'}>
              <Pin size={13} /> حدّث STATE.md
            </button>
          )}
          <button type="button" onClick={() => void saveConversation()} className={ghostBtn + ' flex items-center gap-1 border border-outline py-1.5 text-xs'}>
            <MessageSquarePlus size={13} /> حفظ
          </button>
        </div>
      }
    >
      {/* Two-Column Split Layout matching mockup (RTL: Right Rail + Left Main Conversational Stage) */}
      <div className="flex flex-col gap-3 lg:flex-row">
        {/* RIGHT PARTICIPANTS RAIL */}
        <aside className="flex w-full shrink-0 flex-col gap-3 lg:w-[295px]">
          <div className={cardCls + ' space-y-2.5 p-3.5'}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-secondary/20 text-secondary">
                  <Users size={15} />
                </span>
                <span className="text-sm font-bold">فريق وكلاء</span>
              </div>
              <span className="text-[11px] text-muted">المشاركون (4)</span>
            </div>

            <div className="space-y-2">
              {STANDUP_AGENTS.map((agent) => {
                const Icon = AGENT_ICON[agent.id]
                const tile = tiles[agent.id]
                const isBusy = busyAgent === agent.id
                const isSpeaking = speakingAgent === agent.id
                const isPinned = pinnedTarget === agent.id
                return (
                  <div
                    key={agent.id}
                    className="rounded-2xl border bg-bg/65 p-2.5 transition-all"
                    style={{
                      borderColor: isSpeaking || isBusy ? agent.accent : isPinned ? `${agent.accent}99` : undefined,
                      boxShadow: isSpeaking ? `0 0 0 1px ${agent.accent}, 0 8px 24px -10px ${agent.accent}` : undefined
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setPinnedTarget((cur) => (cur === agent.id ? 'auto' : agent.id))}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
                        title="اضغط لتثبيت الكلام مع هذا الوكيل أو الرجوع للتوجيه التلقائي"
                      >
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                          style={{ backgroundColor: agent.accent }}
                        >
                          <Icon size={16} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-bold">{agent.nameAr}</span>
                            {isPinned && (
                              <span className="rounded-full px-1.5 py-0.5 text-[9px] font-semibold text-white" style={{ backgroundColor: agent.accent }}>
                                موجّه
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[10px] text-muted">{agent.roleAr}</div>
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={!!busyAgent || prepBusy}
                        onClick={() => void handleSendText(agent.quickPrompt, `${agent.quickLabel} (${agent.nameAr})`)}
                        title={agent.quickLabel}
                        className="rounded-full p-1 text-muted hover:bg-surface2 hover:text-fg disabled:opacity-40"
                      >
                        <Sparkles size={13} style={{ color: agent.accent }} />
                      </button>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px]">
                      <span
                        className="flex items-center gap-1 truncate font-medium"
                        style={{ color: isSpeaking || isBusy ? agent.accent : undefined }}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${isSpeaking || isBusy ? 'animate-pulse bg-current' : 'bg-muted/60'}`} />
                        {isSpeaking
                          ? 'يتكلم الآن'
                          : isBusy
                            ? tile.tools.length
                              ? `يشتغل: ${tile.tools[tile.tools.length - 1]}`
                              : tile.progress || 'يشتغل…'
                            : tile.latestText
                              ? 'جاهز · عنده ملخص'
                              : 'ينتظر'}
                      </span>
                      {tile.latestText && !isBusy && (
                        <button
                          type="button"
                          onClick={() => (isSpeaking ? stopAudio() : void speakForAgent(agent.id, tile.latestText))}
                          className="text-muted hover:text-fg"
                          title="اسمع آخر رد"
                        >
                          {isSpeaking ? '⏹️' : '🔊'}
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Router Card */}
          <div className={cardCls + ' space-y-2 p-3.5 text-xs'}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-fg">الموجّه (Router)</span>
              {pinnedTarget !== 'auto' && (
                <button type="button" onClick={() => setPinnedTarget('auto')} className="rounded-full border border-outline px-2 py-0.5 text-[10px] hover:bg-surface2">
                  تلقائي
                </button>
              )}
            </div>
            <p className="text-[11px] text-muted">
              {pinnedTarget === 'auto'
                ? 'يختار الوكيل المناسب حسب الطلب ويحافظ على تسليم المهام بين الفريق.'
                : `موجّه حالياً إلى ${getStandupAgent(pinnedTarget).nameAr} يدوياً.`}
            </p>
            <div className="flex items-center justify-between gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setRunMode((m) => (m === 'auto' ? 'free' : 'auto'))}
                className="rounded-full border border-outline bg-bg/70 px-2.5 py-1 text-[11px] hover:bg-surface2"
              >
                {activeProject?.confidential
                  ? '🔒 حماية سري (قوي)'
                  : runMode === 'free'
                    ? '🟢 مجاني قوي'
                    : '⚡ نماذج قوية (Orchestrator)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (autoSpeak) stopAudio()
                  setAutoSpeak((s) => !s)
                }}
                className={`rounded-full border px-2.5 py-1 text-[11px] ${
                  autoSpeak ? 'border-primary/40 bg-primary/15 text-primary' : 'border-outline text-muted'
                }`}
              >
                {autoSpeak ? <Volume2 size={12} /> : <VolumeX size={12} />}
              </button>
            </div>
          </div>

          {/* Shared Team Memory Card */}
          <div className={cardCls + ' space-y-2 p-3.5 text-xs'}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-secondary">✦ الذاكرة المشتركة</span>
              <span className="text-[10px] text-muted">{roomCfg.memories.length}</span>
            </div>
            <p className="text-[10px] text-muted">ملف واحد يقرأ منه كل الوكلاء ويكتبون فيه تلقائياً</p>
            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
              {roomCfg.memories.length === 0 ? (
                <span className="text-[11px] text-muted">لسا ما انحفظت حقائق بهالمجال.</span>
              ) : (
                roomCfg.memories.map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1 rounded-full border border-outline bg-bg/70 px-2.5 py-1 text-[10px]"
                    title={`بواسطة: ${m.by}`}
                  >
                    <strong className="text-secondary">{m.key}:</strong>
                    <span className="max-w-[140px] truncate">{m.value}</span>
                    <button type="button" onClick={() => void removeMemory(m.id)} aria-label="حذف" className="text-muted hover:text-danger">
                      <X size={10} />
                    </button>
                  </span>
                ))
              )}
            </div>
            <div className="flex items-center gap-1 pt-1">
              <input
                value={memKey}
                onChange={(e) => setMemKey(e.target.value)}
                placeholder="مفتاح…"
                className={inputCls + ' w-20 px-2 py-1 text-[11px]'}
              />
              <input
                value={memVal}
                onChange={(e) => setMemVal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void addManualMemory()
                }}
                placeholder="معلومة للفريق…"
                className={inputCls + ' min-w-0 flex-1 px-2 py-1 text-[11px]'}
              />
              <button type="button" onClick={() => void addManualMemory()} className="rounded-full border border-outline p-1 hover:bg-surface2" title="إضافة للذاكرة المشتركة">
                <Plus size={12} />
              </button>
            </div>
          </div>
        </aside>

        {/* MAIN CONVERSATIONAL STAGE */}
        <section className="flex min-w-0 flex-1 flex-col gap-3">
          {/* Top Meeting & Project Pulse Strip */}
          <div className={cardCls + ' space-y-2.5 p-3.5'}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold">
                    اجتماع: {activeProject ? activeProject.name : 'الفريق الصباحي العام'}
                  </h3>
                  {activeProject?.confidential && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold text-warning">
                      <Lock size={10} /> مشروع سري
                    </span>
                  )}
                  <span className="text-[11px] text-muted" dir="ltr">
                    4 وكلاء · {formatDuration(sessionSec)}
                  </span>
                </div>
                {projectBrief && (
                  <p className="mt-1 line-clamp-1 text-[11px] text-muted">
                    {projectBrief.gitBranch ? `(${projectBrief.gitBranch}) ` : ''}
                    {projectBrief.stateSummary || 'المشروع متصل — كل الوكلاء عندهم وصول لملفاته وحالته.'}
                    {projectBrief.pendingTasks.length > 0 ? ` · ${projectBrief.pendingTasks.length} مهام عالقة` : ''}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <FolderOpen size={13} className="text-muted" />
                  <select
                    aria-label="المشروع النشط"
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className={inputCls + ' w-auto py-1 text-xs'}
                  >
                    <option value="">بدون مشروع (عام)</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.confidential ? ' 🔒' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setDraftInstructions(roomCfg.instructions)
                    setDraftAutoPrep(roomCfg.autoPrepEnabled)
                    setDraftAutoTime(roomCfg.autoPrepTime)
                    setPrepModalOpen(true)
                  }}
                  className="flex items-center gap-1.5 rounded-full border border-outline bg-bg/70 px-3 py-1 font-medium hover:bg-surface2"
                >
                  <Settings2 size={13} className="text-primary" />
                  تعليمات الصباح
                  {roomCfg.autoPrepEnabled && (
                    <span className="rounded-full bg-success/15 px-1.5 py-0.5 text-[10px] text-success" dir="ltr">
                      <Clock size={9} className="inline" /> {roomCfg.autoPrepTime}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {(roomCfg.instructions || roomCfg.lastBriefAt) && (
              <div className="flex flex-wrap items-center gap-2 border-t border-outline/60 pt-2 text-[11px] text-muted">
                {roomCfg.instructions && (
                  <span className="truncate">
                    📋 <strong className="text-fg">تعليمات التحضير:</strong> {roomCfg.instructions}
                  </span>
                )}
                {roomCfg.lastBriefAt && (
                  <span className="ms-auto shrink-0 text-[10px]">
                    🕒 آخر تحضير: {new Date(roomCfg.lastBriefAt).toLocaleString('ar', { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                )}
              </div>
            )}
          </div>

          {notice && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2 text-xs ${
                notice.kind === 'ok' ? 'border-success/40 bg-success/10 text-success' : 'border-danger/40 bg-danger/10 text-danger'
              }`}
            >
              <span>{notice.text}</span>
              {notice.path && (
                <button
                  type="button"
                  onClick={() => void window.api.files.open(notice.path!)}
                  className="rounded-full border border-current px-3 py-0.5 font-semibold hover:opacity-80"
                >
                  فتح الملف
                </button>
              )}
            </div>
          )}

          {/* Interleaved Conversational Feed + Router/Handoff Pills */}
          <div className={cardCls + ' flex min-h-[340px] flex-1 flex-col justify-between p-4'}>
            <div className="mb-2 flex items-center justify-between gap-2 border-b border-outline/60 pb-2 text-xs">
              <span className="font-semibold text-muted">حوار الفريق المباشر</span>
              {entries.length > 0 && (
                <button
                  type="button"
                  disabled={!!busyAgent || prepBusy}
                  onClick={() => {
                    setEntries([])
                    setTiles(emptyTiles())
                    setActions([])
                    setDoneActions({})
                    setSessionSec(0)
                    setLastSpeaker(null)
                  }}
                  className="flex items-center gap-1 text-muted hover:text-danger disabled:opacity-40"
                >
                  <Trash2 size={12} /> جلسة جديدة
                </button>
              )}
            </div>

            <div className="max-h-[420px] min-h-[260px] flex-1 space-y-3 overflow-y-auto pe-1">
              {entries.length === 0 && !busyAgent && (
                <div className="flex h-full min-h-[220px] flex-col items-center justify-center gap-2 text-center text-xs text-muted">
                  <Sparkles size={22} className="text-secondary" />
                  <p className="max-w-md leading-relaxed">
                    اضغط <strong className="text-fg">«☀️ حضّر الاجتماع»</strong> ليشتغل الفريق مع بعض (الإيميلات ← المواعيد ← البحث ← المحرّر) ويجهّزوا الإحاطة والذاكرة المشتركة، أو اضغط <strong className="text-fg">زر الصوت</strong> تحت واحكي معهم فوراً.
                  </p>
                </div>
              )}

              {entries.map((e) => {
                if (e.kind === 'route' || e.kind === 'handoff') {
                  return (
                    <div key={e.id} className="flex justify-center">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-secondary/50 bg-secondary/10 px-3.5 py-1 text-[11px] font-medium text-secondary">
                        {e.kind === 'handoff' ? '🤝 ' : ''}
                        {e.text}
                      </span>
                    </div>
                  )
                }

                if (e.kind === 'user' || e.speaker === 'user') {
                  return (
                    <div key={e.id} className="flex flex-col items-start">
                      <span className="mb-1 text-[10px] text-muted">أنت</span>
                      <div className="max-w-[85%] rounded-2xl bg-gradient-to-l from-secondary to-primary px-4 py-2.5 text-xs leading-relaxed text-white shadow-sm">
                        {e.text}
                      </div>
                    </div>
                  )
                }

                const spec = getStandupAgent(e.speaker)
                const Icon = AGENT_ICON[e.speaker]
                const isSpeakingNow = speakingAgent === e.speaker && tiles[e.speaker].latestText === e.text
                return (
                  <div key={e.id} className="flex flex-col items-end">
                    <div className="mb-1 flex items-center gap-2 text-[11px]">
                      <span className="text-muted">
                        {new Date(e.at).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <span className="font-bold" style={{ color: spec.accent }}>
                        {spec.nameAr}
                      </span>
                      <span className="flex h-5 w-5 items-center justify-center rounded-lg text-white" style={{ backgroundColor: spec.accent }}>
                        <Icon size={11} />
                      </span>
                    </div>
                    <div
                      className="max-w-[88%] rounded-2xl border bg-bg/85 px-4 py-3 text-xs leading-relaxed shadow-sm"
                      style={{ borderColor: isSpeakingNow ? spec.accent : undefined }}
                    >
                      <Markdown text={e.text} />
                      <FileChips text={e.text} />
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-outline/50 pt-1.5 text-[10px] text-muted">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {e.tools?.map((t) => (
                            <span key={t} className="rounded-full bg-surface2 px-2 py-0.5 font-mono" dir="ltr">
                              ✓ {t}
                            </span>
                          ))}
                          {!!e.savedMemoryKeys?.length && (
                            <span className="rounded-full bg-secondary/15 px-2 py-0.5 text-secondary">
                              ✦ حفظ بالذاكرة: {e.savedMemoryKeys.join('، ')}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => (isSpeakingNow ? stopAudio() : void speakForAgent(spec.id, e.text))}
                          className="rounded-full border border-outline px-2 py-0.5 hover:bg-surface2 hover:text-fg"
                        >
                          {isSpeakingNow ? '⏹️ إيقاف' : '🔊 اسمع'}
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}

              {/* Live streaming bubble while active agent works */}
              {busyAgent && (
                <div className="flex flex-col items-end">
                  <div className="mb-1 flex items-center gap-2 text-[11px]">
                    <span className="font-bold" style={{ color: getStandupAgent(busyAgent).accent }}>
                      {getStandupAgent(busyAgent).nameAr} · يشتغل الآن
                    </span>
                    <Loader2 size={12} className="animate-spin" style={{ color: getStandupAgent(busyAgent).accent }} />
                  </div>
                  <div
                    className="max-w-[88%] rounded-2xl border bg-bg/75 px-4 py-3 text-xs leading-relaxed"
                    style={{ borderColor: getStandupAgent(busyAgent).accent }}
                  >
                    {tiles[busyAgent].streamText ? (
                      <Markdown text={tiles[busyAgent].streamText} />
                    ) : (
                      <span className="text-muted">{tiles[busyAgent].progress || 'عم يجهّز الرد…'}</span>
                    )}
                    {tiles[busyAgent].tools.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
                        {tiles[busyAgent].tools.map((t) => (
                          <span key={t} className="rounded-full bg-surface2 px-2 py-0.5 font-mono" dir="ltr">
                            🔧 {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Inline Action Approval Cards */}
              {actions.length > 0 && (
                <div className="space-y-2 border-t border-outline/60 pt-2">
                  {actions.map((act) => {
                    const statusText = doneActions[act.id]
                    return (
                      <div key={act.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/35 bg-primary/10 px-3.5 py-2.5 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-fg">
                            {act.kind === 'email_draft' ? '✉️ مسودة إيميل جاهزة للموافقة: ' : '📌 مهمة مقترحة: '}
                            {act.title}
                          </div>
                          {act.body && <div className="mt-0.5 line-clamp-2 text-[11px] text-muted">{act.body}</div>}
                          {statusText && <div className="mt-1 text-[11px] font-semibold text-success">{statusText}</div>}
                        </div>
                        {!statusText && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void runActionCard(act)}
                              className="flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-white hover:opacity-90"
                            >
                              <Check size={12} /> {act.kind === 'email_draft' ? 'ابعت الإيميل' : 'أضف للـ Todo'}
                            </button>
                            {act.kind === 'email_draft' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPinnedTarget('editor')
                                  setShowTextDock(true)
                                  setInput(`عدّل مسودة "${act.title}": `)
                                }}
                                className="rounded-full border border-outline bg-surface px-2.5 py-1 text-[11px] hover:bg-surface2"
                              >
                                ✏️ عدّل
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setActions((prev) => prev.filter((x) => x.id !== act.id))}
                              className="rounded-full p-1 text-muted hover:text-danger"
                              title="تجاهل"
                            >
                              <X size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              <div ref={feedBottomRef} />
            </div>
          </div>

          {/* BOTTOM VOICE-FIRST WAVEFORM DOCK */}
          <div className={cardCls + ' space-y-2.5 p-3'}>
            <div className="flex items-center justify-between gap-3">
              {/* Glowing Voice Orb + Live Toggle */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!!busyAgent || prepBusy || transcribing}
                  onClick={() => void togglePushToTalk()}
                  title={pttRec ? 'أوقف وأرسل الكلام' : 'اضغط واحكي (Google Fast STT)'}
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white transition-all ${
                    pttRec
                      ? 'animate-pulse bg-danger shadow-[0_0_24px_rgba(239,68,68,0.65)]'
                      : 'bg-gradient-to-br from-secondary to-primary shadow-[0_0_22px_rgba(0,180,216,0.45)] hover:scale-105'
                  }`}
                >
                  {pttRec ? <MicOff size={20} /> : <Mic size={20} />}
                </button>
                <button
                  type="button"
                  disabled={prepBusy}
                  onClick={() => void toggleLiveMeeting()}
                  title="اجتماع حيّ مستمر (استماع ونطق متواصل)"
                  className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                    livePhase ? 'border-secondary bg-secondary text-white' : 'border-outline bg-bg/70 hover:bg-surface2'
                  }`}
                >
                  <Radio size={13} className={livePhase === 'listen' ? 'animate-pulse' : ''} />
                  {livePhase ? 'إيقاف الحيّ' : 'حيّ مستمر'}
                </button>
              </div>

              {/* Animated Waveform Centerpiece */}
              <div className="flex min-w-0 flex-1 flex-col items-center justify-center">
                <div className="flex h-9 items-center justify-center gap-1">
                  {WAVE_HEIGHTS.map((h, i) => (
                    <span
                      key={i}
                      className={`w-1 rounded-full bg-gradient-to-t from-secondary to-primary transition-all duration-150 ${
                        isWaveActive ? 'animate-pulse' : 'opacity-45'
                      }`}
                      style={{
                        height: isWaveActive ? `${Math.max(8, Math.min(36, h))}px` : `${Math.max(5, Math.round(h * 0.4))}px`,
                        animationDelay: `${(i % 6) * 70}ms`
                      }}
                    />
                  ))}
                </div>
                <span className="text-[11px] text-muted">
                  {transcribing
                    ? '⚡ عم يحلّل صوتك عبر Google / Gemini…'
                    : pttRec
                      ? '🎙️ عم يسمعلك — اضغط الزر مرة تانية للإرسال'
                      : livePhase === 'listen'
                        ? '🗣️ عم يسمع تلقائياً — احكي مباشرة…'
                        : activeAgentSpec
                          ? `${activeAgentSpec.nameAr} ${speakingAgent ? 'عم يحكي…' : 'عم يشتغل…'}`
                          : 'اضغط للتحدث · أو اكتب رسالة للفريق'}
                </span>
              </div>

              {/* Keyboard Toggle + Stop Button */}
              <div className="flex items-center gap-1.5">
                {(busyAgent || prepBusy || speakingAgent) && (
                  <button
                    type="button"
                    onClick={cancelAll}
                    className="flex items-center gap-1 rounded-full bg-danger px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Square size={12} /> إيقاف
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowTextDock((v) => !v)}
                  className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs ${
                    showTextDock ? 'border-primary/40 bg-primary/15 text-primary' : 'border-outline bg-bg/70 hover:bg-surface2'
                  }`}
                >
                  <Keyboard size={14} /> نص
                </button>
              </div>
            </div>

            {showTextDock && (
              <div className="flex flex-wrap items-center gap-2 border-t border-outline/60 pt-2">
                <select
                  aria-label="توجيه الرسالة لوكيل"
                  value={pinnedTarget}
                  onChange={(e) => setPinnedTarget(e.target.value as StandupAgentId | 'auto')}
                  className={inputCls + ' w-auto py-1.5 text-xs'}
                >
                  <option value="auto">🎯 الموجّه التلقائي</option>
                  {STANDUP_AGENTS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nameAr}
                    </option>
                  ))}
                </select>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      void handleSendText(input)
                    }
                  }}
                  placeholder="اكتب طلبك للفريق (مثلاً: جهّزلي ملخص عن عميل كذا وشيك إذا بعت إيميل)…"
                  className={inputCls + ' min-w-[220px] flex-1 py-1.5 text-xs'}
                />
                <button
                  type="button"
                  disabled={!input.trim() || !!busyAgent || prepBusy || transcribing}
                  onClick={() => void handleSendText(input)}
                  className={primaryBtn + ' flex items-center gap-1 py-1.5 text-xs'}
                >
                  <Send size={13} /> إرسال
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Morning Instructions & Daily Auto-Prep Modal */}
      {prepModalOpen && (
        <Modal
          title={activeProject ? `تعليمات التحضير الصباحي — ${activeProject.name}` : 'تعليمات التحضير الصباحي (عام)'}
          onClose={() => setPrepModalOpen(false)}
        >
          <div className="space-y-3 text-xs">
            <p className="text-muted">
              اكتب شو بدك الفريق يجهّزه تلقائياً كل صبح قبل ما تدخل الاجتماع. رح يتسجّل بالذاكرة المشتركة لكل الوكلاء الأربعة بهالمشروع.
            </p>
            <textarea
              rows={5}
              value={draftInstructions}
              onChange={(e) => setDraftInstructions(e.target.value)}
              placeholder="مثال: افحص إيميلات مجلد Work، قارنها بمواعيد اليوم بالتقويم، وإذا ما وصل رد من العميل خلّي المحرّر يجهّز مسودة متابعة وخطة بديلة."
              className={inputCls}
            />
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-outline bg-bg/60 p-3">
              <label className="flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={draftAutoPrep}
                  onChange={(e) => setDraftAutoPrep(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                تشغيل التحضير التلقائي يومياً بالخلفية
              </label>
              <input
                type="time"
                dir="ltr"
                disabled={!draftAutoPrep}
                value={draftAutoTime}
                onChange={(e) => setDraftAutoTime(e.target.value)}
                className={inputCls + ' w-auto py-1 disabled:opacity-40'}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setPrepModalOpen(false)} className={ghostBtn}>
                إلغاء
              </button>
              <button type="button" onClick={() => void savePrepModal()} className={primaryBtn}>
                حفظ التعليمات
              </button>
            </div>
          </div>
        </Modal>
      )}
    </PageShell>
  )
}
