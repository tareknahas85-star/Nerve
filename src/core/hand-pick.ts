/** 5.21.49: a model picked by hand from the «الموديل» list must run alone. No silent switch to another model (e.g. the OpenRouter free pin) if it fails: the run stops and says why, like a hand-picked executor already does. */
export type PickState = { executor: string; modeKind?: string; modeId?: string; maestroOn: boolean }

export function lockToHandPick(list: string[], s: PickState): string[] | null {
  if (s.maestroOn) return null
  if (s.executor !== 'auto' && s.modeKind === 'auto' && list.includes(s.executor)) return [s.executor]
  if (s.modeKind === 'model' && s.modeId && list.includes(s.modeId)) return [s.modeId]
  return null
}
