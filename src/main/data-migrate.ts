import { app } from 'electron'
import { basename, join } from 'path'
import fs from 'fs'

// Madaar AI keeps its own isolated userData folder (%APPDATA%\Madaar AI) so Alto AI stays completely separate.
// On manual user request (TransferPanel), settings/keys/models/skills can be imported from %APPDATA%\Alto AI
// (or fallback %APPDATA%\TRL_AI_Agent). When remote.json uses port 47821, Madaar AI rewrites it to 47822 so both apps never collide.
const APP_NAME = 'Madaar AI'
const SOURCES = ['Alto AI', 'TRL_AI_Agent']
const SKIP = new Set([
  'updates.json',
  'Cache',
  'Code Cache',
  'GPUCache',
  'DawnCache',
  'GrShaderCache',
  'ShaderCache',
  'Crashpad',
  'blob_storage',
  'lockfile',
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'Local Storage',
  'Session Storage',
  'IndexedDB',
  'Network',
  'Partitions'
])

function copyTree(src: string, dst: string, overwrite: boolean): number {
  let count = 0
  fs.mkdirSync(dst, { recursive: true })
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (SKIP.has(ent.name)) continue
    const s = join(src, ent.name)
    const d = join(dst, ent.name)
    try {
      if (ent.isDirectory()) {
        count += copyTree(s, d, overwrite)
      } else if (ent.isFile()) {
        if (!overwrite && fs.existsSync(d)) continue
        fs.copyFileSync(s, d)
        count++
      }
    } catch {
      /* a locked/unreadable file shouldn't stop the migration */
    }
  }
  return count
}

function isolateRemotePort(dir: string): void {
  try {
    const rf = join(dir, 'remote.json')
    if (!fs.existsSync(rf)) return
    const raw = JSON.parse(fs.readFileSync(rf, 'utf-8')) as Record<string, unknown>
    if (raw && raw.port === 47821) {
      raw.port = 47822
      fs.writeFileSync(rf, JSON.stringify(raw, null, 2), 'utf-8')
    }
  } catch {
    /* ignore */
  }
}

export function findAltoUserData(): string | null {
  const base = app.getPath('appData')
  for (const name of SOURCES) {
    const p = join(base, name)
    if (fs.existsSync(p)) return p
  }
  return null
}

export function importFromAlto(overwrite = false): { ok: boolean; copied: number; note: string } {
  const src = findAltoUserData()
  if (!src) return { ok: false, copied: 0, note: 'ما لقيت مجلد بيانات Alto AI على هالجهاز' }
  const dst = app.getPath('userData')
  try {
    const copied = copyTree(src, dst, overwrite)
    isolateRemotePort(dst)
    return { ok: true, copied, note: `تم استيراد ${copied} ملف من ${basename(src)}` }
  } catch (e) {
    return { ok: false, copied: 0, note: e instanceof Error ? e.message : String(e) }
  }
}

export function setupUserData(): void {
  app.setName(APP_NAME)
  const base = app.getPath('appData')
  const newDir = join(base, APP_NAME)
  app.setPath('userData', newDir)
  try {
    fs.mkdirSync(newDir, { recursive: true })
  } catch (e) {
    console.error('userData setup failed:', basename(String(e)))
  }
}
