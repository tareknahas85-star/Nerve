/** 5.21.49: every agent step re-sends the whole conversation. Old file contents (inside write calls) and old tool outputs
 *  are what make a long build burn millions of tokens, so everything older than the last keep messages is shortened. */
type Msg = { role: string; content?: unknown; tool_calls?: { type?: string; function?: { name?: string; arguments?: string } }[] }

const BIG = 1500

export function slimOldContext(messages: Msg[], keep = 8): number {
  let saved = 0
  const end = messages.length - keep
  for (let i = 1; i < end; i++) {
    const m = messages[i]
    if (m.role === 'tool' && typeof m.content === 'string' && m.content.length > BIG) {
      const s: string = m.content
      m.content = s.slice(0, 600) + ' …[shortened by the app to save tokens]… ' + s.slice(-300)
      saved += s.length - (m.content as string).length
    }
    if (m.role === 'assistant' && Array.isArray(m.tool_calls)) {
      for (const c of m.tool_calls) {
        const f = c.function
        if (!f || typeof f.arguments !== 'string' || f.arguments.length <= BIG) continue
        try {
          const a = JSON.parse(f.arguments) as Record<string, unknown>
          let changed = false
          for (const k of Object.keys(a)) {
            const v = a[k]
            if (typeof v === 'string' && v.length > 600) {
              a[k] = v.slice(0, 200) + ' …[' + v.length + ' chars were already saved/executed; omitted from history to save tokens]'
              changed = true
            }
          }
          if (changed) {
            const before = f.arguments.length
            f.arguments = JSON.stringify(a)
            saved += before - f.arguments.length
          }
        } catch {
          /* leave unparsable arguments alone */
        }
      }
    }
  }
  return saved
}