/* eslint-disable @typescript-eslint/no-explicit-any */
// Transparent OpenAI Responses API (/v1/responses) fallback for custom OpenAI-compatible endpoints
// (e.g. Codex CLI / Codex Desktop proxies that reject /v1/chat/completions).

type Any = any

export function isResponsesOnlyError(text: string): boolean {
  return /responses\s*(api|endpoint|接口)|不支持\s*chat\s*completions|not supported in the v1\/chat\/completions|use\s+\/?v1\/responses|only supports responses/i.test(
    text
  )
}

export function isStreamRequiredError(text: string): boolean {
  return /stream\s+(?:must|should)\s+be\s+(?:set\s+to\s+)?true|set\s+stream\s+to\s+true|streaming\s+(?:mode\s+only|is\s+required|only)|only\s+supports?\s+stream|只接受流式输出|stream\s*设为\s*true/i.test(
    text
  )
}

function textOf(c: Any): string {
  if (typeof c === 'string') return c
  if (Array.isArray(c)) {
    return c.map((p) => (typeof p === 'string' ? p : p?.type === 'text' || p?.type === 'input_text' || p?.type === 'output_text' ? p.text : '')).join('')
  }
  return c == null ? '' : String(c)
}

function toUserContent(c: Any): Any[] {
  if (typeof c === 'string') return [{ type: 'input_text', text: c }]
  const parts: Any[] = []
  for (const p of Array.isArray(c) ? c : []) {
    if (p?.type === 'text' || p?.type === 'input_text') {
      parts.push({ type: 'input_text', text: String(p.text ?? '') })
    } else if (p?.type === 'image_url') {
      const u = typeof p.image_url === 'string' ? p.image_url : String(p.image_url?.url ?? '')
      if (u) parts.push({ type: 'input_image', image_url: u })
    }
  }
  return parts.length ? parts : [{ type: 'input_text', text: '' }]
}

/** Converts an OpenAI Chat Completions request body into a /v1/responses request body. */
export function toResponsesBody(body: Record<string, unknown>): Record<string, unknown> {
  const msgs = Array.isArray(body.messages) ? (body.messages as Any[]) : []
  const sys: string[] = []
  const input: Any[] = []

  for (const m of msgs) {
    if (m?.role === 'system' || m?.role === 'developer') {
      const s = textOf(m.content).trim()
      if (s) sys.push(s)
    } else if (m?.role === 'assistant') {
      const t = textOf(m.content)
      if (t) input.push({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: t }] })
      for (const tc of m.tool_calls ?? []) {
        const fn = tc?.function ?? {}
        input.push({
          type: 'function_call',
          call_id: String(tc?.id ?? 'call_' + Date.now().toString(36)),
          name: String(fn.name ?? ''),
          arguments: typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments ?? {})
        })
      }
    } else if (m?.role === 'tool') {
      input.push({
        type: 'function_call_output',
        call_id: String(m.tool_call_id ?? ''),
        output: textOf(m.content)
      })
    } else {
      input.push({ type: 'message', role: 'user', content: toUserContent(m?.content) })
    }
  }

  const out: Record<string, unknown> = {
    model: body.model,
    input: input.length ? input : [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: '' }] }],
    store: false,
    stream: body.stream === true
  }
  if (sys.length) out.instructions = sys.join('\n\n')
  if (Array.isArray(body.tools) && body.tools.length) {
    out.tools = (body.tools as Any[])
      .filter((t) => t?.type === 'function' && t.function?.name)
      .map((t) => ({
        type: 'function',
        name: t.function.name,
        description: t.function.description ?? '',
        parameters: t.function.parameters ?? { type: 'object', properties: {} }
      }))
  }
  const mx = body.max_completion_tokens ?? body.max_tokens
  if (typeof mx === 'number' && Number.isFinite(mx) && mx > 0) {
    out.max_output_tokens = Math.max(16, Math.round(mx))
  }
  if (typeof body.temperature === 'number' && Number.isFinite(body.temperature)) {
    out.temperature = body.temperature
  }
  return out
}

function mapUsage(u: Any): { prompt_tokens: number; completion_tokens: number; total_tokens: number } {
  const pt = Number(u?.input_tokens ?? u?.prompt_tokens ?? 0) || 0
  const ct = Number(u?.output_tokens ?? u?.completion_tokens ?? 0) || 0
  return { prompt_tokens: pt, completion_tokens: ct, total_tokens: Number(u?.total_tokens ?? pt + ct) || pt + ct }
}

/** Converts a /v1/responses JSON payload into an OpenAI ChatCompletion JSON object. */
export function responsesJsonToChatCompletion(rawJson: Record<string, unknown>, fallbackModel: string): Record<string, unknown> {
  const r = (rawJson.response && typeof rawJson.response === 'object' ? rawJson.response : rawJson) as Any
  let text = typeof r.output_text === 'string' ? r.output_text : ''
  const calls: Any[] = []

  if (Array.isArray(r.output)) {
    for (const item of r.output) {
      if (item?.type === 'message' && Array.isArray(item.content) && !text) {
        for (const c of item.content) {
          if ((c?.type === 'output_text' || c?.type === 'text') && typeof c.text === 'string') {
            text += c.text
          }
        }
      } else if (item?.type === 'function_call') {
        calls.push({
          id: String(item.call_id ?? item.id ?? 'call_' + Date.now().toString(36) + calls.length),
          type: 'function',
          function: {
            name: String(item.name ?? ''),
            arguments: typeof item.arguments === 'string' ? item.arguments : JSON.stringify(item.arguments ?? {})
          }
        })
      }
    }
  }

  return {
    id: String(r.id ?? 'chatcmpl-' + Date.now().toString(36)),
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: String(r.model ?? fallbackModel),
    choices: [
      {
        index: 0,
        finish_reason: calls.length > 0 ? 'tool_calls' : r.status === 'incomplete' ? 'length' : 'stop',
        message: {
          role: 'assistant',
          content: text || (calls.length > 0 ? null : ''),
          ...(calls.length > 0 ? { tool_calls: calls } : {})
        }
      }
    ],
    usage: mapUsage(r.usage)
  }
}

function jsonResponse(status: number, obj: unknown): Response {
  return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } })
}

async function readSseEvents(res: Response, onEvent: (ev: Any) => void): Promise<void> {
  if (!res.body) return
  const dec = new TextDecoder()
  const reader = res.body.getReader()
  let buf = ''
  const flushBlock = (block: string): void => {
    const dataLines: string[] = []
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart())
    }
    const raw = dataLines.join('\n').trim()
    if (!raw || raw === '[DONE]') return
    try {
      onEvent(JSON.parse(raw))
    } catch {
      /* ignore malformed keepalive */
    }
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let sep: number
    while ((sep = buf.indexOf('\n\n')) >= 0) {
      flushBlock(buf.slice(0, sep))
      buf = buf.slice(sep + 2)
    }
    while ((sep = buf.indexOf('\r\n\r\n')) >= 0) {
      flushBlock(buf.slice(0, sep))
      buf = buf.slice(sep + 4)
    }
  }
  if (buf.trim()) flushBlock(buf)
}

async function collectSseAsCompletion(res: Response, fallbackModel: string): Promise<Record<string, unknown>> {
  let text = ''
  const calls: Any[] = []
  let completed: Record<string, unknown> | null = null
  let usage: Any = null

  await readSseEvents(res, (ev) => {
    if (ev?.type === 'response.output_text.delta' && typeof ev.delta === 'string') {
      text += ev.delta
    } else if (ev?.type === 'response.output_item.done' && ev.item) {
      if (ev.item.type === 'message' && Array.isArray(ev.item.content) && !text) {
        for (const c of ev.item.content) {
          if ((c?.type === 'output_text' || c?.type === 'text') && typeof c.text === 'string') text += c.text
        }
      } else if (ev.item.type === 'function_call') {
        calls.push({
          id: String(ev.item.call_id ?? ev.item.id ?? 'call_' + Date.now().toString(36) + calls.length),
          type: 'function',
          function: {
            name: String(ev.item.name ?? ''),
            arguments: typeof ev.item.arguments === 'string' ? ev.item.arguments : JSON.stringify(ev.item.arguments ?? {})
          }
        })
      }
    } else if ((ev?.type === 'response.completed' || ev?.type === 'response.done') && ev.response) {
      completed = ev.response as Record<string, unknown>
      if (ev.response.usage) usage = ev.response.usage
    } else if (ev?.usage) {
      usage = ev.usage
    }
  })

  if (completed) {
    const converted = responsesJsonToChatCompletion(completed, fallbackModel) as Any
    const msg = converted.choices?.[0]?.message
    if (msg && (msg.content || msg.tool_calls?.length)) return converted
  }

  return {
    id: 'chatcmpl-' + Date.now().toString(36),
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: fallbackModel,
    choices: [
      {
        index: 0,
        finish_reason: calls.length > 0 ? 'tool_calls' : 'stop',
        message: {
          role: 'assistant',
          content: text || (calls.length > 0 ? null : ''),
          ...(calls.length > 0 ? { tool_calls: calls } : {})
        }
      }
    ],
    usage: mapUsage(usage)
  }
}

function translateSseToChatStream(res: Response, fallbackModel: string): Response {
  const enc = new TextEncoder()
  const id = 'chatcmpl-' + Date.now().toString(36)
  const created = Math.floor(Date.now() / 1000)
  const chunk = (delta: Any, fin: string | null = null, extra: Any = {}): Uint8Array =>
    enc.encode('data: ' + JSON.stringify({ id, object: 'chat.completion.chunk', created, model: fallbackModel, choices: [{ index: 0, delta, finish_reason: fin }], ...extra }) + '\n\n')

  const rs = new ReadableStream<Uint8Array>({
    async start(ctl) {
      let nCalls = 0
      let finished = false
      ctl.enqueue(chunk({ role: 'assistant', content: '' }))
      try {
        await readSseEvents(res, (ev) => {
          if (ev?.type === 'response.output_text.delta' && typeof ev.delta === 'string' && ev.delta) {
            ctl.enqueue(chunk({ content: ev.delta }))
          } else if (ev?.type === 'response.output_item.done' && ev.item?.type === 'function_call') {
            const idx = nCalls++
            ctl.enqueue(
              chunk({
                tool_calls: [
                  {
                    index: idx,
                    id: String(ev.item.call_id ?? ev.item.id ?? 'call_' + Date.now().toString(36) + idx),
                    type: 'function',
                    function: {
                      name: String(ev.item.name ?? ''),
                      arguments: typeof ev.item.arguments === 'string' ? ev.item.arguments : JSON.stringify(ev.item.arguments ?? {})
                    }
                  }
                ]
              })
            )
          } else if ((ev?.type === 'response.completed' || ev?.type === 'response.done') && !finished) {
            finished = true
            ctl.enqueue(chunk({}, nCalls > 0 ? 'tool_calls' : 'stop', { usage: mapUsage(ev.response?.usage) }))
          }
        })
        if (!finished) ctl.enqueue(chunk({}, nCalls > 0 ? 'tool_calls' : 'stop'))
        ctl.enqueue(enc.encode('data: [DONE]\n\n'))
        ctl.close()
      } catch (e) {
        ctl.error(e)
      }
    }
  })
  return new Response(rs, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

function completionAsSseResponse(comp: Record<string, unknown>): Response {
  const c = comp as Any
  const msg = c.choices?.[0]?.message
  const fin = c.choices?.[0]?.finish_reason ?? 'stop'
  const base = { id: c.id, object: 'chat.completion.chunk', created: c.created, model: c.model }
  const chunks: string[] = [
    'data: ' + JSON.stringify({ ...base, choices: [{ index: 0, delta: { role: 'assistant', ...(msg?.content ? { content: msg.content } : {}), ...(msg?.tool_calls ? { tool_calls: msg.tool_calls } : {}) }, finish_reason: null }] }) + '\n\n',
    'data: ' + JSON.stringify({ ...base, choices: [{ index: 0, delta: {}, finish_reason: fin }], usage: c.usage }) + '\n\n',
    'data: [DONE]\n\n'
  ]
  return new Response(chunks.join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

/** Creates a fetch wrapper that falls back from /chat/completions to /responses when a provider requires Responses API. */
export function createResponsesFallbackFetch(innerFetch: typeof fetch = fetch): typeof fetch {
  const responsesHosts = new Set<string>()
  const streamOnlyHosts = new Set<string>()

  const callResponses = async (
    baseKey: string,
    origHeaders: HeadersInit | undefined,
    origBody: Record<string, unknown>,
    signal?: AbortSignal
  ): Promise<Response> => {
    const reqBody = toResponsesBody(origBody)
    if (streamOnlyHosts.has(baseKey)) reqBody.stream = true
    const wantStream = origBody.stream === true
    const fallbackModel = String(origBody.model ?? '')
    const url = `${baseKey}/responses`

    let res: Response | null = null
    for (let attempt = 0; attempt < 4; attempt++) {
      res = await innerFetch(url, {
        method: 'POST',
        headers: origHeaders,
        body: JSON.stringify(reqBody),
        signal
      })
      if (res.ok || res.status !== 400 || attempt === 3) break
      const errTxt = await res.text()
      let changed = false
      if (isStreamRequiredError(errTxt) && reqBody.stream !== true) {
        reqBody.stream = true
        streamOnlyHosts.add(baseKey)
        changed = true
      } else if (/temperature/i.test(errTxt) && 'temperature' in reqBody) {
        delete reqBody.temperature
        changed = true
      } else if (/max_output_tokens|max_tokens/i.test(errTxt) && 'max_output_tokens' in reqBody) {
        delete reqBody.max_output_tokens
        changed = true
      } else if (/instructions/i.test(errTxt) && !reqBody.instructions) {
        reqBody.instructions = 'You are a helpful assistant.'
        changed = true
      }
      if (!changed) {
        return new Response(errTxt, { status: res.status, headers: res.headers })
      }
    }

    if (!res || !res.ok) return res!
    const ct = (res.headers.get('content-type') ?? '').toLowerCase()
    const isSse = ct.includes('text/event-stream') || (reqBody.stream === true && !ct.includes('application/json'))

    if (wantStream) {
      if (isSse) return translateSseToChatStream(res, fallbackModel)
      const json = (await res.json()) as Record<string, unknown>
      return completionAsSseResponse(responsesJsonToChatCompletion(json, fallbackModel))
    }
    if (isSse) {
      return jsonResponse(200, await collectSseAsCompletion(res, fallbackModel))
    }
    const json = (await res.json()) as Record<string, unknown>
    return jsonResponse(200, responsesJsonToChatCompletion(json, fallbackModel))
  }

  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    if (!/\/chat\/completions(\?|$)/.test(url)) {
      return innerFetch(input, init)
    }
    const baseKey = url.replace(/\/chat\/completions(\?.*)?$/, '')
    const rawBody = typeof init?.body === 'string' ? init.body : ''
    let parsed: Record<string, unknown> = {}
    if (rawBody) {
      try {
        parsed = JSON.parse(rawBody) as Record<string, unknown>
      } catch {
        return innerFetch(input, init)
      }
    }

    const signal = init?.signal ?? undefined
    if (responsesHosts.has(baseKey)) {
      return callResponses(baseKey, init?.headers, parsed, signal)
    }

    const res = await innerFetch(input, init)
    if (res.ok || ![400, 404, 405].includes(res.status)) return res

    const errText = await res.text()
    if (!isResponsesOnlyError(errText)) {
      return new Response(errText, { status: res.status, headers: res.headers })
    }
    responsesHosts.add(baseKey)
    return callResponses(baseKey, init?.headers, parsed, signal)
  }
}

export const responsesFallbackFetch = createResponsesFallbackFetch()
