import { spawn } from 'child_process'
import { app } from 'electron'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { stripSecretEnv } from '../core/cmd-safety'
import { emitProgress } from '../core/progress'

export function killTree(p: { pid?: number; kill: (signal?: NodeJS.Signals | number) => boolean }): void {
  try {
    if (p.pid && process.platform === 'win32') {
      const k = spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true })
      k.on('error', () => {
        try {
          p.kill('SIGKILL')
        } catch {
          /* ignore */
        }
      })
    } else if (p.pid && process.platform !== 'win32') {
      try {
        process.kill(-p.pid, 'SIGKILL')
      } catch {
        p.kill('SIGKILL')
      }
    } else p.kill('SIGKILL')
  } catch {
    try {
      p.kill('SIGKILL')
    } catch {
      /* ignore */
    }
  }
}

const taskLogFile = (): string => path.join(app.getPath('userData'), 'task-logs', new Date().toISOString().slice(0, 10) + '.log')

export function taskLog(line: string): void {
  try {
    fs.mkdirSync(path.dirname(taskLogFile()), { recursive: true })
    fs.appendFileSync(taskLogFile(), new Date().toISOString() + ' ' + line + '\n', 'utf8')
  } catch {
    /* logging must never break a run */
  }
}

// ---------- powershell / bash runner ----------
export function runPs(script: string, args: unknown = {}, timeoutMs = 60000, signal?: AbortSignal, label = 'PowerShell'): Promise<string> {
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
      env: stripSecretEnv(process.env),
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
    const onAbort = (): void => {
      try {
        killTree(p)
      } catch {
        /* ignore */
      }
      finish('[cancelled]')
    }
    const finish = (s: string): void => {
      if (done) return
      done = true
      clearTimeout(t)
      clearInterval(tick)
      signal?.removeEventListener('abort', onAbort)
      taskLog('END ' + Math.round((Date.now() - startedAt) / 1000) + 's ' + label)
      resolve(s)
    }
    const t = setTimeout(() => {
      try {
        killTree(p)
      } catch {
        /* ignore */
      }
      finish(
        (
          out +
          '\n[timeout after ' +
          timeoutMs / 1000 +
          's - the command and everything it started were killed. Likely a hidden prompt (sudo/password/Y-N), an interactive program or a hung network call: fix the cause and retry, do not just wait]'
        ).trim()
      )
    }, timeoutMs)
    signal?.addEventListener('abort', onAbort, { once: true })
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
    p.on('close', (code) => {
      const e = err.startsWith('#< CLIXML') ? '' : err.trim()
      const base = (out.trim() + (e ? '\n[stderr] ' + e.slice(0, 1500) : '')).trim() || '(no output)'
      finish(code !== null && code !== 0 ? `${base}\n[exit code: ${code}]` : base)
    })
    p.on('error', (e) => finish('Error: ' + e.message))
  })
}

export function runBash(cmd: string, cwd = '', timeoutMs = 60000, signal?: AbortSignal, label = 'bash'): Promise<string> {
  const shellBin = fs.existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh'
  if (cwd) {
    try {
      if (!fs.statSync(cwd).isDirectory()) return Promise.resolve(`Error: Working directory is not a directory: ${cwd}`)
    } catch {
      return Promise.resolve(`Error: Working directory does not exist: ${cwd}`)
    }
  }
  const workDir = cwd || os.homedir()
  return new Promise((resolve) => {
    const p = spawn(shellBin, ['-lc', cmd], {
      cwd: workDir,
      env: stripSecretEnv(process.env),
      detached: process.platform !== 'win32'
    })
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
    const onAbort = (): void => {
      try {
        killTree(p)
      } catch {
        /* ignore */
      }
      finish('[cancelled]')
    }
    const finish = (s: string): void => {
      if (done) return
      done = true
      clearTimeout(t)
      clearInterval(tick)
      signal?.removeEventListener('abort', onAbort)
      taskLog('END ' + Math.round((Date.now() - startedAt) / 1000) + 's ' + label)
      resolve(s)
    }
    const t = setTimeout(() => {
      try {
        killTree(p)
      } catch {
        /* ignore */
      }
      finish((out + '\n[timeout after ' + timeoutMs / 1000 + 's]').trim())
    }, timeoutMs)
    signal?.addEventListener('abort', onAbort, { once: true })
    p.stdout.on('data', (d) => {
      out += d.toString('utf-8')
      lastOutAt = Date.now()
    })
    p.stderr.on('data', (d) => {
      err += d.toString('utf-8')
      lastOutAt = Date.now()
    })
    p.on('error', (e) => finish('Error: ' + e.message))
    p.on('close', (code) => {
      const e = err.trim()
      const base = (out.trim() + (e ? '\n[stderr] ' + e.slice(0, 1500) : '')).trim() || '(no output)'
      finish(code !== null && code !== 0 ? `${base}\n[exit code: ${code}]` : base)
    })
  })
}

export const WIN32 = `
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

export async function foreground(): Promise<{ title: string; proc: string }> {
  const r = await runPs(WIN32 + '$f=FgInfo; @{title=$f.title;proc=$f.proc}|ConvertTo-Json -Compress', {}, 15000)
  try {
    return JSON.parse(r)
  } catch {
    return { title: '', proc: '' }
  }
}

export const UIA = `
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
