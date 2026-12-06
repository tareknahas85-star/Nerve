// 5.21.47: some models (Gemma via the Google API, a few others) answer 400 "Developer instruction is not enabled for this model".
// For those the system prompt is folded into the first user message and the model is remembered for the rest of the session.
type Msg = { role: string; content?: unknown; [k: string]: unknown }

export const noSystemRole = new Set<string>()

export const needsNoSystem = (msg: string): boolean =>
  /developer instruction is not enabled|(system|developer) (role|prompt|instruction|message)s? (is|are) not (enabled|supported|allowed)/i.test(
    msg
  )

const text = (c: unknown): string => (typeof c === 'string' ? c : JSON.stringify(c ?? ''))

export function foldSystemPrompt<T extends { messages?: unknown }>(params: T): T {
  const msgs = (params.messages as Msg[] | undefined) ?? []
  const sys = msgs
    .filter((m) => m.role === 'system' || m.role === 'developer')
    .map((m) => text(m.content))
    .join('\n\n')
  if (!sys) return params
  const rest = msgs.filter((m) => m.role !== 'system' && m.role !== 'developer')
  const i = rest.findIndex((m) => m.role === 'user' && typeof m.content === 'string')
  if (i < 0)
    return { ...params, messages: [{ role: 'user', content: '[Instructions]\n' + sys }, ...rest] }
  const out = rest.slice()
  out[i] = {
    ...out[i],
    content: '[Instructions]\n' + sys + '\n\n[Request]\n' + String(out[i].content)
  }
  return { ...params, messages: out }
}
