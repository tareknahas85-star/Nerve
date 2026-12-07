import { BrowserWindow, ipcMain, type WebContents } from 'electron'
import { analyzeRequest, type Analysis } from '../core/master'
import { normalizeOrchestratorMode, type OrchestratorMode } from '../core/orchestrator'
import { routeNativeAppSkill, ensureNativeAppSkill } from '../core/native-app-route'
import { getSkillsDir } from '../core/paths'
import { skillCatalog } from '../skills/loader'
import { ensureOllama } from '../core/ollama'
import { calculateSavedCost, executeWithFallback } from '../core/fallback'
import { getTierForAnalysis } from '../core/router'
import { costClassOf, COST_LABEL, getCostPolicy } from '../core/cost-policy'
import { freeResumeInfo } from '../core/model-health'
import { executeWithSkill } from '../skills/executor'
import { runCouncil, resetCouncilTrace, getLastCouncilTrace, type CouncilInfo } from '../core/council'
import { CLAUDE_CLI, CLAUDE_CLI_MODELS, claudeCliPath, cliModelName, isCliModel } from '../core/cli-models'
import { CODEX_CLI, CODEX_MODEL_PREFIX, GEMINI_CLI, codexCliPath, codexModelsList, geminiCliPath } from '../core/cli-agent'
import { subscriptionEnginesEnabled } from '../core/feature-flags'
import { registerManagementHandlers } from './management'
import { activeProject, buildProject, getConversation, listProjects, saveConversation, setTabProject } from '../core/workspace'
import { listAgents } from '../core/agents'
import { missingFileClaims, claimsWarning } from '../core/claims'
import { setScheduleRunner, startScheduler } from '../core/scheduler'
import { refreshFreeRanking } from '../core/free-best'
import { buildProjectContext } from '../core/project-context'
import { masterMemoryPrompt, recordTurn } from '../core/master-memory'
import { registerAccountsHandlers } from './accounts-ipc'
import { registerMediaIpc } from './media-gen'
import { registerMediaAccountsIpc } from './media-accounts'
import { registerAttachHandlers } from './attach'
import { registerExtrasHandlers } from './extras'
import { registerMasterTestHandlers } from './master-test-ipc'
import { registerTransferHandlers } from './transfer'
import { registerUpdateHandlers } from './updates'
import { registerHfHandlers, hfFreeCached } from './hf'
import { registerPlatformHandlers } from './platforms'
import { registerProviderCheck, checkProvider } from './provider-check'
import { registerRemoteHandlers } from './remote-ipc'
import { notifyPhones, setRemoteBridge } from '../remote/host'
import { registerFreeProbeHandlers, startFreeWatch } from './freeprobe'
import { notifyDone } from '../core/telegram'
import { startTelegramInbound, TG_TAB } from '../core/telegram-in'
import { registerConnectorsHandlers } from './connectors-ipc'
import { registerHealthCheck } from './healthcheck'
import { registerNetHealthHandlers } from './netcheck'
import { registerLearnHandlers } from './learn-ipc'
import { registerNotebookIpc, setNotebookRunner } from './notebook-ipc'
import { registerVoiceIpc } from './voice-ipc'
import { registerLiveIpc } from './live-voice'
import { registerTranslateIpc } from './live-translate'
import { registerWakeIpc } from './wake-live'
import { registerOrbIpc } from './orb'
import { recordTurn as recordLearning } from '../core/learning'
import { needsFreshInfo, needsLocation } from '../core/guidance'
import { memoryPrompt } from '../core/memory'
import { autoMemory } from '../core/auto-memory'
import { runInContext, cancelRun, isUnattended, setRunMaster, addStage, getStages, type RunMode, pushInjection, takeLeftover } from '../core/progress'
import { createStreamBatcher } from '../core/stream-batch'
import { ensureCatalogFresh, listCatalog } from '../core/catalog'
import { apinexFreeIds, hasApinexKey } from '../core/apinex'
import { nvidiaFreeIds, hasNvidiaKey, startNvidiaWatch } from '../core/nvidia'
import { badReplyReason } from '../core/reply-quality'
import { CUSTOM_PREFIX, getCustomModel, listCustomModelViews } from '../core/custom-models'
import { getApiKey, setApiKey } from '../store/secure-store'
import { isGoAhead, routingInput } from '../core/delegation'

const KEY_NAMES = ['OPENROUTER_API_KEY', 'APINEX_API_KEY', 'NVIDIA_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'HUGGINGFACE_API_KEY', 'VIRUSTOTAL_API_KEY'] as const
type KeyName = (typeof KEY_NAMES)[number]

function isKeyName(k: unknown): k is KeyName {
  return typeof k === 'string' && (KEY_NAMES as readonly string[]).includes(k)
}

// The core logic reads keys from process.env, so keys saved in the secure store are copied there.
// Phone chats are mirrored into the normal conversation list (title starts with the phone icon), one conversation per phone tab.
const phoneConv = new Map<string, string>()
function mirrorPhoneChat(tabId: string, projectId: string | null, text: string, r: Record<string, unknown>): void {
  try {
    const cur = phoneConv.get(tabId) ? getConversation(phoneConv.get(tabId) as string) : null
    const at = Date.now()
    const meta = typeof r.meta === 'string' ? r.meta.split(' | Stats:')[0] : undefined
    const saved = saveConversation({
      id: cur?.id,
      projectId,
      messages: [
        ...(cur?.messages ?? []),
        { role: 'user', content: '📱 ' + text.slice(0, 4000), at },
        { role: 'assistant', content: String(r.content ?? ''), meta, at }
      ]
    })
    phoneConv.set(tabId, saved.id)
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('conv:changed')
  } catch {
    /* mirroring is best effort */
  }
}

export function hydrateEnvFromStore(): void {
  for (const k of KEY_NAMES) {
    const v = getApiKey(k)
    if (v) process.env[k] = v
  }
}

export function registerIpcHandlers(): void {
  registerManagementHandlers()
  registerAccountsHandlers()
  registerMediaIpc()
  registerMediaAccountsIpc()
  registerConnectorsHandlers()
  registerAttachHandlers()
  registerExtrasHandlers()
  registerMasterTestHandlers()
  registerTransferHandlers(hydrateEnvFromStore)
  registerUpdateHandlers()
  registerHfHandlers()
  registerPlatformHandlers()
  registerProviderCheck()
  registerHealthCheck()
  registerNetHealthHandlers()
  registerLearnHandlers()
  registerFreeProbeHandlers()
  void ensureOllama()

  type Hist = { role: 'user' | 'assistant'; content: string }[]
  type LastRun = { userMsg: string; analysis: Analysis; tried: string[]; masterMs: number; history: Hist; projectId: string | null }
  const cleanHistory = (h: unknown): Hist => {
    if (!Array.isArray(h)) return []
    const out: Hist = []
    for (const m of h) {
      if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') continue
      const c = m.content.trim()
      if (!c || c.startsWith('Error:')) continue
      out.push({ role: m.role, content: c.length > 3000 ? c.slice(0, 3000) + '…' : c })
    }
    let tail = out.slice(-12)
    let total = 0
    const keep: Hist = []
    for (let i = tail.length - 1; i >= 0; i--) {
      total += tail[i].content.length
      if (total > 12000) break
      keep.unshift(tail[i])
    }
    tail = keep
    while (tail.length && tail[0].role !== 'user') tail.shift()
    return tail
  }
  // One "last run" per tab, so "retry with another model" works independently in each tab.
  const lastRuns = new Map<string, LastRun>()

  // Models the user may pick explicitly in a tab (enabled custom models + enabled catalog models).
  type PickerItem = { value: string; label: string; tier: string; keyed?: boolean }
  // الموديل المحلي = سيرفر على جهازك (Ollama أو LM Studio). بنعرضو بفئة «محلي» بالقائمة بس، والتوجيه بيضل يستعمل الفئة الأصلية.
  const isLocalBase = (u?: string): boolean => /localhost|127\.0\.0\.1|:11434|:1234/i.test(u ?? '')
  const pickerModels = (): PickerItem[] => [
    // keyed: هل الموديل عنده مفتاح محفوظ (الواجهة تستخدمها لخيارات المنفّذ والمراجع في وضع بناء المشروع)
    ...listCustomModelViews()
      .filter((m) => m.enabled)
      .map((m) => ({ value: CUSTOM_PREFIX + m.id, label: m.name, tier: isLocalBase(m.baseURL) ? 'LOCAL' : m.tier, keyed: m.hasKey })),
    ...listCatalog()
      .models.filter((m) => m.pricePerM === 0)
      .map((m) => ({ value: m.id, label: (m.name || m.id) + ' (OpenRouter)', tier: m.tier })),
    // 5.18.0: موديلات apinex المجانية بقائمة المحادثة (مجرد ما يكون مفتاحو موجود).
    ...(hasApinexKey() ? apinexFreeIds().map((id) => ({ value: id, label: id.replace(/^apinex:/, '') + ' (apinex)', tier: 'TIER_1_FREE' })) : []),
    ...(hasNvidiaKey() ? nvidiaFreeIds().map((id) => ({ value: id, label: id.replace(/^nvidia:/, '') + ' (NVIDIA)', tier: 'TIER_1_FREE' })) : []),
    // 5.18.0: موديلات Hugging Face المجانية يلي بتدعم الأدوات (بعد سحب القائمة من الإعدادات).
    ...hfFreeCached().filter((m) => m.tools).map((m) => ({ value: 'hf:' + m.id, label: m.id + ' (HF)', tier: 'TIER_1_FREE' })),
    // Subscription accounts through their official CLI (enabled by default in prefs).
    ...(subscriptionEnginesEnabled() && geminiCliPath() ? [{ value: GEMINI_CLI, label: 'Google Gemini (حسابك — اشتراك)', tier: 'SUBSCRIPTION' }] : []),
    ...(subscriptionEnginesEnabled() && codexCliPath() ? [{ value: CODEX_CLI, label: 'ChatGPT (حسابك — الافتراضي)', tier: 'SUBSCRIPTION' }] : []),
    ...(subscriptionEnginesEnabled() && codexCliPath() ? codexModelsList().map((slug) => ({ value: CODEX_MODEL_PREFIX + slug, label: 'ChatGPT: ' + slug + ' (حسابك)', tier: 'SUBSCRIPTION' })) : []),
    ...(subscriptionEnginesEnabled() && claudeCliPath() ? [CLAUDE_CLI, ...CLAUDE_CLI_MODELS.map((x) => x.id)].map((id) => ({ value: id, label: cliModelName(id), tier: 'SUBSCRIPTION' })) : [])
  ]
  const parseMode = (raw: unknown): RunMode => {
    const r = raw as { kind?: unknown; id?: unknown } | null
    if (r && r.kind === 'auto') return { kind: 'auto' }
    if (r && r.kind === 'council') {
      const q = raw as { author?: unknown; critic?: unknown }
      const ok = (v: unknown): string | undefined => (typeof v === 'string' && pickerModels().some((m) => m.value === v) ? v : undefined)
      return { kind: 'council', author: ok(q.author), critic: ok(q.critic) }
    }
    if (r && r.kind === 'model' && typeof r.id === 'string' && pickerModels().some((m) => m.value === r.id)) {
      return { kind: 'model', id: r.id }
    }
    return { kind: 'free' } // anything unknown falls back to the safe free-only mode
  }

  // At most 2 requests run at the same time; the rest wait their turn (protects the free quotas).
  const MAX_PARALLEL = 2
  let running = 0
  const waiters: (() => void)[] = []
  const acquire = async (): Promise<void> => {
    if (running < MAX_PARALLEL) {
      running++
      return
    }
    await new Promise<void>((res) => waiters.push(res))
  }
  const release = (): void => {
    const next = waiters.shift()
    if (next) next()
    else running--
  }

  type Opts = { tabId: string; projectId: string | null; mode: RunMode; allowWeaker?: boolean; master?: boolean; orchestrator?: OrchestratorMode; persona?: string }

  // 5.21.46: a "free only" project never stops at the paid question: the UI waits for the free models to come back and continues by itself.
const waitInfo = (none: boolean, projectPath?: string): { freeOnly?: boolean; waitSec?: number; waitKind?: string } => {
  if (!none || getCostPolicy(projectPath) !== 'free-only') return {}
  const w = freeResumeInfo()
  return { freeOnly: true, waitSec: w.sec, waitKind: w.kind }
}

const runChat = async (sender: WebContents, input: string, retry: boolean, rawHistory: unknown, o: Opts) => {
    // OpenRouter اختياري (انظر Onboarding): نكتفي بوجود أي مسار قابل للتشغيل، مش بمفتاح OpenRouter لحاله.
    const hasAnyRoute =
      !!process.env.OPENROUTER_API_KEY ||
      !!process.env.APINEX_API_KEY ||
      !!process.env.NVIDIA_API_KEY ||
      !!process.env.GEMINI_API_KEY ||
      !!process.env.OPENAI_API_KEY ||
      !!process.env.ANTHROPIC_API_KEY ||
      !!process.env.HUGGINGFACE_API_KEY ||
      listCustomModelViews().some((m) => m.enabled && m.hasKey) ||
      pickerModels().some((m) => m.tier === 'SUBSCRIPTION')
    // المحادثة العادية: المجاني أولاً، وإذا فشل بتكمل للمدفوع. يكفيها أي مسار قابل للتشغيل.
    if (o.mode.kind !== 'model' && !(o.mode.kind === 'council' && o.mode.author && o.mode.critic) && !hasAnyRoute) {
      return {
        content: 'ما في أي مفتاح أو حساب مفعّل. أضف مفتاح (OpenRouter أو apinex أو Gemini أو OpenAI أو موديل مخصص) من الإعدادات.',
        failed: true
      }
    }
    const prev = lastRuns.get(o.tabId)
    if (retry && !prev) return { content: 'ما في طلب سابق لنعيده.', failed: true }
    const send = (ch: string, ...a: unknown[]): void => {
      try {
        sender.send(ch, o.tabId, ...a)
      } catch {
        /* window closed */
      }
    }
    const streamOut = createStreamBatcher((kind, t) => send('chat:stream', kind, t))
    const out = await runInContext(
      o.tabId,
      o.mode,
      (t) => send('chat:progress', t),
      (k, t) => (k === 'reset' ? streamOut.reset() : streamOut.chunk(t ?? '')),
      async (signal) => {
        if (running >= MAX_PARALLEL) send('chat:progress', 'بانتظار دوره (طلبين شغالين)…')
        await acquire()
        try {
          if (signal.aborted) return { content: '', cancelled: true }
          const started = Date.now()
          let userMsg = input
          let analysis: Analysis
          let masterMs = 0
          let exclude: string[] = []
          const history: Hist = retry && prev ? prev.history : cleanHistory(rawHistory)
          const projectId = retry && prev ? prev.projectId : o.projectId
          if (retry && prev) {
            analysis = o.allowWeaker ? { ...prev.analysis, allowWeaker: true } : prev.analysis
            // Picking an explicit model again is a fresh choice, so earlier failures do not exclude it.
            exclude = o.mode.kind === 'model' ? prev.tried.filter((t) => t !== (o.mode as { id: string }).id) : o.mode.kind === 'council' && o.mode.author ? prev.tried.filter((t) => t !== (o.mode as { author?: string }).author) : prev.tried
            userMsg = prev.userMsg
            masterMs = prev.masterMs
          } else {
            const confP = o.projectId ? listProjects().projects.find((p) => p.id === o.projectId) : null
            const orchMode = normalizeOrchestratorMode(o.orchestrator, o.master ?? o.mode.kind !== 'auto')
            // 5.21.8: الموافقة القصيرة («اي بلش») بتنحلّل مع طلبها الأصلي، ودايماً مع أدوات.
            const goAhead = isGoAhead(userMsg, history)
            const analyzed = async (): Promise<Analysis> => {
              const a = await analyzeRequest(routingInput(userMsg, history), !!confP?.confidential, orchMode === 'off' ? 'auto' : orchMode)
              return goAhead ? { ...a, need_tools: true, complexity: a.complexity === 'simple' ? 'medium' : a.complexity } : a
            }
            // عند اختيار موديل يدوي والمنسّق على «تلقائي» (الافتراضي للموديل اليدوي بدون مايسترو)، لا تحليل إلا إذا طلب المستخدم تخطيط عميق (deep).
            if (o.mode.kind === 'model') {
              analysis =
                orchMode === 'deep'
                  ? await analyzed()
                  : { complexity: 'medium', type: 'chat', need_skill: 'none', need_tools: false, reason: 'موديل مختار يدوياً', source: 'none', orchestratorMode: 'off' }
            } else if (o.mode.kind === 'auto') {
              if (orchMode !== 'off') {
                const a = await analyzed()
                analysis = { ...a, complexity: a.complexity === 'simple' ? 'medium' : a.complexity, need_tools: true }
              } else {
                const base: Analysis = { complexity: 'complex', type: 'code', need_skill: 'none', need_tools: true, reason: 'بناء مشروع: Orchestrator متوقف ← الأقوى أولاً', source: 'none', orchestratorMode: 'off' }
                ensureNativeAppSkill(getSkillsDir())
                let skillNames: string[] = []
                try {
                  skillNames = (await skillCatalog()).map((c) => c.name)
                } catch {
                  skillNames = []
                }
                analysis = routeNativeAppSkill(routingInput(userMsg, history), base, skillNames)
              }
            } else if (orchMode !== 'off') {
              analysis = await analyzed()
            } else if (o.mode.kind === 'council') {
              analysis = { complexity: 'medium', type: 'chat', need_skill: 'none', need_tools: false, reason: 'المجلس: وضع مباشر', source: 'none', orchestratorMode: 'off' }
            } else {
              analysis = { complexity: 'medium', type: 'chat', need_skill: 'none', need_tools: false, reason: 'محادثة عادية: وضع مباشر', source: 'none', orchestratorMode: 'off' }
            }
            masterMs = Date.now() - started
          }
          setRunMaster(o.mode.kind === 'model' ? o.orchestrator === 'deep' : normalizeOrchestratorMode(o.orchestrator, o.master ?? o.mode.kind !== 'auto') !== 'off')
          addStage('تحليل المايسترو', masterMs)
          if (signal.aborted) return { content: '', cancelled: true }
          console.log('[UI] Analysis:', analysis)
          const project = projectId ? (listProjects().projects.find((p) => p.id === projectId) ?? null) : null
          setTabProject(project)
          const projectCtx = project ? buildProjectContext(project) : undefined
          const mem = memoryPrompt(projectId)
          const mm = masterMemoryPrompt(projectId, userMsg)
          const personaHint =
            o.persona === 'designer'
              ? 'دور التخصص: أنت الآن تساعد مصمماً وصانع محتوى إبداعي. ركّز على الأفكار البصرية، الألوان، التايبوغرافي، وصياغة البرومبتات الدقيقة.'
              : o.persona === 'architect'
                ? 'دور التخصص: أنت الآن تساعد مهندساً معمارياً ومصمم ديكور. ركّز على توزيع المساحات، الإضاءة، المواد، تحليل المخططات، وجداول الكميات الواضحة.'
                : ''
          const extra = [personaHint, projectCtx, mm?.text, mem?.text].filter(Boolean).join('\n\n') || undefined
          const execStart = Date.now()
          resetCouncilTrace()
          let result = await executeWithSkill(userMsg, analysis, extra, exclude, history, project)
          let council: CouncilInfo | null = null
          if (o.mode.kind === 'council' && result.modelUsed !== 'none' && result.content && !signal.aborted) {
            const c = await runCouncil(userMsg, analysis, result as never, history, { ...(o.mode.author || o.mode.critic ? { critic: o.mode.critic, manual: true } : {}), confidential: !!project?.confidential })
            result = c.result as typeof result
            council = c.info
          }
          const execMs = Date.now() - execStart
          addStage('تنفيذ + مراجعة', execMs)
          if (signal.aborted) return { content: '', cancelled: true }
          if (result.modelUsed === 'none' && retry) return { content: result.content, failed: true, needsChoice: true, ...waitInfo(true, project?.path ?? buildProject()?.path) }
          lastRuns.set(o.tabId, { userMsg, analysis, tried: [...exclude, ...result.triedModels], masterMs, history, projectId })
          const isCustom = result.modelUsed.startsWith(CUSTOM_PREFIX)
          const isCli = isCliModel(result.modelUsed)
          const shownModel = isCli
            ? cliModelName(result.modelUsed)
            : isCustom
              ? (getCustomModel(result.modelUsed.slice(CUSTOM_PREFIX.length))?.name ?? result.modelUsed)
              : result.modelUsed
          const costTag = result.modelUsed === 'none' ? '' : ' · ' + COST_LABEL[costClassOf(result.modelUsed, isCliModel)] // 5.21.41: free / personal account / key
          const saved = isCli ? 'استخدمت اشتراكك (بدون رصيد API)' : isCustom ? 'استخدمت موديلك المخصص' : calculateSavedCost(result.modelUsed, analysis)
          const u = result.usage
          const stats = {
            masterMs,
            execMs,
            totalMs: Date.now() - started,
            master: analysis.source ?? '',
            masterModel: analysis.masterModel ?? '',
            masterError: analysis.masterError ?? '',
            complexity: analysis.complexity,
            type: analysis.type,
            promptTokens: u?.promptTokens ?? 0,
            completionTokens: u?.completionTokens ?? 0,
            tps: u && u.genMs > 0 ? Math.round((u.completionTokens / (u.genMs / 1000)) * 10) / 10 : 0,
            est: u?.estimated ?? false,
            memory: mem?.count ?? 0,
            tools: result.toolsUsed ?? [],
            why: (result.toolsUsed ?? []).length ? [needsFreshInfo(userMsg) ? 'الطلب بيحتاج معلومة حديثة أو خارجية فانفرضت أدوات البحث' : '', needsLocation(userMsg) ? 'الطلب عن مكانك فانعرضت أدوات الموقع' : '', analysis.need_tools ? 'المايسترو صنّف الطلب كبيحتاج أدوات' : ''].filter(Boolean).join(' + ') || 'الموديل اختارها لأنها بتناسب الطلب' : '',
            failures: (result.failures ?? []).map((f) => ({ ...f, model: f.model.startsWith(CUSTOM_PREFIX) ? (getCustomModel(f.model.slice(CUSTOM_PREFIX.length))?.model ?? f.model) + ' · ' + COST_LABEL[costClassOf(f.model, isCliModel)] : f.model })),
            stages: getStages(),
            retried: retry,
            plan: analysis.plan ?? []
          }
          const nm = (id?: string): string | undefined => (id && isCliModel(id) ? cliModelName(id) : id?.startsWith(CUSTOM_PREFIX) ? (getCustomModel(id.slice(CUSTOM_PREFIX.length))?.name ?? id) : id)
          const detail = (result as { modelDetail?: string }).modelDetail
          const effUsed = (result as { effort?: string }).effort
          const lock = project?.confidential ? ' 🔒' : ''
          const meta = `Model: ${shownModel}${costTag}${detail && !shownModel.includes(detail) ? ' [' + detail + ']' : ''}${effUsed ? ' · effort ' + effUsed : ''}${lock} | Memory: ${mem ? mem.count + (mem.truncated ? '+' : '') : 0} | Tools: ${result.toolsUsed?.length ? result.toolsUsed.join(',') : '-'} | Skill: ${analysis.skill ?? analysis.need_skill} | ${council ? 'Council: ' + (council.revised ? 'صُحّح بعد مراجعة ' + nm(council.critic) + ' (' + council.issues + ' ملاحظات)' : council.ran ? 'راجعه ' + nm(council.critic) + ' — ' + (council.skipped ?? 'بدون تعديل') : (council.skipped ?? '')) + ' | ' : ''}${saved} | Tried: ${result.triedModels.join(' -> ')} | Stats: ${JSON.stringify(stats)}`
          if (result.modelUsed !== 'none') recordTurn(projectId, userMsg, result.content)
          // Local-only learning (counters, never text); skipped for confidential projects and scheduled runs.
          try {
            recordLearning({ userMsg, toolsUsed: result.toolsUsed ?? [], ok: result.modelUsed !== 'none', confidential: !!project?.confidential, unattended: isUnattended() || o.tabId.startsWith('sched-') })
          } catch {
            /* learning is best-effort */
          }
          // Automatic memory: lasting facts the user stated are added to the memory list (visible and deletable); skipped for confidential projects and scheduled runs.
          if (result.modelUsed !== 'none') {
            void autoMemory({ userMsg, reply: result.content, confidential: !!project?.confidential, unattended: isUnattended() || o.tabId.startsWith('sched-') })
          }
          // A task started on the PC also pings the paired phone app (tasks the phone started already get their own reply there).
          if (o.tabId !== TG_TAB && !o.tabId.startsWith('phone-') && Date.now() - started >= 20000)
            notifyPhones(result.modelUsed === 'none' ? 'ما خلصت المهمة' : 'خلصت المهمة على الكمبيوتر', project?.confidential ? 'مشروع سري — ما بنبعت تفاصيل' : userMsg.split('\n[ملفات مرفقة')[0].replace(/\s+/g, ' ').slice(0, 80))
          if (o.tabId !== TG_TAB) notifyDone({ unattended: isUnattended(), confidential: !!project?.confidential, ms: Date.now() - started, model: shownModel, preview: userMsg.split('\n[ملفات مرفقة')[0], failed: result.modelUsed === 'none' })
          // needsChoice: nothing answered (free chain exhausted or the picked model failed) -> the UI asks the user what to do.
          const warn = result.modelUsed === 'none' ? '' : claimsWarning(missingFileClaims(result.content, project?.path))
          const tl = result.toolsUsed ?? []
          const skillHint = result.modelUsed !== 'none' && !project?.confidential && o.tabId !== TG_TAB && !o.tabId.startsWith('sched-') && tl.length >= 4 && !(result.failures ?? []).length && !badReplyReason(result.content) ? { tools: tl } : undefined
          return { content: result.content + warn, meta: result.modelUsed === 'none' ? undefined : meta, needsChoice: result.modelUsed === 'none', policyRefused: !!result.policyRefused, ...waitInfo(result.modelUsed === 'none', project?.path ?? buildProject()?.path), skillHint, ...(process.env.AIR_BENCH === '1' ? { bench: getLastCouncilTrace() } : {}) }
        } catch (e) {
          if (signal.aborted) return { content: '', cancelled: true }
          return { content: 'Error: ' + (e instanceof Error ? e.message : String(e)), failed: retry }
        } finally {
          release()
        }
      },
      (ev) => send('chat:tool', ev)
    )
    streamOut.flush()
    return out
  }

  const tabOf = (o: unknown): Opts => {
    const r = (o ?? {}) as { tabId?: unknown; projectId?: unknown; mode?: unknown; allowWeaker?: unknown; master?: unknown; orchestrator?: unknown; persona?: unknown }
    return {
      master: typeof r.master === 'boolean' ? r.master : undefined,
      orchestrator: r.orchestrator === 'auto' || r.orchestrator === 'deep' || r.orchestrator === 'off' ? r.orchestrator : undefined,
      tabId: typeof r.tabId === 'string' && r.tabId ? r.tabId : 'default',
      projectId: typeof r.projectId === 'string' ? r.projectId : null,
      mode: parseMode(r.mode),
      allowWeaker: r.allowWeaker === true,
      persona: typeof r.persona === 'string' ? r.persona : undefined
    }
  }

  setNotebookRunner(async (prompt) => {
    const fake = { send: () => undefined } as unknown as WebContents
    return (await runChat(fake, prompt, false, [], { tabId: 'notebook', projectId: null, mode: { kind: 'auto' } })) as { content: string; failed?: boolean }
  })
  registerNotebookIpc()
  registerVoiceIpc()
  registerLiveIpc()
  registerTranslateIpc()
  registerWakeIpc()
  registerOrbIpc()
  setScheduleRunner(async (prompt, projectId, mode, taskId) => {
    const fake = { send: () => undefined } as unknown as WebContents
    return (await runChat(fake, prompt, false, [], { tabId: 'sched-' + taskId, projectId, mode: mode === 'free' ? { kind: 'free' } : { kind: 'auto' } })) as { content: string; failed?: boolean; meta?: string }
  })
  startTelegramInbound(async (text, projectId) => {
    const fake = { send: () => undefined } as unknown as WebContents
    return (await runChat(fake, text, false, [], { tabId: TG_TAB, projectId, mode: { kind: 'auto' } })) as { content: string; failed?: boolean }
  })
  // Phone link: the same chat pipeline, driven by an encrypted remote session (see src/remote).
  setRemoteBridge({
    models: () => pickerModels(),
    run: (a, sink) => {
      const fake = { send: (ch: string, _tab: string, ...args: unknown[]) => sink(ch, args) } as unknown as WebContents
      return (runChat(fake, a.text, false, a.history, { tabId: a.tabId, projectId: a.projectId, mode: parseMode(a.mode) }) as Promise<Record<string, unknown>>).then((r) => {
        mirrorPhoneChat(a.tabId, a.projectId, a.text, r)
        return r
      })
    }
  })
  registerRemoteHandlers()
  startScheduler()
  startFreeWatch()
  startNvidiaWatch()
  void refreshFreeRanking()
  ensureCatalogFresh()

  ipcMain.handle('agents:run', async (event, id: unknown, task: unknown) => {
    const a = listAgents().find((x) => x.id === id)
    const t = typeof task === 'string' ? task.trim().slice(0, 20000) : ''
    if (!a) return { content: 'ما لقيت الوكيل.', failed: true }
    if (!t) return { content: 'اكتب المهمة أول.', failed: true }
    if (a.runOn === 'cloud') return { content: 'هالوكيل مضبوط سحابي بس. بيشتغل من تيليغرام أو الموبايل لما الكمبيوتر مطفي.', failed: true }
    const p = activeProject()
    if (p?.confidential) return { content: '🔒 المشروع الفعّال سري. غيّر المشروع أول.', failed: true }
    const r = (await runChat(event.sender, (a.prompt ? a.prompt + '\n\n' : '') + 'المهمة: ' + t, false, [], { tabId: 'agent-' + a.id, projectId: p?.id ?? null, mode: { kind: 'auto' } })) as { content: string; failed?: boolean }
    return { content: String(r.content ?? ''), failed: !!r.failed }
  })
  ipcMain.handle('chat:send', (event, userMsg: unknown, history?: unknown, opts?: unknown) => {
    if (typeof userMsg !== 'string' || !userMsg.trim()) return { content: 'Error: empty message' }
    return runChat(event.sender, userMsg, false, history, tabOf(opts))
  })
  ipcMain.handle('chat:retry', (event, opts?: unknown) => runChat(event.sender, '', true, undefined, tabOf(opts)))
  ipcMain.handle('chat:enhancePrompt', async (_e, rawText: unknown, domain: unknown) => {
    const text = typeof rawText === 'string' ? rawText.trim().slice(0, 4000) : ''
    if (!text) return { ok: false, error: 'اكتب فكرة أولاً' }
    const dom = typeof domain === 'string' ? domain : 'everyday'
    const analysis: Analysis = { complexity: 'simple', type: 'chat', need_skill: 'none', need_tools: false, reason: 'enhance', source: 'none' }
    const candidates = getTierForAnalysis(analysis).slice(0, 6)
    if (!candidates.length) return { ok: false, error: 'أضف مفتاح API أو سجّل دخول بـ OpenRouter أولاً' }
    const domainSys =
      dom === 'image'
        ? 'You are an expert visual prompt engineer. Rewrite the user idea into a rich, vivid image/video prompt (lighting, lens/materials, framing, mood). Keep Arabic if purely Arabic prose helps, or concise English descriptive phrasing best suited for image models. Return ONLY the enhanced prompt without quotes or preamble.'
        : dom === 'architect'
          ? 'أنت مساعد خبير بالهندسة المعمارية والتصميم الداخلي. أعد صياغة طلب المستخدم بشكل منظم وواضح (يشمل المعطيات المطلوبة، الأسلوب المعماري، المواد والإضاءة أو المخرجات مثل جدول كميات/تحليل مخطط) بنفس لغة المستخدم. أرجع النص المحسّن فقط بدون مقدمات أو علامات تنصيص.'
          : dom === 'designer'
            ? 'أنت مخرج فني وخبير تصميم إبداعي. أعد صياغة طلب المستخدم ليكون مفصّلاً ودقيقاً (الأسلوب البصري، الألوان، التايبوغرافي، الجمهور المستهدف، والمخرج النهائي) بنفس لغة المستخدم. أرجع النص المحسّن فقط بدون مقدمات أو علامات تنصيص.'
            : 'أنت خبير صياغة طلبات ذكاء اصطناعي. حوّل فكرة المستخدم المختصرة إلى طلب واضح ومحدد النتائج والخطوات بنفس لغة المستخدم. أرجع الطلب المحسّن فقط بدون مقدمات أو علامات تنصيص.'
    try {
      const r = await executeWithFallback(candidates, text, analysis, domainSys, null, [])
      if (!r.success || !r.content?.trim()) return { ok: false, error: 'ما قدرنا نحسّن الطلب هلق، جرّب مرة تانية.' }
      return { ok: true, text: r.content.trim().replace(/^["«]|["»]$/g, '') }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  })
  ipcMain.handle('chat:inject', (_e, tabId: unknown, text: unknown) => (typeof tabId === 'string' && typeof text === 'string' ? pushInjection(tabId || 'default', text) : false))
  ipcMain.handle('chat:takeLeftover', (_e, tabId: unknown) => takeLeftover(typeof tabId === 'string' && tabId ? tabId : 'default'))
  ipcMain.handle('chat:cancel', (_e, tabId?: unknown) => {
    cancelRun(typeof tabId === 'string' && tabId ? tabId : 'default')
    return true
  })
  ipcMain.handle('models:picker', () => pickerModels())
  // مرشّحو المنفّذ/المراجع: الموديلات المخصصة/المباشرة بمفتاح + موديلات OpenRouter المدفوعة + NVIDIA + APInex + حسابات الاشتراكات.
  ipcMain.handle('roles:candidates', () => {
    const out: { value: string; label: string; tier: string; keyed?: boolean }[] = []
    const seen = new Set<string>()
    const push = (item: { value: string; label: string; tier: string; keyed?: boolean }): void => {
      if (seen.has(item.value)) return
      seen.add(item.value)
      out.push(item)
    }
    for (const m of listCustomModelViews()) {
      if (m.enabled && m.hasKey) push({ value: CUSTOM_PREFIX + m.id, label: m.name, tier: m.tier, keyed: true })
    }
    if (process.env.OPENROUTER_API_KEY) {
      const paidOr = listCatalog()
        .models.filter((m) => /^(anthropic|openai|google|x-ai|deepseek|qwen)\//i.test(m.id) && m.tier !== 'TIER_1_FREE' && !/:free$/i.test(m.id))
        .sort((a, b) => a.id.localeCompare(b.id))
      for (const m of paidOr) push({ value: m.id, label: (m.name || m.id) + ' (OpenRouter)', tier: m.tier, keyed: true })
    }
    if (hasNvidiaKey()) {
      for (const id of nvidiaFreeIds()) push({ value: id, label: id.replace(/^nvidia:/, '') + ' (NVIDIA)', tier: 'TIER_1_FREE', keyed: true })
    }
    if (hasApinexKey()) {
      for (const id of apinexFreeIds()) push({ value: id, label: id.replace(/^apinex:/, '') + ' (apinex)', tier: 'TIER_1_FREE', keyed: true })
    }
    if (subscriptionEnginesEnabled()) {
      if (geminiCliPath()) push({ value: GEMINI_CLI, label: 'Gemini (Antigravity)', tier: 'SUBSCRIPTION' })
      if (codexCliPath()) {
        push({ value: CODEX_CLI, label: 'ChatGPT Codex (حسابك، الافتراضي)', tier: 'SUBSCRIPTION' })
        for (const slug of codexModelsList()) push({ value: CODEX_MODEL_PREFIX + slug, label: 'ChatGPT Codex: ' + slug, tier: 'SUBSCRIPTION' })
      }
      if (claudeCliPath()) {
        for (const id of [CLAUDE_CLI, ...CLAUDE_CLI_MODELS.map((x) => x.id)]) push({ value: id, label: cliModelName(id), tier: 'SUBSCRIPTION' })
      }
    }
    return out
  })
  ipcMain.handle('keys:get', (_event, key: unknown) => (isKeyName(key) ? getApiKey(key) : ''))

  ipcMain.handle('keys:set', (_event, key: unknown, value: unknown) => {
    if (!isKeyName(key) || typeof value !== 'string') return false
    setApiKey(key, value)
    if (value) process.env[key] = value
    else delete process.env[key]
    if (value.trim() && (key === 'OPENAI_API_KEY' || key === 'ANTHROPIC_API_KEY')) {
      void checkProvider(key === 'OPENAI_API_KEY' ? 'openai' : 'anthropic').catch(() => undefined)
    }
    return true
  })
}
