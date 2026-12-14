/**
 * Pure domain helpers for Nerve's Hybrid Voice AI Team Standup Room.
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
    roleAr: 'فحص البريد، تلخيص الرسائل المهمة، وتحضير الردود',
    accent: '#F15A24',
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
    quickLabel: 'مواعيد ومهام اليوم',
    quickPrompt: 'شيك على مواعيدي لليوم بالتقويم مع المهام العالقة ورتّبلي أهم 3 أولويات لليوم بشكل مختصر.',
    morningPrompt: 'شيك على مواعيدي لليوم بالتقويم مع المهام العالقة ورتّبلي أهم 3 أولويات لليوم بشكل مختصر.'
  },
  {
    id: 'editor',
    persona: 'standup-editor',
    nameAr: 'المحرّر والتقني',
    nameEn: 'Editor & Tech',
    roleAr: 'صياغة الرسائل والعروض، ومراجعة ملفات ومهام المشروع المفتوح',
    accent: '#22C55E',
    quickLabel: 'مراجعة وصياغة',
    quickPrompt: 'راجع حالة المشروع المفتوح أو ساعدني بصياغة سريعة واحترافية لأي رسالة أو مستند بدي إياه اليوم.',
    morningPrompt: 'راجع حالة المشروع المفتوح أو ساعدني بصياغة سريعة واحترافية لأي رسالة أو مستند بدي إياه اليوم.'
  }
]

const AGENT_BY_PERSONA = new Map(STANDUP_AGENTS.map((a) => [a.persona, a]))
const AGENT_BY_ID = new Map(STANDUP_AGENTS.map((a) => [a.id, a]))

const FOLLOW_UP_RE =
  /^\s*(احكيلي|اقرالي|اقراها|اقرأها|اسمع|ابعتها|ابعتو|أرسلها|ارسلها|عدلها|عدّلها|تمام\s*(ابعت|أرسل|ارسل)|نعم\s*(ابعت|أرسل|ارسل)|اي\s*(ابعت|أرسل|ارسل)|كمّل|كمل|تفاصيل\s*(أكتر|اكتر)|اكتر|أكثر|more details|send it|read it)\b/i

const EMAIL_RE =
  /إيميل|ايميل|إيميلات|ايميلات|بريد|جيميل|جي\s*ميل|اوتلوك|أوتلوك|رسالة\s+(ل|إلى|الى)|ابعت\s+ل|أرسل\s+ل|رد\s+على|صندوق\s+الوارد|\b(email|emails|gmail|outlook|inbox|reply|send\s+mail)\b/i

const RESEARCH_RE =
  /ابحث|بحث|دوّر|دور|فوت\s+على|ادخل\s+على|موقع|رابط|متصفح|أخبار|اخبار|أجدد|اجدد|أحدث|احدث|سعر|أسعار|اسعار|اوبن\s+راوتر|\b(search|research|web|browse|openrouter|news|latest|price)\b|https?:\/\//i

const MEETING_RE =
  /موعد|مواعيد|تقويم|كلندر|اجتماع|اجتماعات|مهام|مهمة|أولويات|اولويات|تذكير|محضر|جدول\s+اليوم|\b(calendar|meeting|schedule|todo|tasks|standup|minutes|agenda)\b/i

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
  if (RESEARCH_RE.test(clean)) return 'research'
  if (MEETING_RE.test(clean)) return 'meeting'
  if (EDITOR_RE.test(clean)) return 'editor'
  return lastSpeaker ?? 'meeting'
}

/** Build the specialized role instruction injected into main chat IPC for standup-* personas. */
export function standupPersonaPrompt(persona?: string): string {
  if (!persona) return ''
  const agent = AGENT_BY_PERSONA.get(persona)
  if (!agent) return ''
  return (
    `دورك الآن في غرفة اجتماع الفريق الصباحي (AI Team Standup Room): أنت **${agent.nameAr} (${agent.nameEn})** — ${agent.roleAr}.\n` +
    '- جاوب باللهجة الشامية السورية الطبيعية وبإيجاز ذكي جداً (3 إلى 5 جمل قصيرة أو حتى 4 نقاط واضحة فقط)، لأن ردك يُعرض على بطاقة الاجتماع ويُقرأ صوتياً فوراً.\n' +
    '- استخدم أدوات Nerve الفعلية عندك (Gmail / Calendar / بحث الويب / المتصفح الداخلي / ملفات المشروع) كل ما احتاج الطلب بيانات حقيقية، ولا تخترع أي إيميل أو موعد أو نتيجة غير مؤكدة؛ وإذا الخدمة غير متصلة قُل ذلك بسطر واحد واضح.\n' +
    '- ممنوع إرسال أي إيميل أو تنفيذ إجراء خارجي غير قابل للتراجع قبل أن تقرأ المسودة المختصرة للمستخدم وتأخذ موافقته الصريحة.'
  )
}

export type StandupEntry = {
  id: string
  speaker: 'user' | StandupAgentId
  speakerName: string
  text: string
  at: number
  tools?: string[]
}

/** Format standup meeting turns into a timestamped transcript suitable for Meeting Minutes export. */
export function formatStandupTranscript(entries: StandupEntry[]): string {
  if (!entries.length) return ''
  return entries
    .map((e) => {
      const time = new Date(e.at).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })
      const toolTag = e.tools?.length ? ` [الأدوات: ${e.tools.join('، ')}]` : ''
      return `### ${e.speakerName} (${time})${toolTag}\n${e.text.trim()}`
    })
    .join('\n\n')
}
