import { spawn } from 'child_process'
import { app, shell } from 'electron'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { findOnPath, isWin, spawnLinuxTerminal } from './platform'
import { claudeCliPath, claudeCliStatus, cleanEnv, cliModelAlias, getClaudeAcctCfg, hasClaudeSubscription, runClaudeCliEx } from './cli-models'
import { readJson, writeJson } from './json-store'
import { getApiKey } from '../store/secure-store'
import { recordClaudeRun } from './claude-usage'
import { quarantineEmptyFragments } from './run-report'
import { recordEngineRun } from './usage-log'
import { subscriptionEnginesEnabled } from './feature-flags'
import { currentMode, emitSteps, emitTool, tickSeededStep, type StepStatus } from './progress'
import { cleanShellCommand, parseStateMdSteps } from './activity-label'

// Agent engines: the official command-line tools (Claude Code / Codex) run the WHOLE job themselves
// with their own tools, signed in with the user's account. The app only streams progress and returns the final answer.
export const CODEX_CLI = 'cli:codex'
// 5.16.2: موديل محدّد من حساب ChatGPT: cli:codex:<slug>
export const CODEX_MODEL_PREFIX = 'cli:codex:'
export const codexModelOf = (m: string): string | undefined => (m.startsWith(CODEX_MODEL_PREFIX) ? m.slice(CODEX_MODEL_PREFIX.length) : undefined)
// الموديلات الظاهرة لحسابك (من كاش codex). إذا ما قدرنا نقرأو، بنرجع للاثنين المعروفين.
export function codexModelsList(): string[] {
  try {
    const p = path.join(os.homedir(), '.codex', 'models_cache.json')
    const j = JSON.parse(fs.readFileSync(p, 'utf8')) as { models?: { slug?: string; visibility?: string; priority?: number }[] }
    const list = (j.models ?? []).filter((m) => m.visibility === 'list' && typeof m.slug === 'string').sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))
    return list.map((m) => m.slug as string)
  } catch {
    return ['gpt-5.6-terra', 'gpt-5.6-luna']
  }
}
export const GEMINI_CLI = 'cli:gemini'
// Order of preference when an engine fails: Google first (paid plan), then Claude, then ChatGPT.
export const engineOrder = (): string[] => (subscriptionEnginesEnabled() ? [GEMINI_CLI, 'cli:claude', CODEX_CLI] : [])
export const ENGINE_ORDER: string[] = subscriptionEnginesEnabled() ? [GEMINI_CLI, 'cli:claude', CODEX_CLI] : []
export const isAgentEngine = (m: string): boolean =>
  subscriptionEnginesEnabled() && (m === CODEX_CLI || m.startsWith(CODEX_MODEL_PREFIX) || m === GEMINI_CLI || m.startsWith('cli:gemini:') || m === 'cli:claude' || m.startsWith('cli:claude:'))

export function resolveCliEngine(m: string): 'codex' | 'gemini' | 'claude' {
  if (m === CODEX_CLI || m.startsWith(CODEX_MODEL_PREFIX)) return 'codex'
  if (m === GEMINI_CLI || m.startsWith('cli:gemini:')) return 'gemini'
  return 'claude'
}

// "وضع الاستقلال الكامل": OFF by default. ON = the engines run without any permission prompts or sandbox.
// OFF = Claude limited to edits + an allow-list of tools, Codex sandboxed to the working folder.
const MODE_FILE = 'agent-mode.json'
export const getFullAutonomy = (): boolean => !!readJson<{ full?: boolean }>(MODE_FILE, {}).full
export const setFullAutonomy = (full: boolean): boolean => {
  writeJson(MODE_FILE, { full: !!full })
  return !!full
}

export const AUTONOMY_RULES = `
أنت وكيل تنفيذ مستقل (متل Claude Desktop). القواعد:
- نفّذ المهمة كاملة لحد ما تخلص، بدون ما تسأل "بدك كمّل؟" أو تطلب تأكيد. الصلاحية معطاة. اسأل بس إذا في قرار ما بينحدس ومخاطره كبيرة.
- بعد التنفيذ تحقّق فعلياً (شغّل أمر يثبت النتيجة: قراءة الملف، فحص العملية، اختبار)، واذكر دليل التحقق باختصار. ما تقول "تم" بدون دليل.
- إذا فشلت خطوة جرّب طريقة تانية قبل ما تستسلم.
- ما تحذف شي بشكل نهائي أو تعدّل إعدادات أمان بدون ما يطلب المستخدم صراحة. فضّل التحسين على الحذف.
- إذا الشغل طويل أو متعدد الخطوات: حافظ على ملف STATE.md بمجلد المشروع (شو انعمل، شو باقي، آخر أمر تحقق ونتيجته) وحدّثو بعد كل مرحلة. إذا انقطعت وجا محرّك تاني بيكمّل منو بدون ما يبدأ من الصفر.
- إذا انطلبت منك تكمّل شغل محرّك سابق: اقرأ STATE.md وافحص حالة الملفات الفعلية أول شي، ولا تعيد كتابة أو تقلّص أي وثيقة موجودة (SPEC/DESIGN/PLAN... إلخ). عدّل أو زيد عليها بس.
- التقرير النهائي لازم يعتمد على نتائج فعلية (أكواد خروج، مخرجات اختبارات)، مو على الذاكرة. اذكر شو فشل أو ما اتحقق منو.
- عند فحص وتشغيل تطبيق سطح مكتب بواجهة رسومية (.exe)، شغّله بشكل غير حاجز (مثل Start-Process -PassThru) وانتظر بضع ثوانٍ للتحقق من استقراره (Responding / HasExited) وسجل النظام بدل انتظار إغلاق النافذة يدوياً.
- إذا توفرت أداة update_steps استعملها لتحديث خطوات العمل أولاً بأول (أو حدّث مربعات [x] و [ ] في STATE.md).
- جاوب بلهجة شامية عامية طبيعية (بدي، شو، هلأ، هيك، منشان) وبنص عادي بدون نجوم أو تنسيق مبالغ، وممنوع نهائياً استخدام أحرف عبرية أو روسية أو صينية أو لهجة خليجية/مصرية. المصطلحات التقنية وأسماء الملفات تبقى بالإنجليزي.
`

type Opts = { signal?: AbortSignal; model?: string; system?: string; effort?: string; onProgress?: (t: string) => void; timeoutMs?: number; cwd?: string; forceApiKey?: boolean }
export type AgentResult = { text: string; model?: string; tools: string[]; toolTrace?: { name: string; key: string; out: string }[]; usedPaidKey?: boolean }

export function quoteWinCmdArg(a: string): string {
  if (!a.length) return '""'
  if (!/[\s"&|<>^()%!]/.test(a)) return a
  return '"' + a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1').replace(/%/g, '%%') + '"'
}

function resolveWinSpawn(exe: string, args: string[]): { cmd: string; args: string[]; verbatim?: boolean } {
  if (isWin && /codex\.cmd$/i.test(exe)) {
    const codexJs = path.join(path.dirname(exe), 'node_modules', '@openai', 'codex', 'bin', 'codex.js')
    const nodeExe = findOnPath('node')
    if (fs.existsSync(codexJs) && nodeExe && /\.(exe)$/i.test(nodeExe)) {
      return { cmd: nodeExe, args: [codexJs, ...args] }
    }
  }
  if (isWin && /\.(cmd|bat)$/i.test(exe)) {
    const line = [quoteWinCmdArg(exe), ...args.map(quoteWinCmdArg)].join(' ')
    return { cmd: process.env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', '"' + line + '"'], verbatim: true }
  }
  return { cmd: exe, args }
}

function syncStateMdSteps(cwd?: string): void {
  if (!cwd) return
  try {
    const p = path.join(cwd, 'STATE.md')
    if (!fs.existsSync(p)) return
    const steps = parseStateMdSteps(fs.readFileSync(p, 'utf8'))
    if (steps.length >= 2) emitSteps(steps, 'live')
  } catch {
    /* best-effort */
  }
}

function runProc(exe: string, args: string[], input: string, o: Opts, env: NodeJS.ProcessEnv, onLine: (l: string) => void): Promise<{ code: number | null; err: string }> {
  return new Promise((resolve, reject) => {
    const sp = resolveWinSpawn(exe, args)
    const child = spawn(sp.cmd, sp.args, { cwd: o.cwd || os.homedir(), env, windowsHide: true, ...(sp.verbatim ? { windowsVerbatimArguments: true } : {}) })
    let buf = ''
    let err = ''
    let done = false
    const kill = (): void => {
      try {
        if (isWin && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true })
        else child.kill('SIGKILL')
      } catch {
        /* gone */
      }
    }
    const end = (fn: () => void): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      clearTimeout(hardTimer)
      clearInterval(hb)
      o.signal?.removeEventListener('abort', onAbort)
      fn()
    }
    const onAbort = (): void => {
      kill()
      end(() => reject(new Error('انلغى')))
    }
    // 5.14.0: مهلة خمول بدل مهلة مطلقة — طالما المحرك عم يطلّع مخرجات ما منقطعو، وسقف أعلى 3 ساعات
    const idleMs = o.timeoutMs ?? 10 * 60 * 1000
    const hardMs = Math.max(3 * 60 * 60 * 1000, idleMs)
    const fireTimeout = (): void => {
      o.onProgress?.('تنبيه: المحرّك توقّف (مهلة خمول أو سقف زمني)، بنوقفو وبنكمّل بالتالي')
      kill()
      end(() => reject(new Error('انتهت المهلة')))
    }
    let timer = setTimeout(fireTimeout, idleMs)
    const hardTimer = setTimeout(fireTimeout, hardMs)
    const t0 = Date.now()
    let lastAct = Date.now()
    // نبض كل دقيقة: بيثبت إنو المهمة شغّالة مو معلّقة
    const hb = setInterval(() => {
      if (o.cwd) {
        const q = quarantineEmptyFragments(o.cwd, t0)
        if (q.length) o.onProgress?.('حجر ملفات فاضية بأسماء شظايا: ' + q.join(', '))
      }
      o.onProgress?.('شغّال من ' + Math.round((Date.now() - t0) / 60000) + ' دقيقة — آخر نشاط قبل ' + Math.round((Date.now() - lastAct) / 1000) + ' ثانية')
    }, 60000)
    const bump = (): void => {
      if (done) return
      lastAct = Date.now()
      clearTimeout(timer)
      timer = setTimeout(fireTimeout, idleMs)
    }
    o.signal?.addEventListener('abort', onAbort)
    child.stdout.on('data', (d) => {
      bump()
      buf += d.toString('utf8')
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        const l = buf.slice(0, i).trim()
        buf = buf.slice(i + 1)
        if (l) onLine(l)
      }
    })
    child.stderr.on('data', (d) => {
      bump()
      err += d.toString('utf8')
    })
    child.on('error', (e) => end(() => reject(e)))
    child.on('close', (code) =>
      end(() => {
        if (buf.trim()) onLine(buf.trim())
        resolve({ code, err })
      })
    )
    child.stdin.on('error', () => undefined)
    child.stdin.end(input, 'utf8')
  })
}

const short = (s: string, n = 90): string => s.replace(/\s+/g, ' ').slice(0, n)

async function runClaudeAgentOnce(prompt: string, o: Opts): Promise<AgentResult> {
  const exe = claudeCliPath()
  if (!exe) throw new Error('أداة claude مو مثبّتة')
  const cfg = getClaudeAcctCfg()
  const sysFile = path.join(os.tmpdir(), 'trl-agent-sys-' + Date.now() + '.txt')
  fs.writeFileSync(sysFile, (o.system || '') + '\n' + AUTONOMY_RULES, 'utf8')
  const noDelete = currentMode()?.kind === 'auto' ? ['--disallowedTools', 'Bash(rm:*)', 'Bash(rmdir:*)', 'Bash(rd:*)', 'Bash(del:*)', 'Bash(erase:*)', 'Bash(Remove-Item:*)'] : []
const perm = [...(getFullAutonomy() ? ['--dangerously-skip-permissions'] : ['--permission-mode', 'acceptEdits', '--allowedTools', 'Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebFetch', 'WebSearch']), ...noDelete]
  const args = ['-p', '--model', claudeModelId(o.model), ...(o.cwd ? ['--add-dir', o.cwd] : []), ...(o.effort && o.effort !== 'auto' ? ['--effort', o.effort] : []), '--append-system-prompt-file', sysFile, '--setting-sources', 'project', '--strict-mcp-config', ...perm, '--no-session-persistence', '--output-format', 'stream-json', '--verbose', '--disable-slash-commands']
  let final = ''
  let isErr = false
  let model: string | undefined
  const tools: string[] = []
  const toolTrace: { name: string; key: string; out: string }[] = []
  try {
    const r = await runProc(exe, args, prompt, o, cleanEnv(cfg.active), (l) => {
      let j: Record<string, unknown>
      try {
        j = JSON.parse(l)
      } catch {
        return
      }
      if (j.type === 'assistant') {
        const m = j.message as { model?: string; content?: { type: string; name?: string; input?: Record<string, unknown> }[] } | undefined
        if (m?.model) model = m.model
        for (const c of m?.content ?? []) {
          if (c.type !== 'tool_use') continue
          const name = c.name || 'tool'
          tools.push(name)
          const inp = c.input ?? {}
          const rawArg = String(inp.command ?? inp.file_path ?? inp.pattern ?? inp.url ?? '')
          const detail = short(/^(?:Bash|shell)$/i.test(name) ? cleanShellCommand(rawArg) : rawArg)
          toolTrace.push({ name, key: `${name}: ${detail}`, out: '(executed by cli)' })
          o.onProgress?.(name + ': ' + detail)
          emitTool({ id: 'claude-' + tools.length, name, state: 'ok', detail })
          tickSeededStep(tools.length)
          if (/state\.md/i.test(rawArg)) syncStateMdSteps(o.cwd)
        }
      } else if (j.type === 'result') {
        final = String(j.result ?? '')
        isErr = !!j.is_error
      }
    })
    if (isErr) throw new Error('claude: ' + short(final, 160))
    if (!final.trim()) throw new Error('claude: ' + short(r.err || 'ما رجع جواب (' + r.code + ')', 160))
    return { text: final.trim(), model, tools, toolTrace }
  } finally {
    fs.rm(sysFile, { force: true }, () => undefined)
  }
}

/** 5.16: كل تشغيل Claude بيتسجّل بالعدّاد المحلي، وبيطلع تنبيه عند 70% و90%. */
async function claudeCounted(p: string, o: Opts): Promise<AgentResult> {
  const t0 = Date.now()
  try {
    return await runClaudeAgentOnce(p, o)
  } finally {
    const a = recordClaudeRun((Date.now() - t0) / 60000)
    recordEngineRun('cli:claude', (Date.now() - t0) / 60000)
    if (a) o.onProgress?.(a)
  }
}

/** 5.16: المدير لازم يكمّل بنفسو إذا قال إنو في شغل بالخلفية ما إلو وكيل شغّال. يعيد التشغيل حد أقصى مرتين، وكل مرة بيذكّرو بالحقيقة. */
const BG_CLAIM = /بالخلفية|في الخلفية|in the background|still running|شغّالين|شغالين/i
const MAX_CONTINUES = 2
export async function runClaudeAgent(prompt: string, o: Opts): Promise<AgentResult> {
  let res = await claudeCounted(prompt, o)
  for (let n = 1; n <= MAX_CONTINUES && BG_CLAIM.test(res.text); n++) {
    o.onProgress?.('المدير قال إنو في شغل بالخلفية، بنتحقق. تحويلة ' + n + ' من ' + MAX_CONTINUES)
    const next = await claudeCounted(
      prompt + '\n\n---\nملاحظة من البرنامج: ردّك السابق قال إنو في شغل شغّال بالخلفية، والبرنامج ما لقى أي وكيل شغّال. ' +
        'ما في وكيل شغّال من جهتي، كمّل الشغل بنفسك ونفّذ الخطوات المتبقية مباشرة وأنهِ المهمة. إذا فعلاً في شي شغّال، اذكر اسمو وآخر مخرج لو بالتحديد. ' +
        'آخر رد منك كان:\n' + res.text.slice(0, 1500),
      o
    )
    res = { text: next.text, model: next.model ?? res.model, tools: [...res.tools, ...next.tools] }
  }
  return res
}

export function codexCliPath(): string | null {
  if (isWin) {
    const cmd = path.join(process.env.APPDATA ?? '', 'npm', 'codex.cmd')
    if (fs.existsSync(cmd)) return cmd
    return findOnPath('codex')
  }
  const onPath = findOnPath('codex')
  if (onPath) return onPath
  return [path.join(os.homedir(), '.local', 'bin', 'codex'), '/usr/local/bin/codex', '/usr/bin/codex'].find((p) => fs.existsSync(p)) ?? null
}

/** 5.16: كل تشغيل بيتسجّل بسجل الاستخدام اليومي لكل محرّك. */
export async function runCodexAgent(prompt: string, o: Opts): Promise<AgentResult> {
  const t0 = Date.now()
  try {
    return await runCodexAgentOnce(prompt, o)
  } finally {
    recordEngineRun(CODEX_CLI, (Date.now() - t0) / 60000)
  }
}

async function runCodexAgentOnce(prompt: string, o: Opts): Promise<AgentResult> {
  const exe = codexCliPath()
  if (!exe) throw new Error('أداة codex مو مثبّتة')
  const outFile = path.join(os.tmpdir(), 'trl-codex-out-' + Date.now() + '.txt')
  const env = { ...process.env }
  delete env.OPENAI_API_KEY // use the signed-in ChatGPT account, not a billed key
  const sandbox = getFullAutonomy() ? 'danger-full-access' : 'workspace-write'
  const args = ['exec', '--ignore-user-config', '--json', '--skip-git-repo-check', '-s', sandbox, '-C', o.cwd || os.homedir(), '-o', outFile, '-m', o.model || 'gpt-5.6-terra', '-']
  const tools: string[] = []
  const toolTrace: { name: string; key: string; out: string }[] = []
  let lastMsg = ''
  try {
    const r = await runProc(exe, args, (o.system ? o.system + '\n' : '') + AUTONOMY_RULES + '\n\nالمهمة:\n' + prompt, o, env, (l) => {
      let j: { type?: string; item?: { type?: string; command?: string; text?: string } }
      try {
        j = JSON.parse(l)
      } catch {
        return
      }
      const it = j.item
      if (j.type === 'item.started' && it?.type === 'command_execution') {
        tools.push('shell')
        const detail = cleanShellCommand(it.command ?? '')
        toolTrace.push({ name: 'shell', key: `shell: ${detail}`, out: '(executed by cli)' })
        o.onProgress?.('shell: ' + short(detail))
        emitTool({ id: 'codex-' + tools.length, name: 'shell', state: 'ok', detail })
        tickSeededStep(tools.length)
        if (/state\.md/i.test(it.command ?? '')) syncStateMdSteps(o.cwd)
      }
      if (j.type === 'item.completed' && it?.type === 'agent_message' && it.text) lastMsg = it.text
    })
    let text = ''
    try {
      text = fs.readFileSync(outFile, 'utf8').trim()
    } catch {
      /* none */
    }
    text = text || lastMsg.trim()
    if (!text) throw new Error('codex: ' + short(r.err || 'ما رجع جواب (' + r.code + ')', 160))
    return { text, tools, toolTrace }
  } finally {
    fs.rm(outFile, { force: true }, () => undefined)
  }
}

/** Plain chat answer via the signed-in ChatGPT (Codex CLI) subscription without workspace modifications. */
export async function runCodexCliEx(prompt: string, signal?: AbortSignal, model?: string, timeoutMs = 180000, system?: string): Promise<{ text: string; model?: string }> {
  const exe = codexCliPath()
  if (!exe) throw new Error('أداة codex مو مثبّتة')
  if (!codexLoggedIn()) throw new Error('حساب ChatGPT غير مسجّل الدخول بعد (اضغط تسجيل الدخول في الحسابات الأساسية)')
  const t0 = Date.now()
  const outFile = path.join(os.tmpdir(), 'nerve-codex-chat-' + process.pid + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6) + '.txt')
  const env = { ...process.env }
  delete env.OPENAI_API_KEY
  const args = ['exec', '--ignore-user-config', '--json', '--skip-git-repo-check', '--ephemeral', '-s', 'read-only', '-C', os.tmpdir(), '-o', outFile, ...(model ? ['-m', model] : []), '-']
  const input = (system ? 'INSTRUCTIONS:\n' + system + '\n\n' : '') + prompt
  let lastMsg = ''
  try {
    const r = await runProc(exe, args, input, { signal, timeoutMs, cwd: os.tmpdir() }, env, (l) => {
      let j: { type?: string; item?: { type?: string; text?: string } }
      try {
        j = JSON.parse(l)
      } catch {
        return
      }
      if (j.type === 'item.completed' && j.item?.type === 'agent_message' && j.item.text) lastMsg = j.item.text
    })
    let text = ''
    try {
      text = fs.readFileSync(outFile, 'utf8').trim()
    } catch {
      /* none */
    }
    text = text || lastMsg.trim()
    if (!text) throw new Error('codex: ' + short(r.err || 'ما رجع جواب (' + r.code + ')', 160))
    return { text, model: model || 'ChatGPT' }
  } finally {
    recordEngineRun(CODEX_CLI, (Date.now() - t0) / 60000)
    fs.rm(outFile, { force: true }, () => undefined)
  }
}

export function geminiCliPath(): string | null {
  if (isWin) {
    const p = path.join(process.env.LOCALAPPDATA ?? '', 'agy', 'bin', 'agy.exe')
    if (fs.existsSync(p)) return p
    return findOnPath('agy')
  }
  const onPath = findOnPath('agy')
  if (onPath) return onPath
  return [path.join(os.homedir(), '.local', 'bin', 'agy'), '/usr/local/bin/agy', '/usr/bin/agy'].find((p) => fs.existsSync(p)) ?? null
}
export const geminiHome = (): string => path.join(app.getPath('userData'), 'agy-home')
function geminiKey(): string {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY
  try {
    return getApiKey('GEMINI_API_KEY' as never)
  } catch {
    return ''
  }
}

function agyStateSources(): string[] {
  const list = [path.join(os.homedir(), '.gemini', 'antigravity-cli', 'jetski_state.pbtxt')]
  try {
    list.push(path.join(geminiHome(), '.gemini', 'antigravity-cli', 'jetski_state.pbtxt'))
  } catch {
    /* outside Electron app context */
  }
  return list
}

export function hasAgySubscription(): boolean {
  try {
    return agyStateSources().some((p) => fs.existsSync(p) && fs.statSync(p).size > 20)
  } catch {
    return false
  }
}

export const geminiLoggedIn = (): boolean => hasAgySubscription() || !!geminiKey()
export const hasGeminiApiKey = (): boolean => !!geminiKey().trim()
export const isGeminiQuotaError = (msg: string): boolean => /quota|resource_exhausted|rate[ _-]?limit|\b429\b|exhausted|limit\s+reached|usage\s+limit|weekly\s+limit/i.test(msg)

/** Signed-in subscription engines available at $0 API cost (Google weekly -> Claude -> ChatGPT). */
export function availableSubscriptionCliModels(): string[] {
  if (!subscriptionEnginesEnabled()) return []
  const list: string[] = []
  if (geminiCliPath() && hasAgySubscription()) list.push(GEMINI_CLI)
  if (claudeCliPath() && hasClaudeSubscription()) list.push('cli:claude')
  if (codexCliPath() && codexLoggedIn()) list.push(CODEX_CLI)
  return list
}

function ensureGeminiHome(forceApiKey = false): { useSubscription: boolean; home: string; env: NodeJS.ProcessEnv } {
  const useSubscription = !forceApiKey && hasAgySubscription()
  // Keep GEMINI_API_KEY fallback in a separate home folder so it never overwrites the signed-in subscription state.
  const home = useSubscription ? geminiHome() : path.join(app.getPath('userData'), 'agy-key-home')
  const cliDir = path.join(home, '.gemini', 'antigravity-cli')
  const cfgDir = path.join(home, '.gemini', 'config')
  fs.mkdirSync(cliDir, { recursive: true })
  fs.mkdirSync(cfgDir, { recursive: true })
  fs.writeFileSync(path.join(cfgDir, 'mcp_config.json'), '{"mcpServers":{}}', 'utf8')

  if (useSubscription) {
    const dstState = path.join(cliDir, 'jetski_state.pbtxt')
    const syncSources: string[] = [path.join(os.homedir(), '.gemini', 'antigravity-cli', 'jetski_state.pbtxt')]
    let newestSrc = ''
    let newestMtime = 0
    for (const s of syncSources) {
      try {
        if (fs.existsSync(s)) {
          const st = fs.statSync(s)
          if (st.size > 20 && st.mtimeMs > newestMtime) {
            newestMtime = st.mtimeMs
            newestSrc = s
          }
        }
      } catch {
        /* ignore */
      }
    }
    if (newestSrc) {
      try {
        const dstMtime = fs.existsSync(dstState) ? fs.statSync(dstState).mtimeMs : 0
        if (newestMtime > dstMtime) fs.copyFileSync(newestSrc, dstState)
      } catch {
        /* ignore */
      }
    }
  }

  const settingsObj = useSubscription
    ? { trustedWorkspaces: [os.homedir(), os.tmpdir()] }
    : { modelProvider: 'gemini', trustedWorkspaces: [os.homedir(), os.tmpdir()] }
  fs.writeFileSync(path.join(cliDir, 'settings.json'), JSON.stringify(settingsObj, null, 2), 'utf8')

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    USERPROFILE: home,
    HOME: home,
    APPDATA: path.join(home, 'AppData', 'Roaming')
  }
  if (useSubscription) delete env.GEMINI_API_KEY
  else env.GEMINI_API_KEY = geminiKey()
  return { useSubscription, home, env }
}
// Claude Code default for the agent engine: newest Sonnet; aliases from the picker map to full ids.
const CLAUDE_AGENT_DEFAULT = 'claude-sonnet-5-5'
const claudeModelId = (m?: string): string => (!m || m === 'sonnet' ? CLAUDE_AGENT_DEFAULT : m)
export const AGY_DEFAULT_MODEL = 'gemini-3.8-flash-high'

export async function runGeminiAgent(prompt: string, o: Opts): Promise<AgentResult> {
  const t0 = Date.now()
  try {
    // agy idle timeout 6 min by default so deep planning or large files do not spuriously abort mid-turn.
    return await runGeminiAgentOnce(prompt, { ...o, timeoutMs: o.timeoutMs ?? 6 * 60 * 1000 })
  } finally {
    recordEngineRun(GEMINI_CLI, (Date.now() - t0) / 60000)
  }
}

async function runGeminiAgentOnce(prompt: string, o: Opts): Promise<AgentResult> {
  const exe = geminiCliPath()
  if (!exe) throw new Error('agy (Antigravity) مو مثبّتة')
  const g = ensureGeminiHome(!!o.forceApiKey)
  if (!g.useSubscription && !geminiKey()) throw new Error('حساب Google غير مسجّل الدخول وما في مفتاح Gemini (سجّل دخول من الحسابات الأساسية أو أضف مفتاح)')
  const env = g.env
  // The task goes through a file (command-line length / Arabic safe); the argument only points at it.
  const taskFile = path.join(os.tmpdir(), 'trl-agy-task-' + Date.now() + '.txt')
  fs.writeFileSync(taskFile, (o.system ? o.system + '\n' : '') + AUTONOMY_RULES + '\n\nالمهمة:\n' + prompt, 'utf8')
  const perm = getFullAutonomy() ? ['--dangerously-skip-permissions'] : ['--mode', 'accept-edits', '--sandbox']
  const args = ['--model', o.model || AGY_DEFAULT_MODEL, ...(o.cwd ? ['--add-dir', o.cwd] : []), ...perm, '--output-format', 'stream-json', '--disable-slash-commands', '-p=Read the full task from the file ' + taskFile.replace(/\\/g, '/') + ' and carry it out completely, following every rule in it. Reply with the final answer in Levantine Arabic.']
  const tools: string[] = []
  const toolTrace: { name: string; key: string; out: string }[] = []
  let text = ''
  let errMsg = ''
  const seen = new Set<string>()
  try {
    const r = await runProc(exe, args, '', o, env, (l) => {
      let j: { event?: string; step_update?: { step_index?: number; state?: string; step_type?: string; tool_name?: string; tool_info?: { parameters?: Record<string, unknown> }; text_delta?: string }; result?: { status?: string; response?: string; error?: string } }
      try {
        j = JSON.parse(l)
      } catch {
        return
      }
      if (j.event === 'step_update' && j.step_update?.step_type === 'tool' && j.step_update.state === 'ACTIVE') {
        const u = j.step_update
        const id = String(u.step_index)
        if (seen.has(id)) return
        seen.add(id)
        const name = u.tool_name || 'tool'
        const p = u.tool_info?.parameters ?? {}
        if (name === 'update_steps' && Array.isArray(p.steps)) {
          const validStatuses = new Set<StepStatus>(['pending', 'in_progress', 'done', 'skipped', 'failed'])
          const mapped = (p.steps as { title?: unknown; status?: unknown }[])
            .filter((s) => s && typeof s.title === 'string' && s.title.trim())
            .map((s) => ({
              title: String(s.title).trim().slice(0, 110),
              status: validStatuses.has(s.status as StepStatus) ? (s.status as StepStatus) : 'pending'
            }))
          if (mapped.length) emitSteps(mapped, 'live')
          return
        }
        if (name === 'update_focus' && typeof p.focus === 'string' && p.focus.trim()) {
          o.onProgress?.('update_focus: ' + short(p.focus, 80))
          return
        }
        tools.push(name)
        const rawArg = String(p.Path ?? p.TargetFile ?? p.AbsolutePath ?? p.CommandLine ?? p.Url ?? p.Query ?? '')
        const cleanArg = p.CommandLine ? cleanShellCommand(String(p.CommandLine)) : rawArg
        const detail = short(cleanArg)
        toolTrace.push({ name, key: `${name}: ${detail}`, out: '(executed by cli)' })
        o.onProgress?.(name + ': ' + detail)
        emitTool({ id: 'agy-' + id, name, state: 'ok', detail })
        tickSeededStep(tools.length)
        if (/state\.md$/i.test(rawArg)) syncStateMdSteps(o.cwd)
      } else if (j.event === 'result' && j.result) {
        if (j.result.status === 'SUCCESS') text = j.result.response ?? ''
        else errMsg = j.result.error ?? 'status ' + j.result.status
      }
    })
    if (text.trim()) return { text: text.trim(), tools, toolTrace, usedPaidKey: !g.useSubscription }
    if (errMsg) throw new Error('agy: ' + short(errMsg, 160))
    throw new Error('agy: ' + short(r.err || 'ما رجع جواب (' + r.code + ')', 160))
  } finally {
    fs.rm(taskFile, { force: true }, () => undefined)
  }
}

/** Plain chat answer via Google Antigravity CLI (signed-in Google account or Gemini key fallback). */
export async function runGeminiCliEx(prompt: string, signal?: AbortSignal, model?: string, timeoutMs = 120000, system?: string, forceApiKey = false): Promise<{ text: string; model?: string; usedPaidKey?: boolean }> {
  const exe = geminiCliPath()
  if (!exe) throw new Error('أداة Google Antigravity (agy) مو مثبّتة')
  const g = ensureGeminiHome(forceApiKey)
  if (!g.useSubscription && !geminiKey()) throw new Error('حساب Google غير مسجّل الدخول بعد (اضغط تسجيل الدخول في الحسابات الأساسية)')
  const t0 = Date.now()
  const fullPrompt = ((system ? 'INSTRUCTIONS:\n' + system + '\n\n' : '') + prompt).slice(-24000)
  const sec = Math.max(25, Math.min(180, Math.round(timeoutMs / 1000)))
  let promptFile = ''
  let promptArg = fullPrompt
  if (fullPrompt.length > 3500) {
    promptFile = path.join(os.tmpdir(), 'trl-agy-chat-' + process.pid + '-' + Date.now() + '.txt')
    fs.writeFileSync(promptFile, fullPrompt, 'utf8')
    promptArg = 'Read the full prompt from ' + promptFile.replace(/\\/g, '/') + ' and answer directly following its instructions.'
  }
  const args = ['--sandbox', '--disable-slash-commands', '--output-format', 'json', '--print-timeout', sec + 's', '--model', model || AGY_DEFAULT_MODEL, ...(promptFile ? ['-p=' + promptArg] : ['-p', promptArg])]
  let text = ''
  let errMsg = ''
  try {
    const r = await runProc(exe, args, '', { signal, timeoutMs: (sec + 10) * 1000, cwd: os.tmpdir() }, g.env, (l) => {
      let j: { status?: string; response?: string; error?: string; event?: string; result?: { status?: string; response?: string; error?: string } }
      try {
        j = JSON.parse(l)
      } catch {
        return
      }
      if (j.status === 'SUCCESS' && typeof j.response === 'string') text = j.response
      else if (j.event === 'result' && j.result?.status === 'SUCCESS') text = j.result.response ?? ''
      else if (j.error) errMsg = String(j.error)
      else if (j.result?.error) errMsg = String(j.result.error)
    })
    if (text.trim()) return { text: text.trim(), model: model || 'gemini-antigravity', usedPaidKey: !g.useSubscription }
    throw new Error('gemini: ' + short(errMsg || r.err || 'ما رجع جواب (' + r.code + ')', 160))
  } finally {
    if (promptFile) fs.rm(promptFile, { force: true }, () => undefined)
    recordEngineRun(GEMINI_CLI, (Date.now() - t0) / 60000)
  }
}

/** Unified plain-chat CLI dispatcher: routes cli:codex*, cli:gemini*, or cli:claude* to its matching engine. */
export async function runCliChatEx(modelId: string, prompt: string, signal?: AbortSignal, timeoutMs = 180000, effort?: string, system?: string, forceApiKey = false): Promise<{ text: string; model?: string; usedPaidKey?: boolean }> {
  const kind = resolveCliEngine(modelId)
  if (kind === 'codex') return runCodexCliEx(prompt, signal, codexModelOf(modelId), timeoutMs, system)
  if (kind === 'gemini') return runGeminiCliEx(prompt, signal, undefined, timeoutMs, system, forceApiKey)
  return runClaudeCliEx(prompt, signal, cliModelAlias(modelId), timeoutMs, effort, system)
}

export const codexLoggedIn = (): boolean => fs.existsSync(path.join(os.homedir(), '.codex', 'auth.json'))

function codexAccountMeta(): { loggedIn: boolean; email?: string; plan?: string } {
  const p = path.join(os.homedir(), '.codex', 'auth.json')
  if (!fs.existsSync(p)) return { loggedIn: false }
  try {
    const j = JSON.parse(fs.readFileSync(p, 'utf8')) as { auth_mode?: string; tokens?: { id_token?: string } }
    const tok = j.tokens?.id_token
    if (typeof tok === 'string') {
      const parts = tok.split('.')
      if (parts.length >= 2) {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
          email?: string
          'https://api.openai.com/auth'?: { chatgpt_plan_type?: string }
        }
        const email = typeof payload.email === 'string' ? payload.email : undefined
        const plan = payload['https://api.openai.com/auth']?.chatgpt_plan_type
        return { loggedIn: true, email, plan }
      }
    }
    return { loggedIn: true, plan: typeof j.auth_mode === 'string' ? j.auth_mode : undefined }
  } catch {
    return { loggedIn: true }
  }
}

function googleCliEmailHint(): string | undefined {
  const cands = [path.join(os.homedir(), '.gemini', 'google_accounts.json')]
  for (const p of cands) {
    try {
      if (!fs.existsSync(p)) continue
      const j = JSON.parse(fs.readFileSync(p, 'utf8')) as { active?: string }
      if (typeof j.active === 'string' && j.active.trim()) return j.active.trim()
    } catch {
      /* ignore */
    }
  }
  return undefined
}

export type AcctKind = 'gemini' | 'codex' | 'claude'
export async function accountsStatus(): Promise<{
  gemini: { installed: boolean; loggedIn: boolean; email?: string; plan?: string; mode?: 'subscription' | 'key' | 'none' }
  codex: { installed: boolean; loggedIn: boolean; email?: string; plan?: string }
  claude: { installed: boolean; loggedIn: boolean; email?: string; plan?: string }
}> {
  const cfg = getClaudeAcctCfg()
  const fallbackClaude = (): { installed: boolean; loggedIn: boolean; email?: string; plan?: string } => ({ installed: !!claudeCliPath(), loggedIn: false })
  let c = await claudeCliStatus(cfg.active).catch(fallbackClaude)
  if (!c.loggedIn) {
    const other = cfg.active === 'work' ? 'personal' : 'work'
    const c2 = await claudeCliStatus(other).catch(fallbackClaude)
    if (c2.loggedIn) c = c2
  }
  const agySub = hasAgySubscription()
  const hasGKey = !!geminiKey()
  const codexMeta = codexAccountMeta()
  return {
    gemini: {
      installed: !!geminiCliPath(),
      loggedIn: geminiLoggedIn(),
      email: agySub ? googleCliEmailHint() : undefined,
      plan: agySub ? 'اشتراك Google متصل' : hasGKey ? 'عبر مفتاح API فقط' : undefined,
      mode: agySub ? 'subscription' : hasGKey ? 'key' : 'none'
    },
    codex: { installed: !!codexCliPath(), ...codexMeta },
    claude: { installed: c.installed, loggedIn: c.loggedIn, email: c.email, plan: c.plan }
  }
}

export async function testEngineAccount(kind: AcctKind): Promise<{ ok: boolean; message: string }> {
  try {
    const modelId = kind === 'codex' ? CODEX_CLI : kind === 'gemini' ? GEMINI_CLI : 'cli:claude'
    const r = await runCliChatEx(modelId, 'رد بكلمة واحدة فقط بدون شرح: شغال', undefined, 45000, undefined, 'أجب بكلمة واحدة فقط بالعربية.')
    return { ok: true, message: 'شغّال ✓ — الرد: ' + r.text.slice(0, 80) }
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) }
  }
}

// Opens a visible terminal so the user signs in himself in the browser. The app never sees or stores the tokens.
export function accountLogin(kind: AcctKind): { ok: boolean; error?: string } {
  if (kind === 'gemini') {
    const agyExe = geminiCliPath()
    if (!agyExe) {
      void shell.openExternal('https://antigravity.google')
      return { ok: true }
    }
    if (!isWin) {
      if (spawnLinuxTerminal('"' + agyExe + '"')) return { ok: true }
      return { ok: false, error: 'شغّل بالتيرمينال: agy' }
    }
    const bat = path.join(os.tmpdir(), 'trl-login-gemini.bat')
    fs.writeFileSync(
      bat,
      [
        '@echo off',
        'chcp 65001 >nul',
        'title Login Google (Antigravity)',
        'echo افتح نافذة تسجيل الدخول بحساب Google، ثم أغلق النافذة واضغط تحديث في Nerve.',
        'call "' + agyExe + '"',
        'echo.',
        'echo Done. You can close this window, then press Refresh in the app.',
        'pause',
        ''
      ].join('\r\n')
    )
    spawn('cmd.exe', ['/c', 'start', '', bat], { detached: true, stdio: 'ignore', windowsHide: false }).unref()
    return { ok: true }
  }
  const exe = kind === 'codex' ? codexCliPath() : claudeCliPath()
  if (!exe) return { ok: false, error: 'الأداة مو مثبّتة' }
  const sub = kind === 'codex' ? ' login' : kind === 'claude' ? ' auth login' : ''
  if (!isWin) {
    if (spawnLinuxTerminal('"' + exe + '"' + sub)) return { ok: true }
    return { ok: false, error: 'شغّل بالتيرمينال: ' + path.basename(exe) + sub }
  }
  let run = exe
  if (!/\.(exe|cmd|bat)$/i.test(run)) {
    const alt = path.join(path.dirname(run), path.basename(run) + '.cmd')
    if (fs.existsSync(alt)) run = alt
  }
  const bat = path.join(os.tmpdir(), 'trl-login-' + kind + '.bat')
  fs.writeFileSync(bat, ['@echo off', 'chcp 65001 >nul', 'title Login ' + kind, 'call "' + run + '"' + sub, 'echo.', 'echo Done. You can close this window, then press Refresh in the app.', 'pause', ''].join('\r\n'))
  spawn('cmd.exe', ['/c', 'start', '', bat], { detached: true, stdio: 'ignore', windowsHide: false }).unref()
  return { ok: true }
}
