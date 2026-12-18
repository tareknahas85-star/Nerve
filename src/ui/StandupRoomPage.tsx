import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import {
  Check,
  Clock,
  FileText,
  FolderOpen,
  Keyboard,
  Loader2,
  Lock,
  MessageSquarePlus,
  Mic,
  MicOff,
  Pause,
  Pin,
  Play,
  Plus,
  Radio,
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
import { speechChunks } from '../core/speech-text'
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
import { Chip, PageShell, cardCls, ghostBtn, inputCls, primaryBtn } from './components/ui'
import { Markdown } from './Markdown'
import { FileChips } from './FileChips'
import { captureVoiceUtterance } from './voice-capture'
import {
  AGENT_ICON,
  WAVE_HEIGHTS,
  agentDisplayName,
  agentFromTabId,
  agentQuickLabel,
  agentRole,
  defaultRoomCfg,
  emptyTiles,
  formatDuration,
  type AgentLiveState,
  type ProjectBriefView
} from './standup/standup-ui-helpers'
import { StandupConfigModal } from './standup/StandupConfigModal'
import { useLang } from './language-context'

export function StandupRoomPage({ onOpenConv }: { onOpenConv?: (id: string) => void } = {}): ReactElement {
  const { isEn, tr } = useLang()
  const [projects, setProjects] = useState<ProjectInfo[]>([])
  const [projectId, setProjectId] = useState<string>('')
  const [scopePicked, setScopePicked] = useState(false)
  const [activeProjectHintId, setActiveProjectHintId] = useState('')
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
  const [busySec, setBusySec] = useState(0)
  const [speakingAgent, setSpeakingAgent] = useState<StandupAgentId | null>(null)
  const [speechLoading, setSpeechLoading] = useState(false)
  const [audioPaused, setAudioPaused] = useState(false)
  const [waveBars, setWaveBars] = useState<number[]>(() => WAVE_HEIGHTS.map((h) => Math.max(5, Math.round(h * 0.35))))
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
  const lastSpeakerRef = useRef<StandupAgentId | null>(lastSpeaker)
  const roomCfgRef = useRef<StandupProjectConfig>(roomCfg)
  const briefRef = useRef<ProjectBriefView | null>(projectBrief)
  const tilesRef = useRef(tiles)
  const mountedRef = useRef(true)

  useEffect(() => {
    entriesRef.current = entries
    lastSpeakerRef.current = lastSpeaker
    roomCfgRef.current = roomCfg
    briefRef.current = projectBrief
    tilesRef.current = tiles
  })

  const pttRef = useRef<MediaRecorder | null>(null)
  const pttAbortedRef = useRef(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const waveCtxRef = useRef<AudioContext | null>(null)
  const waveRafRef = useRef<number>(0)
  const speechTokenRef = useRef(0)
  const briefingTokenRef = useRef(0)
  const runTokenRef = useRef(0)
  const cancelAudioRef = useRef<(() => void) | null>(null)
  const liveOnRef = useRef(false)
  const liveStreamRef = useRef<MediaStream | null>(null)
  const busyTabRef = useRef<string | null>(null)
  const handleSendTextRef = useRef<(raw: string, displayOverride?: string) => Promise<void>>(async () => undefined)
  const liveToolsRef = useRef<Record<StandupAgentId, string[]>>({ email: [], research: [], meeting: [], editor: [] })
  const feedBottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void window.api.projects
      .list()
      .then((r) => {
        if (!mountedRef.current) return
        setProjects(r.projects)
        if (r.activeId) setActiveProjectHintId(r.activeId)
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
    if (!projectId) {
      return () => {
        alive = false
      }
    }
    void window.api.projects
      .brief(projectId)
      .then((b) => {
        if (!alive || !mountedRef.current) return
        setProjectBrief(b)
      })
      .catch(() => setProjectBrief(null))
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

  // Active agent elapsed timer while streaming/thinking
  useEffect(() => {
    if (!busyAgent) return
    const t0 = Date.now()
    const id = window.setInterval(() => setBusySec(Math.floor((Date.now() - t0) / 1000)), 1000)
    return () => {
      window.clearInterval(id)
      setBusySec(0)
    }
  }, [busyAgent])

  // Keep feed scrolled smoothly
  useEffect(() => {
    feedBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [entries.length, busyAgent])

  const calmWave = useMemo(() => WAVE_HEIGHTS.map((h) => Math.max(5, Math.round(h * 0.35))), [])

  const stopWaveMeter = useCallback(() => {
    if (waveRafRef.current) {
      window.cancelAnimationFrame(waveRafRef.current)
      waveRafRef.current = 0
    }
    const ctx = waveCtxRef.current
    waveCtxRef.current = null
    if (ctx) void ctx.close().catch(() => undefined)
    if (mountedRef.current) setWaveBars(calmWave)
  }, [calmWave])

  const updateWaveFromLevel = useCallback((lvl: number) => {
    if (!mountedRef.current) return
    const clamped = Math.max(0, Math.min(1, lvl))
    const t = Date.now() / 110
    setWaveBars(
      WAVE_HEIGHTS.map((base, i) => {
        const bell = 0.55 + 0.45 * Math.sin((i / (WAVE_HEIGHTS.length - 1)) * Math.PI)
        const ripple = 0.72 + 0.28 * Math.sin(t + i * 0.65)
        const activePx = Math.round((8 + (base - 6) * 0.85) * (0.25 + clamped * 1.15) * bell * ripple)
        return Math.max(6, Math.min(36, activePx))
      })
    )
  }, [])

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
    stopWaveMeter()
    if (mountedRef.current) {
      setAudioPaused(false)
      setSpeechLoading(false)
      setSpeakingAgent(null)
      setBriefingVoiceBusy(false)
    }
  }, [stopWaveMeter])

  const togglePause = useCallback((): void => {
    const a = audioRef.current
    if (!a) return
    if (a.paused) {
      void a.play().catch(() => undefined)
      setAudioPaused(false)
    } else {
      try {
        a.pause()
        setAudioPaused(true)
      } catch {
        /* ignore */
      }
    }
  }, [])

  const selectScope = useCallback((nextId: string): void => {
    setProjectId(nextId)
    if (!nextId) setProjectBrief(null)
    setScopePicked(true)
    setNotice(null)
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

  const playAudioUrl = useCallback(
    async (url: string, myToken: number): Promise<void> => {
      if (!mountedRef.current || myToken !== speechTokenRef.current) return
      await new Promise<void>((resolve) => {
        const a = new Audio(url)
        audioRef.current = a
        let finished = false
        let localCtx: AudioContext | null = null
        let localRaf = 0
        let localInterval = 0

        const cleanupMeters = (): void => {
          if (localRaf) window.cancelAnimationFrame(localRaf)
          if (localInterval) window.clearInterval(localInterval)
          if (localCtx) {
            if (waveCtxRef.current === localCtx) waveCtxRef.current = null
            void localCtx.close().catch(() => undefined)
            localCtx = null
          }
          if (waveRafRef.current === localRaf) waveRafRef.current = 0
        }

        const done = (): void => {
          if (finished) return
          finished = true
          cleanupMeters()
          if (audioRef.current === a) audioRef.current = null
          if (cancelAudioRef.current === done) cancelAudioRef.current = null
          resolve()
        }
        cancelAudioRef.current = done
        a.onended = done
        a.onerror = done

        const startMeterAndPlay = async (): Promise<void> => {
          let analyser: AnalyserNode | null = null
          try {
            const ctx = new AudioContext()
            if (ctx.state === 'suspended') await ctx.resume()
            if (ctx.state === 'running' && !finished && myToken === speechTokenRef.current) {
              const src = ctx.createMediaElementSource(a)
              const an = ctx.createAnalyser()
              an.fftSize = 64
              an.smoothingTimeConstant = 0.72
              src.connect(an)
              an.connect(ctx.destination)
              localCtx = ctx
              waveCtxRef.current = ctx
              analyser = an
            } else {
              void ctx.close().catch(() => undefined)
            }
          } catch {
            analyser = null
          }

          if (finished || myToken !== speechTokenRef.current) {
            done()
            return
          }

          if (analyser) {
            const bins = new Uint8Array(analyser.frequencyBinCount)
            const tick = (): void => {
              if (finished || !mountedRef.current || myToken !== speechTokenRef.current) return
              if (a.paused) {
                setWaveBars(calmWave)
                localRaf = window.requestAnimationFrame(tick)
                waveRafRef.current = localRaf
                return
              }
              analyser!.getByteFrequencyData(bins)
              let avg = 0
              const count = Math.min(16, bins.length)
              for (let i = 0; i < count; i++) avg += bins[i]
              avg = count ? avg / (count * 255) : 0
              setWaveBars(
                WAVE_HEIGHTS.map((_h, idx) => {
                  const mirror = Math.abs(idx - (WAVE_HEIGHTS.length - 1) / 2) / ((WAVE_HEIGHTS.length - 1) / 2)
                  const binIdx = Math.min(bins.length - 1, Math.floor(mirror * Math.min(12, bins.length - 1)))
                  const binNorm = bins[binIdx] / 255
                  const mix = Math.max(avg * 0.9, binNorm * 0.95)
                  return Math.max(6, Math.min(36, Math.round(7 + mix * 29)))
                })
              )
              localRaf = window.requestAnimationFrame(tick)
              waveRafRef.current = localRaf
            }
            localRaf = window.requestAnimationFrame(tick)
            waveRafRef.current = localRaf
          } else {
            localInterval = window.setInterval(() => {
              if (!finished) {
                if (a.paused) setWaveBars(calmWave)
                else updateWaveFromLevel(0.55)
              }
            }, 90)
          }

          void a.play().catch(done)
        }

        void startMeterAndPlay()
      })
    },
    [calmWave, updateWaveFromLevel]
  )

  const speakForAgent = useCallback(
    async (agentId: StandupAgentId, rawText: string): Promise<void> => {
      const spec = getStandupAgent(agentId)
      const noXml = rawText
        .replace(/<["']?(?:antml:)?invoke[\s\S]*?(?:<\/(?:antml:)?invoke>|<invoke\s*\/>|$)/gi, ' ')
        .replace(/<\/?(?:antml:)?(?:function_calls|parameter)[^>]*>/gi, ' ')
      const spoken = cleanForSpeech(noXml).slice(0, 900)
      if (!spoken) return
      stopAudio()
      const myToken = speechTokenRef.current
      if (mountedRef.current) {
        setSpeakingAgent(agentId)
        setSpeechLoading(true)
      }
      const first = speechChunks(spoken, 160)[0] ?? spoken
      const rest = first ? spoken.slice(first.length).trim() : ''
      const chunks = rest ? [first, ...speechChunks(rest, 280)] : [first]

      const fetchChunk = (chunk: string) =>
        window.api.voice.speak(chunk, {
          geminiVoice: spec.geminiVoice,
          edgeVoice: spec.edgeVoice,
          preferGemini: true
        })

      let notedFallback = false
      let nextFetch: ReturnType<typeof fetchChunk> | null = chunks.length ? fetchChunk(chunks[0]) : null
      try {
        for (let i = 0; i < chunks.length; i++) {
          if (!mountedRef.current || myToken !== speechTokenRef.current || !nextFetch) break
          const curFetch = nextFetch
          nextFetch = i + 1 < chunks.length ? fetchChunk(chunks[i + 1]) : null
          const res = await curFetch
          if (!mountedRef.current || myToken !== speechTokenRef.current) break
          if (!res.ok || !res.url) {
            if (res.error && !notedFallback && mountedRef.current) {
              notedFallback = true
              setNotice({ kind: 'err', text: tr(`تعذّر تشغيل الصوت: ${res.error}`, `Could not play audio: ${res.error}`) })
            }
            break
          }
          if (res.note && !notedFallback && mountedRef.current) {
            notedFallback = true
            setNotice({ kind: 'err', text: res.note })
          }
          if (mountedRef.current) setSpeechLoading(false)
          await playAudioUrl(res.url, myToken)
        }
      } finally {
        if (mountedRef.current && myToken === speechTokenRef.current) {
          setSpeechLoading(false)
          setSpeakingAgent((cur) => (cur === agentId ? null : cur))
          setWaveBars(calmWave)
        }
      }
    },
    [calmWave, playAudioUrl, stopAudio, tr]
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
      startAgentId: StandupAgentId,
      startPromptText: string,
      opts?: { hop?: number; speakOverride?: boolean; recentHuddleOverride?: { by: string; text: string }[] }
    ): Promise<{ cleanText: string; canceled: boolean }> => {
      const myRun = runTokenRef.current
      let agentId = startAgentId
      let promptText = startPromptText
      let recentOverride = opts?.recentHuddleOverride
      let lastCleanReply = ''

      for (let hop = opts?.hop ?? 0; hop <= 2; hop++) {
        if (!mountedRef.current || runTokenRef.current !== myRun) return { cleanText: lastCleanReply, canceled: true }
        const spec = getStandupAgent(agentId)
        const tabId = `standup-${agentId}`

        stopAudio()
        setLastSpeaker(agentId)
        setBusyAgent(agentId)
        busyTabRef.current = tabId
        liveToolsRef.current[agentId] = []
        setTiles((prev) => ({
          ...prev,
          [agentId]: { ...prev[agentId], streamText: '', progress: tr('عم يفكّر وينفّذ…', 'Thinking & running…'), tools: [] }
        }))

        const recentHuddle =
          recentOverride ??
          entriesRef.current
            .filter((e) => e.kind !== 'route' && e.kind !== 'handoff')
            .slice(-4)
            .map((e) => ({ by: e.speakerName, text: e.text }))
        recentOverride = undefined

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

        try {
          const res = await window.api.chat(fullPrompt, historyForModel, {
            tabId,
            projectId: projectId || null,
            mode: runMode === 'free' ? { kind: 'free' } : { kind: 'auto' },
            orchestrator: 'off',
            persona: spec.persona
          })
          if (!mountedRef.current) return { cleanText: lastCleanReply, canceled: true }
          if (res.cancelled) {
            const stopEntry: StandupEntry = {
              id: 'stop-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
              kind: 'route',
              speaker: agentId,
              speakerName: agentDisplayName(spec, isEn),
              text: tr(`⏹️ تم إيقاف رد ${spec.nameAr}`, `⏹️ Stopped ${spec.nameEn}'s reply`),
              at: Date.now()
            }
            entriesRef.current = [...entriesRef.current, stopEntry]
            setEntries((prev) => [...prev, stopEntry])
            setTiles((prev) => ({ ...prev, [agentId]: { ...prev[agentId], streamText: '', progress: '' } }))
            return { cleanText: lastCleanReply, canceled: true }
          }
          const raw = res.content?.trim() || tr('ما وصل رد واضح، جرّب تعيد السؤال.', 'No clear reply received, try asking again.')
          const parsed = parseStandupDirectives(raw, agentId)
          cleanReply = parsed.cleanText || raw
          handoffTo = parsed.handoff

          const usedTools = [...liveToolsRef.current[agentId]]
          const savedKeys = await persistMemories(parsed.memories, agentDisplayName(spec, isEn))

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
            speakerName: agentDisplayName(spec, isEn),
            text: cleanReply,
            at: Date.now(),
            tools: usedTools,
            savedMemoryKeys: savedKeys
          }
          entriesRef.current = [...entriesRef.current, agentEntry]
          setEntries((prev) => [...prev, agentEntry])
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e)
          cleanReply = tr('❌ تعذّر الرد: ', '❌ Reply failed: ') + msg
          setTiles((prev) => ({
            ...prev,
            [agentId]: { ...prev[agentId], latestText: cleanReply, streamText: '', progress: '' }
          }))
          const errEntry: StandupEntry = {
            id: 'err-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
            kind: 'agent',
            speaker: agentId,
            speakerName: agentDisplayName(spec, isEn),
            text: cleanReply,
            at: Date.now()
          }
          entriesRef.current = [...entriesRef.current, errEntry]
          if (mountedRef.current) setEntries((prev) => [...prev, errEntry])
        } finally {
          if (busyTabRef.current === tabId) busyTabRef.current = null
          if (mountedRef.current) setBusyAgent(null)
        }

        if (!mountedRef.current || runTokenRef.current !== myRun) return { cleanText: lastCleanReply, canceled: true }
        lastCleanReply = cleanReply
        if (cleanReply && (opts?.speakOverride ?? autoSpeak) && mountedRef.current && runTokenRef.current === myRun) {
          if (liveOnRef.current) setLivePhase('speak')
          await speakForAgent(agentId, cleanReply)
        }

        if (!handoffTo || hop >= 2 || !mountedRef.current || runTokenRef.current !== myRun) break

        const nextSpec = getStandupAgent(handoffTo.to)
        const handoffEntry: StandupEntry = {
          id: 'h-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
          kind: 'handoff',
          speaker: agentId,
          toSpeaker: handoffTo.to,
          speakerName: agentDisplayName(spec, isEn),
          text: tr(
            `${spec.nameAr} ← سلّم ${nextSpec.nameAr}: «${handoffTo.task}»`,
            `${spec.nameEn} → handed off to ${nextSpec.nameEn}: "${handoffTo.task}"`
          ),
          at: Date.now()
        }
        entriesRef.current = [...entriesRef.current, handoffEntry]
        setEntries((prev) => [...prev, handoffEntry])

        agentId = handoffTo.to
        promptText = `زميلك ${spec.nameAr} سلّمك هالمهمة بناءً على رده السابق:\n${handoffTo.task}`
        recentOverride = [{ by: spec.nameAr, text: cleanReply }]
      }

      return { cleanText: lastCleanReply, canceled: false }
    },
    [autoSpeak, isEn, persistMemories, projectBriefContextText, projectId, runMode, scopePicked, speakForAgent, stopAudio, tr]
  )

  const handleSendText = useCallback(
    async (raw: string, displayOverride?: string): Promise<void> => {
      const clean = raw.trim()
      if (!clean || busyAgent || prepBusy || !scopePicked) return
      const target = pinnedTarget === 'auto' ? pickStandupAgent(clean, lastSpeakerRef.current) : pinnedTarget
      const targetSpec = getStandupAgent(target)
      setInput('')

      const now = Date.now()
      const userEntry: StandupEntry = {
        id: 'u-' + now + '-' + Math.random().toString(36).slice(2, 6),
        kind: 'user',
        speaker: 'user',
        speakerName: tr('أنت', 'You'),
        text: (displayOverride ?? clean).trim(),
        at: now
      }
      const routeEntry: StandupEntry = {
        id: 'r-' + now + '-' + Math.random().toString(36).slice(2, 6),
        kind: 'route',
        speaker: target,
        speakerName: tr('الموجّه', 'Router'),
        text:
          pinnedTarget === 'auto'
            ? tr(`الموجّه ← حوّل الطلب إلى ${targetSpec.nameAr}`, `Router → routed request to ${targetSpec.nameEn}`)
            : tr(`توجيه مباشر ← ${targetSpec.nameAr}`, `Direct → ${targetSpec.nameEn}`),
        at: now
      }
      const nextEntries = [...entriesRef.current, userEntry, routeEntry]
      entriesRef.current = nextEntries
      setEntries(nextEntries)

      await invokeSingleAgent(target, clean)
    },
    [busyAgent, invokeSingleAgent, pinnedTarget, prepBusy, scopePicked, tr]
  )

  useEffect(() => {
    handleSendTextRef.current = handleSendText
  }, [handleSendText])

  // Coordinated 4-Agent Pre-Meeting Prep Pipeline
  const runCoordinatedPrep = async (): Promise<void> => {
    if (busyAgent || prepBusy || !scopePicked) return
    const myRun = runTokenRef.current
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
      if (!mountedRef.current || runTokenRef.current !== myRun) return

      const now = Date.now()
      setEntries((prev) => [
        ...prev,
        {
          id: 'u-prep-' + now,
          kind: 'user',
          speaker: 'user',
          speakerName: tr('أنت', 'You'),
          text: tr('☀️ حضّروا إحاطة الاجتماع الصباحي ونسّقوا مع بعض قبل ما نبدأ.', '☀️ Prepare the morning standup briefing and coordinate together before we start.'),
          at: now
        }
      ])

      const emailRes = await invokeSingleAgent(
        'email',
        getStandupAgent('email').morningPrompt + ' اكتب خلاصة دقيقة على لوحة الفريق واستخدم [[MEMORY:...]] لأي موعد أو عميل مهم.',
        { hop: 2, speakOverride: false }
      )
      if (!mountedRef.current || emailRes.canceled || runTokenRef.current !== myRun) return

      const meetRes = await invokeSingleAgent(
        'meeting',
        getStandupAgent('meeting').morningPrompt + todoSummary + '\nقارن مواعيد اليوم مع ما وجده وكيل الإيميلات.',
        {
          hop: 2,
          speakOverride: false,
          recentHuddleOverride: [{ by: 'وكيل الإيميلات', text: emailRes.cleanText }]
        }
      )
      if (!mountedRef.current || meetRes.canceled || runTokenRef.current !== myRun) return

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
      if (!mountedRef.current || resRes.canceled || runTokenRef.current !== myRun) return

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
      if (!mountedRef.current || edRes.canceled || runTokenRef.current !== myRun) return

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
        setNotice({
          kind: 'ok',
          text: tr(
            '✅ الفريق خلّص التحضير والتنسيق! اضغط «🎙️ اسمع الإحاطة» أو اسأل أي سؤال.',
            '✅ Team finished prepping & coordinating! Press "🎙️ Listen to Briefing" or ask anything.'
          )
        })
      }
    } finally {
      if (mountedRef.current) setPrepBusy(false)
    }
  }

  // Play all populated agent tiles sequentially in each agent's own Shami voice
  const playTeamBriefing = async (): Promise<void> => {
    const readyAgents = STANDUP_AGENTS.filter((a) => tilesRef.current[a.id].latestText.trim())
    if (!readyAgents.length) {
      setNotice({
        kind: 'err',
        text: tr('اضغط «☀️ حضّر الاجتماع» أولاً لتجهيز تقارير الوكلاء.', 'Press "☀️ Prep Meeting" first to prepare agent reports.')
      })
      return
    }
    stopAudio()
    const myBriefToken = briefingTokenRef.current
    setBriefingVoiceBusy(true)
    try {
      for (const a of readyAgents) {
        if (!mountedRef.current || briefingTokenRef.current !== myBriefToken) break
        await speakForAgent(a.id, `${agentDisplayName(a, isEn)}: ${tilesRef.current[a.id].latestText}`)
      }
    } finally {
      if (mountedRef.current && briefingTokenRef.current === myBriefToken) setBriefingVoiceBusy(false)
    }
  }

  const togglePushToTalk = async (): Promise<void> => {
    if (pttRef.current) {
      pttAbortedRef.current = false
      pttRef.current.stop()
      return
    }
    if (!scopePicked) return
    if (liveOnRef.current) stopLive()
    stopAudio() // barge-in!
    pttAbortedRef.current = false
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      const mr = new MediaRecorder(stream)
      const chunks: Blob[] = []
      let micActive = true
      let micCtx: AudioContext | null = null
      let micTimer = 0
      try {
        micCtx = new AudioContext()
        const an = micCtx.createAnalyser()
        an.fftSize = 512
        micCtx.createMediaStreamSource(stream).connect(an)
        const buf = new Float32Array(an.fftSize)
        micTimer = window.setInterval(() => {
          if (!micActive) return
          an.getFloatTimeDomainData(buf)
          let sum = 0
          for (const v of buf) sum += v * v
          updateWaveFromLevel(Math.min(1, Math.sqrt(sum / buf.length) * 6))
        }, 55)
      } catch {
        /* wave meter optional */
      }
      mr.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      mr.onstop = async () => {
        micActive = false
        if (micTimer) window.clearInterval(micTimer)
        if (micCtx) void micCtx.close().catch(() => undefined)
        stream.getTracks().forEach((t) => t.stop())
        pttRef.current = null
        if (mountedRef.current) {
          setPttRec(false)
          setWaveBars(calmWave)
        }
        if (pttAbortedRef.current) {
          pttAbortedRef.current = false
          return
        }
        if (!chunks.length) return
        let txt = ''
        if (mountedRef.current) setTranscribing(true)
        try {
          const blob = new Blob(chunks, { type: 'audio/webm' })
          const r = await window.api.voice.transcribe(await blob.arrayBuffer())
          txt = r.ok ? (r.text ?? '').trim() : ''
          if (!txt && mountedRef.current) {
            setNotice({ kind: 'err', text: r.error || tr('ما قدر يسمع كلام واضح، جرّب تاني.', "Couldn't hear clear speech, try again.") })
          }
        } finally {
          if (mountedRef.current) setTranscribing(false)
        }
        if (txt) await handleSendText(txt)
      }
      pttRef.current = mr
      mr.start()
      setPttRec(true)
      setNotice(null)
    } catch {
      setNotice({ kind: 'err', text: tr('تعذّر فتح الميكروفون. تأكد من صلاحية المايك.', 'Could not open microphone. Check mic permissions.') })
    }
  }

  const toggleLiveMeeting = async (): Promise<void> => {
    if (liveOnRef.current) {
      stopLive()
      stopAudio()
      return
    }
    if (!scopePicked) return
    if (pttRef.current) pttRef.current.stop()
    stopAudio()
    try {
      liveStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch {
      setNotice({ kind: 'err', text: tr('تعذّر فتح الميكروفون للاجتماع المستمر.', 'Could not open microphone for live meeting.') })
      return
    }
    liveOnRef.current = true
    void window.api.voice.warm()
    setNotice(null)
    while (liveOnRef.current && mountedRef.current && liveStreamRef.current) {
      setLivePhase('listen')
      const txt = await captureVoiceUtterance(liveStreamRef.current, () => liveOnRef.current && mountedRef.current, {
        silenceMs: 1250,
        maxSpeechMs: 45000,
        maxWaitMs: 25000,
        onLevel: updateWaveFromLevel
      })
      if (mountedRef.current) setWaveBars(calmWave)
      if (!liveOnRef.current || !mountedRef.current) break
      if (txt.length < 3) continue
      setLivePhase('think')
      await handleSendTextRef.current(txt)
    }
    if (mountedRef.current) setLivePhase('')
  }

  const runActionCard = async (card: StandupActionCard): Promise<void> => {
    if (card.kind === 'todo') {
      await window.api.todo.op({ op: 'add', lines: [card.title] })
      setDoneActions((d) => ({ ...d, [card.id]: tr('✅ أضيفت لقائمة المهام', '✅ Added to To-Do list') }))
      return
    }
    if (card.kind === 'email_draft') {
      setDoneActions((d) => ({ ...d, [card.id]: tr('📨 عم ينبعت عبر وكيل الإيميلات…', '📨 Sending via Email Agent…') }))
      const prompt =
        `المستخدم وافق صراحة الآن على إرسال الإيميل التالي:\nالعنوان: ${card.title}\n` +
        (card.body ? `المحتوى المقترح:\n${card.body}\n` : '') +
        'نفّذ الإرسال فعلياً بأدوات البريد وأكّد للمستخدم النتيجة.'
      const prevPinned = pinnedTarget
      setPinnedTarget('email')
      await invokeSingleAgent('email', prompt)
      setPinnedTarget(prevPinned)
      setDoneActions((d) => ({ ...d, [card.id]: tr('✅ تم تسليم طلب الإرسال', '✅ Send request delivered') }))
    }
  }

  const appendToProjectState = async (): Promise<void> => {
    if (!projectId) return
    const summaryLines = entries
      .filter((e) => e.kind === 'agent')
      .slice(-6)
      .map((e) => `- **${e.speakerName}**: ${e.text.replace(/\s+/g, ' ').trim().slice(0, 220)}`)
    const memLines = roomCfg.memories.slice(-6).map((m) => `- [${m.key}]: ${m.value}`)
    const block = [...summaryLines, ...(memLines.length ? [tr('\n**الذاكرة المشتركة:**', '\n**Shared Memory:**'), ...memLines] : [])].join('\n')
    if (!block.trim()) {
      setNotice({ kind: 'err', text: tr('ما في نتائج اجتماع لحفظها بـ STATE.md بعد.', 'No meeting results to save to STATE.md yet.') })
      return
    }
    const r = await window.api.standup.appendState(projectId, block)
    if (!r.ok) {
      setNotice({ kind: 'err', text: r.error || tr('فشل تحديث STATE.md', 'Failed to update STATE.md') })
      return
    }
    setNotice({ kind: 'ok', text: tr(`تم إضافة ملخص الاجتماع إلى ${r.path}`, `Appended meeting summary to ${r.path}`), path: r.path })
  }

  const exportMinutes = async (format: 'docx' | 'md'): Promise<void> => {
    const transcript = formatStandupTranscript(entries)
    if (!transcript) {
      setNotice({ kind: 'err', text: tr('ما في محادثة بعد لتصدير محضر الاجتماع.', 'No conversation yet to export meeting minutes.') })
      return
    }
    const res = await window.api.minutes.export({
      text: transcript,
      title: activeProject ? tr(`اجتماع فريق — ${activeProject.name}`, `Team Standup — ${activeProject.name}`) : tr('اجتماع الفريق الصباحي', 'Morning Team Standup'),
      format,
      isTranscript: true
    })
    if (!res.ok || !res.path) {
      setNotice({ kind: 'err', text: res.error || tr('تعذّر إنشاء محضر الاجتماع.', 'Could not create meeting minutes.') })
      return
    }
    setNotice({ kind: 'ok', text: tr(`تم حفظ محضر الاجتماع: ${res.path}`, `Saved meeting minutes: ${res.path}`), path: res.path })
  }

  const saveConversation = async (): Promise<void> => {
    if (!entries.length) {
      setNotice({ kind: 'err', text: tr('ما في رسائل للحفظ بعد.', 'No messages to save yet.') })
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
    setNotice({
      kind: 'ok',
      text: tr(`انحفظت الجلسة في قائمة المحادثات (${saved.title}).`, `Saved session to conversations (${saved.title}).`)
    })
    onOpenConv?.(saved.id)
  }

  const addManualMemory = async (): Promise<void> => {
    if (!memKey.trim() || !memVal.trim()) return
    await persistMemories([{ key: memKey.trim(), value: memVal.trim() }], tr('أنت', 'You'))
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
        ? tr(
            `تم حفظ تعليمات الصباح وجدولة التحضير اليومي الساعة ${saved.autoPrepTime}.`,
            `Saved morning instructions and scheduled daily prep at ${saved.autoPrepTime}.`
          )
        : tr('تم حفظ تعليمات التحضير الصباحي.', 'Saved morning prep instructions.')
    })
  }

  const cancelAll = (): void => {
    runTokenRef.current += 1
    if (pttRef.current) {
      pttAbortedRef.current = true
      try {
        pttRef.current.stop()
      } catch {
        /* ignore */
      }
    }
    if (busyTabRef.current) void window.api.cancelChat(busyTabRef.current).catch(() => undefined)
    stopAudio()
    stopLive()
    setBusyAgent(null)
    setPrepBusy(false)
    setTranscribing(false)
    setAudioPaused(false)
    setNotice({ kind: 'ok', text: tr('⏹️ تم إيقاف كل العمليات والصوت الجارية.', '⏹️ Stopped all running tasks and audio.') })
  }

  const isAnythingActive = !!busyAgent || prepBusy || !!speakingAgent || speechLoading || pttRec || !!livePhase || transcribing || briefingVoiceBusy
  const isWaveActive = pttRec || livePhase === 'listen' || (!!speakingAgent && !speechLoading && !audioPaused)
  const activeAgentSpec = speakingAgent ? getStandupAgent(speakingAgent) : busyAgent ? getStandupAgent(busyAgent) : null
  const memInputCls = inputCls.replace(/\bw-full\b/g, '').trim()

  return (
    <PageShell
      title={tr('غرفة اجتماع الفريق الصباحي', 'Morning Team Standup Room')}
      subtitle={tr(
        'فريق وكلاء مترابط بأدوات Nerve الفعلية: بينسّقوا مع بعض، بيقرأوا من ذاكرة المشروع المشتركة، وبيحكوا بأصوات شامية مختلفة.',
        'Connected agent team with real Nerve tools: they coordinate together, read shared project memory, and speak in distinct voices.'
      )}
      action={
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip cls={pttRec || livePhase === 'listen' ? 'bg-danger/15 text-danger' : 'bg-secondary/15 text-secondary'}>
            <span className={`h-2 w-2 rounded-full ${isWaveActive || !!busyAgent ? 'animate-pulse bg-current' : 'bg-current'}`} />
            {pttRec || livePhase === 'listen'
              ? tr('مباشر · عم يسمع', 'Live · Listening')
              : audioPaused && speakingAgent
                ? tr(`متوقف مؤقتاً: ${getStandupAgent(speakingAgent).nameAr}`, `Paused: ${getStandupAgent(speakingAgent).nameEn}`)
                : speakingAgent
                  ? tr(`يتكلم: ${getStandupAgent(speakingAgent).nameAr}`, `Speaking: ${getStandupAgent(speakingAgent).nameEn}`)
                  : busyAgent
                    ? tr(`يشتغل: ${getStandupAgent(busyAgent).nameAr}`, `Working: ${getStandupAgent(busyAgent).nameEn}`)
                    : tr('مباشر', 'Live')}
          </Chip>
          {speakingAgent && !speechLoading && (
            <button
              type="button"
              onClick={togglePause}
              className={ghostBtn + ' flex items-center gap-1 border border-outline py-1.5 text-xs'}
              title={audioPaused ? tr('متابعة الصوت', 'Resume audio') : tr('إيقاف الصوت مؤقتاً', 'Pause audio')}
            >
              {audioPaused ? <Play size={13} /> : <Pause size={13} />}
              {audioPaused ? tr('متابعة', 'Resume') : tr('إيقاف مؤقت', 'Pause')}
            </button>
          )}
          <button
            type="button"
            disabled={!isAnythingActive}
            onClick={cancelAll}
            title={tr('وقف كل شي عم يصير الآن (وكلاء + تحضير + صوت + مايك)', 'Stop everything running now (agents + prep + audio + mic)')}
            className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              isAnythingActive
                ? 'border-danger bg-danger text-white shadow-sm hover:opacity-90'
                : 'border-outline text-muted opacity-50'
            }`}
          >
            <Square size={12} /> {tr('وقف الكل', 'Stop All')}
          </button>
          <button
            type="button"
            disabled={!scopePicked || !!busyAgent || prepBusy}
            onClick={() => void runCoordinatedPrep()}
            className={primaryBtn + ' flex items-center gap-1.5 py-1.5 text-xs'}
            title={!scopePicked ? tr('اختر المشروع أو اجتماع عام أولاً', 'Choose a project or general meeting first') : undefined}
          >
            {prepBusy ? <Loader2 size={14} className="animate-spin" /> : <Sun size={14} />}
            {tr('حضّر الاجتماع', 'Prep Meeting')}
          </button>
          <button
            type="button"
            disabled={!!busyAgent || prepBusy}
            onClick={() => (briefingVoiceBusy || speakingAgent ? stopAudio() : void playTeamBriefing())}
            className={ghostBtn + ' flex items-center gap-1 border border-outline py-1.5 text-xs'}
          >
            <Volume2 size={13} />
            {briefingVoiceBusy || speakingAgent ? tr('إيقاف الصوت', 'Stop Audio') : tr('اسمع الإحاطة', 'Listen to Briefing')}
          </button>
          <button type="button" onClick={() => void exportMinutes('docx')} className={ghostBtn + ' flex items-center gap-1 border border-outline py-1.5 text-xs'}>
            <FileText size={13} /> Word
          </button>
          <button type="button" onClick={() => void exportMinutes('md')} className={ghostBtn + ' border border-outline py-1.5 text-xs'}>
            MD
          </button>
          {projectId && (
            <button type="button" onClick={() => void appendToProjectState()} className={ghostBtn + ' flex items-center gap-1 border border-outline py-1.5 text-xs'}>
              <Pin size={13} /> {tr('حدّث STATE.md', 'Update STATE.md')}
            </button>
          )}
          <button type="button" onClick={() => void saveConversation()} className={ghostBtn + ' flex items-center gap-1 border border-outline py-1.5 text-xs'}>
            <MessageSquarePlus size={13} /> {tr('حفظ', 'Save')}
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
                <span className="text-sm font-bold">{tr('فريق وكلاء', 'Agent Team')}</span>
              </div>
              <span className="text-[11px] text-muted">{tr('المشاركون (4)', 'Participants (4)')}</span>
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
                        title={tr('اضغط لتثبيت الكلام مع هذا الوكيل أو الرجوع للتوجيه التلقائي', 'Click to pin this agent or return to auto-routing')}
                      >
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                          style={{ backgroundColor: agent.accent }}
                        >
                          <Icon size={16} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-bold">{agentDisplayName(agent, isEn)}</span>
                            {isPinned && (
                              <span className="rounded-full px-1.5 py-0.5 text-[9px] font-semibold text-white" style={{ backgroundColor: agent.accent }}>
                                {tr('موجّه', 'Pinned')}
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[10px] text-muted">{agentRole(agent, isEn)}</div>
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={!scopePicked || !!busyAgent || prepBusy}
                        onClick={() => void handleSendText(agent.quickPrompt, `${agentQuickLabel(agent, isEn)} (${agentDisplayName(agent, isEn)})`)}
                        title={!scopePicked ? tr('اختر المشروع أو اجتماع عام أولاً', 'Choose a project or general meeting first') : agentQuickLabel(agent, isEn)}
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
                          ? tr('يتكلم الآن', 'Speaking now')
                          : isBusy
                            ? tile.tools.length
                              ? tr(`يشتغل: ${tile.tools[tile.tools.length - 1]}`, `Running: ${tile.tools[tile.tools.length - 1]}`)
                              : tile.progress || tr('يشتغل…', 'Working…')
                            : tile.latestText
                              ? tr('جاهز · عنده ملخص', 'Ready · has summary')
                              : tr('ينتظر', 'Waiting')}
                      </span>
                      {tile.latestText && !isBusy && (
                        <button
                          type="button"
                          onClick={() => (isSpeaking ? stopAudio() : void speakForAgent(agent.id, tile.latestText))}
                          className="text-muted hover:text-fg"
                          title={tr('اسمع آخر رد', 'Listen to last reply')}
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
              <span className="font-semibold text-fg">{tr('الموجّه (Router)', 'Router')}</span>
              {pinnedTarget !== 'auto' && (
                <button type="button" onClick={() => setPinnedTarget('auto')} className="rounded-full border border-outline px-2 py-0.5 text-[10px] hover:bg-surface2">
                  {tr('تلقائي', 'Auto')}
                </button>
              )}
            </div>
            <p className="text-[11px] text-muted">
              {pinnedTarget === 'auto'
                ? tr('يختار الوكيل المناسب حسب الطلب ويحافظ على تسليم المهام بين الفريق.', 'Picks the right agent for the request and maintains team handoffs.')
                : tr(`موجّه حالياً إلى ${getStandupAgent(pinnedTarget).nameAr} يدوياً.`, `Manually routed to ${getStandupAgent(pinnedTarget).nameEn}.`)}
            </p>
            <div className="flex items-center justify-between gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setRunMode((m) => (m === 'auto' ? 'free' : 'auto'))}
                className="rounded-full border border-outline bg-bg/70 px-2.5 py-1 text-[11px] hover:bg-surface2"
              >
                {activeProject?.confidential
                  ? tr('🔒 حماية سري (قوي)', '🔒 Confidential Guard (Strong)')
                  : runMode === 'free'
                    ? tr('🟢 مجاني قوي', '🟢 Strong Free')
                    : tr('⚡ نماذج قوية (Orchestrator)', '⚡ Strong Models (Orchestrator)')}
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
              <span className="font-semibold text-secondary">{tr('✦ الذاكرة المشتركة', '✦ Shared Memory')}</span>
              <span className="text-[10px] text-muted">{roomCfg.memories.length}</span>
            </div>
            <p className="text-[10px] text-muted">{tr('ملف واحد يقرأ منه كل الوكلاء ويكتبون فيه تلقائياً', 'One shared file all agents read from and write to automatically')}</p>
            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
              {roomCfg.memories.length === 0 ? (
                <span className="text-[11px] text-muted">{tr('لسا ما انحفظت حقائق بهالمجال.', 'No facts saved in this scope yet.')}</span>
              ) : (
                roomCfg.memories.map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1 rounded-full border border-outline bg-bg/70 px-2.5 py-1 text-[10px]"
                    title={tr(`بواسطة: ${m.by}`, `By: ${m.by}`)}
                  >
                    <strong className="text-secondary">{m.key}:</strong>
                    <span className="max-w-[140px] truncate">{m.value}</span>
                    <button type="button" onClick={() => void removeMemory(m.id)} aria-label={tr('حذف', 'Delete')} className="text-muted hover:text-danger">
                      <X size={10} />
                    </button>
                  </span>
                ))
              )}
            </div>
            <div className="flex items-center gap-1.5 pt-1">
              <input
                value={memKey}
                onChange={(e) => setMemKey(e.target.value)}
                placeholder={tr('مفتاح…', 'Key…')}
                className={memInputCls + ' w-24 shrink-0 px-2.5 py-1 text-[11px]'}
              />
              <input
                value={memVal}
                onChange={(e) => setMemVal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void addManualMemory()
                }}
                placeholder={tr('معلومة للفريق…', 'Note for the team…')}
                className={memInputCls + ' min-w-0 flex-1 px-2.5 py-1 text-[11px]'}
              />
              <button type="button" onClick={() => void addManualMemory()} className="shrink-0 rounded-full border border-outline p-1.5 hover:bg-surface2" title={tr('إضافة للذاكرة المشتركة', 'Add to shared memory')}>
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
                    {!scopePicked
                      ? tr('غرفة اجتماع الفريق — اختر السياق', 'Team Standup Room — Choose Scope')
                      : tr(
                          `اجتماع: ${activeProject ? activeProject.name : 'الفريق الصباحي العام'}`,
                          `Meeting: ${activeProject ? activeProject.name : 'General Morning Standup'}`
                        )}
                  </h3>
                  {activeProject?.confidential && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold text-warning">
                      <Lock size={10} /> {tr('مشروع سري', 'Confidential')}
                    </span>
                  )}
                  <span className="text-[11px] text-muted">
                    {tr('4 وكلاء', '4 agents')} · <span dir="ltr">{formatDuration(sessionSec)}</span>
                  </span>
                </div>
                {projectBrief && (
                  <p className="mt-1 line-clamp-1 text-[11px] text-muted">
                    {projectBrief.gitBranch ? `(${projectBrief.gitBranch}) ` : ''}
                    {projectBrief.stateSummary || tr('المشروع متصل — كل الوكلاء عندهم وصول لملفاته وحالته.', 'Project connected — all agents have access to its files and state.')}
                    {projectBrief.pendingTasks.length > 0
                      ? tr(` · ${projectBrief.pendingTasks.length} مهام عالقة`, ` · ${projectBrief.pendingTasks.length} pending tasks`)
                      : ''}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <FolderOpen size={13} className="text-muted" />
                  <select
                    aria-label={tr('المشروع النشط', 'Active project')}
                    value={scopePicked ? projectId : '__unset__'}
                    onChange={(e) => {
                      const nextId = e.target.value
                      if (nextId === '__unset__') return
                      selectScope(nextId)
                    }}
                    className={inputCls + ' w-auto py-1 text-xs'}
                  >
                    {!scopePicked && <option value="__unset__">{tr('— اختر المشروع أو عام —', '— Choose project or general —')}</option>}
                    <option value="">{tr('بدون مشروع (عام)', 'No project (General)')}</option>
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
                  {tr('تعليمات الصباح', 'Morning Instructions')}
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
                    📋 <strong className="text-fg">{tr('تعليمات التحضير:', 'Prep Instructions:')}</strong> {roomCfg.instructions}
                  </span>
                )}
                {roomCfg.lastBriefAt && (
                  <span className="ms-auto shrink-0 text-[10px]">
                    {tr('🕒 آخر تحضير:', '🕒 Last prep:')} {new Date(roomCfg.lastBriefAt).toLocaleString(isEn ? 'en-US' : 'ar', { dateStyle: 'short', timeStyle: 'short' })}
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
                  {tr('فتح الملف', 'Open File')}
                </button>
              )}
            </div>
          )}

          {/* Interleaved Conversational Feed + Router/Handoff Pills */}
          <div className={cardCls + ' flex min-h-[340px] flex-1 flex-col justify-between p-4'}>
            <div className="mb-2 flex items-center justify-between gap-2 border-b border-outline/60 pb-2 text-xs">
              <span className="font-semibold text-muted">{tr('حوار الفريق المباشر', 'Live Team Conversation')}</span>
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
                    setScopePicked(false)
                    setNotice(null)
                  }}
                  className="flex items-center gap-1 text-muted hover:text-danger disabled:opacity-40"
                >
                  <Trash2 size={12} /> {tr('جلسة جديدة', 'New Session')}
                </button>
              )}
            </div>

            <div className="max-h-[420px] min-h-[260px] flex-1 space-y-3 overflow-y-auto pe-1">
              {entries.length === 0 && !busyAgent && !scopePicked && (
                <div className="flex h-full min-h-[230px] flex-col items-center justify-center gap-4 px-2 py-4 text-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-secondary to-primary text-white shadow-card">
                    <Users size={20} />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-fg">{tr('اختر سياق الاجتماع قبل ما نبلّش', 'Choose meeting scope before starting')}</h4>
                    <p className="max-w-md text-xs leading-relaxed text-muted">
                      {tr(
                        'حدّد مشروع معيّن أو افتح اجتماع عام بدون مشروع حتى ما ينبعت أي طلب بالغلط لمشروع تاني.',
                        'Pick a specific project or start a general meeting without a project so requests are never sent to the wrong project.'
                      )}
                    </p>
                  </div>
                  <div className="flex w-full max-w-lg flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => selectScope('')}
                      className="flex items-center gap-2 rounded-2xl border border-secondary/50 bg-secondary/10 px-4 py-2.5 text-xs font-semibold text-secondary transition hover:bg-secondary/20"
                    >
                      {tr('🌐 اجتماع عام (بدون مشروع)', '🌐 General Meeting (No Project)')}
                    </button>
                    {projects.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => selectScope(p.id)}
                        className={`flex items-center gap-1.5 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold transition hover:bg-surface2 ${
                          p.id === activeProjectHintId
                            ? 'border-primary/50 bg-primary/10 text-primary'
                            : 'border-outline bg-bg/75 text-fg'
                        }`}
                      >
                        <FolderOpen size={13} />
                        <span>{p.name}</span>
                        {p.confidential && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] text-warning">
                            <Lock size={9} /> {tr('سري', 'Confidential')}
                          </span>
                        )}
                        {p.id === activeProjectHintId && (
                          <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">
                            {tr('نشط بالمحادثة', 'Active in chat')}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {entries.length === 0 && !busyAgent && scopePicked && (
                <div className="flex h-full min-h-[220px] flex-col items-center justify-center gap-2 text-center text-xs text-muted">
                  <Sparkles size={22} className="text-secondary" />
                  <p className="max-w-md leading-relaxed">
                    {isEn ? (
                      <>
                        Press <strong className="text-fg">“☀️ Prep Meeting”</strong> so the team works together (Email → Calendar → Research → Editor) and prepares the briefing and shared memory, or press the <strong className="text-fg">voice button</strong> below to talk right away.
                      </>
                    ) : (
                      <>
                        اضغط <strong className="text-fg">«☀️ حضّر الاجتماع»</strong> ليشتغل الفريق مع بعض (الإيميلات ← المواعيد ← البحث ← المحرّر) ويجهّزوا الإحاطة والذاكرة المشتركة، أو اضغط <strong className="text-fg">زر الصوت</strong> تحت واحكي معهم فوراً.
                      </>
                    )}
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
                      <span className="mb-1 text-[10px] text-muted">{tr('أنت', 'You')}</span>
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
                        {new Date(e.at).toLocaleTimeString(isEn ? 'en-US' : 'ar', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <span className="font-bold" style={{ color: spec.accent }}>
                        {agentDisplayName(spec, isEn)}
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
                              {tr(`✦ حفظ بالذاكرة: ${e.savedMemoryKeys.join('، ')}`, `✦ Saved to memory: ${e.savedMemoryKeys.join(', ')}`)}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => (isSpeakingNow ? stopAudio() : void speakForAgent(spec.id, e.text))}
                          className="rounded-full border border-outline px-2 py-0.5 hover:bg-surface2 hover:text-fg"
                        >
                          {isSpeakingNow ? tr('⏹️ إيقاف', '⏹️ Stop') : tr('🔊 اسمع', '🔊 Listen')}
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
                      {agentDisplayName(getStandupAgent(busyAgent), isEn)} · {tr('يشتغل الآن', 'Working now')}
                      {busySec > 0 ? tr(` (${busySec}ث)`, ` (${busySec}s)`) : ''}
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
                      <span className="text-muted">{tiles[busyAgent].progress || tr('عم يجهّز الرد…', 'Preparing reply…')}</span>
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
                            {act.kind === 'email_draft'
                              ? tr('✉️ مسودة إيميل جاهزة للموافقة: ', '✉️ Email draft ready for approval: ')
                              : tr('📌 مهمة مقترحة: ', '📌 Suggested task: ')}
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
                              <Check size={12} /> {act.kind === 'email_draft' ? tr('ابعت الإيميل', 'Send Email') : tr('أضف للـ Todo', 'Add to To-Do')}
                            </button>
                            {act.kind === 'email_draft' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPinnedTarget('editor')
                                  setShowTextDock(true)
                                  setInput(tr(`عدّل مسودة "${act.title}": `, `Edit draft "${act.title}": `))
                                }}
                                className="rounded-full border border-outline bg-surface px-2.5 py-1 text-[11px] hover:bg-surface2"
                              >
                                {tr('✏️ عدّل', '✏️ Edit')}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setActions((prev) => prev.filter((x) => x.id !== act.id))}
                              className="rounded-full p-1 text-muted hover:text-danger"
                              title={tr('تجاهل', 'Dismiss')}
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
            {/* Dedicated full-width reactive waveform stage (never overlaps controls) */}
            <div className="flex w-full flex-col items-center justify-center gap-1.5 overflow-hidden rounded-2xl border border-outline/60 bg-bg/60 px-3 py-2.5">
              <div className="flex h-10 w-full max-w-md items-center justify-center gap-1 overflow-hidden">
                {waveBars.map((h, i) => {
                  const isMic = pttRec || livePhase === 'listen'
                  const useAgentColor = !!speakingAgent && !speechLoading && !!activeAgentSpec
                  return (
                    <span
                      key={i}
                      className={`w-1.5 shrink-0 rounded-full transition-[height,opacity] duration-75 ${
                        useAgentColor
                          ? ''
                          : isMic
                            ? 'bg-gradient-to-t from-danger to-warning'
                            : 'bg-gradient-to-t from-secondary to-primary'
                      } ${isWaveActive ? 'opacity-100' : speechLoading ? 'animate-pulse opacity-65' : 'opacity-40'}`}
                      style={{
                        height: `${isWaveActive ? h : Math.max(5, Math.round(WAVE_HEIGHTS[i] * 0.35))}px`,
                        ...(useAgentColor ? { backgroundColor: activeAgentSpec!.accent } : {})
                      }}
                    />
                  )
                })}
              </div>
              <span className="max-w-full truncate text-[11px] text-muted">
                {!scopePicked
                  ? tr('👆 اختر المشروع أو اجتماع عام فوق أولاً', '👆 Choose a project or general meeting above first')
                  : transcribing
                    ? tr('⚡ عم يحلّل صوتك عبر Google / Gemini…', '⚡ Transcribing your voice via Google / Gemini…')
                    : pttRec
                      ? tr('🎙️ عم يسمعلك — اضغط الزر مرة تانية للإرسال', '🎙️ Listening — press button again to send')
                      : livePhase === 'listen'
                        ? tr('🗣️ عم يسمع تلقائياً — احكي مباشرة…', '🗣️ Auto-listening — speak now…')
                        : audioPaused && activeAgentSpec
                          ? tr(`⏸️ الصوت متوقف مؤقتاً (${activeAgentSpec.nameAr})`, `⏸️ Audio paused (${activeAgentSpec.nameEn})`)
                          : speechLoading && activeAgentSpec
                            ? tr(`⏳ ${activeAgentSpec.nameAr} عم يجهّز الصوت…`, `⏳ ${activeAgentSpec.nameEn} is preparing audio…`)
                            : speakingAgent && activeAgentSpec
                              ? tr(`🔊 ${activeAgentSpec.nameAr} عم يحكي…`, `🔊 ${activeAgentSpec.nameEn} is speaking…`)
                              : busyAgent && activeAgentSpec
                                ? tr(`⚙️ ${activeAgentSpec.nameAr} عم يشتغل…`, `⚙️ ${activeAgentSpec.nameEn} is working…`)
                                : tr('اضغط للتحدث · أو اكتب رسالة للفريق', 'Press to talk · or type a message for the team')}
              </span>
            </div>

            {/* Clean separated controls row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={(!pttRec && !scopePicked) || !!busyAgent || prepBusy || transcribing}
                  onClick={() => void togglePushToTalk()}
                  title={
                    !scopePicked
                      ? tr('اختر المشروع أو اجتماع عام أولاً', 'Choose a project or general meeting first')
                      : pttRec
                        ? tr('أوقف وأرسل الكلام', 'Stop and send speech')
                        : tr('اضغط واحكي (Google Fast STT)', 'Press & speak (Google Fast STT)')
                  }
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white transition-all disabled:opacity-40 ${
                    pttRec
                      ? 'animate-pulse bg-danger shadow-[0_0_24px_rgba(239,68,68,0.65)]'
                      : 'bg-gradient-to-br from-secondary to-primary shadow-[0_0_20px_rgba(0,180,216,0.4)] hover:scale-105'
                  }`}
                >
                  {pttRec ? <MicOff size={18} /> : <Mic size={18} />}
                </button>
                <button
                  type="button"
                  disabled={(!livePhase && !scopePicked) || prepBusy}
                  onClick={() => void toggleLiveMeeting()}
                  title={
                    !scopePicked
                      ? tr('اختر المشروع أو اجتماع عام أولاً', 'Choose a project or general meeting first')
                      : tr('اجتماع حيّ مستمر (استماع ونطق متواصل)', 'Continuous live meeting (hands-free listen & speak)')
                  }
                  className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition disabled:opacity-40 ${
                    livePhase ? 'border-secondary bg-secondary text-white' : 'border-outline bg-bg/70 hover:bg-surface2'
                  }`}
                >
                  <Radio size={13} className={livePhase === 'listen' ? 'animate-pulse' : ''} />
                  {livePhase ? tr('إيقاف الحيّ', 'Stop Live') : tr('حيّ مستمر', 'Live Mode')}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {speakingAgent && !speechLoading && (
                  <button
                    type="button"
                    onClick={togglePause}
                    className="flex items-center gap-1 rounded-full border border-outline bg-bg/70 px-3 py-1.5 text-xs font-semibold hover:bg-surface2"
                  >
                    {audioPaused ? <Play size={12} /> : <Pause size={12} />}
                    {audioPaused ? tr('متابعة', 'Resume') : tr('إيقاف مؤقت', 'Pause')}
                  </button>
                )}
                {isAnythingActive && (
                  <button
                    type="button"
                    onClick={cancelAll}
                    className="flex items-center gap-1 rounded-full bg-danger px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-90"
                  >
                    <Square size={12} /> {tr('وقف الكل', 'Stop All')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowTextDock((v) => !v)}
                  className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs ${
                    showTextDock ? 'border-primary/40 bg-primary/15 text-primary' : 'border-outline bg-bg/70 hover:bg-surface2'
                  }`}
                >
                  <Keyboard size={14} /> {tr('نص', 'Text')}
                </button>
              </div>
            </div>

            {showTextDock && (
              <div className="flex flex-wrap items-center gap-2 border-t border-outline/60 pt-2">
                <select
                  aria-label={tr('توجيه الرسالة لوكيل', 'Route message to agent')}
                  value={pinnedTarget}
                  onChange={(e) => setPinnedTarget(e.target.value as StandupAgentId | 'auto')}
                  className={inputCls + ' w-auto py-1.5 text-xs'}
                >
                  <option value="auto">{tr('🎯 الموجّه التلقائي', '🎯 Auto Router')}</option>
                  {STANDUP_AGENTS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {agentDisplayName(a, isEn)}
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
                  placeholder={tr(
                    'اكتب طلبك للفريق (مثلاً: جهّزلي ملخص عن عميل كذا وشيك إذا بعت إيميل)…',
                    'Write your request for the team (e.g., prepare a summary on client X and check if an email was sent)…'
                  )}
                  className={inputCls + ' min-w-[220px] flex-1 py-1.5 text-xs'}
                />
                <button
                  type="button"
                  disabled={!scopePicked || !input.trim() || !!busyAgent || prepBusy || transcribing}
                  onClick={() => void handleSendText(input)}
                  className={primaryBtn + ' flex items-center gap-1 py-1.5 text-xs'}
                >
                  <Send size={13} /> {tr('إرسال', 'Send')}
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Morning Instructions & Daily Auto-Prep Modal */}
      {prepModalOpen && (
        <StandupConfigModal
          projectName={activeProject?.name}
          instructions={draftInstructions}
          autoPrep={draftAutoPrep}
          autoTime={draftAutoTime}
          onInstructionsChange={setDraftInstructions}
          onAutoPrepChange={setDraftAutoPrep}
          onAutoTimeChange={setDraftAutoTime}
          onSave={savePrepModal}
          onClose={() => setPrepModalOpen(false)}
        />
      )}
    </PageShell>
  )
}
