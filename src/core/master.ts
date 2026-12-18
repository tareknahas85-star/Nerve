import fs from 'fs'
import path from 'path'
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
import { cliModelName, isCliModel } from './cli-models'
import { runCliChatEx } from './cli-agent'
import { subscriptionEnginesEnabled } from './feature-flags'
import { modelBlockReason, noteModelFailure, noteRateLimit, noteModelOk, blockNote } from './model-health'
import { isLocalBaseURL } from './local-guard'
import { routeNativeAppSkill, ensureNativeAppSkill } from './native-app-route'
import { getSkillsDir } from './paths'
import { parseBlueprintFields, type OrchestratorMode } from './orchestrator'
import { needsBrowser, needsFreshInfo } from './guidance'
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
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  const match = cleaned.match(/\{.*\}/s)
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
  /\b(cpu|ram|memory|disk|process|processes|file|files|folder|directory|search|web|url|github|git|gh|repo|commit|branch|gcloud|kubectl|terraform|database|table|tables|email|gmail|drive|calendar|canva|outlook|onedrive|onenote|design|miro|notion|linear|dropbox|slack|cloudflare|higgsfield|box|deepgram|assemblyai|browser-use|filesystem|jira|confluence|cluster|pod|pods|image|images|picture|draw|hfspace|colab|composio|huggingface|weather|news|price|windows|restart|reboot|registry|openrouter|chrome|browser|browse)\b|متصفح|تصفح|فوت على|فوت ل|ادخل على|ادخل ل|شفلي|شوفلي|شوف لي|أجدد|اجدد|اوبن راوتر|كروم|صورة|صور|ارسم|رسم|ولّد|كولاب|كومبوزيو|ميرو|نوشن|لينير|دروب بوكس|جيرا|كلاستر|بورد|خريطة ذهنية|كانفا|تصميم|اوتلوك|ون درايف|مايكروسوفت|ملف|ملفات|مجلد|مجلدات|ايميل|إيميل|ايميلات|إيميلات|جيميل|جي\s*ميل|بريد|تقويم|كلندر|موعد|مواعيد|اجتماع|مهام|مهمة|ملاحظ|درايف|جهات الاتصال|مستند|عرض تقديمي|ابحث|بحث|موقع|مطعم|صيدلية|معالج|رام|قرص|جدول|قاعدة بيانات|افتح|شغّل|شغل|اضغط|كبس|اكتب لي على|لقطة شاشة|سكرين|الشاشة|شاشة|نافذة|برنامج|جهازي|الكمبيوتر|أمر|ترمنال|غيت هاب|مستودع|ثبت|ثبّت|ويندوز|ريستارت|ريسات|إعادة تشغيل|اعادة تشغيل|تحديثات|ساعات النشاط|ريجستري|عطّل|عطل|امنع|open|click|screenshot|notepad|calc/i

const PROMPT_TEXT_ONLY_RE = /(برومت|برومبت|\bprompt\b)/i
const NON_PROMPT_TOOL_RE =
  /ملف|مجلد|ايميل|إيميل|جيميل|جي\s*ميل|بريد|ويندوز|ريستارت|ريجستري|افتح|شغّل|شغل|ابحث|بحث|لقطة|سكرين|مستودع|\b(file|folder|gmail|email|repo|github|windows|restart|open|run|search|screenshot)\b/i

export function looksToolish(input: string): boolean {
  if (PROMPT_TEXT_ONLY_RE.test(input) && !CODEISH.test(input) && !NON_PROMPT_TOOL_RE.test(input)) return false
  return CODEISH.test(input) || TOOLISH.test(input)
}

const SEARCH_QUICK_RE = /ابحث|بحث|دوّر|دور|بالنت|على النت|على الانترنت|على الإنترنت|طقس|الجو|حرارة|أخبار|اخبار|سعر|أسعار|اسعار|أجدد|اجدد|فوت على|فوت ل|ادخل على|ادخل ل|شفلي|شوفلي|شوف لي|اوبن راوتر|تصفح|متصفح|\b(search|weather|news|price|latest|current|lookup|openrouter|browse|browser)\b/i
const PROJECT_QUICK_RE = /مشروع|بناء|ابني|برمج|تطبيق|واجهة|برنامج|سكربت|اختبار|\b(project|build|create app|implement|refactor|compile|debug)\b/i
const IMAGE_ATTACH_RE = /📎[^\n]*\.(?:png|jpe?g|webp|gif|bmp|mp3|wav|m4a|ogg|oga|flac|aac|opus|wma|amr)\b|^\s*حلل الملفات المرفقة/i
const REPO_INSTALL_RE = /(?:github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+|(?:مستودع|غيت هاب)\s+\S+)|(?:ثبّ?ت|ركّ?ب|استورد|install|setup).*(?:github|repo|مستودع)/i

const CODE_PROJECT_FILES = [
  'package.json',
  'build.gradle',
  'build.gradle.kts',
  'settings.gradle',
  'settings.gradle.kts',
  'pom.xml',
  'Cargo.toml',
  'pyproject.toml',
  'requirements.txt',
  'go.mod',
  'Makefile',
  'CMakeLists.txt',
  'composer.json',
  'pubspec.yaml',
  'Gemfile',
  'tsconfig.json',
  'index.html',
  'vite.config.ts',
  'vite.config.js'
]

/** Detect whether a project directory is an actual software/app project rather than a general document folder. */
export function isCodeProjectDir(dir?: string): boolean {
  if (!dir) return false
  try {
    for (const f of CODE_PROJECT_FILES) {
      if (fs.existsSync(path.join(dir, f))) return true
    }
    return fs.existsSync(path.join(dir, 'src')) || fs.existsSync(path.join(dir, 'app', 'src'))
  } catch {
    return false
  }
}

export const PROJECT_EDIT_RE =
  /خلي|خلّي|حطلي|حط\s*لي|حط|ضيف|أضف|اضف|إضافات|اضافات|راجع|قارن|فروقات|عدّل|عدل|غيّر|غير|بدّل|بدل|شيل|احذف|امسح|صلّح|صلح|ظبّط|ظبط|كبّر|كبر|صغّر|صغر|لوّن|لون|ثيم|خلفية|زر|أزرار|ازرار|شاشة|واجهة|لانشر|مفضلة|أيقونة|ايقونة|قائمة|كود|بناء|ابني|بني|تحديث|حدّث|حدث|اعمل|اعملي|ساوي|سوي|نفّذ|نفذ|اربط|فعّل|فعل|\b(add|edit|change|update|fix|remove|delete|replace|set|make|create|button|theme|wallpaper|background|favorite|favourite|screen|layout|ui|apk|gradle|build|compile)\b/i

export const isProjectEditRequest = (input: string): boolean => PROJECT_EDIT_RE.test(input)

export function smartFallbackAnalysis(userInput: string, opts?: { inCodeProject?: boolean }): Analysis {
  if (REPO_INSTALL_RE.test(userInput)) {
    return {
      complexity: 'medium',
      type: 'file_task',
      need_skill: 'none',
      need_tools: true,
      reason: 'تصنيف فوري: تثبيت وتشغيل مستودع GitHub خارجي',
      source: 'instant',
      plan: ['استنساخ المستودع من GitHub بمجلد نيرف المعزول', 'اكتشاف وتفعيل MCP والسكيلز والاعتماديات', 'عرض ملخص التشغيل والأدوات الجاهزة']
    }
  }
  if (opts?.inCodeProject && isProjectEditRequest(userInput)) {
    return {
      complexity: 'complex',
      type: 'code',
      need_skill: 'delegate-coding',
      need_tools: true,
      reason: 'تصنيف فوري: تعديل أو ميزة داخل مشروع برمجي فعّال',
      source: 'instant',
      plan: ['فحص بنية المشروع والملفات الفعلية', 'تنفيذ التعديلات المطلوبة على الكود والواجهات', 'إعادة البناء والتحقق الفعلي من النتيجة']
    }
  }
  if (IMAGE_ATTACH_RE.test(userInput) && !CODEISH.test(userInput) && !PROJECT_QUICK_RE.test(userInput)) {
    return {
      complexity: 'simple',
      type: 'chat',
      need_skill: 'none',
      need_tools: true,
      reason: 'تصنيف فوري: تحليل صورة أو ملف مرفق',
      source: 'instant'
    }
  }
  if (CODEISH.test(userInput) || PROJECT_QUICK_RE.test(userInput)) {
    return {
      complexity: 'complex',
      type: 'code',
      need_skill: 'delegate-coding',
      need_tools: true,
      reason: 'تصنيف فوري: مهمة برمجة أو بناء',
      source: 'instant',
      plan: ['فهم المتطلبات وفحص ملفات المشروع', 'تنفيذ الكود والتعديلات المطلوبة', 'تشغيل الاختبارات والتحقق من النتيجة']
    }
  }
  if (needsFreshInfo(userInput) || needsBrowser(userInput) || SEARCH_QUICK_RE.test(userInput)) {
    return {
      complexity: 'simple',
      type: 'research',
      need_skill: 'none',
      need_tools: true,
      reason: 'تصنيف فوري: بحث أو معلومات حديثة من الإنترنت',
      source: 'instant',
      plan: ['البحث في الإنترنت وجلب البيانات الحديثة', 'تجهيز الجواب الدقيق من المصادر']
    }
  }
  return {
    complexity: 'simple',
    type: 'chat',
    need_skill: 'none',
    need_tools: looksToolish(userInput),
    reason: 'تصنيف فوري: محادثة سريعة',
    source: 'instant'
  }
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

export async function analyzeRequest(userInput: string, localOnly = false, orchestratorMode: OrchestratorMode = 'auto', opts?: { inCodeProject?: boolean }): Promise<Analysis> {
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
  // Instant classification for short everyday chat/search questions (and active code-project edits) so they never wait on cloud orchestrator timeouts.
  const trimmed = userInput.trim()
  if (
    orchestratorMode === 'auto' &&
    !localOnly &&
    trimmed.length <= 180 &&
    !getPrefs().masterModel &&
    ((opts?.inCodeProject && isProjectEditRequest(trimmed)) || (!CODEISH.test(trimmed) && !PROJECT_QUICK_RE.test(trimmed)))
  ) {
    const instant = { ...smartFallbackAnalysis(trimmed, opts), orchestratorMode }
    if (instant.plan?.length) {
      emitProgress('🗺️ خطة المنسّق (' + instant.plan.length + ' خطوات): ' + instant.plan.join(' ← '))
    }
    return instant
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
  const upgradeCodeEdit = !!opts?.inCodeProject && isProjectEditRequest(trimmed) && routed.type === 'chat'
  const finalAnalysis: Analysis = {
    ...routed,
    ...(upgradeCodeEdit ? { complexity: 'complex' as const, type: 'code' as const, need_skill: 'delegate-coding' as const, need_tools: true } : {}),
    orchestratorMode,
    ...(orchestratorMode === 'deep' && routed.complexity === 'simple' && !upgradeCodeEdit ? { complexity: 'medium' } : {})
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
    return { ...smartFallbackAnalysis(userInput), source: 'fallback', complexity: 'complex' }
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

  masterError ||= 'ما في ماستر سحابي ردّ (تأكد من الاتصال أو الـ VPN). الماستر المحلي ما بيشتغل تلقائياً، اختاره بإيدك من المحادثة إذا بدك'
  emitProgress('الماستر ما قدر يحلل، تم تفعيل التصنيف الذكي')
  return { ...smartFallbackAnalysis(userInput), source: 'fallback', ...(masterError ? { masterError } : {}) }
}
// --- Simple test (uncomment to try; needs OPENROUTER_API_KEY in the environment) ---
// import 'dotenv/config'
//
// analyzeRequest('اكتبلي function بالـ TypeScript بتعمل sort لمصفوفة أرقام')
//   .then((analysis) => console.log(analysis))
//   .catch(console.error)
