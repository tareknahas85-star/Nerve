import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'

export const isWin = process.platform === 'win32'
export const isLinux = process.platform === 'linux'

// Looks for an executable on PATH (adds .exe on Windows).
export function findOnPath(name: string): string | null {
  const file = isWin && !name.endsWith('.exe') ? name + '.exe' : name
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!dir) continue
    const p = path.join(dir, file)
    if (fs.existsSync(p)) return p
  }
  return null
}

/** Launches an interactive command inside the desktop's terminal emulator on Linux/Ubuntu. */
export function spawnLinuxTerminal(shellCmd: string): boolean {
  if (!isLinux) return false
  const wrapped = `${shellCmd}; echo ""; read -rp "Done. Press Enter to close..." _`
  const terms: { bin: string; args: string[] }[] = [
    { bin: 'gnome-terminal', args: ['--', 'bash', '-lc', wrapped] },
    { bin: 'x-terminal-emulator', args: ['-e', 'bash', '-lc', wrapped] },
    { bin: 'konsole', args: ['-e', 'bash', '-lc', wrapped] },
    { bin: 'xfce4-terminal', args: ['-x', 'bash', '-lc', wrapped] },
    { bin: 'xterm', args: ['-e', 'bash', '-lc', wrapped] }
  ]
  for (const t of terms) {
    const p = findOnPath(t.bin)
    if (!p) continue
    try {
      spawn(p, t.args, { detached: true, stdio: 'ignore' }).unref()
      return true
    } catch {
      /* try next terminal emulator */
    }
  }
  return false
}
