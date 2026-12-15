import { app } from 'electron'
import fs from 'fs'
import path from 'path'

// Dev: read/write the project files directly. Packaged: bundled defaults live in
// process.resourcesPath (read-only) and are copied once to userData (writable).
function bundled(...p: string[]): string {
  return process.resourcesPath ? path.join(process.resourcesPath, ...p) : ''
}

function copyDirIfMissing(from: string, to: string): void {
  if (!from || !fs.existsSync(from)) return
  fs.mkdirSync(to, { recursive: true })
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name)
    const dst = path.join(to, entry.name)
    if (entry.isDirectory()) copyDirIfMissing(src, dst)
    else if (!fs.existsSync(dst)) fs.copyFileSync(src, dst)
  }
}

export function getSkillsDir(): string {
  if (process.env.TRL_TEST_DATA) {
    const dir = path.join(process.env.TRL_TEST_DATA, 'skills')
    fs.mkdirSync(dir, { recursive: true })
    return dir
  }
  if (!app.isPackaged) return path.join(typeof app.getAppPath === 'function' ? app.getAppPath() : process.cwd(), 'src/skills/delegate-skills')
  const dir = path.join(app.getPath('userData'), 'skills')
  copyDirIfMissing(bundled('skills'), dir)
  return dir
}

export function getMCPConfigPath(): string {
  if (process.env.TRL_TEST_DATA) {
    const file = path.join(process.env.TRL_TEST_DATA, 'mcp-config.json')
    if (!fs.existsSync(file)) {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, JSON.stringify({ servers: [] }, null, 2))
    }
    return file
  }
  if (!app.isPackaged) return path.join(typeof app.getAppPath === 'function' ? app.getAppPath() : process.cwd(), 'src/mcp/config.json')
  const file = path.join(app.getPath('userData'), 'mcp-config.json')
  if (!fs.existsSync(file)) {
    const src = bundled('mcp', 'config.json')
    if (fs.existsSync(src)) fs.copyFileSync(src, file)
    else fs.writeFileSync(file, JSON.stringify({ servers: [] }, null, 2))
  }
  return file
}

export function getStatePath(): string {
  return path.join(app.getPath('userData'), 'state.json')
}
