import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FileText,
  FolderOpen,
  Loader2,
  Mail,
  MessageSquarePlus,
  Mic,
  MicOff,
  PenTool,
  Radio,
  Search,
  Send,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Users,
  Volume2,
  VolumeX
} from 'lucide-react'
import type { ProjectInfo } from '../preload/index.d'
import { cleanForSpeech } from '../core/voice'
import {
  STANDUP_AGENTS,
  formatStandupTranscript,
  getStandupAgent,
  pickStandupAgent,
  type StandupAgentId,
  type StandupEntry
} from '../core/standup-room'
import { Chip, PageShell, cardCls, ghostBtn, inputCls, primaryBtn } from './components/ui'
import { Markdown } from './Markdown'
import { FileChips } from './FileChips'

const AGENT_ICON: Record<StandupAgentId, typeof Mail> = {
  email: Mail,
  research: Search,
  meeting: Users,
  editor: PenTool
}

type AgentTileState = {
  latestText: string
  streamText: string
  progress: string
  tools: string[]
  updatedAt?: number
}

const emptyTiles = (): Record<StandupAgentId, AgentTileState> => ({
  email: { latestText: '', streamText: '', progress: '', tools: [] },
  research: { latestText: '', streamText: '', progress: '', tools: [] },
  meeting: { latestText: '', streamText: '', progress: '', tools: [] },
  editor: { latestText: '', streamText: '', progress: '', tools: [] }
})

function agentFromTabId(tabId: string): StandupAgentId | null {
  if (!tabId.startsWith('standup-')) return null
  const id = tabId.slice('standup-'.length) as StandupAgentId
  return id === 'email' || id === 'research' || id === 'meeting' || id === 'editor' ? id : null
}

export function StandupRoomPage({ onOpenConv }: { onOpenConv?: (id: string) => void } = {}) {
  const [projects, setProjects] = useState<ProjectInfo[]>([])
  const [projectId, setProjectId] = useState<string>('')
  const [runMode, setRunMode] = useState<'auto' | 'free'>('auto')
  const [autoSpeak, setAutoSpeak] = useState(true)
  const [pinnedTarget, setPinnedTarget] = useState<StandupAgentId | 'auto'>('auto')
  const [lastSpeaker, setLastSpeaker] = useState<StandupAgentId | null>(null)
  const [tiles, setTiles] = useState<Record<StandupAgentId, AgentTileState>>(emptyTiles)
  const [entries, setEntries] = useState<StandupEntry[]>([])
  const [busyAgent, setBusyAgent] = useState<StandupAgentId | null>(null)
  const [speakingAgent, setSpeakingAgent] = useState<StandupAgentId | null>(null)
  const [morningBusy, setMorningBusy] = useState(false)
  const [input, setInput] = useState('')
  const [pttRec, setPttRec] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [livePhase, setLivePhase] = useState<'' | 'listen' | 'think' | 'speak'>('')
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string; path?: string } | null>(null)

  const entriesRef = useRef<StandupEntry[]>(entries)
  entriesRef.current = entries
  const lastSpeakerRef = useRef<StandupAgentId | null>(lastSpeaker)
  lastSpeakerRef.current = lastSpeaker
  const mountedRef = useRef(true)

  const pttRef = useRef<MediaRecorder | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const speechTokenRef = useRef(0)
  const cancelAudioRef = useRef<(() => void) | null>(null)

  const liveOnRef = useRef(false)
  const liveStreamRef = useRef<MediaStream | null>(null)
  const busyTabRef = useRef<string | null>(null)
  const liveToolsRef = useRef<Record<StandupAgentId, string[]>>({ email: [], research: [], meeting: [], editor: [] })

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

  const stopAudio = useCallback(() => {
    speechTokenRef.current += 1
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
    if (mountedRef.current) setSpeakingAgent(null)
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

  // Stream, progress & tool events scoped cleanly to standup-<agentId>
  useEffect(() => {
    const offStream = window.api.onStream((tabId, kind, text) => {
      const id = agentFromTabId(tabId)
      if (!id) return
      setTiles((prev) => ({
        ...prev,
        [id]: {
          ...prev[id],
          streamText: kind === 'reset' ? '' : prev[id].streamText + (text ?? '')
        }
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
      const spoken = cleanForSpeech(rawText).slice(0, 900)
      if (!spoken) return
      stopAudio()
      const myToken = speechTokenRef.current
      if (mountedRef.current) setSpeakingAgent(agentId)
      try {
        const res = await window.api.voice.speak(spoken)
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
    [stopAudio]
  )

  const runAgentTurn = useCallback(
    async (
      agentId: StandupAgentId,
      userText: string,
      opts?: { displayUserText?: string; speakOverride?: boolean }
    ): Promise<void> => {
      const spec = getStandupAgent(agentId)
      const tabId = `standup-${agentId}`
      const shownUser = (opts?.displayUserText ?? userText).trim()
      if (!shownUser) return

      stopAudio()
      const historyForModel = entriesRef.current.slice(-8).map((e) => ({
        role: (e.speaker === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
        content: e.speaker === 'user' ? e.text : `[${e.speakerName}]: ${e.text}`
      }))

      const userEntry: StandupEntry = {
        id: 'u-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        speaker: 'user',
        speakerName: 'أنت',
        text: shownUser,
        at: Date.now()
      }
      setEntries((prev) => [...prev, userEntry])
      setLastSpeaker(agentId)
      setBusyAgent(agentId)
      busyTabRef.current = tabId
      liveToolsRef.current[agentId] = []
      setTiles((prev) => ({
        ...prev,
        [agentId]: { ...prev[agentId], streamText: '', progress: 'عم يجهّز الرد…', tools: [] }
      }))

      let replyText = ''
      try {
        const res = await window.api.chat(userText, historyForModel, {
          tabId,
          projectId: projectId || null,
          mode: runMode === 'free' ? { kind: 'free' } : { kind: 'auto' },
          orchestrator: 'auto',
          persona: spec.persona
        })
        if (!mountedRef.current) return
        if (res.cancelled) {
          setTiles((prev) => ({ ...prev, [agentId]: { ...prev[agentId], streamText: '', progress: '' } }))
          return
        }
        replyText = res.content?.trim() || 'ما وصل رد واضح، جرّب تعيد السؤال.'
        const usedTools = [...liveToolsRef.current[agentId]]
        setTiles((prev) => ({
          ...prev,
          [agentId]: {
            latestText: replyText,
            streamText: '',
            progress: '',
            tools: usedTools,
            updatedAt: Date.now()
          }
        }))
        const agentEntry: StandupEntry = {
          id: 'a-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          speaker: agentId,
          speakerName: spec.nameAr,
          text: replyText,
          at: Date.now(),
          tools: usedTools
        }
        setEntries((prev) => [...prev, agentEntry])
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        setTiles((prev) => ({
          ...prev,
          [agentId]: { ...prev[agentId], latestText: '❌ ' + msg, streamText: '', progress: '' }
        }))
      } finally {
        if (busyTabRef.current === tabId) busyTabRef.current = null
        if (mountedRef.current) setBusyAgent(null)
      }

      if (replyText && (opts?.speakOverride ?? autoSpeak) && mountedRef.current) {
        if (liveOnRef.current) setLivePhase('speak')
        await speakForAgent(agentId, replyText)
      }
    },
    [autoSpeak, projectId, runMode, speakForAgent, stopAudio]
  )

  const handleSendText = useCallback(
    async (raw: string, displayOverride?: string): Promise<void> => {
      const clean = raw.trim()
      if (!clean || busyAgent || morningBusy) return
      const target = pinnedTarget === 'auto' ? pickStandupAgent(clean, lastSpeakerRef.current) : pinnedTarget
      setInput('')
      await runAgentTurn(target, clean, { displayUserText: displayOverride ?? clean })
    },
    [busyAgent, morningBusy, pinnedTarget, runAgentTurn]
  )

  const startMorningBrief = async (): Promise<void> => {
    if (busyAgent || morningBusy) return
    setMorningBusy(true)
    setNotice(null)
    try {
      let todoCtx = ''
      try {
        const todos = await window.api.todo.list()
        const openTodos = todos.filter((t) => !t.done).slice(0, 6)
        if (openTodos.length) {
          todoCtx = '\nمهامي المفتوحة حالياً:\n' + openTodos.map((t) => '- ' + t.text).join('\n')
        }
      } catch {
        /* todos are optional */
      }

      let projCtx = ''
      if (projectId) {
        try {
          const brief = await window.api.projects.brief(projectId)
          if (brief) {
            projCtx = `\nالمشروع النشط: ${brief.projectName}` + (brief.pendingTasks.length ? ` (مهام عالقة: ${brief.pendingTasks.slice(0, 4).join('، ')})` : '')
          }
        } catch {
          /* brief is optional */
        }
      }

      const emailSpec = getStandupAgent('email')
      await runAgentTurn('email', emailSpec.morningPrompt, { displayUserText: '☀️ ملخص الصباح: فحص الإيميلات' })
      if (!mountedRef.current) return
      const meetingSpec = getStandupAgent('meeting')
      await runAgentTurn('meeting', meetingSpec.morningPrompt + todoCtx + projCtx, {
        displayUserText: '☀️ ملخص الصباح: مواعيد وأولويات اليوم'
      })
    } finally {
      if (mountedRef.current) setMorningBusy(false)
    }
  }

  const togglePushToTalk = async (): Promise<void> => {
    if (pttRef.current) {
      pttRef.current.stop()
      return
    }
    if (liveOnRef.current) stopLive()
    stopAudio()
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
      const target = pinnedTarget === 'auto' ? pickStandupAgent(txt, lastSpeakerRef.current) : pinnedTarget
      await runAgentTurn(target, txt, { speakOverride: true })
    }
    if (mountedRef.current) setLivePhase('')
  }

  const exportMinutes = async (format: 'docx' | 'md'): Promise<void> => {
    const transcript = formatStandupTranscript(entries)
    if (!transcript) {
      setNotice({ kind: 'err', text: 'ما في محادثة بعد لتصدير محضر الاجتماع.' })
      return
    }
    const res = await window.api.minutes.export({
      text: transcript,
      title: 'اجتماع الفريق الصباحي',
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
    const msgs = entries.map((e) => ({
      role: (e.speaker === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
      content: e.speaker === 'user' ? e.text : `**${e.speakerName}:**\n${e.text}`,
      at: e.at
    }))
    const saved = await window.api.conversations.save({ messages: msgs, projectId: projectId || null })
    setNotice({ kind: 'ok', text: `انحفظت الجلسة في قائمة المحادثات (${saved.title}).` })
    onOpenConv?.(saved.id)
  }

  const cancelAll = (): void => {
    if (busyTabRef.current) void window.api.cancelChat(busyTabRef.current)
    stopAudio()
    stopLive()
    setBusyAgent(null)
    setMorningBusy(false)
  }

  const statusChip = useMemo(() => {
    if (livePhase === 'listen' || pttRec) return { text: '🎙️ عم يسمعلك…', cls: 'bg-danger/15 text-danger' }
    if (transcribing) return { text: '📝 عم يحوّل الصوت لنص…', cls: 'bg-warning/20 text-warning' }
    if (busyAgent) return { text: `⚙️ ${getStandupAgent(busyAgent).nameAr} عم ينفّذ…`, cls: 'bg-primary/15 text-primary' }
    if (speakingAgent) return { text: `🔊 ${getStandupAgent(speakingAgent).nameAr} عم يحكي…`, cls: 'bg-secondary/15 text-secondary' }
    return { text: '✨ جاهز للاجتماع', cls: 'bg-surface2 text-muted' }
  }, [busyAgent, livePhase, pttRec, speakingAgent, transcribing])

  return (
    <PageShell
      title="غرفة اجتماع الفريق الصباحي"
      subtitle="واجهة هجينة بتجمع 4 وكلاء حقيقيين بأدوات Nerve الفعلية: اسمع ملخص الصباح أو احكي معهم بالصوت والكتابة."
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Chip cls={statusChip.cls}>{statusChip.text}</Chip>
          <button
            type="button"
            disabled={!!busyAgent || morningBusy}
            onClick={() => void startMorningBrief()}
            className={primaryBtn + ' flex items-center gap-1.5 text-xs'}
          >
            {morningBusy ? <Loader2 size={14} className="animate-spin" /> : <Sun size={14} />}
            ابدأ ملخص الصباح
          </button>
          <button type="button" onClick={() => void exportMinutes('docx')} className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'}>
            <FileText size={13} /> محضر Word
          </button>
          <button type="button" onClick={() => void exportMinutes('md')} className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'}>
            MD
          </button>
          <button type="button" onClick={() => void saveConversation()} className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'}>
            <MessageSquarePlus size={13} /> حفظ كمحادثة
          </button>
        </div>
      }
    >
      {/* Room Top Bar */}
      <div className={cardCls + ' mb-4 flex flex-wrap items-center justify-between gap-2 p-3'}>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <FolderOpen size={14} className="text-muted" />
            <select
              aria-label="المشروع النشط"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className={inputCls + ' w-auto py-1 text-xs'}
            >
              <option value="">بدون مشروع</option>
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
            onClick={() => setRunMode((m) => (m === 'auto' ? 'free' : 'auto'))}
            className="rounded-full border border-outline bg-bg/70 px-3 py-1 font-medium hover:bg-surface2"
          >
            {runMode === 'free' ? '🟢 مجاني بس' : '⚡ تلقائي (Orchestrator)'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (autoSpeak) stopAudio()
              setAutoSpeak((s) => !s)
            }}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium transition ${
              autoSpeak ? 'border-primary/40 bg-primary/15 text-primary' : 'border-outline bg-bg/70 text-muted'
            }`}
          >
            {autoSpeak ? <Volume2 size={13} /> : <VolumeX size={13} />}
            {autoSpeak ? 'النطق التلقائي شغّال' : 'نطق صامت'}
          </button>
          {speakingAgent && (
            <button type="button" onClick={stopAudio} className="rounded-full border border-danger/40 bg-danger/10 px-2.5 py-1 text-danger hover:bg-danger/20">
              🔇 سكّت الصوت
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted">
          <span>
            التوجيه:{' '}
            <strong className="text-fg">
              {pinnedTarget === 'auto' ? '🎯 تلقائي حسب كلامك' : `📌 ${getStandupAgent(pinnedTarget).nameAr}`}
            </strong>
          </span>
          {pinnedTarget !== 'auto' && (
            <button type="button" onClick={() => setPinnedTarget('auto')} className="rounded-full border border-outline px-2 py-0.5 hover:bg-surface2">
              رجّع تلقائي
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs ${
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

      {/* 2x2 Hybrid Agent Tiles Grid */}
      <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        {STANDUP_AGENTS.map((agent) => {
          const Icon = AGENT_ICON[agent.id]
          const tile = tiles[agent.id]
          const isBusy = busyAgent === agent.id
          const isSpeaking = speakingAgent === agent.id
          const isPinned = pinnedTarget === agent.id
          const shownText = tile.streamText || tile.latestText

          return (
            <div
              key={agent.id}
              className={cardCls + ' flex flex-col justify-between p-4 transition-all'}
              style={{
                borderColor: isSpeaking || isBusy ? agent.accent : isPinned ? `${agent.accent}88` : undefined,
                boxShadow: isSpeaking ? `0 0 0 1px ${agent.accent}, 0 10px 28px -12px ${agent.accent}90` : undefined
              }}
            >
              <div>
                <div className="mb-2.5 flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setPinnedTarget((cur) => (cur === agent.id ? 'auto' : agent.id))}
                    title="اضغط لتوجيه كل رسائلك لهذا الوكيل مباشرة"
                    className="flex min-w-0 items-center gap-2.5 text-start"
                  >
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm"
                      style={{ backgroundColor: agent.accent }}
                    >
                      <Icon size={18} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold">{agent.nameAr}</span>
                        <span className="text-[11px] text-muted" dir="ltr">
                          {agent.nameEn}
                        </span>
                        {isPinned && (
                          <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white" style={{ backgroundColor: agent.accent }}>
                            موجّه
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[11px] text-muted">{agent.roleAr}</div>
                    </div>
                  </button>

                  {isSpeaking && (
                    <span className="flex items-end gap-0.5 px-1.5 py-1" title="عم يحكي بالصوت">
                      <span className="h-3 w-1 animate-pulse rounded-full" style={{ backgroundColor: agent.accent }} />
                      <span className="h-4 w-1 animate-pulse rounded-full delay-75" style={{ backgroundColor: agent.accent }} />
                      <span className="h-2.5 w-1 animate-pulse rounded-full delay-150" style={{ backgroundColor: agent.accent }} />
                    </span>
                  )}
                  {isBusy && !isSpeaking && <Loader2 size={16} className="shrink-0 animate-spin" style={{ color: agent.accent }} />}
                </div>

                {isBusy && (tile.progress || tile.tools.length > 0) && (
                  <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                    {tile.progress && <span className="truncate">{tile.progress}</span>}
                    {tile.tools.map((tool) => (
                      <span key={tool} className="rounded-full bg-surface2 px-2 py-0.5 font-mono text-[10px]" dir="ltr">
                        🔧 {tool}
                      </span>
                    ))}
                  </div>
                )}

                <div className="max-h-44 min-h-[4.5rem] overflow-y-auto rounded-2xl border border-outline/60 bg-bg/65 p-3 text-xs leading-relaxed">
                  {shownText ? (
                    <>
                      <Markdown text={shownText} />
                      {!isBusy && <FileChips text={shownText} />}
                    </>
                  ) : (
                    <div className="flex h-full items-center justify-between gap-2 text-muted">
                      <span>جاهز لمشاركتك. اضغط الإجراء السريع أو ناديه بالصوت.</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <button
                  type="button"
                  disabled={!!busyAgent || morningBusy}
                  onClick={() => void runAgentTurn(agent.id, agent.quickPrompt, { displayUserText: `${agent.quickLabel} (${agent.nameAr})` })}
                  className="flex items-center gap-1 rounded-full border border-outline bg-surface2/70 px-3 py-1 font-medium hover:bg-surface2 disabled:opacity-40"
                >
                  <Sparkles size={12} style={{ color: agent.accent }} />
                  {agent.quickLabel}
                </button>
                <div className="flex items-center gap-1.5">
                  {tile.latestText && (
                    <button
                      type="button"
                      onClick={() => (isSpeaking ? stopAudio() : void speakForAgent(agent.id, tile.latestText))}
                      className="rounded-full border border-outline px-2.5 py-1 text-[11px] hover:bg-surface2"
                    >
                      {isSpeaking ? '⏹️ إيقاف' : '🔊 اسمع'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Live Hybrid Meeting Feed */}
      <div className={cardCls + ' mb-4 p-4'}>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="text-sm font-semibold">سجل الاجتماع الحيّ ({entries.length})</div>
          {entries.length > 0 && (
            <button
              type="button"
              disabled={!!busyAgent || morningBusy}
              onClick={() => {
                setEntries([])
                setTiles(emptyTiles())
                setLastSpeaker(null)
              }}
              className="flex items-center gap-1 rounded-full border border-outline px-2.5 py-1 text-xs text-muted hover:text-danger disabled:opacity-40"
            >
              <Trash2 size={12} /> تنظيف الغرفة
            </button>
          )}
        </div>
        {entries.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted">
            اضغط «☀️ ابدأ ملخص الصباح» أو احكي بالمايك («شيكلي على الإيميلات»، «ابحثلي عن…»، «رتبلي أولوياتي اليوم»).
          </p>
        ) : (
          <div className="max-h-60 space-y-2.5 overflow-y-auto pe-1">
            {entries.map((e) => {
              const spec = e.speaker === 'user' ? null : getStandupAgent(e.speaker)
              return (
                <div
                  key={e.id}
                  className={`rounded-2xl border p-3 text-xs ${
                    e.speaker === 'user' ? 'ms-6 border-primary/30 bg-primary/10' : 'me-6 border-outline/70 bg-bg/70'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold" style={spec ? { color: spec.accent } : undefined}>
                      {e.speakerName}
                    </span>
                    <span className="text-muted">
                      {new Date(e.at).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <Markdown text={e.text} />
                  <FileChips text={e.text} />
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Bottom Meet-Style Voice + Text Control Dock */}
      <div className={cardCls + ' flex flex-wrap items-center gap-2 p-3'}>
        <button
          type="button"
          disabled={!!busyAgent || morningBusy || transcribing}
          onClick={() => void togglePushToTalk()}
          className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
            pttRec ? 'bg-danger text-white shadow-sm' : 'border border-outline bg-surface2 hover:bg-outline/30'
          }`}
        >
          {pttRec ? <MicOff size={15} /> : <Mic size={15} />}
          {pttRec ? 'أوقف وأرسل' : 'اضغط واحكي'}
        </button>

        <button
          type="button"
          disabled={morningBusy}
          onClick={() => void toggleLiveMeeting()}
          className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
            livePhase ? 'bg-secondary text-white shadow-sm' : 'border border-outline bg-surface2 hover:bg-outline/30'
          }`}
        >
          <Radio size={15} className={livePhase === 'listen' ? 'animate-pulse' : ''} />
          {livePhase ? 'أنهي الاجتماع الحيّ' : 'اجتماع حيّ مستمر'}
        </button>

        <select
          aria-label="توجيه الرسالة لوكيل محدد"
          value={pinnedTarget}
          onChange={(e) => setPinnedTarget(e.target.value as StandupAgentId | 'auto')}
          className={inputCls + ' w-auto py-1.5 text-xs'}
        >
          <option value="auto">🎯 توجيه تلقائي</option>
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
          placeholder="اكتب طلبك للفريق (أو احكي بالمايك)…"
          className={inputCls + ' min-w-[200px] flex-1 py-1.5 text-xs'}
        />

        {busyAgent || morningBusy ? (
          <button
            type="button"
            onClick={cancelAll}
            className="flex items-center gap-1 rounded-full bg-danger px-4 py-2 text-xs font-semibold text-white"
          >
            <Square size={13} /> إيقاف
          </button>
        ) : (
          <button
            type="button"
            disabled={!input.trim() || transcribing}
            onClick={() => void handleSendText(input)}
            className={primaryBtn + ' flex items-center gap-1 py-2 text-xs'}
          >
            <Send size={13} /> إرسال
          </button>
        )}
      </div>
    </PageShell>
  )
}
