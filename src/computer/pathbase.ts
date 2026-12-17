import * as path from 'path'
import * as os from 'os'
import { currentBaseDir, setRunBaseDir } from '../core/progress'

let fallbackBase = ''

export function setComputerBase(dir?: string): void {
  if (!setRunBaseDir(dir)) fallbackBase = dir || ''
}

/** Relative paths resolve against the active run's project folder (else fallback or user's home) - never the app's own cwd. */
export function rp(p: string): string {
  if (!p) return p
  return path.isAbsolute(p) ? p : path.resolve(currentBaseDir() || fallbackBase || os.homedir(), p)
}
