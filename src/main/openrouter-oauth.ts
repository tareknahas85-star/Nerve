import { createHash, randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { shell } from 'electron'
import { setApiKey } from '../store/secure-store'
import { fetchOpenRouterModels } from '../core/catalog'

function base64url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function htmlPage(title: string, body: string, ok: boolean): string {
  const color = ok ? '#00c8ff' : '#f87171'
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8"><title>${title}</title>
<style>
  body { margin:0; font-family: system-ui, 'Segoe UI', Tahoma, sans-serif; background:#02081c; color:#ebf6ff; display:flex; align-items:center; justify-content:center; height:100vh; }
  .card { max-width:440px; padding:32px; border-radius:20px; background:#070f26; border:1px solid #182c56; text-align:center; box-shadow:0 20px 50px rgba(0,0,0,.5); }
  h1 { margin:0 0 12px; font-size:20px; color:${color}; }
  p { margin:0; font-size:14px; line-height:1.7; color:#86a2c4; }
</style></head>
<body><div class="card"><h1>${title}</h1><p>${body}</p></div></body></html>`
}

async function listenLoopback(): Promise<{ server: ReturnType<typeof createServer>; port: number; handlerRef: { fn: (req: IncomingMessage, res: ServerResponse) => void } }> {
  const handlerRef = { fn: (_req: IncomingMessage, res: ServerResponse) => { res.statusCode = 404; res.end() } }
  const tryPort = (port: number): Promise<number> =>
    new Promise((resolve, reject) => {
      const s = createServer((req, res) => handlerRef.fn(req, res))
      s.once('error', (err) => reject(err))
      s.listen(port, '127.0.0.1', () => {
        const addr = s.address()
        if (addr && typeof addr === 'object') {
          resolvePort = { s, port: addr.port }
          resolve(addr.port)
        } else reject(new Error('No address'))
      })
    })
  let resolvePort!: { s: ReturnType<typeof createServer>; port: number }
  try {
    await tryPort(3000)
  } catch {
    await tryPort(0)
  }
  return { server: resolvePort.s, port: resolvePort.port, handlerRef }
}

/** Runs OpenRouter PKCE OAuth flow via local loopback callback and stores the resulting API key. */
export async function startOpenRouterOAuth(): Promise<{ ok: boolean; error?: string }> {
  const verifier = base64url(randomBytes(32))
  const challenge = base64url(createHash('sha256').update(verifier).digest())
  const { server, port, handlerRef } = await listenLoopback()
  const callbackUrl = `http://localhost:${port}/callback`
  const authUrl =
    `https://openrouter.ai/auth?callback_url=${encodeURIComponent(callbackUrl)}` +
    `&code_challenge=${encodeURIComponent(challenge)}&code_challenge_method=S256` +
    `&key_label=${encodeURIComponent('Nerve Desktop')}`

  return new Promise((resolve) => {
    let settled = false
    const finish = (res: { ok: boolean; error?: string }): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        server.close()
      } catch {
        /* ignore */
      }
      resolve(res)
    }

    const timer = setTimeout(() => {
      finish({ ok: false, error: 'انتهى وقت تسجيل الدخول (3 دقائق). جرّب مرة تانية.' })
    }, 180_000)

    handlerRef.fn = (req, res) => {
      const url = new URL(req.url || '/', callbackUrl)
      if (url.pathname !== '/callback') {
        res.writeHead(404)
        res.end()
        return
      }
      const code = url.searchParams.get('code')
      const errParam = url.searchParams.get('error')
      if (errParam || !code) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(htmlPage('تعذّر الربط', 'ما وصل رمز التفويض من OpenRouter. فيك ترجع لبرنامج Nerve وتجرّب مرة تانية.', false))
        finish({ ok: false, error: errParam || 'لم يتم استلام رمز التفويض' })
        return
      }
      void (async () => {
        try {
          const ex = await fetch('https://openrouter.ai/api/v1/auth/keys', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
            signal: AbortSignal.timeout(20_000)
          })
          const body = (await ex.json().catch(() => ({}))) as { key?: string; error?: string }
          if (!ex.ok || !body.key) {
            throw new Error(body.error || `HTTP ${ex.status}`)
          }
          setApiKey('OPENROUTER_API_KEY', body.key)
          process.env.OPENROUTER_API_KEY = body.key
          void fetchOpenRouterModels().catch(() => undefined)
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end(htmlPage('✅ تم الربط بنجاح!', 'حسابك صار مربوط مع Nerve تلقائياً. فيك تسكّر هالتبويب وترجع للتطبيق.', true))
          finish({ ok: true })
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e)
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end(htmlPage('فشل تبادل المفتاح', msg, false))
          finish({ ok: false, error: msg })
        }
      })()
    }

    void shell.openExternal(authUrl).catch((e) => {
      finish({ ok: false, error: e instanceof Error ? e.message : String(e) })
    })
  })
}
