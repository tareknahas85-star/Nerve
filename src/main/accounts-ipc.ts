import { dialog, ipcMain, shell } from 'electron'
import fs from 'fs/promises'
import fss from 'fs'
import os from 'os'
import path from 'path'
import { getAccounts, setConnected, setGoogleEmail, setWriteServer } from '../core/accounts'
import { findOnPath } from '../core/platform'
import { callMcpTool, clearMcpFailure, listMcpTools, resetMcp } from '../mcp/runtime'
import { loadMCPConfig, saveMCPConfig } from '../mcp/client'

const GOOGLE = 'google-workspace'
const AUTH_URL = /https:\/\/accounts\.google\.com\/[^\s)>\]"']+/

function resolveWorkspaceMcpServer(): { command: string; args: string[] } {
  const exe = process.platform === 'win32' ? 'workspace-mcp.exe' : 'workspace-mcp'
  const candidates = [
    path.join(os.homedir(), '.local', 'bin', exe),
    path.join(process.env.APPDATA ?? '', 'uv', 'tools', 'workspace-mcp', 'Scripts', exe),
    findOnPath('workspace-mcp') ?? ''
  ].filter(Boolean)
  for (const p of candidates) {
    if (fss.existsSync(p)) return { command: p, args: [] }
  }
  return { command: 'uvx', args: ['workspace-mcp'] }
}

export function hasGoogleTokenFile(email: string): boolean {
  if (!email) return false
  const dir = path.join(os.homedir(), '.google_workspace_mcp', 'credentials')
  for (const f of [path.join(dir, email + '.json'), path.join(dir, email.toLowerCase() + '.json')]) {
    try {
      if (!fss.existsSync(f)) continue
      const j = JSON.parse(fss.readFileSync(f, 'utf8')) as { token?: string; refresh_token?: string }
      if (j.token || j.refresh_token) return true
    } catch {
      /* ignore corrupt token file */
    }
  }
  return false
}

async function ensureFastGoogleServer(): Promise<void> {
  const cfg = await loadMCPConfig()
  const cur = cfg.servers.find((x) => x.name === GOOGLE)
  if (!cur || cur.command !== 'uvx') return
  const fast = resolveWorkspaceMcpServer()
  if (fast.command !== 'uvx') {
    cur.command = fast.command
    cur.args = fast.args
    cur.enabled = true
    await saveMCPConfig(cfg)
    resetMcp()
  }
}

async function googleTool(name: string): Promise<Awaited<ReturnType<typeof listMcpTools>>[number] | undefined> {
  clearMcpFailure(GOOGLE)
  const tools = await listMcpTools({ only: GOOGLE, waitMs: 120000 })
  return tools.find((t) => t.server === GOOGLE && t.name === name)
}

const CLIENT_ID_RE = /^[\w-]+\.apps\.googleusercontent\.com$/

function parseGoogleCredPayload(rawIdOrJson: string, rawSecret: string): { id: string; secret: string } | { error: string } {
  let id = rawIdOrJson.trim()
  let secret = rawSecret.trim()
  if (id.startsWith('{')) {
    try {
      const j = JSON.parse(id) as { installed?: Record<string, unknown>; web?: Record<string, unknown>; client_id?: unknown; client_secret?: unknown }
      const o = (j.installed ?? j.web ?? j) as Record<string, unknown>
      id = String(o.client_id ?? '').trim()
      secret = String(o.client_secret ?? '').trim()
    } catch {
      return { error: 'ملف JSON مو صالح' }
    }
  }
  if (!CLIENT_ID_RE.test(id)) return { error: 'Client ID لازم ينتهي بـ .apps.googleusercontent.com' }
  if (secret.length < 10) return { error: 'الـ Client secret ناقص' }
  return { id, secret }
}

async function saveGoogleOAuthCreds(id: string, secret: string): Promise<void> {
  const cfg = await loadMCPConfig()
  const env = { OAUTHLIB_INSECURE_TRANSPORT: '1' }
  const srv = resolveWorkspaceMcpServer()
  const cur = cfg.servers.find((x) => x.name === GOOGLE)
  if (cur) {
    cur.command = srv.command
    cur.args = srv.args
    cur.env = { ...(cur.env ?? {}), ...env, GOOGLE_OAUTH_CLIENT_ID: id, GOOGLE_OAUTH_CLIENT_SECRET: secret }
    cur.enabled = true
  } else {
    cfg.servers.push({ name: GOOGLE, command: srv.command, args: srv.args, env: { ...env, GOOGLE_OAUTH_CLIENT_ID: id, GOOGLE_OAUTH_CLIENT_SECRET: secret }, enabled: true })
  }
  await saveMCPConfig(cfg)
  clearMcpFailure(GOOGLE)
  resetMcp()
}

export async function probeGoogleOAuthClient(clientId: string, clientSecret: string): Promise<'valid' | 'deleted' | 'unknown'> {
  if (!CLIENT_ID_RE.test(clientId) || !clientSecret) return 'unknown'
  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code: 'nerve_probe_invalid_code',
        grant_type: 'authorization_code',
        redirect_uri: 'http://localhost'
      }),
      signal: AbortSignal.timeout(5000)
    })
    const j = (await res.json().catch(() => ({}))) as { error?: string }
    if (j.error === 'deleted_client' || j.error === 'invalid_client') return 'deleted'
    if (j.error === 'invalid_grant' || j.error === 'redirect_uri_mismatch') return 'valid'
    return 'unknown'
  } catch {
    return 'unknown'
  }
}

type SavedCredCandidate = { id: string; secret: string; hasRefresh: boolean }

function readSavedGoogleCredCandidates(preferredEmail?: string): SavedCredCandidate[] {
  const dir = path.join(os.homedir(), '.google_workspace_mcp', 'credentials')
  if (!fss.existsSync(dir)) return []
  let files: string[] = []
  try {
    files = fss.readdirSync(dir).filter((f) => f.endsWith('.json'))
  } catch {
    return []
  }
  const pref = preferredEmail ? `${preferredEmail.toLowerCase()}.json` : ''
  files.sort((a, b) => {
    const ap = pref && a.toLowerCase() === pref ? 0 : 1
    const bp = pref && b.toLowerCase() === pref ? 0 : 1
    return ap - bp
  })
  const out: SavedCredCandidate[] = []
  const seen = new Set<string>()
  for (const file of files) {
    try {
      const raw = JSON.parse(fss.readFileSync(path.join(dir, file), 'utf8')) as { client_id?: string; client_secret?: string; refresh_token?: string }
      const id = String(raw.client_id ?? '').trim()
      const secret = String(raw.client_secret ?? '').trim()
      if (!CLIENT_ID_RE.test(id) || secret.length < 10) continue
      const key = `${id}:${secret}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ id, secret, hasRefresh: !!raw.refresh_token })
    } catch {
      /* ignore corrupt cred file */
    }
  }
  out.sort((a, b) => Number(b.hasRefresh) - Number(a.hasRefresh))
  return out
}

let healInFlight: Promise<{ healed: boolean; staleDeleted: boolean }> | null = null

export function healGoogleWorkspaceClient(): Promise<{ healed: boolean; staleDeleted: boolean }> {
  if (healInFlight) return healInFlight
  healInFlight = (async () => {
    try {
      const email = getAccounts().googleEmail
      const cfg = await loadMCPConfig()
      const cur = cfg.servers.find((x) => x.name === GOOGLE)
      const curId = cur?.env?.GOOGLE_OAUTH_CLIENT_ID?.trim() ?? ''
      const curSecret = cur?.env?.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ?? ''
      const candidates = readSavedGoogleCredCandidates(email)

      if (curId && curSecret && candidates.some((c) => c.id === curId && c.secret === curSecret)) {
        return { healed: false, staleDeleted: false }
      }

      const curStatus = curId && curSecret ? await probeGoogleOAuthClient(curId, curSecret) : 'deleted'
      if (curStatus === 'deleted') {
        for (const cand of candidates) {
          const st = await probeGoogleOAuthClient(cand.id, cand.secret)
          if (st !== 'deleted') {
            await saveGoogleOAuthCreds(cand.id, cand.secret)
            if (hasGoogleTokenFile(email)) setConnected(GOOGLE, true)
            return { healed: true, staleDeleted: false }
          }
        }
        return { healed: false, staleDeleted: !!curId }
      }
      return { healed: false, staleDeleted: false }
    } catch {
      return { healed: false, staleDeleted: false }
    }
  })().finally(() => {
    healInFlight = null
  })
  return healInFlight
}

export function registerAccountsHandlers(): void {
  void healGoogleWorkspaceClient()

  // One-time Google app credentials: stored in the MCP config only, never returned to the UI.
  ipcMain.handle('accounts:googleCreds', async () => {
    const heal = await healGoogleWorkspaceClient()
    const s = (await loadMCPConfig()).servers.find((x) => x.name === GOOGLE)
    const id = s?.env?.GOOGLE_OAUTH_CLIENT_ID ?? ''
    return {
      hasCreds: CLIENT_ID_RE.test(id) && !!s?.env?.GOOGLE_OAUTH_CLIENT_SECRET,
      clientTail: id ? id.slice(0, 10) + '…' : '',
      hasToken: hasGoogleTokenFile(getAccounts().googleEmail),
      staleDeleted: heal.staleDeleted
    }
  })
  ipcMain.handle('accounts:googleSetup', async (_e, a: unknown, b: unknown) => {
    if (typeof a !== 'string') return { ok: false, error: 'المدخلات مو صالحة' }
    const parsed = parseGoogleCredPayload(a, typeof b === 'string' ? b : '')
    if ('error' in parsed) return { ok: false, error: parsed.error }
    await saveGoogleOAuthCreds(parsed.id, parsed.secret)
    return { ok: true }
  })
  ipcMain.handle('accounts:googleImportFile', async () => {
    const pick = await dialog.showOpenDialog({
      title: 'اختيار ملف بيانات اعتماد Google (client_secret.json)',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (pick.canceled || !pick.filePaths.length) return { ok: false, cancelled: true }
    try {
      const raw = await fs.readFile(pick.filePaths[0], 'utf8')
      const parsed = parseGoogleCredPayload(raw, '')
      if ('error' in parsed) return { ok: false, error: parsed.error }
      await saveGoogleOAuthCreds(parsed.id, parsed.secret)
      return { ok: true, clientTail: parsed.id.slice(0, 10) + '…' }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  })
  // Disconnect = remove the saved sign-in token of this account (the app's own token file), then restart the server.
  ipcMain.handle('accounts:googleDisconnect', async () => {
    const email = getAccounts().googleEmail
    setConnected(GOOGLE, false)
    resetMcp()
    if (email) {
      const dir = path.join(os.homedir(), '.google_workspace_mcp', 'credentials')
      for (const f of [path.join(dir, email + '.json'), path.join(dir, email.toLowerCase() + '.json')]) await fs.rm(f, { force: true }).catch(() => undefined)
    }
    return { ok: true }
  })
  ipcMain.handle('accounts:get', () => getAccounts())
  ipcMain.handle('accounts:setEmail', (_e, v: unknown) => (typeof v === 'string' ? setGoogleEmail(v) : { ok: false, error: 'قيمة مو صالحة' }))
  ipcMain.handle('accounts:setWrite', (_e, server: unknown, on: unknown) =>
    typeof server === 'string' && typeof on === 'boolean' ? setWriteServer(server, on) : getAccounts().writeServers
  )

  // action: 'connect' opens the Google sign-in page in the browser; 'test' checks live tools; 'quick' reads saved token file.
  ipcMain.handle('accounts:google', async (_e, action: unknown) => {
    const email = getAccounts().googleEmail
    if (!email) return { ok: false, message: 'اكتب إيميل Google أول واحفظه.' }
    await ensureFastGoogleServer()
    const heal = await healGoogleWorkspaceClient()
    if (heal.staleDeleted && action === 'connect') {
      return { ok: false, message: 'الـ Client ID المحفوظ محذوف في Google Cloud (Error 401: deleted_client). استورد ملف client_secret.json جديد من زر الإعدادات أول.' }
    }
    if (action === 'quick') {
      const hasTok = hasGoogleTokenFile(email)
      if (hasTok) setConnected(GOOGLE, true)
      return { ok: hasTok, message: hasTok ? 'متصل ✓' : 'مش متصل بعد.' }
    }
    try {
      const wanted = action === 'connect' ? 'start_google_auth' : 'list_calendars'
      const t = await googleTool(wanted)
      if (!t) return { ok: false, message: `ما لقيت الأداة ${wanted}. السيرفر لسا عم يشغّل. جرّب كمان مرة، أو تأكد إنو شغال بصفحة MCP.` }
      const props = (t.schema?.properties ?? {}) as Record<string, unknown>
      const args: Record<string, unknown> = {}
      if ('user_google_email' in props) args.user_google_email = email
      if ('service_name' in props) args.service_name = 'Gmail'
      const out = await callMcpTool(t, args, { noReauth: true })
      const url = out.match(AUTH_URL)?.[0]
      if (action === 'connect') {
        if (url) {
          void shell.openExternal(url)
          return { ok: true, message: 'انفتح المتصفح: سجّل الدخول ووافق على الصلاحيات، وبعدها اكبس "اختبار".' }
        }
        const ok = !out.startsWith('Error')
        if (ok) setConnected(GOOGLE, true)
        return { ok, message: out.slice(0, 300) || 'تم.' }
      }
      if (url || /authenticat|authoriz|credentials/i.test(out.slice(0, 300))) {
        setConnected(GOOGLE, false)
        return { ok: false, message: 'مش متصل بعد. اكبس "اتصل" وسجّل الدخول.' }
      }
      if (out.startsWith('Error')) return { ok: false, message: out.slice(0, 300) }
      setConnected(GOOGLE, true)
      return { ok: true, message: 'الاتصال شغال.' }
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : String(e) }
    }
  })
}
