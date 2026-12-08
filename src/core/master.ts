import { hostOf } from './hosts'
import OpenAI from 'openai'
import { APPROVED_LOCAL_MASTERS, MASTER_MODELS } from './config'
import { listCustomModels, getCustomModel, clientForCustomModel, CUSTOM_PREFIX } from './custom-models'
import { getPrefs } from './prefs'
import { getApiKey } from '../store/secure-store'
import { apinexClient, apinexModelId, hasApinexKey, isApinexModel } from './apinex'
import { hasNvidiaKey, nvidiaClient, nvidiaFreeIds, nvidiaModelId } from './nvidia'
import { skillCatalog } from '../skills/loader'
import { emitProgress, currentSignal } from './progress'
import { cliModelName, isCliModel, claudeCliPath, hasClaudeSubscription } from './cli-models'
import { geminiCliPath, codexCliPath, runCliChatEx, hasAgySubscription, codexLoggedIn, GEMINI_CLI, CODEX_CLI } from './cli-agent'
import { getCostPolicy } from './cost-policy'
import { buildProject } from './workspace'
import { subscriptionEnginesEnabled } from './feature-flags'
import { modelBlockReason, noteModelFailure, noteRateLimit, noteModelOk, blockNote } from './model-health'
import { isLocalBaseURL } from './local-guard'
import { routeNativeAppSkill, ensureNativeAppSkill } from './native-app-route'
import { getSkillsDir } from './paths'
import { parseBlueprintFields, type OrchestratorMode } from './orchestrator'
import { ensureOllama } from './ollama'

const LOCAL_BASE = 'http://127.0.0.1:11434'
export type Analysis = {
  complexity: 'simple' | 'medium' | 'complex'
  type: 'chat' | 'code' | 'research' | 'file_task'
  need_skill: 'none' | 'delegate-coding' | 'delegate-research' | 'delegate-file'
  need_tools: boolean
  reason: string
  skill?: string // optional imported skill picked by the maestro
  source?: string // which maestro answered: local | openrouter | fallback
  masterModel?: string
  masterError?: string // why the master the user picked did not answer (shown in the stats)
  allowWeaker?: boolean // set only when the user approved continuing with a lighter model after a strong-model refusal
  plan?: string[] // step-by-step execution blueprint produced by the Orchestrator
  verifyCriteria?: string // final verification condition from the Orchestrator
  orchestratorMode?: OrchestratorMode
}


export const SYSTEM_PROMPT =
  'You are the Orchestrator and request planner. Analyze the user request and return ONLY valid JSON without markdown. ' +
  'Format: {"complexity":"simple|medium|complex","type":"chat|code|research|file_task","need_skill":"none|delegate-coding|delegate-research|delegate-file","need_tools":true/false,"reason":"short reason","plan":["step 1","step 2"],"verify":"short verification criterion"} ' +
  'Rules: simple=general chat/translation/summary, medium=simple code/explanation, complex=full project/file operations/multi-step. ' +
  'When complexity is medium or complex, include "plan" (2 to 5 concise actionable steps in Arabic) and "verify" (1 short verification check); for simple requests you may omit "plan" or leave it empty. ' +
  'If request mentions code/programming/bug/fix/write function -> need_skill=delegate-coding and need_tools=true. ' +
  'If research/search -> delegate-research. ' +
  'Set need_tools=true also when the user asks for live/system data (CPU, memory, disk, processes), reading files, searching the web, or using an external service or connected app. Also set need_tools=true when the user asks to operate/control the computer: open or close a program, click, type, take a screenshot, run a system command, or manage files on the PC.'

const COMPLEXITIES: Analysis['complexity'][] = ['simple', 'medium', 'complex']
const TYPES: Analysis['type'][] = ['chat', 'code', 'research', 'file_task']
// need_skill values map to folders in src/skills/delegate-skills:
// delegate-coding -> coding/, delegate-research -> research/, delegate-file -> file/ (not created yet)
const SKILLS: Analysis['need_skill'][] = [
  'none',
  'delegate-coding',
  'delegate-research',
  'delegate-file'
]

function fallbackAnalysis(): Analysis {
  return {
    complexity: 'simple',
    type: 'chat',
    need_skill: 'none',
    need_tools: true,
    reason: 'fallback',
    source: 'fallback'
  }
}

let client: OpenAI | null = null
let clientKey: string | undefined

// Created lazily, and re-created if the key changes (e.g. saved from the Settings screen).
function getClient(): OpenAI {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!client || clientKey !== apiKey + hostOf('openrouter')) {
    client = new OpenAI({
      baseURL: hostOf('openrouter'),
      apiKey,
      timeout: 25000, // fail fast so the next maestro model gets a turn
      maxRetries: 0
    })
    clientKey = apiKey + hostOf('openrouter')
  }
  return client
}

export function parseAnalysis(text: string, skillNames: string[] = []): Analysis | null {
  const match = text.match(/\{.*\}/s)
  if (!match) return null

  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(match[0])
  } catch {
    return null
  }

  if (
    !COMPLEXITIES.includes(raw.complexity as Analysis['complexity']) ||
    !TYPES.includes(raw.type as Analysis['type']) ||
    !SKILLS.includes(raw.need_skill as Analysis['need_skill']) ||
    typeof raw.need_tools !== 'boolean'
  ) {
    return null
  }

  return {
    complexity: raw.complexity as Analysis['complexity'],
    type: raw.type as Analysis['type'],
    need_skill: raw.need_skill as Analysis['need_skill'],
    need_tools: raw.need_tools,
    reason: typeof raw.reason === 'string' ? raw.reason : '',
    skill: typeof raw.skill === 'string' && skillNames.includes(raw.skill) ? raw.skill : undefined,
    ...parseBlueprintFields(raw)
  }
}


const CODEISH =
  /\b(sql|select|function|code|bug|script|python|javascript|typescript|powershell|regex|query|api|docker|kubernetes|terraform|yaml|debug|refactor|compile)\b|كود|دالة|سكربت|سكريبت|استعلام|برمجة/i
const TOOLISH =
  /\b(cpu|ram|memory|disk|process|processes|file|files|folder|directory|search|web|url|github|git|gh|repo|commit|branch|gcloud|kubectl|terraform|database|table|tables|email|gmail|drive|calendar|canva|outlook|onedrive|onenote|design|miro|notion|linear|dropbox|slack|cloudflare|higgsfield|box|deepgram|assemblyai|browser-use|filesystem|jira|confluence|cluster|pod|pods|image|images|picture|draw|hfspace|colab|composio|huggingface|weather|news|price)\b|صورة|صور|ارسم|رسم|ولّد|كولاب|كومبوزيو|ميرو|نوشن|لينير|دروب بوكس|جيرا|كلاستر|بورد|خريطة ذهنية|كانفا|تصميم|اوتلوك|ون درايف|مايكروسوفت|ملف|ملفات|مجلد|مجلدات|ايميل|إيميل|بريد|تقويم|كلندر|موعد|مواعيد|اجتماع|مهام|مهمة|ملاحظ|درايف|جهات الاتصال|مستند|عرض تقديمي|ابحث|بحث|موقع|مطعم|صيدلية|معالج|رام|قرص|جدول|قاعدة بيانات|افتح|شغّل|شغل|اضغط|كبس|اكتب لي على|لقطة شاشة|سكرين|الشاشة|شاشة|نافذة|برنامج|جهازي|الكمبيوتر|أمر|ترمنال|غيت هاب|مستودع|open|click|screenshot|notepad|calc/i

export function looksToolish(input: string): boolean {
  return CODEISH.test(input) || TOOLISH.test(input)
}

// The small local maestro is lenient-parsed and corrected with a few deterministic rules,
// because a 1.7B model often mislabels the type or puts a skill name in the wrong field.
function parseLocal(text: string, skillNames: string[], input: string, boost?: string): Analysis | null {
  const m = text.match(/\{.*\}/s)
  if (!m) return null
  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(m[0])
  } catch {
    return null
  }
  let skill = typeof raw.skill === 'string' ? raw.skill : undefined
  if (typeof raw.need_skill === 'string' && skillNames.includes(raw.need_skill)) skill = raw.need_skill
  if (!skill || !skillNames.includes(skill)) skill = boost && skillNames.includes(boost) ? boost : undefined
  const code = CODEISH.test(input)
  const rawType = TYPES.includes(raw.type as Analysis['type']) ? (raw.type as Analysis['type']) : 'chat'
  const type: Analysis['type'] = code && rawType === 'chat' ? 'code' : rawType
  let complexity = COMPLEXITIES.includes(raw.complexity as Analysis['complexity'])
    ? (raw.complexity as Analysis['complexity'])
    : 'simple'
  if (code && complexity === 'simple' && input.length > 40) complexity = 'medium'
  const delegated = ['delegate-coding', 'delegate-research', 'delegate-file'].includes(String(raw.need_skill))
  const need_skill: Analysis['need_skill'] = code
    ? 'delegate-coding'
    : delegated
      ? (raw.need_skill as Analysis['need_skill'])
      : 'none'
  return {
    complexity,
    type,
    need_skill,
    need_tools: code || TOOLISH.test(input),
    reason: typeof raw.reason === 'string' ? raw.reason : '',
    skill
  }
}

export async function warmLocalMaster(): Promise<void> {
  const installed = await installedLocalModels()
  const pick = APPROVED_LOCAL_MASTERS.find((m) => installed.includes(m))
  if (!pick) return
  try {
    await fetch(LOCAL_BASE + '/api/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: pick, prompt: '', keep_alive: '5m' }),
      signal: AbortSignal.timeout(90000)
    })
  } catch {
    /* ollama busy */
  }
}

// Primary cloud master: used whenever its key is in the app.
const PRIMARY_MASTER = 'gemini-4-hydrogen'
// Failures are kept in the app-wide health record (model-health.json, survives restarts): 429 cools down, 402/401/no credit blocks for a while.
const coolingDown = (id: string): boolean => modelBlockReason(id) !== null
function noteFailure(id: string, error: unknown): void {
  noteModelFailure(id, error instanceof Error ? error.message : String(error))
  noteRateLimit(id, error)
}
const utcDay = (): string => new Date().toISOString().slice(0, 10)

// Strongest other Gemini chat model on the same Google key (picked once per day).
let googleCache: { day: string; id: string | null } | null = null
const NOT_CHAT = /embedding|image|tts|live|audio|aqa|veo|imagen|learnlm|computer|robotics/i
function pickStrongestGoogle(ids: string[]): string | null {
  const scored = ids
    .map((raw) => raw.replace(/^models\//, ''))
    .filter((id) => /^gemini-/.test(id) && !NOT_CHAT.test(id) && id !== PRIMARY_MASTER)
    .map((id) => {
      const v = parseFloat(id.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? '0')
      const tier = /pro/.test(id) ? 2 : /flash/.test(id) && !/lite/.test(id) ? 1 : 0
      const preview = /preview|exp/.test(id) ? -0.5 : 0
      return { id, s: v * 10 + tier * 3 + preview }
    })
    .sort((a, b) => b.s - a.s)
  return scored[0]?.id ?? null
}
// الماستر المختار من القائمة: موديل مخصص، أو موديل OpenRouter (المفتاح نفسه)، أو موديل apinex.
export function masterClientFor(chosen: string): { client: OpenAI; modelId: string } | null {
  if (isCliModel(chosen)) return null // subscription engines run through the signed-in CLI, not an API client
  if (chosen.startsWith(CUSTOM_PREFIX)) {
    const m = getCustomModel(chosen.slice(CUSTOM_PREFIX.length))
    return m && !isLocalBaseURL(m.baseURL) ? clientForCustomModel(m) : null // a local model is never the master
  }
  if (isApinexModel(chosen)) return hasApinexKey() ? { client: apinexClient(), modelId: apinexModelId(chosen) } : null
  const key = getApiKey('OPENROUTER_API_KEY').trim()
  if (!key) return null
  return { client: new OpenAI({ baseURL: hostOf('openrouter'), apiKey: key, timeout: 90000, maxRetries: 0 }), modelId: chosen }
}

// Master through the signed-in subscription CLI (Claude / ChatGPT / Gemini, no API key).
export async function askViaCli(chosen: string, system: string, userInput: string, names: string[], timeoutMs = 60000): Promise<Analysis | null> {
  const r = await runCliChatEx(chosen, userInput, currentSignal(), timeoutMs, undefined, system)
  return parseAnalysis(r.text, names)
}

async function googleFallbackModel(client: OpenAI): Promise<string | null> {
  const day = utcDay()
  if (googleCache?.day === day) return googleCache.id
  try {
    const ids: string[] = []
    for await (const m of client.models.list()) ids.push(m.id)
    const id = pickStrongestGoogle(ids)
    googleCache = { day, id }
    return id
  } catch (error) {
    console.warn('[Master] could not list Google models:', error)
    return null
  }
}

// Fast OpenRouter free orchestrator list: router + 2 verified free models so we fail over in seconds to subscriptions.
async function openRouterFreeTools(): Promise<string[]> {
  return ['openrouter/free', ...MASTER_MODELS.filter((m) => m !== 'openrouter/free').slice(0, 2)]
}

async function installedLocalModels(): Promise<string[]> {
  try {
    const r = await fetch(LOCAL_BASE + '/api/tags', { signal: AbortSignal.timeout(1500) })
    const j = (await r.json()) as { models?: { name: string }[] }
    return (j.models ?? []).map((m) => m.name)
  } catch {
    return []
  }
}

async function tryLocalMaster(userInput: string, system: string, names: string[]): Promise<Analysis | null> {
  await ensureOllama().catch(() => false)
  const installed = await installedLocalModels()
  const pick = APPROVED_LOCAL_MASTERS.find((m) => installed.includes(m))
  if (!pick) return null
  try {
    emitProgress('الماستر المحلي: ' + pick)
    const cs = currentSignal()
    const r = await fetch(LOCAL_BASE + '/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.any([AbortSignal.timeout(60000), ...(cs ? [cs] : [])]),
      body: JSON.stringify({
        model: pick,
        stream: false,
        think: false,
        format: 'json',
        keep_alive: '5m',
        options: { temperature: 0, num_predict: 1000 },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userInput }
        ]
      })
    })
    const j = (await r.json()) as { message?: { content?: string } }
    const parsed = parseLocal(j.message?.content ?? '', names, userInput, undefined)
    if (parsed) return { ...parsed, source: 'local', masterModel: pick }
    console.warn('[Master] local master unparseable:', pick)
  } catch (error) {
    console.warn('[Master] local master failed:', pick, error)
  }
  return null
}

async function askCloud(client: OpenAI, modelId: string, system: string, userInput: string, names: string[]): Promise<Analysis | null> {
  const completion = await client.chat.completions.create(
    {
      model: modelId,
      temperature: 0.1,
      max_tokens: 1000,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: userInput }
      ]
    },
    { signal: currentSignal(), timeout: 9000, maxRetries: 0 }
  )
  return parseAnalysis(completion.choices[0]?.message?.content ?? '', names)
}

/** Filters huge external skill catalogs down to skills matching the request so orchestrator prompts stay tiny & fast. */
export function relevantSkillsForPrompt(
  catalog: { name: string; description: string }[],
  userInput: string,
  limit = 12
): { name: string; description: string }[] {
  if (catalog.length <= limit) return catalog
  const tokens = [...new Set((userInput.toLowerCase().match(/[\p{L}\p{N}_-]{3,}/gu) ?? []))]
  if (!tokens.length) return []
  return catalog
    .map((c) => {
      const hay = (c.name + ' ' + c.description).toLowerCase()
      const score = tokens.reduce((acc, t) => acc + (hay.includes(t) ? (c.name.toLowerCase().includes(t) ? 3 : 1) : 0), 0)
      return { item: { name: c.name, description: c.description.replace(/\s+/g, ' ').slice(0, 100) }, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.item)
}

export async function analyzeRequest(userInput: string, localOnly = false, orchestratorMode: OrchestratorMode = 'auto'): Promise<Analysis> {
  if (orchestratorMode === 'off') {
    return {
      complexity: 'medium',
      type: 'chat',
      need_skill: 'none',
      need_tools: false,
      reason: 'وضع مباشر (Orchestrator متوقف)',
      source: 'none',
      orchestratorMode: 'off'
    }
  }
  ensureNativeAppSkill(getSkillsDir())
  const a = await analyzeRequestRaw(userInput, localOnly, orchestratorMode)
  let names: string[] = []
  try {
    names = (await skillCatalog()).map((c) => c.name)
  } catch {
    names = []
  }
  const routed = routeNativeAppSkill(userInput, a, names)
  const finalAnalysis: Analysis = {
    ...routed,
    orchestratorMode,
    ...(orchestratorMode === 'deep' && routed.complexity === 'simple' ? { complexity: 'medium' } : {})
  }
  if (finalAnalysis.plan?.length) {
    emitProgress('🗺️ خطة المنسّق (' + finalAnalysis.plan.length + ' خطوات): ' + finalAnalysis.plan.join(' ← '))
  }
  return finalAnalysis
}

async function analyzeRequestRaw(userInput: string, localOnly = false, orchestratorMode: OrchestratorMode = 'auto'): Promise<Analysis> {
  let catalog: { name: string; description: string }[] = []
  try {
    catalog = await skillCatalog()
  } catch {
    catalog = []
  }
  const names = catalog.map((c) => c.name)
  const pickedSkills = relevantSkillsForPrompt(catalog, userInput)
  emitProgress('🎯 المنسّق (Orchestrator) يحلّل ويخطّط…')
  const deepHint = orchestratorMode === 'deep' ? '\nAlways include a concrete 3-5 step "plan" array and "verify" string in your JSON.' : ''
  const system = (pickedSkills.length
    ? SYSTEM_PROMPT +
      ' Add an optional field "skill": the EXACT name of ONE skill from AVAILABLE_SKILLS only if it clearly fits the request, otherwise omit it or use null. ' +
      'AVAILABLE_SKILLS:\n' +
      pickedSkills.map((c) => `- ${c.name}: ${c.description}`).join('\n')
    : SYSTEM_PROMPT) + deepHint

  if (localOnly) {
    // Confidential project: the request text never goes to a cloud maestro.
    const local = await tryLocalMaster(userInput, system, names)
    if (local) return { ...local, complexity: 'complex' }
    emitProgress('مشروع سري: ما في ماستر محلي قوي، وضع احتياطي')
    return { ...fallbackAnalysis(), complexity: 'complex' }
  }

  // 1) Primary: gemini-4-hydrogen with the app's Google key.
  const chosen = getPrefs().masterModel
  // 5.21.41: the default maestro is the personal-account variant only. The API-key twin used to answer every request (paid); now it is never picked on its own.
  const primary = listCustomModels().find((m) => m.model.includes(PRIMARY_MASTER) && m.auth === 'google')
  const chosenClient = chosen ? masterClientFor(chosen) : null
  const defaultClient = primary ? clientForCustomModel(primary) : null
  let masterError = ''
  // The model the user picked goes first; if it fails, the default (gemini-4-hydrogen) is tried before anything else, and the reason is kept.
  const firstTries = [chosenClient, defaultClient].filter((c, i, arr): c is NonNullable<typeof c> => !!c && arr.findIndex((x) => x?.modelId === c.modelId) === i)
  if (chosen && isCliModel(chosen)) {
    if (!subscriptionEnginesEnabled()) {
      masterError ||= cliModelName(chosen) + ': محركات الاشتراك مقفلة بهالنسخة'
    } else if (coolingDown(chosen)) {
      masterError ||= cliModelName(chosen) + ': ' + blockNote(chosen)
    } else {
      try {
        emitProgress('الماستر: ' + cliModelName(chosen))
        const a = await askViaCli(chosen, system, userInput, names)
        if (a) {
          noteModelOk(chosen)
          return { ...a, source: 'cli', masterModel: cliModelName(chosen) }
        }
        masterError ||= cliModelName(chosen) + ': رد غير مفهوم'
      } catch (error) {
        noteFailure(chosen, error)
        masterError ||= cliModelName(chosen) + ': ' + String((error as Error)?.message ?? error).slice(0, 140)
        emitProgress('الماستر ' + cliModelName(chosen) + ' ما اشتغل، بنجرّب التالي')
      }
    }
  }
  for (const c of firstTries) {
    if (coolingDown(c.modelId)) {
      masterError ||= c.modelId + ': ' + blockNote(c.modelId)
      continue
    }
    try {
      emitProgress('الماستر: ' + c.modelId)
      const a = await askCloud(c.client, c.modelId, system, userInput, names)
      if (a) {
        noteModelOk(c.modelId)
        return { ...a, source: 'hydrogen', masterModel: c.modelId, ...(masterError ? { masterError } : {}) }
      }
      masterError ||= c.modelId + ': رد غير مفهوم'
      console.warn('[Master] unparseable answer from', c.modelId)
    } catch (error) {
      noteFailure(c.modelId, error)
      const why = error as { status?: number; message?: string } | null
      masterError ||= c.modelId + ': ' + (why?.status ? why.status + ' ' : '') + String(why?.message ?? error).slice(0, 140)
      console.warn('[Master] primary failed, switching:', error)
      emitProgress('الماستر ' + c.modelId + ' ما اشتغل، بنجرّب التالي')
    }
  }

  // 2) Strongest other Gemini model on the same Google key.
  if (defaultClient) {
    const gid = await googleFallbackModel(defaultClient.client)
    if (gid && !coolingDown(gid)) {
      try {
        emitProgress('الماستر البديل (Google): ' + gid)
        const a = await askCloud(defaultClient.client, gid, system, userInput, names)
        if (a) return { ...a, source: 'google', masterModel: gid, ...(masterError ? { masterError } : {}) }
      } catch (error) {
        noteFailure(gid, error)
        console.warn('[Master] google fallback failed:', error)
      }
    }
  }

  // 3) Local models are never used automatically: they are weaker. Only a confidential project (localOnly above) or a model the user picks by hand uses them.

  // 4) Second provider: free OpenRouter models that support tools (only if key exists).
  if (process.env.OPENROUTER_API_KEY?.trim()) {
    for (const model of await openRouterFreeTools()) {
      if (currentSignal()?.aborted) break
      if (coolingDown(model)) continue
      try {
        emitProgress('الماستر (OpenRouter): ' + model)
        const a = await askCloud(getClient(), model, system, userInput, names)
        if (a) return { ...a, source: 'openrouter', masterModel: model, ...(masterError ? { masterError } : {}) }
        console.warn('[Master] unparseable answer from', model)
      } catch (error) {
        noteFailure(model, error)
        console.warn('[Master] model failed, trying next:', model, error)
      }
    }
  }

  // 4b) Fast NVIDIA NIM free fallback before spawning slower CLI subprocesses.
  if (hasNvidiaKey()) {
    const nvId = nvidiaFreeIds()[0]
    if (nvId && !coolingDown(nvId)) {
      try {
        emitProgress('الماستر (NVIDIA): ' + nvId.replace(/^nvidia:/, ''))
        const a = await askCloud(nvidiaClient(), nvidiaModelId(nvId), system, userInput, names)
        if (a) {
          noteModelOk(nvId)
          return { ...a, source: 'nvidia', masterModel: nvId, ...(masterError ? { masterError } : {}) }
        }
      } catch (error) {
        noteFailure(nvId, error)
      }
    }
  }

  // 5) Automatic subscription CLI fallback (Google weekly -> Claude Haiku -> ChatGPT) BEFORE touching any paid direct API key.
  if (subscriptionEnginesEnabled()) {
    const cliTries = [
      geminiCliPath() && hasAgySubscription() ? GEMINI_CLI : '',
      claudeCliPath() && hasClaudeSubscription() ? 'cli:claude:haiku' : '',
      codexCliPath() && codexLoggedIn() ? CODEX_CLI : ''
    ].filter(Boolean)
    for (const cliId of cliTries) {
      if (currentSignal()?.aborted) break
      if (coolingDown(cliId)) continue
      try {
        emitProgress('المنسّق التلقائي (' + cliModelName(cliId) + ')…')
        const a = await askViaCli(cliId, system, userInput, names, 20000)
        if (a) {
          noteModelOk(cliId)
          return { ...a, source: 'cli-auto', masterModel: cliModelName(cliId), ...(masterError ? { masterError } : {}) }
        }
      } catch (error) {
        noteFailure(cliId, error)
      }
    }
  }

  // 6) Direct paid provider keys (Gemini / OpenAI / Anthropic) ONLY as last resort and never when cost policy is free-only.
  if (getCostPolicy(buildProject()?.path) !== 'free-only') {
    const directCandidates = [
      { key: 'GEMINI_API_KEY', baseURL: hostOf('gemini'), modelId: 'gemini-2.5-flash', tag: 'gemini-direct' },
      { key: 'OPENAI_API_KEY', baseURL: 'https://api.openai.com/v1', modelId: 'gpt-4o-mini', tag: 'openai-direct' },
      { key: 'ANTHROPIC_API_KEY', baseURL: 'https://api.anthropic.com/v1/', modelId: 'claude-haiku-4-5', tag: 'anthropic-direct' }
    ] as const
    for (const d of directCandidates) {
      if (currentSignal()?.aborted) break
      const apiKey = getApiKey(d.key).trim()
      if (!apiKey || coolingDown(d.modelId)) continue
      try {
        emitProgress('الماستر (' + d.tag + '): ' + d.modelId)
        const dc = new OpenAI({ baseURL: d.baseURL, apiKey, timeout: 25000, maxRetries: 0 })
        const a = await askCloud(dc, d.modelId, system, userInput, names)
        if (a) {
          noteModelOk(d.modelId)
          return { ...a, source: d.tag, masterModel: d.modelId, ...(masterError ? { masterError } : {}) }
        }
      } catch (error) {
        noteFailure(d.modelId, error)
      }
    }
  }

  masterError ||= 'ما في ماستر سحابي ردّ (تأكد من الاتصال أو الـ VPN). الماستر المحلي ما بيشتغل تلقائياً، اختاره بإيدك من المحادثة إذا بدك'
  emitProgress('الماستر ما قدر يحلل، الأدوات مفعّلة (وضع احتياطي)')
  return { ...fallbackAnalysis(), ...(masterError ? { masterError } : {}) }
}
// --- Simple test (uncomment to try; needs OPENROUTER_API_KEY in the environment) ---
// import 'dotenv/config'
//
// analyzeRequest('اكتبلي function بالـ TypeScript بتعمل sort لمصفوفة أرقام')
//   .then((analysis) => console.log(analysis))
//   .catch(console.error)
