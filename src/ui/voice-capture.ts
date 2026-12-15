/**
 * Shared silence-detected microphone capture + transcription helper used by both ChatWindow and StandupRoomPage.
 */
export async function captureVoiceUtterance(
  stream: MediaStream,
  shouldContinue: () => boolean,
  opts?: { silenceMs?: number; maxSpeechMs?: number; maxWaitMs?: number; onLevel?: (level: number) => void }
): Promise<string> {
  const silenceMs = opts?.silenceMs ?? 1300
  const maxSpeechMs = opts?.maxSpeechMs ?? 60000
  const maxWaitMs = opts?.maxWaitMs ?? 25000

  const ctx = new AudioContext()
  const an = ctx.createAnalyser()
  an.fftSize = 1024
  ctx.createMediaStreamSource(stream).connect(an)
  const buf = new Float32Array(an.fftSize)
  const level = (): number => {
    an.getFloatTimeDomainData(buf)
    let sum = 0
    for (const v of buf) sum += v * v
    return Math.sqrt(sum / buf.length)
  }

  const mr = new MediaRecorder(stream)
  const chunks: Blob[] = []
  mr.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data)
  }
  mr.start(250)

  const t0 = Date.now()
  let floor = 0
  let n = 0
  let voiced = 0
  let speechAt = 0
  let lastVoice = 0

  try {
    while (shouldContinue()) {
      await new Promise((r) => setTimeout(r, 60))
      const lvl = level()
      opts?.onLevel?.(Math.min(1, lvl * 6))
      const now = Date.now()
      if (now - t0 < 400) {
        floor = (floor * n + lvl) / (n + 1)
        n++
        continue
      }
      const thr = Math.max(0.02, floor * 2.5)
      if (lvl > thr) {
        voiced += 60
        lastVoice = now
        if (!speechAt && voiced >= 180) speechAt = now
      } else if (!speechAt) {
        voiced = 0
      }
      if (speechAt && now - lastVoice > silenceMs) break
      if (speechAt && now - speechAt > maxSpeechMs) break
      if (!speechAt && now - t0 > maxWaitMs) break
    }
    await new Promise<void>((r) => {
      mr.onstop = () => r()
      try {
        mr.stop()
      } catch {
        r()
      }
    })
  } finally {
    opts?.onLevel?.(0)
    void ctx.close()
  }

  if (!speechAt || !shouldContinue() || !chunks.length) return ''
  const blob = new Blob(chunks, { type: 'audio/webm' })
  const res = await window.api.voice.transcribe(await blob.arrayBuffer())
  return res.ok ? (res.text ?? '').trim() : ''
}
