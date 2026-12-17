import { AsyncLocalStorage } from 'async_hooks'
import { EventEmitter } from 'events'
import type { PlanStep, StepStatus } from './activity-label'

export type { PlanStep, StepStatus }

type Sink = (text: string) => void
type StreamSink = (kind: 'chunk' | 'reset', text?: string) => void
export type ToolEvent = { id: string; name: string; state: 'run' | 'ok' | 'err'; detail?: string; ms?: number }
type ToolSink = (ev: ToolEvent) => void
type StepsSink = (steps: PlanStep[]) => void

// How the user wants this run to pick models: free chain only, free+paid chain, or one explicit model.
export type RunMode = { kind: 'free' } | { kind: 'auto' } | { kind: 'council'; author?: string; critic?: string } | { kind: 'model'; id: string }

type Ctx = { injectedLog?: string[]; tabId?: string; baseDir?: string; progress: Sink; stream: StreamSink; tool?: ToolSink; stepsSink?: StepsSink; steps?: PlanStep[]; stepsSource?: 'seed' | 'live'; ctl: AbortController; mode: RunMode; muted?: boolean; unattended?: boolean; master?: boolean; stages?: { label: string; ms: number }[] }

// Every chat request runs inside its own async context, so several tabs can work in parallel
// without sharing progress/stream sinks, cancel signals or the model mode.
const als = new AsyncLocalStorage<Ctx>()
const runs = new Map<string, AbortController>()
// 5.21.38: رسائل المستخدم اللي بتوصل أثناء ما الشغل ماشي (بتنقرا بأول جولة جاية)، وما استُهلك منها بينرجع للواجهة بنهاية الشغل.
const injections = new Map<string, string[]>()
const leftovers = new Map<string, string[]>()
export const pushInjection = (tabId: string, text: string): boolean => {
  if (!runs.has(tabId) || !text.trim()) return false
  injections.set(tabId, [...(injections.get(tabId) ?? []), text])
  return true
}
export const takeInjections = (): string[] => {
  const c = als.getStore()
  const id = c?.tabId
  if (!c || !id) return []
  const l = injections.get(id) ?? []
  injections.delete(id)
  if (l.length) (c.injectedLog ??= []).push(...l)
  return l
}
// كل الرسائل اللي وصلت أثناء هالشغل (حتى لو انتقل الشغل لموديل تاني، ما بتضيع).
export const injectedSoFar = (): string[] => als.getStore()?.injectedLog ?? []
export const takeLeftover = (tabId: string): string[] => {
  const l = leftovers.get(tabId) ?? []
  leftovers.delete(tabId)
  return l
}

// Live view of what is running (for the phone's task monitor): started time + last progress line per tab.
type RunInfo = { tabId: string; started: number; last: string }
const info = new Map<string, RunInfo>()
export const runHub = new EventEmitter()
export const listRuns = (): RunInfo[] => [...info.values()]

export function runInContext<T>(tabId: string, mode: RunMode, progress: Sink, stream: StreamSink, fn: (signal: AbortSignal) => Promise<T>, tool?: ToolSink, stepsSink?: StepsSink): Promise<T> {
  runs.get(tabId)?.abort()
  const ctl = new AbortController()
  runs.set(tabId, ctl)
  const ri: RunInfo = { tabId, started: Date.now(), last: '' }
  info.set(tabId, ri)
  runHub.emit('change')
  const tracked: Sink = (t) => {
    ri.last = t.replace(/^\u27e6[^\u27e7]*\u27e7\s*/, '')
    runHub.emit('change')
    progress(t)
  }
  return als.run({ tabId, progress: tracked, stream, tool, stepsSink, ctl, mode, unattended: tabId.startsWith('sched-') }, () => fn(ctl.signal)).finally(() => {
    if (runs.get(tabId) === ctl) {
      const left = injections.get(tabId)
      if (left?.length) leftovers.set(tabId, [...(leftovers.get(tabId) ?? []), ...left])
      injections.delete(tabId)
      runs.delete(tabId)
    }
    if (info.get(tabId) === ri) info.delete(tabId)
    runHub.emit('change')
  })
}

/** 5.15.0: نشاط موسوم بنموذج/دور عشان اللوحة الحية تعرض مين عم يعمل شو. الصيغة: ⟦engine|role⟧ text */
export const emitAgent = (engine: string, role: string, text: string): void => emitProgress('\u27e6' + engine + '|' + role + '\u27e7 ' + text)
export const emitProgress = (text: string): void => {
  try {
    als.getStore()?.progress(text)
  } catch {
    /* renderer gone */
  }
}
export const emitTool = (ev: ToolEvent): void => {
  try {
    als.getStore()?.tool?.(ev)
  } catch {
    /* renderer gone */
  }
}
export const emitSteps = (steps: PlanStep[], source: 'seed' | 'live' = 'live'): void => {
  try {
    const c = als.getStore()
    if (!c) return
    const copy = steps.map((s) => ({ title: s.title, status: s.status }))
    c.steps = copy
    c.stepsSource = source
    c.stepsSink?.(copy)
  } catch {
    /* renderer gone */
  }
}
export const getSteps = (): PlanStep[] => als.getStore()?.steps ?? []

export const currentTabId = (): string => als.getStore()?.tabId ?? ''
export const isStandupRun = (): boolean => currentTabId().startsWith('standup-')
export const setRunBaseDir = (dir?: string): boolean => {
  const c = als.getStore()
  if (!c) return false
  c.baseDir = dir || ''
  return true
}
export const currentBaseDir = (): string => als.getStore()?.baseDir ?? ''

export const advanceStepsToStage = (stage: 'review' | 'repair' | 'done'): void => {
  const c = als.getStore()
  if (!c?.steps?.length) return
  if (stage === 'done') {
    const next: PlanStep[] = c.steps.map((s) => ({
      title: s.title,
      status: s.status === 'pending' || s.status === 'in_progress' ? 'done' : s.status
    }))
    emitSteps(next, c.stepsSource ?? 'live')
    return
  }
  if (stage === 'review') {
    let foundReview = false
    const next: PlanStep[] = c.steps.map((s) => {
      if (/مراجعة/.test(s.title)) {
        foundReview = true
        return { title: s.title, status: 'in_progress' }
      }
      return { title: s.title, status: s.status === 'skipped' || s.status === 'failed' ? s.status : 'done' }
    })
    if (!foundReview) next.push({ title: 'مراجعة مستقلة وفحص النتيجة', status: 'in_progress' })
    emitSteps(next, c.stepsSource ?? 'live')
    return
  }
  const hasRepair = c.steps.some((s) => /إصلاح/.test(s.title))
  const next: PlanStep[] = c.steps.map((s) => ({
    title: s.title,
    status: /إصلاح/.test(s.title) ? 'in_progress' : s.status === 'in_progress' ? 'done' : s.status
  }))
  if (!hasRepair) next.push({ title: 'إصلاح الملاحظات وإعادة الفحص', status: 'in_progress' })
  emitSteps(next, c.stepsSource ?? 'live')
}

export const tickSeededStep = (toolCount: number): void => {
  const c = als.getStore()
  if (!c || c.stepsSource !== 'seed' || !c.steps || c.steps.length < 3) return
  const targetIdx = toolCount >= 8 ? 2 : toolCount >= 3 ? 1 : 0
  if (targetIdx === 0 || /مراجعة/.test(c.steps[targetIdx]?.title ?? '')) return
  const curIdx = c.steps.findIndex((s) => s.status === 'in_progress')
  if (curIdx >= targetIdx) return
  const next: PlanStep[] = c.steps.map((s, i) => ({
    title: s.title,
    status: i < targetIdx ? 'done' : i === targetIdx ? 'in_progress' : s.status
  }))
  emitSteps(next, 'seed')
}
// While muted (council critique/revision steps) model output is not streamed into the chat bubble.
export const setStreamMuted = (on: boolean): void => {
  const c = als.getStore()
  if (c) c.muted = on
}
export const emitStream = (kind: 'chunk' | 'reset', text?: string): void => {
  try {
    const c = als.getStore()
    if (c && !c.muted) c.stream(kind, text)
  } catch {
    /* renderer gone */
  }
}
export const cancelRun = (tabId: string): void => runs.get(tabId)?.abort()
export const currentSignal = (): AbortSignal | undefined => als.getStore()?.ctl.signal
export const isUnattended = (): boolean => !!als.getStore()?.unattended
export const currentMode = (): RunMode | undefined => als.getStore()?.mode
/** 5.21.14: هل المايسترو شغّال بهالطلب؟ (المراجعة المستقلة بتعتمد عليه). */
export const setRunMaster = (on: boolean): void => {
  const c = als.getStore()
  if (c) c.master = on
}
export const runMasterOn = (): boolean => !!als.getStore()?.master
/** 5.21.14: توقيت كل مرحلة (مايسترو، تنفيذ، مراجعة) بيظهر بزر «شو صار بالخلفية» عشان نعرف وين الوقت. */
export const addStage = (label: string, ms: number): void => {
  const c = als.getStore()
  if (c) (c.stages ??= []).push({ label, ms: Math.round(ms) })
}
export const getStages = (): { label: string; ms: number }[] => als.getStore()?.stages ?? []