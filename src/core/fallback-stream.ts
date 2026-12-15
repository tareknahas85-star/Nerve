import OpenAI from 'openai'
import fs from 'fs'
import { dataFile } from './json-store'
import { bumpFreeCount } from './model-health'
import { emitStream } from './progress'
import { rotateLogFile } from './log-rotate'

/* eslint-disable @typescript-eslint/no-explicit-any */
// Streams a plain (tool-less) completion, forwarding text chunks to the UI as they arrive.
export async function streamCompletion(
  client: OpenAI,
  params: { model: string; messages: OpenAI.Chat.ChatCompletionMessageParam[]; temperature: number; max_tokens: number } & Record<string, unknown>,
  signal?: AbortSignal
): Promise<{ content: string; usage?: { prompt_tokens?: number; completion_tokens?: number }; ms: number }> {
  const t0 = Date.now()
  let content = ''
  let usage: { prompt_tokens?: number; completion_tokens?: number } | undefined
  let emitted = false
  const run = async (withUsage: boolean): Promise<void> => {
    if (/:free$|^openrouter\/free$/.test(String(params.model))) bumpFreeCount()
    const stream: any = await client.chat.completions.create(
      { ...params, stream: true, ...(withUsage ? { stream_options: { include_usage: true } } : {}) } as any,
      { signal }
    )
    for await (const chunk of stream) {
      const d = chunk?.choices?.[0]?.delta?.content
      if (typeof d === 'string' && d) {
        content += d
        emitted = true
        emitStream('chunk', d)
      }
      if (chunk?.usage) usage = chunk.usage
    }
  }
  try {
    await run(true)
  } catch (e) {
    const st = (e as { status?: number }).status
    if (!emitted && (st === 400 || st === 422) && !signal?.aborted) {
      content = ''
      await run(false)
    } else {
      if (emitted) emitStream('reset')
      throw e
    }
  }
  return { content, usage, ms: Date.now() - t0 }
}

// Every failed attempt is also appended to router.log in the data folder, so problems can be diagnosed after the fact.
export function loggedFailures(): { model: string; reason: string }[] {
  const arr: { model: string; reason: string }[] = []
  const push = arr.push.bind(arr)
  arr.push = (...items): number => {
    try {
      rotateLogFile(dataFile('router.log'))
      fs.appendFileSync(
        dataFile('router.log'),
        items.map((i) => new Date().toISOString() + ' ' + i.model + ' :: ' + i.reason.replace(/\s+/g, ' ')).join('\n') + '\n'
      )
    } catch {
      /* logging is best-effort */
    }
    return push(...items)
  }
  return arr
}

// Waits for a cooldown to end; returns early if the user cancels the request.
export function sleepUnlessAborted(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t)
        resolve()
      },
      { once: true }
    )
  })
}
