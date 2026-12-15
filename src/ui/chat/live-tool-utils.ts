import type { ToolEventInfo } from '../../preload/index.d'

export type LiveToolItem = {
  id: string
  name: string
  status: 'start' | 'done' | 'error'
  argsPreview?: string
  resultPreview?: string
  ms?: number
}

export function mergeToolEvent(list: LiveToolItem[], ev: ToolEventInfo): LiveToolItem[] {
  const idx = list.findIndex((x) => x.id === ev.id)
  if (idx < 0) {
    return [
      ...list,
      {
        id: ev.id,
        name: ev.name,
        status: ev.status,
        argsPreview: ev.argsPreview,
        resultPreview: ev.resultPreview,
        ms: ev.ms
      }
    ].slice(-25)
  }
  const next = list.slice()
  next[idx] = {
    ...next[idx],
    status: ev.status,
    argsPreview: ev.argsPreview ?? next[idx].argsPreview,
    resultPreview: ev.resultPreview ?? next[idx].resultPreview,
    ms: ev.ms ?? next[idx].ms
  }
  return next
}
