import { app } from 'electron'
import fsp from 'fs/promises'
import path from 'path'
import { getApiKey } from '../store/secure-store'
import { googleAccessToken, googleHeaders, googleLoggedIn } from '../core/google-gemini'
import { pcmToWav, pickTtsModel } from '../core/live-voice'

// صوت Gemini عبر حساب Google الشخصي أو مفتاح GEMINI_API_KEY؛ عند تعذّره يعود المنادي لـ edge-tts الشامي.
let cachedModel: string | null = null

async function voiceName(): Promise<string> {
  try {
    const j = JSON.parse(await fsp.readFile(path.join(app.getPath('userData'), 'voice-live.json'), 'utf8')) as { voice?: string }
    if (j.voice) return j.voice
  } catch { /* default */ }
  return 'Aoede'
}

async function authHeadersList(): Promise<Record<string, string>[]> {
  const list: Record<string, string>[] = []
  if (googleLoggedIn()) {
    try {
      list.push({ authorization: 'Bearer ' + (await googleAccessToken()), ...googleHeaders() })
    } catch { /* fallback to API key */ }
  }
  const key = getApiKey('GEMINI_API_KEY')
  if (key) list.push({ 'x-goog-api-key': key })
  return list
}

async function ttsModel(headers: Record<string, string>, timeoutMs = 15000): Promise<string> {
  if (cachedModel) return cachedModel
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
    headers,
    signal: AbortSignal.timeout(Math.min(15000, timeoutMs))
  })
  if (!r.ok) throw new Error('تعذّر جلب لائحة الموديلات (' + r.status + ')')
  const j = (await r.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }
  const m = pickTtsModel(j.models ?? [])
  if (!m) throw new Error('حساب/مفتاح Gemini ما عندو موديل صوت (TTS)')
  cachedModel = m
  return m
}

/** WAV (24kHz mono) بصوت Gemini. بيرمي خطأ إذا ما في حساب/مفتاح أو انتهت الحصة. */
export async function geminiSpeak(
  text: string,
  opts?: { voice?: string; style?: string; maxRetries?: number; timeoutMs?: number }
): Promise<Buffer> {
  const auths = await authHeadersList()
  if (!auths.length) throw new Error('ما في حساب Google أو مفتاح Gemini')
  const voice = opts?.voice || (await voiceName())
  // Never prepend style prompts into `contents` because Gemini TTS speaks every word in `contents` verbatim.
  const body = {
    contents: [{ parts: [{ text }] }],
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } }
  }
  const maxAttempts = Math.max(1, (opts?.maxRetries ?? 6) + 1)
  const timeoutMs = opts?.timeoutMs ?? 45000
  let lastErr = 'Gemini TTS: فشل التوليد'

  for (const headers of auths) {
    let model = ''
    try {
      model = await ttsModel(headers, timeoutMs)
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e)
      continue
    }
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/' + model + ':generateContent', {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs)
      })
      if ((r.status === 429 || r.status === 503 || r.status === 500) && attempt + 1 < maxAttempts) {
        const txt = await r.text()
        const m = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(txt)
        const wait = Math.min(70000, m ? Math.ceil(parseFloat(m[1])) * 1000 + 1500 : 25000)
        await new Promise((res) => setTimeout(res, wait))
        continue
      }
      if (!r.ok) {
        lastErr = 'Gemini TTS ' + r.status + ' ' + (await r.text()).slice(0, 160)
        break
      }
      const j = (await r.json()) as { candidates?: { content?: { parts?: { inlineData?: { data?: string } }[] } }[] }
      const b64 = j.candidates?.[0]?.content?.parts?.find((x) => x.inlineData?.data)?.inlineData?.data
      if (!b64) {
        lastErr = 'Gemini TTS ما رجّع صوت'
        break
      }
      return Buffer.from(pcmToWav(Buffer.from(b64, 'base64')))
    }
  }
  throw new Error(lastErr)
}
