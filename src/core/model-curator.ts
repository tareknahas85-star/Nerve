export type CuratedBadge =
  | '⚡ الأسرع للمحادثة'
  | '🧠 الأذكى للتحليل والبرمجة'
  | '🎨 الأفضل للصور والرؤية'
  | '🆓 أفضل مجاني مستقر'

export type CuratableModel = {
  id: string
  label?: string
  free?: boolean
  vision?: boolean
}

const NOISE_RE = /(tts|whisper|transcribe|embedding|moderation|realtime|babbage|davinci|curie|ada|sora|audio-preview|0\d{3}|-\d{4}-\d{2}-\d{2}|:\d{4}|preview-\d{2}-\d{2})/i
const FAST_RE = /(flash-lite|flash\b|mini\b|nano\b|haiku|llama-3\.3|qwen3-32b|qwen-2\.5|mistral-small|gemma-3)/i
const SMART_RE = /(opus|sonnet|gpt-4\.1|gpt-4o\b|gpt-5|o3\b|o4\b|gemini-2\.5-pro|gemini-3|deepseek-r1|deepseek-v3|qwen3-235b|qwen3-coder|nemotron-ultra)/i
const VISION_RE = /(vision|vl\b|gpt-4o|gpt-4\.1|claude-3\.[57]|claude-sonnet-4|claude-opus-4|gemini-2|gemini-3|pixtral|qwen2\.5-vl|qwen3-vl)/i

function scoreFast(id: string): number {
  let s = FAST_RE.test(id) ? 50 : 10
  if (/(flash\b|gpt-4o-mini|gpt-4\.1-mini|haiku-4|3-5-haiku|gemini-2\.5-flash|gemini-2\.0-flash)/i.test(id)) s += 40
  if (/:free$/i.test(id)) s += 12
  if (NOISE_RE.test(id)) s -= 35
  return s
}

function scoreSmart(id: string): number {
  let s = SMART_RE.test(id) ? 60 : 15
  if (/(claude-sonnet-4|claude-opus-4|gpt-4\.1\b|gpt-4o\b|gpt-5|o3\b|gemini-2\.5-pro|deepseek-r1|qwen3-235b)/i.test(id)) s += 45
  if (/(mini|nano|haiku|flash-lite)/i.test(id)) s -= 30
  if (NOISE_RE.test(id)) s -= 40
  return s
}

function scoreVision(m: CuratableModel): number {
  const isV = !!m.vision || VISION_RE.test(m.id)
  if (!isV) return -100
  let s = 55
  if (/(gemini-2\.5-flash|gpt-4o\b|claude-sonnet-4|qwen2\.5-vl|qwen3-vl)/i.test(m.id)) s += 30
  if (NOISE_RE.test(m.id)) s -= 35
  return s
}

function scoreFree(m: CuratableModel): number {
  const isFree = !!m.free || /:free$/i.test(m.id)
  if (!isFree) return -100
  let s = 40
  if (/(llama-3\.3|deepseek|qwen3|gemini-2\.|gemma-3|mistral)/i.test(m.id)) s += 35
  if (NOISE_RE.test(m.id)) s -= 30
  return s
}

/** Picks 3-4 elite models per role (fast, flagship, vision, free) and leaves the remaining noisy/extra list in `others`. */
export function curateModels<T extends CuratableModel>(items: T[]): {
  recommended: (T & { badge: CuratedBadge })[]
  others: T[]
} {
  if (items.length <= 4) {
    const recommended = items.map((m) => {
      let badge: CuratedBadge = '⚡ الأسرع للمحادثة'
      if (m.free || /:free$/i.test(m.id)) badge = '🆓 أفضل مجاني مستقر'
      else if (SMART_RE.test(m.id) && !/(mini|nano|haiku|flash)/i.test(m.id)) badge = '🧠 الأذكى للتحليل والبرمجة'
      else if (m.vision || VISION_RE.test(m.id)) badge = '🎨 الأفضل للصور والرؤية'
      return { ...m, badge }
    })
    return { recommended, others: [] }
  }

  const cleanPool = items.filter((m) => !NOISE_RE.test(m.id))
  const pickPool = cleanPool.length ? cleanPool : items

  const picked = new Map<string, T & { badge: CuratedBadge }>()
  const pickBest = (badge: CuratedBadge, scorer: (m: T) => number, minScore = 0): void => {
    let best: T | null = null
    let bestScore = minScore
    for (const m of pickPool) {
      if (picked.has(m.id)) continue
      const sc = scorer(m)
      if (sc > bestScore) {
        bestScore = sc
        best = m
      }
    }
    if (best) picked.set(best.id, { ...best, badge })
  }

  pickBest('🧠 الأذكى للتحليل والبرمجة', (m) => scoreSmart(m.id), 10)
  pickBest('⚡ الأسرع للمحادثة', (m) => scoreFast(m.id), 10)
  pickBest('🎨 الأفضل للصور والرؤية', (m) => scoreVision(m), 0)
  pickBest('🆓 أفضل مجاني مستقر', (m) => scoreFree(m), 0)

  const recommended = [...picked.values()]
  const others = items.filter((m) => !picked.has(m.id))
  return { recommended, others }
}
