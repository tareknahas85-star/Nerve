/**
 * Pure classification & audit helpers for grouping and cleaning huge Skills & MCP catalogs.
 * Zero Electron/React imports so unit tests exercise every rule directly.
 */

export type SkillCategoryId = 'design' | 'coding' | 'office' | 'web' | 'science' | 'legacy' | 'other'

export const SKILL_CATEGORIES: { id: SkillCategoryId; label: string }[] = [
  { id: 'design', label: '🎨 التصميم والميديا' },
  { id: 'coding', label: '💻 البرمجة والتطوير' },
  { id: 'office', label: '📄 الأوفيس والمستندات' },
  { id: 'web', label: '🌐 المواقع والتسويق' },
  { id: 'science', label: '🧬 العلوم والأبحاث' },
  { id: 'legacy', label: '📦 أوامر مهاجرة (زائدة)' },
  { id: 'other', label: '🧩 أخرى' }
]

const SKILL_LEGACY_RE = /^(?:source-command-|rp-|flow-nexus|swarm-|sparc-)/i
const SKILL_DESIGN_RE = /^(?:adobe|canva|figma|miro|lucid|design|brand|ui|ux|visual|canvas|generative_ui)|mockup|photo|video|audio|image/i
const SKILL_WEB_RE = /^(?:wix|wp-|woo-|seo|marketing|ads|social)/i
const SKILL_SCIENCE_RE = /^(?:ncbi|scientific|bio|chem|clinical|pubmed|structural-biology)/i
const SKILL_OFFICE_RE =
  /^(?:officecli|office|docx|xlsx|pptx|pdf|gmail|gdrive|gdocs|gsheets|gslides|gcalendar|google-workspace|dropbox|notion|linear|slack|task|product|meeting)/i
const SKILL_CODING_RE =
  /^(?:github|git|rea|v3|code|debug|test|security|audit|cloudflare|firebase|android|ios|xcode|docker|k8s|kubectl|terraform|sql|api|agentdb|mcp|hook|create-|update-|wrangler|workers|durable-objects|agents-sdk|nextjs|a11y|web-perf|split-to-prs|autopilot|browser|stream-chain|run-workflow|plugin|migrate|antigravity|agy|gemini|claude|codex|cursor|aider|cline|copilot|vibe|warp|kimi|grok|qoder|zcode|omp|pi-|opencode|delegate|reasoningbank|reverse-engineer|sandbox|verification|clean-code|docs-guard|test-guard)/i

export function classifySkillCategory(name: string, description = ''): SkillCategoryId {
  const hay = `${name} ${description}`.trim()
  if (SKILL_LEGACY_RE.test(name)) return 'legacy'
  if (SKILL_SCIENCE_RE.test(name)) return 'science'
  if (SKILL_WEB_RE.test(name)) return 'web'
  if (SKILL_DESIGN_RE.test(name) || /\b(?:figma|adobe|photoshop|illustrator|canva)\b/i.test(hay)) return 'design'
  if (SKILL_OFFICE_RE.test(name)) return 'office'
  if (SKILL_CODING_RE.test(name)) return 'coding'
  return 'other'
}

export type SkillAuditItem = { name: string; description: string; content: string; enabled: boolean }

export type SkillAuditResult = {
  broken: { name: string; reason: string }[]
  duplicates: { name: string; duplicateOf: string; reason: string }[]
  noisyEnabled: { name: string; reason: string }[]
}

function normalizeSkillBody(content: string): string {
  const stripped = content.replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n?/, '')
  return stripped.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 600)
}

export function auditSkills(skills: SkillAuditItem[]): SkillAuditResult {
  const broken: { name: string; reason: string }[] = []
  const duplicates: { name: string; duplicateOf: string; reason: string }[] = []
  const noisyEnabled: { name: string; reason: string }[] = []

  // Sort canonical candidates first (prefer shorter clean names that aren't legacy source-command-* duplicates)
  const sorted = [...skills].sort((a, b) => {
    const aLeg = SKILL_LEGACY_RE.test(a.name) ? 1 : 0
    const bLeg = SKILL_LEGACY_RE.test(b.name) ? 1 : 0
    if (aLeg !== bLeg) return aLeg - bLeg
    return a.name.length - b.name.length
  })

  const seenBodies = new Map<string, string>()
  for (const s of sorted) {
    if (/^https?[-_]/i.test(s.name)) {
      broken.push({ name: s.name, reason: 'اسم سكيل مستورد من رابط URL بالخطأ' })
      continue
    }
    if (s.content.trim().length < 25) {
      broken.push({ name: s.name, reason: 'ملف السكيل فاضي أو تالف' })
      continue
    }
    const norm = normalizeSkillBody(s.content)
    if (norm.length >= 40) {
      const prev = seenBodies.get(norm)
      if (prev && prev !== s.name) {
        duplicates.push({ name: s.name, duplicateOf: prev, reason: `نفس المحتوى الموجود في ${prev}` })
      } else if (!prev) {
        seenBodies.set(norm, s.name)
      }
    }
    if (s.enabled && classifySkillCategory(s.name, s.description) === 'legacy') {
      noisyEnabled.push({ name: s.name, reason: 'أمر قديم مهاجر يشتّت البحث ويبطّئ التحميل' })
    }
  }

  return { broken, duplicates, noisyEnabled }
}

export type McpCategoryId = 'accounts' | 'cloud' | 'device' | 'web' | 'media' | 'agents' | 'other'

export const MCP_CATEGORIES: { id: McpCategoryId; label: string }[] = [
  { id: 'accounts', label: '👤 حسابات العمل' },
  { id: 'cloud', label: '☁️ السحابة والـ DevOps' },
  { id: 'device', label: '🖥️ التحكّم بالجهاز والملفات' },
  { id: 'web', label: '🌐 البحث والويب' },
  { id: 'media', label: '🎙️ الصوت والميديا' },
  { id: 'agents', label: '🤖 الوكلاء والتفكير' },
  { id: 'other', label: '🔌 أخرى' }
]

const MCP_ACCOUNTS_RE = /google-workspace|ms365|github|dropbox|notion|linear|slack|jira|confluence|canva|miro|outlook|gmail|drive/i
const MCP_CLOUD_RE = /cloudflare|gcloud|kubernetes|kubectl|terraform|docker|postgres|mysql|sqlite|sql-database|database/i
const MCP_DEVICE_RE = /windows-mcp|windows-computer-use|desktop-?commander|filesystem|system-monitor|pdf-tools|office-files|node_repl|cua_repl/i
const MCP_WEB_RE = /chrome-browser|live-search|web-crawler|puppeteer|playwright|browser|fetch/i
const MCP_MEDIA_RE = /whisper|assemblyai|higgsfield|colab|nvidia-app|deepgram|tts|audio|video/i
const MCP_AGENTS_RE = /\brea\b|ruflo|claude-flow|flow-nexus|ruv-swarm|memory|sequential-thinking|codex|swarm|atest/i

export function classifyMcpCategory(name: string, command = '', args: string[] = []): McpCategoryId {
  const hay = `${name} ${command} ${args.join(' ')}`
  if (MCP_ACCOUNTS_RE.test(hay)) return 'accounts'
  if (MCP_CLOUD_RE.test(hay)) return 'cloud'
  if (MCP_DEVICE_RE.test(hay)) return 'device'
  if (MCP_WEB_RE.test(hay)) return 'web'
  if (MCP_MEDIA_RE.test(hay)) return 'media'
  if (MCP_AGENTS_RE.test(name) || MCP_AGENTS_RE.test(hay)) return 'agents'
  return 'other'
}

export type McpAuditItem = { name: string; command: string; args?: string[]; enabled?: boolean }

export type McpAuditResult = {
  nameDuplicates: { name: string; duplicateOf: string; enabled: boolean }[]
  overlapsWithNerve: { name: string; reason: string }[]
}

const OVERLAP_DEVICE_RE = /windows-mcp|windows-computer-use|desktop-?commander|filesystem|system-monitor/i
const OVERLAP_WEB_RE = /chrome-browser|live-search|web-crawler/i
const OVERLAP_VOICE_RE = /whisper-transcribe|assemblyai/i

export function auditMcpServers(servers: McpAuditItem[]): McpAuditResult {
  const nameDuplicates: { name: string; duplicateOf: string; enabled: boolean }[] = []
  const overlapsWithNerve: { name: string; reason: string }[] = []

  // Prefer hyphenated/canonical names when matching duplicates like desktop-commander vs desktopcommander.
  const ordered = [...servers].sort((a, b) => {
    const ah = a.name.includes('-') ? 0 : 1
    const bh = b.name.includes('-') ? 0 : 1
    if (ah !== bh) return ah - bh
    return a.name.length - b.name.length
  })

  const seenNames = new Map<string, string>()
  for (const s of ordered) {
    const key = s.name.toLowerCase().replace(/[-_\s]/g, '')
    const canonical = seenNames.get(key)
    if (canonical && canonical !== s.name) {
      nameDuplicates.push({ name: s.name, duplicateOf: canonical, enabled: s.enabled !== false })
    } else if (!canonical) {
      seenNames.set(key, s.name)
    }

    if (s.enabled !== false) {
      const full = `${s.name} ${(s.args ?? []).join(' ')}`
      if (OVERLAP_DEVICE_RE.test(full)) {
        overlapsWithNerve.push({ name: s.name, reason: 'متداخل مع التحكّم المدمج بالجهاز والملفات في Nerve' })
      } else if (OVERLAP_WEB_RE.test(full)) {
        overlapsWithNerve.push({ name: s.name, reason: 'متداخل مع البحث والمتصفح الجانبي المدمجين في Nerve' })
      } else if (OVERLAP_VOICE_RE.test(full)) {
        overlapsWithNerve.push({ name: s.name, reason: 'متداخل مع التفريغ الصوتي المدمج في Nerve (Google / Whisper)' })
      }
    }
  }

  return { nameDuplicates, overlapsWithNerve }
}
