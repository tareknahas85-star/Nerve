/**
 * Pure domain helpers for Nerve's Hybrid Conversational AI Team Standup Room.
 * Zero Electron/DOM imports so unit tests exercise every rule directly.
 */

export type StandupAgentId = 'email' | 'research' | 'meeting' | 'editor'

export type StandupAgentSpec = {
  id: StandupAgentId
  persona: string
  nameAr: string
  nameEn: string
  roleAr: string
  accent: string
  geminiVoice: string
  edgeVoice: string
  voiceStyle: string
  quickLabel: string
  quickPrompt: string
  morningPrompt: string
}

export const STANDUP_AGENTS: StandupAgentSpec[] = [
  {
    id: 'email',
    persona: 'standup-email',
    nameAr: 'وكيل الإيميلات',
    nameEn: 'Email Agent',
    roleAr: 'يقرأ البريد، يلخّص الرسائل، ويجهّز المسودات',
    accent: '#F15A24',
    geminiVoice: 'Puck',
    edgeVoice: 'ar-SY-LaithNeural',
    voiceStyle: 'اقرأ الكلام التالي بصوت شبابي ذكوري عملي وسريع باللهجة الشامية السورية الطبيعية:',
    quickLabel: 'فحص الإيميلات',
    quickPrompt: 'شيك على أحدث الإيميلات المهمة بحسابي ولخّصلي أهم 3 نقاط بشكل مختصر جداً واقترح أهم رد لازم ينبعت اليوم.',
    morningPrompt: 'شيك على أحدث الإيميلات المهمة بحسابي ولخّصلي أهم 3 نقاط بشكل مختصر جداً واقترح أهم رد لازم ينبعت اليوم.'
  },
  {
    id: 'research',
    persona: 'standup-research',
    nameAr: 'الباحث',
    nameEn: 'Researcher',
    roleAr: 'بحث الويب الحيّ، المتصفح الداخلي، ومستجدات اليوم بالمصادر',
    accent: '#00B4D8',
    geminiVoice: 'Aoede',
    edgeVoice: 'ar-SY-AmanyNeural',
    voiceStyle: 'اقرأ الكلام التالي بصوت أنثوي هادئ وواضح باللهجة الشامية السورية الطبيعية:',
    quickLabel: 'مستجدات اليوم',
    quickPrompt: 'ابحث بالإنترنت وأعطيني 3 نقاط سريعة عن أهم مستجدات الذكاء الاصطناعي والتقنية اليوم مع المصادر.',
    morningPrompt: 'ابحث بالإنترنت وأعطيني 3 نقاط سريعة عن أهم مستجدات الذكاء الاصطناعي والتقنية اليوم مع المصادر.'
  },
  {
    id: 'meeting',
    persona: 'standup-meeting',
    nameAr: 'مساعد الاجتماعات',
    nameEn: 'Meeting Assistant',
    roleAr: 'مواعيد التقويم، المهام العالقة، وأولويات اليوم ومحاضر الاجتماعات',
    accent: '#F4A261',
    geminiVoice: 'Orus',
    edgeVoice: 'ar-LB-RamiNeural',
    voiceStyle: 'اقرأ الكلام التالي بصوت ذكوري رصين ومنظّم باللهجة الشامية الطبيعية:',
    quickLabel: 'مواعيد ومهام اليوم',
    quickPrompt: 'شيك على مواعيدي لليوم بالتقويم مع المهام العالقة ورتّبلي أهم 3 أولويات لليوم بشكل مختصر.',
    morningPrompt: 'شيك على مواعيدي لليوم بالتقويم مع المهام العالقة ورتّبلي أهم 3 أولويات لليوم بشكل مختصر.'
  },
  {
    id: 'editor',
    persona: 'standup-editor',
    nameAr: 'المحرّر والتقني',
    nameEn: 'Editor & Tech',
    roleAr: 'صياغة الرسائل والعروض، خطط البديل، ومراجعة ملفات المشروع',
    accent: '#22C55E',
    geminiVoice: 'Kore',
    edgeVoice: 'ar-LB-LaylaNeural',
    voiceStyle: 'اقرأ الكلام التالي بصوت أنثوي حيوي ومرتّب باللهجة الشامية الطبيعية:',
    quickLabel: 'مراجعة وصياغة',
    quickPrompt: 'راجع حالة المشروع المفتوح وخلّصلي مسودات الإيميلات أو خطة البديل (Fallback) المطلوبة لليوم.',
    morningPrompt: 'راجع حالة المشروع المفتوح وما وجده زملاؤك، وجهّز مسودات الردود وخطة البديل (Fallback) المطلوبة لليوم.'
  }
]

const AGENT_BY_PERSONA = new Map(STANDUP_AGENTS.map((a) => [a.persona, a]))
const AGENT_BY_ID = new Map(STANDUP_AGENTS.map((a) => [a.id, a]))

const FOLLOW_UP_RE =
  /^\s*(احكيلي|اقرالي|اقراها|اقرأها|اسمع|ابعتها|ابعتو|أرسلها|ارسلها|عدلها|عدّلها|تمام\s*(ابعت|أرسل|ارسل)|نعم\s*(ابعت|أرسل|ارسل)|اي\s*(ابعت|أرسل|ارسل)|كمّل|كمل|تفاصيل\s*(أكتر|اكتر)|اكتر|أكثر|more details|send it|read it)\b/i

const EMAIL_RE =
  /إيميل|ايميل|إيميلات|ايميلات|بريد|جيميل|جي\s*ميل|اوتلوك|أوتلوك|رسالة\s+(ل|إلى|الى)|ابعت\s+ل|أرسل\s+ل|رد\s+على|صندوق\s+الوارد|\b(email|emails|gmail|outlook|inbox|reply|send\s+mail)\b/i

const RESEARCH_RE =
  /ابحث|بحث|دوّر|دور|(?:فوت|ادخل)\s+على\s+(?:النت|الإنترنت|الانترنت|الويب|موقع|صفحة|الرابط|رابط|اوبن|جوجل|غوغل|جيت\s*هاب|غيت\s*هاب)|موقع|رابط|متصفح|أخبار|اخبار|أجدد|اجدد|أحدث|احدث|سعر|أسعار|اسعار|اوبن\s+راوتر|\b(search|research|web|browse|openrouter|news|latest|price)\b|https?:\/\//i

const MEETING_RE =
  /موعد|مواعيد|تقويم|كلندر|اجتماع|اجتماعات|ميتينغ|ميتنغ|ميتنج|ميتنق|مهام|مهمة|أولويات|اولويات|تذكير|محضر|جدول\s+اليوم|\b(calendar|meeting|schedule|todo|tasks|standup|minutes|agenda)\b/i

const EDITOR_RE =
  /صيغ|صياغة|اكتب|عدّل|عدل|حسّن|حسن|مسودة|ترجم|مقال|مستند|عرض|كود|ملف|برمجة|تعديل|\b(edit|editor|draft|write|rewrite|polish|translate|code|doc|document)\b/i

export function getStandupAgent(id: StandupAgentId): StandupAgentSpec {
  return AGENT_BY_ID.get(id) ?? STANDUP_AGENTS[2]
}

/**
 * Route a voice or text utterance to the right team agent, keeping the active speaker
 * sticky on follow-up commands such as "احكيلي إياها" or "ابعتها".
 */
export function pickStandupAgent(input: string, lastSpeaker?: StandupAgentId | null): StandupAgentId {
  const clean = input.trim()
  if (lastSpeaker && FOLLOW_UP_RE.test(clean) && !EMAIL_RE.test(clean) && !RESEARCH_RE.test(clean) && !MEETING_RE.test(clean)) {
    return lastSpeaker
  }
  if (EMAIL_RE.test(clean)) return 'email'
  if (MEETING_RE.test(clean) && !/https?:\/\/|ابحث|متصفح|موقع|رابط|\b(search|browse)\b/i.test(clean)) return 'meeting'
  if (RESEARCH_RE.test(clean)) return 'research'
  if (MEETING_RE.test(clean)) return 'meeting'
  if (EDITOR_RE.test(clean)) return 'editor'
  return lastSpeaker ?? 'meeting'
}

/** Build the specialized role + full Team Roster instruction injected into main chat IPC for standup-* personas. */
export function standupPersonaPrompt(persona?: string): string {
  if (!persona) return ''
  const agent = AGENT_BY_PERSONA.get(persona)
  if (!agent) return ''
  const teammates = STANDUP_AGENTS.filter((a) => a.id !== agent.id)
    .map((a) => `  - ${a.id} (${a.nameAr} / ${a.nameEn}): ${a.roleAr}`)
    .join('\n')

  return (
    `دورك الآن داخل غرفة اجتماع الفريق الصباحي المترابطة في Nerve: أنت **${agent.nameAr} (${agent.nameEn})** — ${agent.roleAr}.\n\n` +
    `زملاؤك بالاجتماع وتخصص كل واحد منهم:\n${teammates}\n\n` +
    'قواعد التعاون والكلام:\n' +
    '- تكلّم باللهجة الشامية السورية الطبيعية وبإيجاز ذكي جداً (3 إلى 5 جمل قصيرة أو حتى 4 نقاط واضحة فقط)، لأن ردك يُعرض على بطاقة الاجتماع ويُقرأ صوتياً فوراً.\n' +
    '- استخدم أدوات Nerve الفعلية (Gmail / Calendar / بحث الويب / المتصفح الداخلي / ملفات المشروع) ولا تخترع أي إيميل أو موعد أو معلومة؛ وإذا خدمة غير متصلة اذكر ذلك بسطر واحد.\n' +
    '- إذا اكتشفت أن تكملة الطلب أو الخطوة التالية من اختصاص زميل آخر (مثلاً لقيت موعد عميل ويحتاج بحث عن شركته، أو لقيت رسالة ناقصة تحتاج صياغة مسودة من المحرّر)، أضف بآخر ردك سطر تسليم بهذا الشكل تماماً:\n' +
    '  [[HANDOFF:agent_id|المهمة الدقيقة المطلوبة من زميلك]]  (حيث agent_id واحد من: email, research, meeting, editor)\n' +
    '- إذا عرفت حقيقة مهمة تفيد كل الفريق (اسم عميل، موعد، عائق، قرار)، احفظها بالذاكرة المشتركة بسطر:\n' +
    '  [[MEMORY:المفتاح|القيمة المختصرة]]\n' +
    '- إذا اقترحت مسودة إيميل جاهزة للموافقة أو مهمة لـ Todo، أضف:\n' +
    '  [[ACTION:email_draft|عنوان الإيميل|نص المسودة المختصر]]  أو  [[ACTION:todo|وصف المهمة]]\n' +
    '- ممنوع إرسال أي إيميل أو تنفيذ إجراء خارجي غير قابل للتراجع قبل موافقة المستخدم الصريحة.'
  )
}

export type StandupHandoff = { to: StandupAgentId; task: string }
export type StandupMemoryDelta = { key: string; value: string }
export type StandupActionCard = {
  id: string
  kind: 'email_draft' | 'todo'
  title: string
  body?: string
  by?: StandupAgentId
}

export type ParsedStandupDirectives = {
  cleanText: string
  handoff: StandupHandoff | null
  memories: StandupMemoryDelta[]
  actions: StandupActionCard[]
}

const VALID_AGENT_IDS = new Set<StandupAgentId>(['email', 'research', 'meeting', 'editor'])

/** Extract and strip [[HANDOFF:...]], [[MEMORY:...]], and [[ACTION:...]] markers from agent replies. */
export function parseStandupDirectives(raw: string, by?: StandupAgentId): ParsedStandupDirectives {
  let handoff: StandupHandoff | null = null
  const memories: StandupMemoryDelta[] = []
  const actions: StandupActionCard[] = []
  let actionSeq = 0

  let cleaned = raw.replace(/\[\[HANDOFF:([a-z]+)\|([^\]]+)\]\]/gi, (_m, toRaw: string, taskRaw: string) => {
    const to = toRaw.trim().toLowerCase() as StandupAgentId
    const task = taskRaw.trim()
    if (!handoff && VALID_AGENT_IDS.has(to) && to !== by && task) {
      handoff = { to, task }
    }
    return ''
  })

  cleaned = cleaned.replace(/\[\[MEMORY:([^|\]]+)\|([^\]]+)\]\]/gi, (_m, kRaw: string, vRaw: string) => {
    const key = kRaw.trim()
    const value = vRaw.trim()
    if (key && value && memories.length < 6) memories.push({ key, value })
    return ''
  })

  cleaned = cleaned.replace(/\[\[ACTION:(email_draft|todo)\|([^\]]+)\]\]/gi, (_m, kindRaw: string, restRaw: string) => {
    const kind = kindRaw.toLowerCase() as 'email_draft' | 'todo'
    const parts = restRaw.split('|').map((p) => p.trim())
    const title = parts[0] ?? ''
    const body = parts.slice(1).join(' | ').trim()
    if (title && actions.length < 4) {
      actionSeq += 1
      actions.push({
        id: `act-${Date.now()}-${actionSeq}-${Math.random().toString(36).slice(2, 5)}`,
        kind,
        title,
        ...(body ? { body } : {}),
        ...(by ? { by } : {})
      })
    }
    return ''
  })

  const cleanText = cleaned
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return { cleanText, handoff, memories, actions }
}

/** Build the unified Shared Huddle Board + Project State context injected into every team turn. */
export function buildSharedBoardContext(opts: {
  projectBriefText?: string
  instructions?: string
  lastBrief?: string
  memories?: { key: string; value: string }[]
  recentHuddle?: { by: string; text: string }[]
}): string {
  const sections: string[] = []
  if (opts.projectBriefText?.trim()) {
    sections.push(`📁 حالة المشروع الحالية:\n${opts.projectBriefText.trim().slice(0, 900)}`)
  }
  if (opts.instructions?.trim()) {
    sections.push(`📋 تعليمات التحضير الصباحي المعتمدة من المستخدم:\n${opts.instructions.trim().slice(0, 700)}`)
  }
  if (opts.memories?.length) {
    sections.push(
      '✦ الذاكرة المشتركة للفريق:\n' +
        opts.memories
          .slice(-12)
          .map((m) => `- ${m.key}: ${m.value}`)
          .join('\n')
    )
  }
  if (opts.lastBrief?.trim()) {
    sections.push(`🕒 ملخص التحضير / الاجتماع السابق (للمقارنة ومتابعة ما جدّ):\n${opts.lastBrief.trim().slice(0, 700)}`)
  }
  if (opts.recentHuddle?.length) {
    sections.push(
      '🤝 آخر ما توصّل له زملاؤك الآن بالاجتماع:\n' +
        opts.recentHuddle
          .slice(-4)
          .map((h) => `- ${h.by}: ${h.text.replace(/\s+/g, ' ').trim().slice(0, 260)}`)
          .join('\n')
    )
  }
  if (!sections.length) return ''
  return '[سياق غرفة الفريق المشترك]\n' + sections.join('\n\n')
}

export type StandupEntry = {
  id: string
  kind?: 'user' | 'agent' | 'route' | 'handoff'
  speaker: 'user' | StandupAgentId
  speakerName: string
  text: string
  at: number
  tools?: string[]
  toSpeaker?: StandupAgentId
  savedMemoryKeys?: string[]
}

/** Format standup meeting turns into a timestamped transcript suitable for Meeting Minutes export. */
export function formatStandupTranscript(entries: StandupEntry[]): string {
  if (!entries.length) return ''
  return entries
    .filter((e) => e.kind !== 'route')
    .map((e) => {
      const time = new Date(e.at).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })
      if (e.kind === 'handoff') return `> *(${time}) تسليم بين الفريق: ${e.text.trim()}*`
      const toolTag = e.tools?.length ? ` [الأدوات: ${e.tools.join('، ')}]` : ''
      return `### ${e.speakerName} (${time})${toolTag}\n${e.text.trim()}`
    })
    .join('\n\n')
}

const STANDUP_ASK_MARKER = '\n\nالطلب الحالي:\n'

/** Extract only the user's current turn after the shared board / STATE.md header so stale project keywords never trigger cold MCP servers. */
export function extractStandupUserAsk(fullPrompt: string): string {
  const idx = fullPrompt.lastIndexOf(STANDUP_ASK_MARKER)
  if (idx >= 0) return fullPrompt.slice(idx + STANDUP_ASK_MARKER.length).trim()
  return fullPrompt.trim()
}

const STANDUP_TOOL_ASK_RE =
  /(إيميل|ايميل|إيميلات|ايميلات|بريد|جيميل|جي\s*ميل|اوتلوك|أوتلوك|صندوق\s+الوارد|تقويم|كلندر|مواعيد|ابحث|بحث|دوّر|دور|فوت\s+على|ادخل\s+على|موقع|رابط|متصفح|أخبار|اخبار|افتح|اقرأ|اقرا|شغّل|شغل|نفّذ|نفذ|عدّل|عدل|اكتب\s+ملف|احفظ\s+ملف|\b(gmail|email|emails|inbox|outlook|calendar|search|browse|web|http|file|files|read|write|run|execute|git|npm|test)\b)/i

/** True only when the user's current standup ask requires live external tools rather than conversational discussion of STATE.md/board context. */
export function standupNeedsTools(persona: string | undefined, userAsk: string): boolean {
  const cleanAsk = extractStandupUserAsk(userAsk)
  if (!cleanAsk) return false
  if (persona === 'standup-research') return true
  return STANDUP_TOOL_ASK_RE.test(cleanAsk)
}
