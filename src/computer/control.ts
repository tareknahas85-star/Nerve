import { parseHeredocWrites, andChain, bashHint } from './shell-compat'
import { rp } from './pathbase'
import { timedWait } from '../core/wait-clock'
import { spawn } from 'child_process'
import { AsyncLocalStorage } from 'async_hooks'
import { app, BrowserWindow, dialog } from 'electron'
import fsp from 'fs/promises'
import fs from 'fs'
import os from 'os'
import path from 'path'
import type OpenAI from 'openai'
import { BUILD_ENV_PS } from './build-env'
import { addOfficeTools } from './office'
import { addExtraTools } from './extras'
import { addDevTools } from './devtools'
import { addEyesTools } from './eyes'
import { classifyApp } from '../core/hands-guard'
import { readJson } from '../core/json-store'
import { addBrowserTools } from './browser-agent'
import { readState } from '../core/state'
import { isUnattended, currentMode, emitProgress } from '../core/progress'
import { buildProject } from '../core/workspace'
import { readFile as readFileSmart } from '../tools/file-tools'
import { isBuildDeleteCommand } from '../core/build-guards'

// ---------- config (master switch, default OFF) ----------
const cfgFile = (): string => path.join(app.getPath('userData'), 'computer.json')
let sessionAllowAll = false

type Cfg = { enabled?: boolean; autoApprove?: boolean; fullAccess?: boolean; alwaysAllow?: string[] }
function readCfg(): Cfg {
  try {
    return JSON.parse(fs.readFileSync(cfgFile(), 'utf-8'))
  } catch {
    return {}
  }
}
function writeCfg(p: Cfg): void {
  fs.writeFileSync(cfgFile(), JSON.stringify({ ...readCfg(), ...p }))
}
// Default ON: the user wants the program to act without asking every time. The BLOCKED list still applies.
export const autoApproveOn = (): boolean => readCfg().autoApprove !== false
export function setAutoApprove(on: boolean): void {
  writeCfg({ autoApprove: !!on })
}

const canControlPlatform = (): boolean => process.platform === 'win32' || process.platform === 'linux'

// Full Access: everything runs without per-action prompts; only destructive commands still need an explicit confirmation click.
export const fullAccessOn = (): boolean => canControlPlatform() && readCfg().fullAccess === true
export function setFullAccess(on: boolean): void {
  if (!canControlPlatform()) return
  // Turning Full Access on also switches Computer Control on (it is useless without it).
  writeCfg(on ? { fullAccess: true, enabled: true } : { fullAccess: false })
}

export function computerEnabled(): boolean {
  if (!canControlPlatform()) return false
  try {
    return JSON.parse(fs.readFileSync(cfgFile(), 'utf-8')).enabled === true
  } catch {
    return false
  }
}
export function setComputerEnabled(on: boolean): void {
  if (!canControlPlatform()) return
  writeCfg({ enabled: !!on })
  if (!on) sessionAllowAll = false
}
export function computerState(): { enabled: boolean; sessionAllowed: boolean; autoApprove: boolean; fullAccess: boolean; alwaysAllow: string[] } {
  return { enabled: computerEnabled(), sessionAllowed: sessionAllowAll, autoApprove: autoApproveOn(), fullAccess: fullAccessOn(), alwaysAllow: alwaysAllowList() }
}
// 5.21.38: «تأكيد ودايماً»: أنواع الأوامر الحساسة اللي المستخدم وافق عليها دايماً (بالإعدادات بتنمسح). عمليات الأقراص والطاقة ما إلها «دايماً» أبداً.
const NEVER_ALWAYS = /قرص|الأقراص|طاقة|disk/i
const alwaysKey = (t: string): string => t.replace(/\s*[:(].*$/s, '').trim().slice(0, 80)
export const alwaysAllowList = (): string[] => (Array.isArray(readCfg().alwaysAllow) ? (readCfg().alwaysAllow as string[]) : [])
export function clearAlwaysAllow(): void {
  writeCfg({ alwaysAllow: [] })
}
export function resetComputerSession(): void {
  sessionAllowAll = false
}

// ---------- safety ----------
// Never executed, even with approval. The user must do these himself.
const BLOCKED =
  /(remove-item|\brm\b|\bdel\b|\berase\b|\brmdir\b|\brd\b|format-volume|\bformat\s+[a-z]:|clear-disk|diskpart|reg(\.exe)?\s+delete|remove-itemproperty|stop-computer|restart-computer|\bshutdown\b|set-executionpolicy|bcdedit|net\s+user|net\s+localgroup|disable-|uninstall|cipher\s+\/w|vssadmin|wevtutil\s+cl|remove-|clear-eventlog|start-process[^|;]*-verb\s+runas|invoke-expression|\biex\b|downloadstring|downloadfile|invoke-webrequest|invoke-restmethod|\biwr\b|\birm\b|curl|wget)/i
const SAFE_CMD =
  /^\s*(get-[\w-]+|test-path|select-string|measure-object|hostname|whoami|dir|ls|pwd|echo|write-output|type|cat|systeminfo|ipconfig|tasklist|netstat|where\.exe|resolve-path|\$psversiontable|select-object|where-object|sort-object|format-[\w-]+|out-string|group-object|uname|df|free|ps|uptime|id|which|head|tail|wc|stat)\b/i

function isReadOnly(cmd: string): boolean {
  if (/[;>`&]|\$\(|\bstart-|\bset-|\bnew-|\binvoke-|\bout-file\b/i.test(cmd)) return false
  return cmd.split('|').every((seg) => SAFE_CMD.test(seg))
}

// Even in Full Access these need a real confirmation click every time.
const DESTRUCTIVE =
  /(remove-item|\brm\b|\bdel\b|\berase\b|\brmdir\b|\brd\b|format-volume|\bformat\s+[a-z]:|clear-disk|diskpart|reg(\.exe)?\s+delete|remove-itemproperty|bcdedit|net\s+user|net\s+localgroup|uninstall|cipher\s+\/w|vssadmin|wevtutil\s+cl|clear-eventlog|\bremove-)/i

// 5.21.54: a destructive-looking command (uninstall, cleanup) that only touches scratch folders (C:\Temp, %TEMP%) can't hurt anything,
// so it doesn't need a click. Unattended build runs used to sit for hours on confirmation dialogs for temp-folder uninstall tests.
export function onlyTouchesScratch(cmd: string, cwd?: string): boolean {
  if (/\.\.[\\/]/.test(cmd) || /\$env:|\$home|%[a-z]+%|~[\\/]/i.test(cmd)) return false
  const roots = ['c:\\temp\\', (process.env.TEMP || '').toLowerCase().replace(/\\?$/, '\\')].filter((r) => r.length > 3)
  const inScratch = (p: string): boolean => {
    const x = p.toLowerCase().replace(/\//g, '\\')
    return roots.some((r) => x.startsWith(r) || x + '\\' === r)
  }
  const paths = [...(cwd ? [cwd] : []), ...(cmd.match(/[A-Za-z]:[\\/][^\s"'`;|)]*/g) ?? [])]
  return paths.length > 0 && paths.every(inScratch)
}

const WIN_BLOCK = /(user account control|windows security|credential|windows hello|sign in to|password|uac)/i

// Desktop confirmation dialog with 5-min unattended timeout.
const APPROVAL_TIMEOUT_MS = 5 * 60 * 1000
async function boxOrPhone(win: BrowserWindow | undefined, opts: Electron.MessageBoxOptions, _info: { title: string; detail: string; danger: boolean }): Promise<{ response: number } | { phoneOk: boolean }> {
  const ac = new AbortController()
  const o2 = { ...opts, signal: ac.signal }
  const box = (win ? dialog.showMessageBox(win, o2) : dialog.showMessageBox(o2)).then((r) => ({ response: r.response }))
  let tm: NodeJS.Timeout | undefined
  const timeout = new Promise<{ phoneOk: boolean }>((res) => {
    tm = setTimeout(() => {
      ac.abort()
      res({ phoneOk: false })
    }, APPROVAL_TIMEOUT_MS)
  })
  const first = await Promise.race([box, timeout])
  if (tm) clearTimeout(tm)
  return first
}

// Gemini Live (سعاد): الموافقة بتصير بالصوت. جوّا runVoiceApproved ما بتطلع نافذة؛ بنسجّل الطلب المعلّق وبنرجّع رفض،
// والمستخدم بيجاوب بصوتو والأداة بتنعاد مع confirmed=true. الأفعال الحسّاسة (confirmAlways بدون voiceOk) ما بتتأكد بالصوت.
type VoicePending = { title: string; detail: string; voiceOk: boolean }
const voiceAls = new AsyncLocalStorage<{ confirmed: boolean; pending: VoicePending | null }>()
export async function runVoiceApproved<T>(confirmed: boolean, fn: () => Promise<T>): Promise<{ result: T; pending: VoicePending | null }> {
  const ctx = { confirmed, pending: null as VoicePending | null }
  const result = await voiceAls.run(ctx, fn)
  return { result, pending: ctx.pending }
}

async function confirmAlways(title: string, detail: string, voiceOk = false): Promise<boolean> {
  const v = voiceAls.getStore()
  if (v) {
    if (voiceOk && v.confirmed) return true
    v.pending = { title, detail, voiceOk }
    return false
  }
  if (isUnattended()) return false // nobody is there to confirm
  const canAlways = !NEVER_ALWAYS.test(title)
  const akey = alwaysKey(title)
  if (canAlways && alwaysAllowList().includes(akey)) return true
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const opts = {
    type: 'warning' as const,
    title: 'تأكيد مطلوب (أمر خطير)',
    message: title,
    detail: detail.slice(0, 1400) + (canAlways ? '\n\n«تأكيد ودايماً» = ما رح يسألك عن هالنوع مرة تانية (بتقدر ترجّع السؤال من إعدادات التحكم بالجهاز).' : ''),
    buttons: canAlways ? ['إلغاء', 'تأكيد التنفيذ', 'تأكيد ودايماً لهالنوع'] : ['إلغاء', 'تأكيد التنفيذ'],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  }
  const r = await boxOrPhone(win, opts, { title, detail, danger: true })
  if ('phoneOk' in r) return r.phoneOk
  if (r.response === 2 && canAlways) {
    writeCfg({ alwaysAllow: [...new Set([...alwaysAllowList(), akey])] })
    return true
  }
  return r.response === 1
}

async function ask(title: string, detail: string): Promise<boolean> {
  if (sessionAllowAll || autoApproveOn() || fullAccessOn()) return true
  const v = voiceAls.getStore()
  if (v) {
    if (v.confirmed) return true
    v.pending = { title, detail, voiceOk: true }
    return false
  }
  if (isUnattended()) return false // scheduled run: nobody is there to click
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const opts = {
    type: 'warning' as const,
    title: 'التحكم بالجهاز - طلب موافقة',
    message: title,
    detail: detail.slice(0, 1500),
    buttons: ['سماح مرة واحدة', 'سماح لكل هالجلسة', 'سماح دايماً (ما تسألني مرة تانية)', 'رفض'],
    defaultId: 3,
    cancelId: 3,
    noLink: true
  }
  const r = await timedWait(() => boxOrPhone(win, opts, { title, detail, danger: false }))
  if ('phoneOk' in r) return r.phoneOk
  if (r.response === 1) sessionAllowAll = true
  if (r.response === 2) writeCfg({ autoApprove: true })
  return r.response >= 0 && r.response <= 2
}

// 5.21.41: asks before a paid API key is used. Never skipped by "allow all" / full access: money is always the user's own decision.
export async function askPaidKey(title: string, detail: string): Promise<boolean> {
  if (isUnattended()) return false // nobody is there to answer
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const opts = {
    type: 'warning' as const,
    title: 'مفتاح مدفوع - طلب موافقة',
    message: title,
    detail: detail.slice(0, 1200),
    buttons: ['لا، وقّف (بختار أنا الموديل/المفتاح)', 'نعم، كمّل بهالمفتاح لهالتشغيل بس'],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  }
  const r = await timedWait(() => boxOrPhone(win, opts, { title, detail, danger: true }))
  if ('phoneOk' in r) return r.phoneOk
  return r.response === 1
}

// ---------- safety helpers ----------
function killTree(p: { pid?: number; kill: () => boolean }): void {
  try {
    if (p.pid && process.platform === 'win32') {
      const k = spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true })
      k.on('error', () => {
        try {
          p.kill()
        } catch {
          /* ignore */
        }
      })
    } else p.kill()
  } catch {
    try {
      p.kill()
    } catch {
      /* ignore */
    }
  }
}

// Raw disk operations: never on the system/boot disk (even with Full Access), always a confirmation for any other disk.
const DISK_OPS = /(physicaldrive|clear-disk|initialize-disk|set-disk\b|remove-partition|new-partition|format-volume|diskpart|select\s+disk)/i
const DISK_NUM = [
  /physicaldrive\s*(\d+)/gi,
  /-disk\s*number\s+(\d+)/gi,
  /-number\s+(\d+)/gi,
  /select\s+disk\s+(\d+)/gi,
  /\$\w*disk\w*\s*=\s*(\d+)/gi
]
async function diskGuard(cmd: string): Promise<string | null> {
  if (process.platform !== 'win32' || !DISK_OPS.test(cmd)) return null
  const nums = new Set<number>()
  for (const re of DISK_NUM) for (const m of cmd.matchAll(re)) nums.add(Number(m[1]))
  let disks: { Number: number; FriendlyName?: string; BusType?: string; Size?: number; IsSystem?: boolean; IsBoot?: boolean }[] = []
  try {
    const raw = await runPs('Get-Disk | Select-Object Number,FriendlyName,BusType,Size,IsSystem,IsBoot | ConvertTo-Json -Compress', {}, 20000)
    const j = JSON.parse(raw.slice(raw.indexOf('[') >= 0 && (raw.indexOf('{') < 0 || raw.indexOf('[') < raw.indexOf('{')) ? raw.indexOf('[') : raw.indexOf('{')))
    disks = Array.isArray(j) ? j : [j]
  } catch {
    /* unknown disk layout: handled below */
  }
  if (!nums.size) {
    return (await confirmAlways('أمر بيمسّ الأقراص بدون ما يحدد رقم القرص', cmd))
      ? null
      : 'Error: disk command refused - it does not say which disk it targets. Name the exact disk number (a removable/USB disk the user confirmed), never guess.'
  }
  const lines: string[] = []
  for (const n of nums) {
    const d = disks.find((x) => x.Number === n)
    if (n === 0 || !d || d.IsSystem || d.IsBoot)
      return 'Error: BLOCKED - disk ' + n + ' is ' + (n === 0 ? 'disk 0 (internal system disk)' : !d ? 'unknown' : 'the system/boot disk') + '. Disk operations are never allowed on it. Tell the user; do not retry or work around.'
    lines.push('قرص ' + n + ': ' + (d.BusType ?? '?') + ' ' + Math.round((d.Size ?? 0) / 1e9) + 'GB ' + (d.FriendlyName ?? ''))
  }
  if (!(await confirmAlways('عملية على قرص (بتمسح محتواه): ' + lines.join(' | '), cmd))) return 'Error: the user did not confirm this disk operation.'
  return null
}

const taskLogFile = (): string => path.join(app.getPath('userData'), 'task-logs', new Date().toISOString().slice(0, 10) + '.log')
function taskLog(line: string): void {
  try {
    fs.mkdirSync(path.dirname(taskLogFile()), { recursive: true })
    fs.appendFileSync(taskLogFile(), new Date().toISOString() + ' ' + line + '\n', 'utf8')
  } catch {
    /* logging must never break a run */
  }
}

// ---------- powershell / bash runner ----------
function runPs(script: string, args: unknown = {}, timeoutMs = 60000, signal?: AbortSignal, label = 'PowerShell'): Promise<string> {
  if (process.platform !== 'win32') {
    return Promise.resolve('Error: هذه الأداة تعتمد على واجهات ويندوز (Windows only)؛ على أوبونتو استعمل pc_run (أوامر bash) وأدوات الملفات.')
  }
  const b64 = Buffer.from(JSON.stringify(args), 'utf-8').toString('base64')
  const full =
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop'; " +
    `$A=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}'))|ConvertFrom-Json; ` +
    script
  const enc = Buffer.from(full, 'utf16le').toString('base64')
  return new Promise((resolve) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc], {
      windowsHide: true
    })
    let out = ''
    let err = ''
    let done = false
    const startedAt = Date.now()
    let lastOutAt = startedAt
    taskLog('START ' + label)
    // Heartbeat: every 15s show what is running, how long, and the last output lines (so a long build is visibly alive).
    const tick = setInterval(() => {
      if (done) return
      const secs = Math.round((Date.now() - startedAt) / 1000)
      const idle = Math.round((Date.now() - lastOutAt) / 1000)
      const tail = (out + err).trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' | ').slice(0, 220)
      let line = '⏳ ' + label.slice(0, 80) + ' — شغّال منذ ' + secs + 'ث'
      line += tail ? ' — آخر ناتج: ' + tail : ' — ما طلع ناتج لحد الحين'
      if (idle >= 120) line += ' ⚠️ ما في ناتج من ' + idle + 'ث، ممكن يكون عالق أو ينتظر إدخال'
      emitProgress(line)
      taskLog('RUNNING ' + secs + 's idle=' + idle + 's ' + label)
    }, 15000)
    const finish = (s: string): void => {
      if (done) return
      done = true
      clearTimeout(t)
      clearInterval(tick)
      taskLog('END ' + Math.round((Date.now() - startedAt) / 1000) + 's ' + label)
      resolve(s)
    }
    const t = setTimeout(() => {
      try {
        killTree(p)
      } catch {
        /* ignore */
      }
      finish((out + '\n[timeout after ' + timeoutMs / 1000 + 's - the command and everything it started were killed. Likely a hidden prompt (sudo/password/Y-N), an interactive program or a hung network call: fix the cause and retry, do not just wait]').trim())
    }, timeoutMs)
    signal?.addEventListener('abort', () => {
      try {
        killTree(p)
      } catch {
        /* ignore */
      }
      finish('[cancelled]')
    })
    p.stdout.on('data', (d) => {
      out += d.toString('utf-8')
      lastOutAt = Date.now()
    })
    p.stderr.on('data', (d) => {
      err += d.toString('utf-8')
      lastOutAt = Date.now()
    })
    // A child it started (e.g. the Gradle daemon) can keep the pipes open long after the command ended: finish on exit.
    p.on('exit', () => {
      setTimeout(() => {
        try {
          p.stdout.destroy()
          p.stderr.destroy()
        } catch {
          /* ignore */
        }
      }, 1500)
    })
    p.on('close', () => {
      const e = err.startsWith('#< CLIXML') ? '' : err.trim()
      finish((out.trim() + (e ? '\n[stderr] ' + e.slice(0, 1500) : '')).trim() || '(no output)')
    })
    p.on('error', (e) => finish('Error: ' + e.message))
  })
}

function runBash(cmd: string, cwd = '', timeoutMs = 60000, signal?: AbortSignal, label = 'bash'): Promise<string> {
  const shellBin = fs.existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh'
  const workDir = cwd && fs.existsSync(cwd) ? cwd : os.homedir()
  return new Promise((resolve) => {
    const p = spawn(shellBin, ['-lc', cmd], { cwd: workDir })
    let out = ''
    let err = ''
    let done = false
    const startedAt = Date.now()
    let lastOutAt = startedAt
    taskLog('START ' + label)
    const tick = setInterval(() => {
      if (done) return
      const secs = Math.round((Date.now() - startedAt) / 1000)
      const idle = Math.round((Date.now() - lastOutAt) / 1000)
      const tail = (out + err).trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' | ').slice(0, 220)
      let line = '⏳ ' + label.slice(0, 80) + ' — شغّال منذ ' + secs + 'ث'
      line += tail ? ' — آخر ناتج: ' + tail : ' — ما طلع ناتج لحد الحين'
      if (idle >= 120) line += ' ⚠️ ما في ناتج من ' + idle + 'ث'
      emitProgress(line)
    }, 15000)
    const finish = (s: string): void => {
      if (done) return
      done = true
      clearTimeout(t)
      clearInterval(tick)
      taskLog('END ' + Math.round((Date.now() - startedAt) / 1000) + 's ' + label)
      resolve(s)
    }
    const t = setTimeout(() => {
      try {
        p.kill('SIGKILL')
      } catch {
        /* ignore */
      }
      finish((out + '\n[timeout after ' + timeoutMs / 1000 + 's]').trim())
    }, timeoutMs)
    signal?.addEventListener('abort', () => {
      try {
        p.kill('SIGKILL')
      } catch {
        /* ignore */
      }
      finish('[cancelled]')
    })
    p.stdout.on('data', (d) => {
      out += d.toString('utf-8')
      lastOutAt = Date.now()
    })
    p.stderr.on('data', (d) => {
      err += d.toString('utf-8')
      lastOutAt = Date.now()
    })
    p.on('error', (e) => finish('Error: ' + e.message))
    p.on('close', () => {
      const e = err.trim()
      finish((out.trim() + (e ? '\n[stderr] ' + e.slice(0, 1500) : '')).trim() || '(no output)')
    })
  })
}

const WIN32 = `
Add-Type -TypeDefinition @"
using System; using System.Text; using System.Runtime.InteropServices;
public class W32 {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, int e);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool alt);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, int extra);
}
"@
[void][W32]::SetProcessDPIAware()
function Combo($mods,$vk){ foreach($m in $mods){[W32]::keybd_event($m,0,0,0)}; [W32]::keybd_event($vk,0,0,0); Start-Sleep -Milliseconds 30; [W32]::keybd_event($vk,0,2,0); foreach($m in $mods){[W32]::keybd_event($m,0,2,0)} }
function FgInfo { $h=[W32]::GetForegroundWindow(); $sb=New-Object System.Text.StringBuilder 512; [void][W32]::GetWindowText($h,$sb,512); $pid2=0; [void][W32]::GetWindowThreadProcessId($h,[ref]$pid2); $pn=(Get-Process -Id $pid2 -ErrorAction SilentlyContinue).ProcessName; return @{title=$sb.ToString();proc=$pn;hwnd=$h} }
`

async function foreground(): Promise<{ title: string; proc: string }> {
  const r = await runPs(WIN32 + '$f=FgInfo; @{title=$f.title;proc=$f.proc}|ConvertTo-Json -Compress', {}, 15000)
  try {
    return JSON.parse(r)
  } catch {
    return { title: '', proc: '' }
  }
}
async function guardForeground(): Promise<string | null> {
  const f = await foreground()
  if (/^(consent|credentialuibroker|logonui|winlogon|securityhealth)/i.test(f.proc) || WIN_BLOCK.test(f.title))
    return `blocked: the foreground window ("${f.title}", ${f.proc}) is a security/credential prompt. Ask the user to handle it himself.`
  // Desktop Copilot hands: apps outside the allowed list need a real confirmation every time, even in Full Access / auto-approve.
  const extra = readJson<{ apps?: string[] }>('hands-allowed.json', {}).apps ?? []
  const cls = classifyApp(f.proc, Array.isArray(extra) ? extra : [])
  if (cls === 'blocked') return `blocked: ${f.proc} is a password manager / system tool; the agent never types or clicks in it. Ask the user to do it himself.`
  if (cls === 'confirm' && !(await confirmAlways('الوكيل بدو يتحكم بتطبيق مو بقائمة المسموح', `${f.proc} — "${f.title}"`, true)))
    return `Error: the user did not allow driving ${f.proc}.`
  return null
}

const UIA = `
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
function GetEls($needle) {
  $f=FgInfo
  $root=[System.Windows.Automation.AutomationElement]::FromHandle($f.hwnd)
  $types='Button','Edit','MenuItem','CheckBox','ComboBox','Hyperlink','TabItem','ListItem','RadioButton','Text','Document'
  $conds=@(); foreach($t in $types){ $conds+= New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::($t)) }
  $or=New-Object System.Windows.Automation.OrCondition($conds)
  $all=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,$or)
  $res=@()
  foreach($e in $all){
    if($res.Count -ge 90){break}
    try{
      $c=$e.Current; if($c.IsOffscreen){continue}
      $r=$c.BoundingRectangle; if($r.Width -le 0 -or $r.Height -le 0 -or [double]::IsInfinity($r.X)){continue}
      $n=[string]$c.Name; $t=$c.ControlType.ProgrammaticName -replace 'ControlType\\.',''
      if($t -eq 'Text' -and $n.Length -lt 2){continue}
      $v=''
      if($t -eq 'Edit' -or $t -eq 'Document'){ try{ $vp=$e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern); $v=[string]$vp.Current.Value }catch{ try{ $tp=$e.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern); $v=[string]$tp.DocumentRange.GetText(300) }catch{} } }
      if($needle -and ($n -notlike ('*'+$needle+'*')) -and ($v -notlike ('*'+$needle+'*'))){continue}
      $res+=[pscustomobject]@{type=$t;name=($n.Substring(0,[Math]::Min(80,$n.Length)));value=($v.Substring(0,[Math]::Min(120,$v.Length)));x=[int]($r.X+$r.Width/2);y=[int]($r.Y+$r.Height/2)}
    }catch{}
  }
  return @{title=$f.title;proc=$f.proc;items=$res}
}
`

// ---------- tool definitions ----------
type Handler = (a: Record<string, unknown>) => Promise<string>
const s = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))

// Side-browser tools alone (open/read/elements/click/type/close), for requests that need the browser while full PC control is off.
// Every open/click/type still asks the user; the browser is a separate temporary session.
export function addBrowserOnlyTools(defs: OpenAI.Chat.ChatCompletionTool[], handlers: Map<string, Handler>): void {
  const def = (name: string, description: string, props: Record<string, unknown>, required: string[], h: Handler): void => {
    defs.push({ type: 'function', function: { name, description, parameters: { type: 'object', properties: props, required } } })
    handlers.set(name, h)
  }
  const devOff = readState().disabledTools
  addBrowserTools(((nm: string, ...r: unknown[]) => { if (!devOff.includes(nm)) (def as (...a: unknown[]) => void)(nm, ...r) }) as unknown as typeof def, ask, confirmAlways)
}

export function addComputerTools(
  defs: OpenAI.Chat.ChatCompletionTool[],
  handlers: Map<string, Handler>,
  getSignal?: () => AbortSignal | undefined
): void {
  const def = (name: string, description: string, props: Record<string, unknown>, required: string[], h: Handler): void => {
    defs.push({ type: 'function', function: { name, description, parameters: { type: 'object', properties: props, required } } })
    handlers.set(name, h)
  }
  const str = { type: 'string' }
  const num = { type: 'number' }

  def(
    'pc_run',
    (process.platform === 'win32'
      ? "Run a PowerShell command on the user's Windows computer and return its output (the END of the output is kept when it is long). Optional cwd = working folder; optional timeout_seconds (default 120, max 1800) - use a big value for builds. JAVA_HOME / ANDROID_HOME are set up automatically, and 'gradlew assembleDebug' works even when the project has no wrapper (it falls back to the Gradle installed on this machine and steps into a nested Gradle folder). Read-only commands (Get-*, dir, ...) run directly; anything else asks the user for approval. "
      : "Run a Bash command on the user's Linux computer and return its output. Optional cwd = working folder; optional timeout_seconds (default 120, max 1800). Read-only commands (ls, cat, uname, df, free, ps, ...) run directly; anything else asks the user for approval. ") + (fullAccessOn() ? "FULL ACCESS is ON: every command runs (terminal, installs, downloads, services, registry), except destructive ones (delete/format/registry delete/user changes) which pop a confirmation the user must click. Use pc_power for shutdown/restart/sleep/lock." : "Deleting files, shutdown, registry deletion and downloads are blocked here (use pc_power for shutdown/restart/sleep/lock, it asks the user).") + "",
    { command: str, cwd: str, timeout_seconds: num },
    ['command'],
    async (a) => {
      let cmd = s(a.command).trim()
      if (!cmd) return 'Error: empty command'
      let pre = ''
      {
        const hd = parseHeredocWrites(cmd)
        if (hd) {
          const wf = handlers.get('pc_write_file')
          if (wf) {
            for (const f of hd.files) pre += (await wf({ path: f.path, content: f.content, overwrite: true })) + '\n'
            pre += '[APP: PowerShell cannot run bash heredocs (cat > f << EOF); the app wrote the file(s) above for you. Use pc_write_file next time.]\n'
            if (!hd.rest) return pre.trim()
            cmd = hd.rest
          }
        }
        cmd = andChain(cmd)
      }
      if (currentMode()?.kind === 'auto' && isBuildDeleteCommand(cmd)) return 'Error: في وضع بناء المشروع الحذف ممنوع. انقل الملف لمجلد archive بأمر Move-Item واسم فيه التاريخ بدل الحذف.'
      const dg = await diskGuard(cmd)
      if (dg) return dg
      if (fullAccessOn()) {
        if (DESTRUCTIVE.test(cmd) && !onlyTouchesScratch(cmd, a.cwd ? s(a.cwd) : undefined) && !(await confirmAlways('أمر مدمّر (حذف/فرمتة/ريجستري/مستخدمين)', (a.cwd ? '[' + s(a.cwd) + '] ' : '') + cmd)))
          return 'Error: this destructive command was not confirmed by the user.'
      } else if (BLOCKED.test(cmd)) return 'Error: blocked by safety policy (delete/shutdown/download/policy changes). For shutdown/restart/sleep use pc_power. Otherwise ask the user to turn on Full Access in Settings or do it himself.'
      if (!isReadOnly(cmd) && !(await ask(process.platform === 'win32' ? 'بدو ينفذ أمر PowerShell' : 'بدو ينفذ أمر Bash', (a.cwd ? '[' + s(a.cwd) + '] ' : '') + cmd))) return 'Error: the user denied this command.'
      const secs = Math.min(1800, Math.max(60, Number(a.timeout_seconds) || 120))
      if (process.platform !== 'win32') {
        const out = await runBash(cmd, s(a.cwd), secs * 1000, getSignal?.(), 'pc_run: ' + cmd.replace(/\s+/g, ' ').slice(0, 80))
        return pre + (out.length > 5500 ? '…[start of output cut]\n' + out.slice(-5500) : out)
      }
      cmd = cmd.replace(/(?<![\w.-])(?:\.[\\/])?gradlew(?:\.bat)?(?![\w-])/gi, '__gw')
      const out = await runPs(BUILD_ENV_PS + "\nif($A.cwd){ Set-Location -LiteralPath $A.cwd }\n" + cmd, { cwd: s(a.cwd) }, secs * 1000, getSignal?.(), 'pc_run: ' + cmd.replace(/\s+/g, ' ').slice(0, 80))
      return pre + (out.length > 5500 ? '…[start of output cut]\n' + out.slice(-5500) : out) + bashHint(cmd, out)
    }
  )
  def(
    'pc_run_admin',
    "Run PowerShell as ADMINISTRATOR (elevated): pass 'command' (inline script) or 'script_path' (a .ps1 file). Windows shows a UAC prompt that the user must click Yes on; this tool waits for it and for the script to finish, then returns the REAL output and exit code. It says clearly if UAC was declined, never answered (timeout), or if the script has a PowerShell syntax error (checked before launching). Report only what it returns - never claim it ran without that. Optional timeout_seconds (default 300, max 3600). Use it only when admin rights are really needed (raw disk writes, services, HKLM, drivers).",
    { command: str, script_path: str, timeout_seconds: num },
    [],
    async (a) => {
      if (process.platform !== 'win32') return 'Error: pc_run_admin works on Windows only.'
      let body = s(a.command).trim()
      const sp = s(a.script_path).trim()
      if (!body && sp) {
        try {
          body = await fsp.readFile(rp(sp), 'utf8')
        } catch (e) {
          return 'Error: cannot read script: ' + (e instanceof Error ? e.message : String(e))
        }
      }
      if (!body.trim()) return 'Error: give command or script_path'
      const dg = await diskGuard(body)
      if (dg) return dg
      if (DESTRUCTIVE.test(body) && !(await confirmAlways('سكربت أدمن فيه أمر مدمّر (حذف/فرمتة/ريجستري/مستخدمين)', body.slice(0, 1500)))) return 'Error: this destructive script was not confirmed by the user.'
      if (!(await confirmAlways('بدو ينفذ سكربت PowerShell بصلاحية أدمن (رح تطلع نافذة UAC)', body.slice(0, 1500)))) return 'Error: the user denied the admin run.'
      const dir = path.join(app.getPath('temp'), 'trl-admin')
      await fsp.mkdir(dir, { recursive: true })
      const id = String(Date.now())
      const inner = path.join(dir, id + '-inner.ps1')
      const wrap = path.join(dir, id + '-wrap.ps1')
      const log = path.join(dir, id + '.log')
      const done = path.join(dir, id + '.done')
      const q = (x: string): string => "'" + x.replace(/'/g, "''") + "'"
      await fsp.writeFile(inner, '\uFEFF' + body, 'utf8')
      await fsp.writeFile(
        wrap,
        '\uFEFF' +
          ['$ErrorActionPreference="Continue"', 'Start-Transcript -Path ' + q(log) + ' -Force | Out-Null', '$code=0', 'try { & ' + q(inner) + '; if($LASTEXITCODE){$code=$LASTEXITCODE} } catch { Write-Output ("ERROR: " + $_.Exception.Message); $code=1 }', 'Stop-Transcript | Out-Null', 'Set-Content -Path ' + q(done) + ' -Value $code'].join('\r\n'),
        'utf8'
      )
      const chk = await runPs('$e=$null; [void][System.Management.Automation.Language.Parser]::ParseFile($A.f,[ref]$null,[ref]$e); if($e.Count){ $e | % { "line "+$_.Extent.StartLineNumber+": "+$_.Message } } else { "OK" }', { f: inner }, 30000)
      if (!/^OK\s*$/.test(chk.trim())) return 'Error: PowerShell syntax error - nothing was run. Fix the script (Windows PowerShell 5.1 rules: write "${name}:" instead of "$name:" inside double-quoted strings; save Arabic text in a UTF-8 file with BOM):\n' + chk.slice(0, 1500)
      const launch = await runPs(
        "try { $p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -PassThru -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',$A.w); 'LAUNCHED pid=' + $p.Id } catch { 'UAC_DECLINED: ' + $_.Exception.Message }",
        { w: wrap },
        120000,
        getSignal?.()
      )
      if (!/LAUNCHED/.test(launch)) return 'Error: the admin run did NOT start (' + launch.slice(0, 300) + '). The user declined or did not see the UAC prompt. Nothing ran; do not claim it did. Ask the user to approve the UAC prompt and retry.'
      const secs = Math.min(3600, Math.max(30, Number(a.timeout_seconds) || 300))
      const t0 = Date.now()
      while (Date.now() - t0 < secs * 1000) {
        if (getSignal?.()?.aborted) return '[cancelled] the elevated script may still be running (' + launch.trim() + '); log: ' + log
        if (fs.existsSync(done)) break
        await new Promise((r) => setTimeout(r, 1000))
      }
      let txt = ''
      try {
        txt = (await fsp.readFile(log, 'utf8')).replace(/^\uFEFF/, '')
      } catch {
        /* no log yet */
      }
      if (!fs.existsSync(done)) return '[timeout after ' + secs + 's] the elevated script has not finished (' + launch.trim() + '). It may still be running, or the UAC prompt was not answered. Log so far: ' + log + '\n' + txt.slice(-3000)
      const code = (await fsp.readFile(done, 'utf8')).trim()
      const outTxt = txt.length > 5000 ? '…[start cut]\n' + txt.slice(-5000) : txt
      return 'exit code: ' + code + ' (' + launch.trim() + ')\n' + outTxt
    }
  )
  def('pc_list_dir', 'List files and folders of a directory on the computer (absolute path).', { path: str }, ['path'], async (a) => {
    try {
      const items = await fsp.readdir(rp(s(a.path)), { withFileTypes: true })
      return (
        items
          .slice(0, 300)
          .map((d) => (d.isDirectory() ? '[dir] ' : '      ') + d.name)
          .join('\n') || '(empty)'
      )
    } catch (e) {
      return 'Error: ' + (e instanceof Error ? e.message : String(e))
    }
  })
  def('pc_read_file', 'Read a text file from the computer (absolute path, max ~40KB shown).', { path: str }, ['path'], async (a) => {
    const p = rp(s(a.path))
    if (/\.(ppk|pem|key|pfx|kdbx)$/i.test(p) || /secure-keys|\.ssh|\.env$|credentials/i.test(p))
      return 'Error: reading credential/secret files is blocked.'
    try {
      if (/\.(pdf|docx|xlsx|pptx)$/i.test(p)) {
        // 5.21.34: binary documents go through the real extractor (a PDF read as UTF-8 is garbage, which sent the agent into dozens of shell scripts).
        const doc = await readFileSmart(p)
        return doc.length > 40000 ? doc.slice(0, 40000) + '\n…[truncated]' : doc
      }
      const st = await fsp.stat(p)
      if (st.size > 2_000_000) return 'Error: file too large'
      const t = await fsp.readFile(p, 'utf-8')
      return t.length > 40000 ? t.slice(0, 40000) + '\n…[truncated]' : t
    } catch (e) {
      return 'Error: ' + (e instanceof Error ? e.message : String(e))
    }
  })
  def(
    'pc_write_file',
    'Create a text file on the computer (absolute path). To change an EXISTING file pass overwrite:true (a timestamped .bak copy is made first). For Word/Excel/PowerPoint use the office_* tools instead.',
    { path: str, content: str, overwrite: { type: 'boolean' } },
    ['path', 'content'],
    async (a) => {
      const p = rp(s(a.path))
      // 5.17.8: وضع بناء مشروع: ممنوع الكتابة برّا مجلد المشروع الفعّال (حارس من البرنامج مو من الموديل).
      const bproj = currentMode()?.kind === 'auto' ? buildProject() : null
      if (bproj?.path) {
        const rel = path.relative(path.resolve(bproj.path), path.resolve(p))
        if (rel.startsWith('..') || path.isAbsolute(rel)) return 'Error: build mode — files must be created INSIDE the project folder ' + bproj.path + ' (refused: ' + p + '). Use a path under it. The active project is "' + bproj.name + '". If the user asked for a DIFFERENT or NEW project folder, do not get around this guard with shell commands: tell the user to add/select that project under Projects (or switch build mode off) and continue after that.'
      }
      const exists = fs.existsSync(p)
      if (exists && a.overwrite !== true) return 'Error: file already exists. Pass overwrite:true to replace it (a backup copy is made) or choose a new name.'
      // 5.14.0: حارس الوثائق — ممنوع تقليص ملف موجود بشكل كبير (غالباً موديل ضعيف عم يكتب فوق شغل غيره)
      if (exists) {
        try {
          const oldSize = fs.statSync(p).size
          const newSize = Buffer.byteLength(s(a.content))
          if (oldSize >= 2048 && newSize < oldSize * 0.6 && !/^\s*\/\/\s*SHRINK_OK/.test(s(a.content))) {
            return 'Error: refused — the new content (' + newSize + ' bytes) is much smaller than the existing file (' + oldSize + ' bytes). This looks like an accidental overwrite of someone else\'s work. Read the file first and edit/append only the parts you need (keep the rest), or write your text to a different file name.'
          }
        } catch { /* ignore */ }
      }      if (!(await ask('بدو يعمل ملف', p + '\n\n' + s(a.content).slice(0, 600)))) return 'Error: the user denied this.'
      try {
        await fsp.mkdir(path.dirname(p), { recursive: true })
        let bak = ''
        if (exists) {
          const d = new Date()
          bak = p + '.bak-' + d.toISOString().replace(/[-:T]/g, '').slice(0, 14)
          await fsp.copyFile(p, bak)
        }
        await fsp.writeFile(p, s(a.content), { encoding: 'utf-8' })
        return 'OK: ' + (exists ? 'updated ' : 'created ') + p + (bak ? ' (backup: ' + bak + ')' : '')
      } catch (e) {
        return 'Error: ' + (e instanceof Error ? e.message : String(e))
      }
    }
  )
  def(
    'pc_power',
    'Power actions on the computer: action = shutdown | restart | sleep | hibernate | lock | logoff | cancel. shutdown/restart wait delay_seconds (default 30, 0-600) so it can be aborted with action "cancel". Asks the user to confirm unless Full Access is on.',
    { action: str, delay_seconds: num },
    ['action'],
    async (a) => {
      const act = s(a.action).toLowerCase().trim()
      const delay = Math.min(600, Math.max(0, a.delay_seconds === undefined ? 30 : Number(a.delay_seconds) || 0))
      const cmds: Record<string, string> = {
        shutdown: `shutdown /s /t ${delay}`,
        restart: `shutdown /r /t ${delay}`,
        logoff: 'shutdown /l',
        hibernate: 'shutdown /h',
        sleep: 'rundll32.exe powrprof.dll,SetSuspendState 0,1,0',
        lock: 'rundll32.exe user32.dll,LockWorkStation',
        cancel: 'shutdown /a'
      }
      const cmd = cmds[act]
      if (!cmd) return 'Error: unknown action. Use shutdown, restart, sleep, hibernate, lock, logoff or cancel.'
      if (act !== 'cancel' && act !== 'lock' && !fullAccessOn() && !(await confirmAlways('بدو ينفذ إجراء طاقة: ' + act, cmd))) return 'Error: the user did not confirm this power action.'
      const out = await runPs(cmd + "; 'OK: ' + $A.act + ' requested'", { act }, 20000)
      return out + (act === 'shutdown' || act === 'restart' ? ` (starts in ${delay}s; call pc_power with action "cancel" to abort)` : '')
    }
  )
  addOfficeTools({ def, ask, runPs, getSignal })
  const gate = async (cmd: string, cwd: string): Promise<string | null> => {
    const dg = await diskGuard(cmd)
    if (dg) return dg
    if (fullAccessOn()) {
      if (DESTRUCTIVE.test(cmd) && !onlyTouchesScratch(cmd, cwd || undefined) && !(await confirmAlways('أمر مدمّر (حذف/فرمتة/ريجستري/مستخدمين)', (cwd ? '[' + cwd + '] ' : '') + cmd)))
        return 'Error: this destructive command was not confirmed by the user.'
    } else if (BLOCKED.test(cmd)) return 'Error: blocked by safety policy (delete/shutdown/download/policy changes). Ask the user to turn on Full Access in Settings or do it himself.'
    if (!isReadOnly(cmd) && !(await ask('بدو يشغّل مهمة خلفية PowerShell', (cwd ? '[' + cwd + '] ' : '') + cmd))) return 'Error: the user denied this command.'
    return null
  }
  addExtraTools({ def, runPs, gate, handlers })
  const devOff = readState().disabledTools
  addDevTools(((nm: string, ...r: unknown[]) => { if (!devOff.includes(nm)) (def as (...a: unknown[]) => void)(nm, ...r) }) as unknown as typeof def, handlers, getSignal)
  addBrowserTools(((nm: string, ...r: unknown[]) => { if (!devOff.includes(nm)) (def as (...a: unknown[]) => void)(nm, ...r) }) as unknown as typeof def, ask, confirmAlways)
  addEyesTools(((nm: string, ...r: unknown[]) => { if (!devOff.includes(nm)) (def as (...a: unknown[]) => void)(nm, ...r) }) as unknown as typeof def, runPs)
  def(
    'pc_close_app',
    'Close an application by process name (e.g. "whatsapp", "notepad"). Always asks the user. Tries a graceful close first, then CHECKS the process list and reports the REAL state (CLOSED / STILL_RUNNING / NOT_RUNNING). Many apps (WhatsApp, Telegram) only hide to the tray when closed gracefully: if STILL_RUNNING, tell the user and ask if he wants force=true. Never claim it is closed unless the result says CLOSED.',
    { name: str, force: { type: 'boolean' } },
    ['name'],
    async (a) => {
      const n = s(a.name).trim().replace(/\.exe$/i, '')
      if (!/^[A-Za-z0-9._ -]{1,60}$/.test(n)) return 'Error: bad process name'
      if (classifyApp(n) === 'blocked') return 'blocked: ' + n + ' is a password manager / system tool; the agent never closes it. Ask the user to do it himself.'
      const force = a.force === true
      if (!(await confirmAlways(force ? 'بدو يسكّر تطبيق بالقوة (ممكن يضيع شغل غير محفوظ)' : 'بدو يسكّر تطبيق', n, true))) return 'Error: the user did not allow closing ' + n
      const out = await runPs(
        '$n=$A.n+\'*\'; $b=@(Get-Process -Name $n -ErrorAction SilentlyContinue); if(-not $b){ \'NOT_RUNNING\'; return }; if($A.force){ $b | Stop-Process -Force -ErrorAction SilentlyContinue } else { foreach($p in $b){ try{ [void]$p.CloseMainWindow() }catch{} } }; Start-Sleep -Seconds 3; $l=@(Get-Process -Name $n -ErrorAction SilentlyContinue); if($l){ \'STILL_RUNNING:\'+$l.Count } else { \'CLOSED\' }',
        { n, force },
        30000
      )
      const r = out.trim()
      if (r === 'CLOSED') return 'CLOSED: ' + n + ' is no longer running (verified).'
      if (r === 'NOT_RUNNING') return 'NOT_RUNNING: no process named ' + n + ' was running.'
      return r + ' — ' + n + ' is STILL RUNNING' + (force ? ' even after force.' : ' (it probably hid to the tray). Ask the user if he wants force=true.')
    }
  )
  def('pc_windows', 'List the open windows (title + process).', {}, [], async () =>
    runPs(
      'Get-Process | Where-Object {$_.MainWindowTitle} | Select-Object -First 40 ProcessName,Id,MainWindowTitle | Format-Table -AutoSize | Out-String -Width 200',
      {},
      20000
    )
  )
  def('pc_open', 'Open an application, file or http(s) URL (e.g. "notepad", "calc", "https://example.com"). Asks for approval.', { target: str }, ['target'], async (a) => {
    const t = s(a.target).trim()
    if (!t || (!fullAccessOn() && (/[;&|`]|\.(bat|cmd|ps1|vbs|js|msi|reg|scr)$/i.test(t) || /^(powershell|pwsh|cmd|wt|windowsterminal|regedit|mmc)(\.exe)?$/i.test(t))))
      return 'Error: this target is not allowed (terminals/scripts are blocked).'
    if (/\.(wav|mp3|mp4|m4a|avi|mkv|mov|webm|ogg|flac)$/i.test(t))
      return 'Error: media files are not opened automatically (it pops a player/app chooser on the user PC). Just tell the user the file path.'
    if (!(await ask('بدو يفتح', t))) return 'Error: the user denied this.'
    if (process.platform !== 'win32') {
      spawn('xdg-open', [t], { detached: true, stdio: 'ignore' }).unref()
      return 'OK: opened'
    }
    return runPs('Start-Process -FilePath $A.t; "OK: opened"', { t }, 20000)
  })
  def('pc_focus', 'Bring a window to the foreground by part of its title.', { title: str }, ['title'], async (a) => {
    if (!(await ask('بدو يعمل تركيز على نافذة', s(a.title)))) return 'Error: the user denied this.'
    return runPs(
      WIN32 +
        "function Fg($h){ if([W32]::IsIconic($h)){[void][W32]::ShowWindow($h,9)}else{[void][W32]::ShowWindow($h,5)}; [W32]::keybd_event(0x12,0,0,0); [W32]::keybd_event(0x12,0,2,0); $cur=[W32]::GetForegroundWindow(); $pp=0; $t=[W32]::GetWindowThreadProcessId($cur,[ref]$pp); $me=[W32]::GetCurrentThreadId(); [void][W32]::AttachThreadInput($me,$t,$true); [void][W32]::BringWindowToTop($h); [void][W32]::SetForegroundWindow($h); [void][W32]::AttachThreadInput($me,$t,$false); Start-Sleep -Milliseconds 300; return ([W32]::GetForegroundWindow().ToInt64() -eq $h.ToInt64()) }; "
        + "$q=$A.title; $ws=@(Get-Process | Where-Object {$_.MainWindowHandle -ne 0 -and ($_.MainWindowTitle -like ('*'+$q+'*') -or $_.ProcessName -like ('*'+$q+'*'))}); if(-not $ws){'Error: window not found (is it open? try pc_windows)'} else {$p=$ws | Sort-Object {if($_.MainWindowTitle -like ('*'+$q+'*')){0}else{1}} | Select-Object -First 1; $h=$p.MainWindowHandle; $ok=Fg $h; if(-not $ok){[void][W32]::SwitchToThisWindow($h,$true); Start-Sleep -Milliseconds 300; $ok=([W32]::GetForegroundWindow().ToInt64() -eq $h.ToInt64())}; if(-not $ok){[void][W32]::ShowWindow($h,6); Start-Sleep -Milliseconds 300; $ok=Fg $h}; $f=FgInfo; if($ok){'OK: focused and verified in front: '+$p.MainWindowTitle}else{'Error: could not bring '+$p.MainWindowTitle+' to the front; the foreground window is still: '+$f.title}}",
      { title: s(a.title) },
      20000
    )
  })
  def(
    'pc_ui_snapshot',
    'Describe the foreground window as a list of visible UI elements (type, name, x, y center). Use it to decide where to click. Optional "find" filters by name.',
    { find: str },
    [],
    async (a) => {
      const g = await guardForeground()
      if (g) return g
      const r = await runPs(WIN32 + UIA + '$o=GetEls $A.find; $o|ConvertTo-Json -Depth 4 -Compress', { find: s(a.find) }, 45000, getSignal?.())
      try {
        const o = JSON.parse(r)
        const items = (Array.isArray(o.items) ? o.items : o.items ? [o.items] : []) as { type: string; name: string; value?: string; x: number; y: number }[]
        return `Window: ${o.title} (${o.proc})\n` + items.map((i) => `${i.type} | ${i.name}${i.value ? ' | value: ' + i.value : ''} | (${i.x},${i.y})`).join('\n')
      } catch {
        return r
      }
    }
  )
  def(
    'pc_click',
    'Click at screen coordinates (x,y) OR on a UI element of the foreground window by (part of) its name. Set double=true for double click, right=true for right click.',
    { x: num, y: num, name: str, double: { type: 'boolean' }, right: { type: 'boolean' } },
    [],
    async (a) => {
      const g = await guardForeground()
      if (g) return g
      if (!(await ask('بدو يدوس بالماوس', a.name ? `على العنصر: ${s(a.name)}` : `على الإحداثيات (${s(a.x)}, ${s(a.y)})`)))
        return 'Error: the user denied this.'
      return runPs(
        WIN32 +
          UIA +
          `$x=$A.x; $y=$A.y
if($A.name){ $o=GetEls $A.name; $it=@($o.items)[0]; if(-not $it){ 'Error: element not found: '+$A.name; return }; $x=$it.x; $y=$it.y }
if($x -eq $null -or $y -eq $null){ 'Error: give x,y or name'; return }
[void][W32]::SetCursorPos([int]$x,[int]$y); Start-Sleep -Milliseconds 80
$d=0x0002;$u=0x0004; if($A.right){$d=0x0008;$u=0x0010}
$n=1; if($A.double){$n=2}
for($i=0;$i -lt $n;$i++){ [W32]::mouse_event($d,0,0,0,0); [W32]::mouse_event($u,0,0,0,0); Start-Sleep -Milliseconds 60 }
'OK: clicked at '+$x+','+$y`,
        { x: a.x ?? null, y: a.y ?? null, name: s(a.name), double: !!a.double, right: !!a.right },
        45000,
        getSignal?.()
      )
    }
  )
  def('pc_type', 'Type text into the focused field (supports Arabic/Unicode via paste).', { text: str }, ['text'], async (a) => {
    const g = await guardForeground()
    if (g) return g
    if (!(await ask('بدو يكتب نص', s(a.text).slice(0, 500)))) return 'Error: the user denied this.'
    return runPs(
      WIN32 +
        "$old=$null; try{$old=Get-Clipboard -Raw}catch{}; Set-Clipboard -Value $A.text; Start-Sleep -Milliseconds 100; Combo @(0x11) 0x56; Start-Sleep -Milliseconds 300; if($old -ne $null){Set-Clipboard -Value $old}; 'OK: typed'",
      { text: s(a.text) },
      20000
    )
  })
  def(
    'pc_keys',
    'Send a key combination using SendKeys syntax, e.g. "{ENTER}", "^s" (Ctrl+S), "%{TAB}" (Alt+Tab), "{DOWN}", "^a".',
    { keys: str },
    ['keys'],
    async (a) => {
      const k = s(a.keys)
      if (!fullAccessOn() && /%\{F4\}|\^\+\{ESC\}|\^%\{DEL\}|\+\{DEL\}/i.test(k)) return 'Error: this key combination is blocked.'
      const g = await guardForeground()
      if (g) return g
      if (!(await ask('بدو يبعت اختصار لوحة مفاتيح', k))) return 'Error: the user denied this.'
      return runPs(
        WIN32 +
          "Add-Type -AssemblyName System.Windows.Forms; if($A.k -match '^([\\^%+]+)([A-Za-z0-9])$'){ $mods=@(); if($Matches[1].Contains('^')){$mods+=0x11}; if($Matches[1].Contains('%')){$mods+=0x12}; if($Matches[1].Contains('+')){$mods+=0x10}; Combo $mods ([int][char]$Matches[2].ToUpper()) } else { [System.Windows.Forms.SendKeys]::SendWait($A.k) }; 'OK: sent'",
        { k },
        20000
      )
    }
  )
  def('pc_scroll', 'Scroll the mouse wheel at the current position. amount>0 scrolls up, <0 scrolls down (in notches).', { amount: num }, ['amount'], async (a) => {
    const g = await guardForeground()
    if (g) return g
    if (!(await ask('بدو يعمل سكرول', s(a.amount)))) return 'Error: the user denied this.'
    return runPs(WIN32 + "[W32]::mouse_event(0x0800,0,0,[int]([double]$A.n*120),0); 'OK: scrolled'", { n: Number(a.amount) || 0 }, 15000)
  })
  def(
    'pc_screenshot',
    'Save a screenshot of the screen to a PNG file and return its path and size (text-only models cannot see it; use pc_ui_snapshot to read the screen).',
    {},
    [],
    async () => {
      const dir = path.join(app.getPath('userData'), 'screens')
      await fsp.mkdir(dir, { recursive: true })
      const file = path.join(dir, `shot-${Date.now()}.png`)
      return runPs(
        WIN32 +
          "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.SystemInformation]::VirtualScreen; $bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.X,$b.Y,0,0,$bmp.Size); $bmp.Save($A.f,[System.Drawing.Imaging.ImageFormat]::Png); 'OK: '+$A.f+' ('+$b.Width+'x'+$b.Height+')'",
        { f: file },
        30000
      )
    }
  )
}
