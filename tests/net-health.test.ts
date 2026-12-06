import test from 'node:test'
import assert from 'node:assert/strict'
import {
  diagnoseNet,
  probeOne,
  checkProviders,
  netNote,
  looksLikeNetworkFailure,
  SLOW_MS,
  type NetResult
} from '../src/core/net-health'

const r = (id: string, ok: boolean, ms = 100, anchor = false): NetResult => ({
  id,
  name: id,
  ok,
  ms,
  anchor
})

test('net-health: everything up -> ok', () => {
  const d = diagnoseNet([r('anchor', true, 50, true), r('a', true), r('b', true)])
  assert.equal(d.verdict, 'ok')
  assert.deepEqual(d.down, [])
})

test('net-health: anchor and every provider down -> internet-down', () => {
  const d = diagnoseNet([r('anchor', false, 5000, true), r('a', false), r('b', false)])
  assert.equal(d.verdict, 'internet-down')
  assert.match(d.message, /النت مقطوع/)
})

test('net-health: anchor up but a provider down -> provider-down, names it', () => {
  const d = diagnoseNet([r('anchor', true, 50, true), r('OpenRouter', false), r('Gemini', true)])
  assert.equal(d.verdict, 'provider-down')
  assert.deepEqual(d.down, ['OpenRouter'])
})

test('net-health: all providers down but anchor up is a provider outage, not the internet', () => {
  const d = diagnoseNet([r('anchor', true, 50, true), r('a', false), r('b', false)])
  assert.equal(d.verdict, 'provider-down')
})

test('net-health: a slow provider -> slow', () => {
  const d = diagnoseNet([r('anchor', true, 50, true), r('a', true, SLOW_MS + 1), r('b', true)])
  assert.equal(d.verdict, 'slow')
})

test('net-health: any HTTP status counts as reachable, a thrown error does not', async () => {
  const ok = await probeOne({ id: 'x', name: 'X', url: 'https://x.test' }, async () => ({
    status: 401
  }))
  assert.equal(ok.ok, true)
  assert.equal(ok.status, 401)
  const bad = await probeOne({ id: 'x', name: 'X', url: 'https://x.test' }, async () => {
    throw new Error('getaddrinfo ENOTFOUND x.test')
  })
  assert.equal(bad.ok, false)
  assert.match(bad.error ?? '', /ENOTFOUND/)
})

test('net-health: a hanging probe times out instead of blocking', async () => {
  const hang = (_u: string, init: { signal: AbortSignal }): Promise<{ status: number }> =>
    new Promise((_res, rej) =>
      init.signal.addEventListener('abort', () =>
        rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))
      )
    )
  const res = await probeOne({ id: 'h', name: 'H', url: 'https://h.test' }, hang, 50)
  assert.equal(res.ok, false)
  assert.equal(res.error, 'timeout')
})

test('net-health: checkProviders sends no auth header and caches for 30s', async () => {
  let calls = 0
  const seen: unknown[] = []
  const f = async (
    _u: string,
    init: { method: string; signal: AbortSignal }
  ): Promise<{ status: number }> => {
    calls++
    seen.push(Object.keys(init))
    return { status: 200 }
  }
  const a = await checkProviders({ force: true, fetchImpl: f })
  const first = calls
  const b = await checkProviders({ fetchImpl: f })
  assert.equal(calls, first, 'second call served from cache')
  assert.equal(a, b)
  assert.ok(
    seen.every((k) => JSON.stringify(k) === JSON.stringify(['method', 'signal'])),
    'only method+signal, no headers/keys'
  )
})

test('net-health: netNote stays silent for non-network failures and for a healthy network', async () => {
  assert.equal(await netNote([{ reason: '429 rate limit' }]), '')
  assert.equal(await netNote([]), '')
  assert.equal(looksLikeNetworkFailure('fetch failed'), true)
  assert.equal(looksLikeNetworkFailure('Invalid API Key'), false)
})

const rt = (id: string, ms: number, anchor = false): NetResult => ({
  id,
  name: id,
  ok: false,
  ms,
  error: 'timeout',
  anchor
})

test('net-health: timeouts on a slow link are slow, not provider-down', () => {
  const d = diagnoseNet([
    rt('anchor', 10000, true),
    r('or', true, 4800),
    rt('gemini', 10000),
    rt('anthropic', 10000)
  ])
  assert.equal(d.verdict, 'slow')
  assert.deepEqual(d.down, [])
  assert.match(d.message, /gemini/)
})

test('net-health: a timeout on a fast link is still provider-down', () => {
  const d = diagnoseNet([r('anchor', true, 40, true), r('or', true, 120), rt('gemini', 10000)])
  assert.equal(d.verdict, 'provider-down')
  assert.deepEqual(d.down, ['gemini'])
})

test('net-health: a failing anchor alone never makes the verdict bad', () => {
  const d = diagnoseNet([rt('anchor', 10000, true), r('or', true, 200), r('hf', true, 300)])
  assert.equal(d.verdict, 'ok')
})
