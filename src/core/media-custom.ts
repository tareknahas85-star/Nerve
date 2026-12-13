// Pure helpers for custom (user-added) models that make images or speech instead of chat.

export type CustomKind = 'chat' | 'image' | 'audio' | 'video'

/** Rough guess of what a model id does, from its name. The user confirms it in the add form. */
export function guessKind(model: string, name = ''): CustomKind {
  const s = (model + ' ' + name).toLowerCase()
  if (/(^|[/\-_ .:])(veo|sora|kling|runway|video)([/\-_ .:\d]|$)/.test(s)) return 'video'
  if (/(^|[/\-_ .:])(tts|speech|voice)([/\-_ .:]|$)|eleven|kokoro|xtts|piper|bark\b/.test(s)) return 'audio'
  if (/flux|diffusion|dall-?e|imagen|image|sdxl|stable-?|midjourney|nano.?banana|seedream|ideogram|recraft/.test(s)) return 'image'
  return 'chat'
}

export const isChatKind = (k: unknown): boolean => k === undefined || k === null || k === 'chat'
export const normKind = (k: unknown): CustomKind => (k === 'image' || k === 'audio' || k === 'video' ? k : 'chat')

export interface VideoJob {
  id?: string
  status?: string
  url?: string
  b64?: string
  error?: string
}

/** A video response in the OpenAI /videos shape (job id + status) or one that already carries the file (data[0].url / b64_json / url). */
export function parseVideoJob(j: unknown): VideoJob {
  const o = (j ?? {}) as { id?: unknown; status?: unknown; url?: unknown; error?: unknown; data?: { url?: unknown; b64_json?: unknown }[]; video?: { url?: unknown } }
  const s = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined)
  const err = typeof o.error === 'string' ? o.error : s((o.error as { message?: unknown } | undefined)?.message)
  return {
    id: s(o.id),
    status: s(o.status)?.toLowerCase(),
    url: s(o.data?.[0]?.url) ?? s(o.video?.url) ?? s(o.url),
    b64: s(o.data?.[0]?.b64_json),
    error: err
  }
}

/** Image out of either an OpenAI images response or an OpenRouter chat response (modalities: image). */
export function parseImageResponse(j: unknown): { b64?: string; url?: string } | null {
  const o = j as {
    data?: { b64_json?: string; url?: string }[]
    choices?: { message?: { images?: { image_url?: { url?: string } }[] } }[]
  }
  const d = o?.data?.[0]
  if (d?.b64_json) return { b64: d.b64_json }
  if (d?.url) return { url: d.url }
  const u = o?.choices?.[0]?.message?.images?.[0]?.image_url?.url
  if (typeof u === 'string' && u) {
    const m = u.match(/^data:image\/[\w+.-]+;base64,(.+)$/)
    return m ? { b64: m[1] } : { url: u }
  }
  return null
}

/** Image out of Gemini generateContent (candidates[].content.parts[].inlineData) or Imagen :predict (predictions[].bytesBase64Encoded). */
export function parseGeminiImageResponse(j: unknown): { b64: string; mimeType: string } | null {
  const o = (j ?? {}) as {
    candidates?: { content?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] } }[]
    predictions?: { bytesBase64Encoded?: string; mimeType?: string }[]
  }
  const part = o.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData
  if (part?.data) return { b64: part.data, mimeType: part.mimeType || 'image/png' }
  const pred = o.predictions?.[0]
  if (pred?.bytesBase64Encoded) return { b64: pred.bytesBase64Encoded, mimeType: pred.mimeType || 'image/png' }
  return null
}

/** Gemini Veo :predictLongRunning operation parser (initial + polled JSON). */
export function parseGeminiVideoOp(j: unknown): { name?: string; done: boolean; uri?: string; b64?: string; mimeType?: string; error?: string } {
  const o = (j ?? {}) as {
    name?: unknown
    done?: unknown
    error?: { message?: unknown } | string
    response?: {
      generateVideoResponse?: {
        generatedSamples?: { video?: { uri?: string; bytesBase64Encoded?: string; mimeType?: string } }[]
      }
      videos?: { uri?: string; bytesBase64Encoded?: string; mimeType?: string }[]
    }
  }
  const name = typeof o.name === 'string' && o.name ? o.name : undefined
  const done = o.done === true
  const errMsg = typeof o.error === 'string' ? o.error : typeof o.error?.message === 'string' ? o.error.message : undefined
  const sample = o.response?.generateVideoResponse?.generatedSamples?.[0]?.video ?? o.response?.videos?.[0]
  const uri = typeof sample?.uri === 'string' && sample.uri ? sample.uri : undefined
  const b64 = typeof sample?.bytesBase64Encoded === 'string' && sample.bytesBase64Encoded ? sample.bytesBase64Encoded : undefined
  const mimeType = typeof sample?.mimeType === 'string' && sample.mimeType ? sample.mimeType : undefined
  return { name, done, uri, b64, mimeType, error: errMsg }
}
