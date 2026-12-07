import type OpenAI from 'openai'
import { addComputerTools, computerEnabled, runVoiceApproved } from '../computer/control'
import { listMemory, saveMemoryEntry } from '../core/memory'
import { getMasterMemory } from '../core/master-memory'
import { getConversation, listConversations, listProjects } from '../core/workspace'

// أدوات الجهاز والذاكرة المباشرة لـ Gemini Live (سعاد): بدون ما تمرّ على المنسّق.
// أدوات الذاكرة (memory_recall / memory_remember / projects_overview) شغّالة دائماً حتى لو التحكم بالجهاز مطفي.

type Handler = (a: Record<string, unknown>) => Promise<string>
const ALLOWED = ['pc_windows', 'pc_active_window', 'pc_open', 'pc_focus', 'pc_type', 'pc_keys', 'pc_click', 'pc_scroll', 'pc_ui_snapshot', 'pc_ocr', 'pc_list_dir', 'pc_read_file', 'pc_close_app']

const MEMORY_DECLS: Record<string, unknown>[] = [
  {
    name: 'memory_recall',
    description: 'يبحث ويقرأ من ذاكرة البرنامج الكاملة: تفضيلات المستخدم المحفوظة، ملخصات المشاريع، وآخر المحادثات.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'كلمة البحث أو الموضوع المطلوب (اتركه فاضياً لعرض أحدث الذاكرة)' }
      }
    }
  },
  {
    name: 'memory_remember',
    description: 'يحفظ معلومة أو تفضيلاً دائماً في ذاكرة البرنامج لتتذكره سعاد والمحادثات النصية لاحقاً.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'عنوان قصير للمعلومة' },
        content: { type: 'STRING', description: 'نص المعلومة المراد حفظها' }
      },
      required: ['title', 'content']
    }
  },
  {
    name: 'projects_overview',
    description: 'يعرض قائمة كل المشاريع المسجلة في البرنامج مع ملخصاتها وتقنياتها.',
    parameters: { type: 'OBJECT', properties: {} }
  }
]

let reg: { defs: OpenAI.Chat.ChatCompletionTool[]; handlers: Map<string, Handler> } | null = null
function registry(): { defs: OpenAI.Chat.ChatCompletionTool[]; handlers: Map<string, Handler> } {
  if (!reg) {
    const defs: OpenAI.Chat.ChatCompletionTool[] = []
    const handlers = new Map<string, Handler>()
    addComputerTools(defs, handlers)
    reg = { defs, handlers }
  }
  return reg
}

export function liveToolDecls(): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [...MEMORY_DECLS]
  if (!computerEnabled()) return out
  for (const d of registry().defs) {
    if (d.type !== 'function' || !ALLOWED.includes(d.function.name)) continue
    const params = (d.function.parameters ?? {}) as { properties?: Record<string, { type?: string; description?: string }>; required?: string[] }
    const props: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(params.properties ?? {})) props[k] = { type: String(v.type ?? 'string').toUpperCase(), ...(v.description ? { description: v.description } : {}) }
    props.confirmed = { type: 'BOOLEAN', description: 'true فقط بعد ما سألتي المستخدم وقال «أوكي» بصوتو. ممنوع تحطيها بدون سؤال.' }
    out.push({ name: d.function.name, description: (d.function.description ?? '').slice(0, 400), parameters: { type: 'OBJECT', properties: props, required: params.required ?? [] } })
  }
  return out
}

function handleMemoryRecall(query: string): string {
  const q = query.trim().toLowerCase()
  const mems = listMemory().filter((m) => m.enabled)
  const matchedMems = q ? mems.filter((m) => (m.title + ' ' + m.content).toLowerCase().includes(q)) : mems
  const mm = getMasterMemory()
  const { projects } = listProjects()
  const confIds = new Set(projects.filter((p) => p.confidential).map((p) => p.id))
  const nonConfProjs = mm.projects.filter((p) => !confIds.has(p.id))
  const matchedProjs = q
    ? nonConfProjs.filter((p) => (p.name + ' ' + p.summary + ' ' + p.decisions.join(' ')).toLowerCase().includes(q))
    : nonConfProjs

  const convs = listConversations().filter((c) => !c.projectId || !confIds.has(c.projectId))
  const matchedConvs = q ? convs.filter((c) => c.title.toLowerCase().includes(q)).slice(0, 5) : convs.slice(0, 5)
  const convSnippets = matchedConvs.map((c) => {
    const full = getConversation(c.id)
    const tail = full?.messages.slice(-2).map((m) => `${m.role === 'user' ? 'س' : 'ج'}: ${m.content.replace(/\s+/g, ' ').slice(0, 140)}`).join(' | ') ?? ''
    return `- ${c.title}${tail ? ` (${tail})` : ''}`
  })

  const parts: string[] = []
  if (matchedMems.length) {
    parts.push('الذاكرة المحفوظة:\n' + matchedMems.slice(0, 12).map((m) => `- ${m.title}: ${m.content.slice(0, 240)}`).join('\n'))
  }
  if (matchedProjs.length) {
    parts.push('المشاريع:\n' + matchedProjs.slice(0, 8).map((p) => `- ${p.name}: ${p.summary || 'بدون ملخص'}`).join('\n'))
  }
  if (convSnippets.length) {
    parts.push('أحدث المحادثات:\n' + convSnippets.join('\n'))
  }
  return parts.length ? parts.join('\n\n').slice(0, 5500) : 'ما لقيت نتائج مطابقة في ذاكرة البرنامج.'
}

export async function runLiveTool(name: string, args: Record<string, unknown>, heardYes: () => Promise<boolean>, trusted = false): Promise<string> {
  if (name === 'memory_recall') {
    return handleMemoryRecall(String(args.query ?? ''))
  }
  if (name === 'memory_remember') {
    try {
      const e = saveMemoryEntry({ title: String(args.title ?? 'ملاحظة صوتية'), content: String(args.content ?? ''), source: 'voice' })
      return 'تم الحفظ في ذاكرة البرنامج بنجاح: ' + e.title
    } catch (err) {
      return 'تعذّر الحفظ: ' + (err instanceof Error ? err.message : String(err))
    }
  }
  if (name === 'projects_overview') {
    const mm = getMasterMemory()
    if (!mm.projects.length) return 'ما في مشاريع مضافة بالبرنامج حالياً.'
    return mm.projects
      .map((p) => `- ${p.name}${p.tech.length ? ' [' + p.tech.join(', ') + ']' : ''}: ${p.summary || 'بدون ملخص'}`)
      .join('\n')
      .slice(0, 5000)
  }

  if (!computerEnabled()) return 'التحكم بالجهاز مطفي. بيتفعّل من صفحة الإعدادات ← عام.'
  const h = ALLOWED.includes(name) ? registry().handlers.get(name) : undefined
  if (!h) return 'Error: أداة غير معروفة: ' + name
  const confirmed = trusted || args.confirmed === true
  if (confirmed && !trusted && !(await heardYes())) return 'ما سمعت موافقة المستخدم. اسأليه من جديد وانتظري جوابو قبل ما تنادي الأداة.'
  const rest = { ...args }
  delete rest.confirmed
  try {
    const { result, pending } = await runVoiceApproved(confirmed, () => h(rest))
    if (pending) {
      if (!pending.voiceOk) return 'هالإجراء حسّاس وبيحتاج تأكيد من نافذة البرنامج، ما بيتأكد بالصوت. قولي للمستخدم يوافق من الشاشة.'
      return JSON.stringify({
        needs_confirmation: true,
        action: pending.title + ' — ' + pending.detail,
        instruction: 'اسألي المستخدم بجملة قصيرة إذا موافق. قوليلو: قول «أوكي» إذا موافق. إذا قال «أوكي» نادي نفس الأداة بنفس الباراميترات مع confirmed=true. إذا قال لا، ما تنفذي.',
      })
    }
    return result
  } catch (e) {
    return 'Error: ' + (e instanceof Error ? e.message : String(e))
  }
}
