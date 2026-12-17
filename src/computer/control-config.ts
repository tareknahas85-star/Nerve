import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import { writeFileAtomic } from '../core/json-atomic'

const cfgFile = (): string => path.join(app.getPath('userData'), 'computer.json')
let sessionAllowAll = false

export const getSessionAllowAll = (): boolean => sessionAllowAll
export const setSessionAllowAll = (v: boolean): void => {
  sessionAllowAll = v
}

export type Cfg = { enabled?: boolean; autoApprove?: boolean; fullAccess?: boolean; alwaysAllow?: string[] }

export function readCfg(): Cfg {
  try {
    return JSON.parse(fs.readFileSync(cfgFile(), 'utf-8'))
  } catch {
    return {}
  }
}

export function writeCfg(p: Cfg): void {
  writeFileAtomic(cfgFile(), JSON.stringify({ ...readCfg(), ...p }))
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
  return {
    enabled: computerEnabled(),
    sessionAllowed: sessionAllowAll,
    autoApprove: autoApproveOn(),
    fullAccess: fullAccessOn(),
    alwaysAllow: alwaysAllowList()
  }
}

// 5.21.38: «تأكيد ودايماً»: أنواع الأوامر الحساسة اللي المستخدم وافق عليها دايماً (بالإعدادات بتنمسح). عمليات الأقراص والطاقة والحذف والتدمير ومستودعات GitHub ما إلها «دايماً» أبداً.
export const NEVER_ALWAYS = /قرص|الأقراص|طاقة|disk|مدمّر|تدمير|حذف|فرمتة|destructive|مستودع GitHub/i
export const alwaysKey = (t: string): string => t.replace(/\s*[:(].*$/s, '').trim().slice(0, 80)

export const alwaysAllowList = (): string[] => (Array.isArray(readCfg().alwaysAllow) ? (readCfg().alwaysAllow as string[]) : [])

export function clearAlwaysAllow(): void {
  writeCfg({ alwaysAllow: [] })
}

export function resetComputerSession(): void {
  sessionAllowAll = false
}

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
