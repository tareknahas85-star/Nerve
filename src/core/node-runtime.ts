import { execFile } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { promisify } from 'util'
import { dataFile } from './json-store'
import { findOnPath } from './platform'

const execFileAsync = promisify(execFile)

export const PORTABLE_NODE_VERSION = '26.15.0'

export type NodeRuntimeInfo = {
  nodeExe: string
  npmCliJs: string | null
  binDir: string
  version: string
  portable: boolean
}

type Semver = [number, number, number]

function parseSemver(raw: string): Semver | null {
  const m = raw.trim().replace(/^v/i, '').match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/)
  if (!m) return null
  return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)]
}

function cmpSemver(a: Semver, b: Semver): number {
  if (a[0] !== b[0]) return a[0] - b[0]
  if (a[1] !== b[1]) return a[1] - b[1]
  return a[2] - b[2]
}

function matchComparator(token: string, v: Semver): boolean | null {
  const t = token.trim()
  if (!t || t === '*' || /^x$/i.test(t)) return true

  const xMatch = t.match(/^(\d+)(?:\.(?:x|\*|(\d+)(?:\.(?:x|\*))?))$/i)
  if (xMatch) {
    const maj = Number(xMatch[1])
    if (v[0] !== maj) return false
    if (xMatch[2] !== undefined && v[1] !== Number(xMatch[2])) return false
    return true
  }

  const m = t.match(/^(>=|<=|>|<|\^|~|=)?v?(\d+(?:\.\d+)?(?:\.\d+)?)$/i)
  if (!m) return null
  const op = m[1] || '='
  const rawVer = m[2]
  const target = parseSemver(rawVer)
  if (!target) return null
  const parts = rawVer.split('.').length

  if (op === '>=') return cmpSemver(v, target) >= 0
  if (op === '>') return cmpSemver(v, target) > 0
  if (op === '<=') return cmpSemver(v, target) <= 0
  if (op === '<') return cmpSemver(v, target) < 0
  if (op === '=') {
    if (parts === 1) return v[0] === target[0]
    if (parts === 2) return v[0] === target[0] && v[1] === target[1]
    return cmpSemver(v, target) === 0
  }
  if (op === '^') {
    if (cmpSemver(v, target) < 0) return false
    if (target[0] > 0) return v[0] === target[0]
    if (target[1] > 0) return v[0] === 0 && v[1] === target[1]
    return v[0] === 0 && v[1] === 0 && v[2] === target[2]
  }
  if (op === '~') {
    if (cmpSemver(v, target) < 0) return false
    if (parts === 1) return v[0] === target[0]
    return v[0] === target[0] && v[1] === target[1]
  }
  return null
}

/** Checks whether a concrete Node version satisfies an npm `engines.node` range. */
export function satisfiesNodeEngine(range: string | undefined, version: string): boolean {
  const cleanRange = String(range ?? '').trim()
  if (!cleanRange) return true
  const v = parseSemver(version)
  if (!v) return false

  const clauses = cleanRange
    .split('||')
    .map((c) => c.trim())
    .filter(Boolean)
  if (!clauses.length) return true

  for (const clause of clauses) {
    const tokens = clause.replace(/,/g, ' ').split(/\s+/).filter(Boolean)
    if (!tokens.length) continue
    let ok = true
    let unknown = false
    for (const tok of tokens) {
      const res = matchComparator(tok, v)
      if (res === null) {
        unknown = true
        break
      }
      if (!res) {
        ok = false
        break
      }
    }
    if (unknown) return true
    if (ok) return true
  }
  return false
}

function npmCliBesideNode(nodeExe: string): string | null {
  const dir = path.dirname(nodeExe)
  const candidates = [
    path.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.resolve(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')
  ]
  for (const c of candidates) if (fs.existsSync(c)) return c
  return null
}

function portableRuntimeDir(): string {
  return path.join(path.dirname(dataFile('github-repos.json')), 'runtimes', `node-v${PORTABLE_NODE_VERSION}`)
}

function portablePaths(baseDir: string): { nodeExe: string; binDir: string } {
  if (process.platform === 'win32') {
    return { nodeExe: path.join(baseDir, 'node.exe'), binDir: baseDir }
  }
  const binDir = path.join(baseDir, 'bin')
  return { nodeExe: path.join(binDir, 'node'), binDir }
}

let inflightPortable: Promise<NodeRuntimeInfo> | null = null

async function downloadPortableNode(): Promise<NodeRuntimeInfo> {
  const targetDir = portableRuntimeDir()
  const { nodeExe, binDir } = portablePaths(targetDir)
  if (fs.existsSync(nodeExe)) {
    return {
      nodeExe,
      npmCliJs: npmCliBesideNode(nodeExe),
      binDir,
      version: PORTABLE_NODE_VERSION,
      portable: true
    }
  }

  const runtimesRoot = path.dirname(targetDir)
  fs.mkdirSync(runtimesRoot, { recursive: true })

  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const platformTag = process.platform === 'win32' ? `win-${arch}` : process.platform === 'darwin' ? `darwin-${arch}` : `linux-${arch}`
  const ext = process.platform === 'win32' ? 'zip' : 'tar.gz'
  const folderName = `node-v${PORTABLE_NODE_VERSION}-${platformTag}`
  const archiveName = `${folderName}.${ext}`
  const url = `https://nodejs.org/dist/v${PORTABLE_NODE_VERSION}/${archiveName}`

  const res = await fetch(url, { signal: AbortSignal.timeout(300_000) })
  if (!res.ok) throw new Error(`تعذّر تنزيل Node.js ${PORTABLE_NODE_VERSION} (HTTP ${res.status})`)
  const buf = Buffer.from(await res.arrayBuffer())

  const tmpArchive = path.join(os.tmpdir(), `nerve-${archiveName}-${Date.now()}`)
  const extractedFolder = path.join(runtimesRoot, folderName)
  try {
    fs.writeFileSync(tmpArchive, buf)
    if (fs.existsSync(extractedFolder)) fs.rmSync(extractedFolder, { recursive: true, force: true })
    if (fs.existsSync(targetDir)) fs.rmSync(targetDir, { recursive: true, force: true })

    await execFileAsync('tar', ['-xf', tmpArchive, '-C', runtimesRoot], {
      windowsHide: true,
      timeout: 180_000
    })

    if (!fs.existsSync(extractedFolder)) {
      throw new Error(`تعذّر استخراج ${archiveName}`)
    }
    fs.renameSync(extractedFolder, targetDir)
    if (!fs.existsSync(nodeExe)) {
      throw new Error('لم يتم العثور على node بعد فك الضغط')
    }
    return {
      nodeExe,
      npmCliJs: npmCliBesideNode(nodeExe),
      binDir,
      version: PORTABLE_NODE_VERSION,
      portable: true
    }
  } finally {
    try {
      if (fs.existsSync(tmpArchive)) fs.unlinkSync(tmpArchive)
    } catch {
      /* cleanup best effort */
    }
  }
}

/** Ensures a Node.js runtime matching `enginesNode`, provisioning isolated portable LTS automatically if needed. */
export async function ensureCompatibleNodeRuntime(enginesNode?: string): Promise<NodeRuntimeInfo> {
  const sysNode = findOnPath('node')
  if (sysNode && fs.existsSync(sysNode)) {
    try {
      const r = await execFileAsync(sysNode, ['-v'], { windowsHide: true, timeout: 8000 })
      const ver = r.stdout.trim().replace(/^v/i, '')
      if (ver && satisfiesNodeEngine(enginesNode, ver)) {
        return {
          nodeExe: sysNode,
          npmCliJs: npmCliBesideNode(sysNode),
          binDir: path.dirname(sysNode),
          version: ver,
          portable: false
        }
      }
    } catch {
      /* fall through to portable runtime */
    }
  }

  if (!inflightPortable) {
    inflightPortable = downloadPortableNode().finally(() => {
      inflightPortable = null
    })
  }
  return inflightPortable
}
