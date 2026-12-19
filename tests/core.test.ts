import { isGoAhead, isDelegated, routingInput, carriedRequest, delegationHint, modelInput, DELEGATED_HINT, GO_AHEAD_HINT } from '../src/core/delegation'
import { LYRIA_MODEL, lyriaAudio, lyriaRequest } from '../src/core/lyria'
import { TRANSLATE_LANGS, TRANSLATE_MODEL, isTranslateLang, translateSetup } from '../src/core/live-translate'
import './net-health.test'
import './lightness.test'
import './review-evidence.test'
import './free-wait.test'
import './system-fold.test'
import './hand-pick.test'
import './context-slim.test'
import './nvidia.test'
import './stuck-guard.test'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { crossedLevel, usagePct, recordClaudeRun, getClaudeUsage, setClaudeCap } from '../src/core/claude-usage'
import { getRoles, setRoles } from '../src/core/roles'
import { writeJson } from '../src/core/json-store'
import { listCustomModels } from '../src/core/custom-models'
import { costClassOf, orderByCost, makeCostGate } from '../src/core/cost-policy'
import { workDir, quarantineEmptyFragments } from '../src/core/run-report'
import { recordEngineRun, getEngineSeries } from '../src/core/usage-log'
import { softenCheck, toneOf } from '../src/core/check-soften'
import { pickLiveModel, liveSetup, parseLiveAll, trustCommand, pickTtsModel, pcmToWav } from '../src/core/live-voice'
import { splitArgs, KITS } from '../src/computer/devtools'
import { estimateStrength, canonicalName } from '../src/core/model-rank'
import { createStreamBatcher } from '../src/core/stream-batch'
import { isOpenNow } from '../src/core/osm-hours'
import { looksLooping, ENDS_WITH_STALL, REFUSES_TOOLS, badReplyReason, BUILD_TEST_CLAIM, hasBuildProof, WEAK_MODEL, claimedPorts } from '../src/core/reply-quality'
import { rotateLogFile, LOG_MAX_BYTES } from '../src/core/log-rotate'
import { checkSideUrl, clampSideWidth, windowWidthFor } from '../src/core/side-url'
import { cleanForSpeech, pickVoice, splitSegments, VOICE_AR, VOICE_EN } from '../src/core/voice'
import { classifyApp } from '../src/core/hands-guard'
import { RISKY_CLICK, SECRET_FIELD } from '../src/core/browser-guard'
import { partitionForUrl, serviceForUrl, SIDE_DEFAULT_PARTITION } from '../src/core/side-partition'
import { buildAskPrompt, chunkText, csvOf, extractMermaid, htmlToText, isPrivateHost, parseCsv, parseFlashcards, parseQuiz, retrieve, type NbSource, parseDeck, parseInfographic, parseDialogue, infographicHtml } from '../src/core/notebook'
import { interpretRelease, interpretFailure, describeUpdate, isNewer, shouldPrompt, POSTPONE_MS } from '../src/core/update-state'
import { isBuildDeleteCommand, reviewVerdict, findProjectByText } from '../src/core/build-guards'

const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'trl-t-'))

test('crossedLevel يعطي أعلى عتبة عبرناها فقط', () => {
  assert.equal(crossedLevel(null, 50), null)
  assert.equal(crossedLevel(60, 75), 70)
  assert.equal(crossedLevel(60, 95), 90)
  assert.equal(crossedLevel(91, 95), null)
  assert.equal(crossedLevel(10, null), null)
})

test('usagePct يأخذ أعلى نسبة من السقفين', () => {
  assert.equal(usagePct({ runs: 5, minutes: 10 }, { capRuns: 0, capMinutes: 0 }), null)
  assert.equal(usagePct({ runs: 5, minutes: 10 }, { capRuns: 10, capMinutes: 0 }), 50)
  assert.equal(usagePct({ runs: 5, minutes: 90 }, { capRuns: 10, capMinutes: 100 }), 90)
})

test('العدّاد يسجّل ويطلع تنبيه عند 70% ومرة وحدة فقط', () => {
  process.env.TRL_TEST_DATA = tmp()
  setClaudeCap({ capRuns: 10, capMinutes: 0 })
  const alerts: (string | null)[] = []
  for (let i = 0; i < 10; i++) alerts.push(recordClaudeRun(1))
  const fired = alerts.filter((a) => a !== null)
  assert.equal(getClaudeUsage().runs, 10)
  assert.equal(fired.length, 2, 'تنبيهين: 70% و90%')
  assert.match(fired[0]!, /70%/)
  assert.match(fired[1]!, /90%/)
})

test('الأدوار: محركات الاشتراك مفعّلة افتراضياً، وتُحجب عند إطفائها، والمنفّذ المخصص مقبول', async () => {
  const { setPrefs } = await import('../src/core/prefs')
  const prevFlag = process.env.TRL_DEV_SUBSCRIPTION_ENGINES
  delete process.env.TRL_DEV_SUBSCRIPTION_ENGINES
  try {
    process.env.TRL_TEST_DATA = tmp()
    assert.deepEqual(getRoles(), { manager: 'auto', executor: 'auto', reviewer: 'auto' })
    // افتراضياً مفعّلة: اختيار cli:claude مقبول مباشرة
    setRoles({ executor: 'cli:claude' })
    assert.equal(getRoles().executor, 'cli:claude')
    // عند إيقاف محركات الاشتراك من الإعدادات يرجع لـ auto
    setPrefs({ subscriptionEngines: false })
    assert.equal(getRoles().executor, 'auto')
    // موديل مخصص من مزوّد عنده مفتاح: قيمة صالحة
    setRoles({ executor: 'custom:abc123' })
    setRoles({ reviewer: 'bogus-engine' as never })
    const r = getRoles()
    assert.equal(r.executor, 'custom:abc123')
    assert.equal(r.reviewer, 'auto')
    // عند إعادة التفعيل أو وضع متغير المطوّر يرجع مقبولاً ديناميكياً بدون إعادة تشغيل
    process.env.TRL_DEV_SUBSCRIPTION_ENGINES = '1'
    setRoles({ executor: 'cli:claude' })
    assert.equal(getRoles().executor, 'cli:claude')
  } finally {
    if (prevFlag === undefined) delete process.env.TRL_DEV_SUBSCRIPTION_ENGINES
    else process.env.TRL_DEV_SUBSCRIPTION_ENGINES = prevFlag
  }
})

test('feature flag: محركات الاشتراك مفعّلة افتراضياً وتُتحكّم بها الإعدادات أو متغير المطوّر', async () => {
  const { subscriptionEnginesEnabled } = await import('../src/core/feature-flags')
  const { setPrefs } = await import('../src/core/prefs')
  process.env.TRL_TEST_DATA = tmp()
  delete process.env.TRL_DEV_SUBSCRIPTION_ENGINES
  assert.equal(subscriptionEnginesEnabled(), true)
  setPrefs({ subscriptionEngines: false })
  assert.equal(subscriptionEnginesEnabled(), false)
  process.env.TRL_DEV_SUBSCRIPTION_ENGINES = '1'
  assert.equal(subscriptionEnginesEnabled(), true)
  delete process.env.TRL_DEV_SUBSCRIPTION_ENGINES
})

test('النماذج اللي اسمها free/... تتصنّف مجانية حتى لو مكتوبة TIER_2', () => {
  process.env.TRL_TEST_DATA = tmp()
  writeJson('custom-models.json', [
    { id: 'a1', name: 'free-one', model: 'free/deepseek-v4-flash', baseURL: '', tier: 'TIER_2_CHEAP', enabled: true },
    { id: 'a2', name: 'paid-one', model: 'gemini-2.5-flash', baseURL: '', tier: 'TIER_2_CHEAP', enabled: true },
    { id: 'a3', name: 'or-free', model: 'meta/llama:free', baseURL: '', tier: 'TIER_2_CHEAP', enabled: true }
  ])
  const byId = Object.fromEntries(listCustomModels().map((m) => [m.id, m.tier]))
  assert.equal(byId.a1, 'TIER_1_FREE')
  assert.equal(byId.a2, 'TIER_2_CHEAP')
  assert.equal(byId.a3, 'TIER_1_FREE')
})

test('workDir يختار مجلد build إذا موجود', () => {
  const d = tmp()
  assert.equal(workDir(d), d)
  fs.mkdirSync(path.join(d, 'build'))
  assert.equal(workDir(d), path.join(d, 'build'))
})

test('الملفات الصفرية بأسماء شظايا تنحجر بمجلد build، والملفات العادية ما تنلمس', () => {
  const d = tmp()
  fs.mkdirSync(path.join(d, 'build'))
  const since = Date.now() - 5000
  fs.writeFileSync(path.join(d, 'build', 'drop.focus()'), '')
  fs.writeFileSync(path.join(d, 'build', 'index.html'), '')
  fs.writeFileSync(path.join(d, 'build', 'real.txt'), 'hi')
  const moved = quarantineEmptyFragments(d, since)
  assert.equal(moved.length, 1)
  assert.ok(fs.existsSync(path.join(d, 'build', '_zero-byte-quarantine', 'drop.focus()')))
  assert.ok(fs.existsSync(path.join(d, 'build', 'index.html')))
  assert.ok(fs.existsSync(path.join(d, 'build', 'real.txt')))
})
test('5.17.14: ملف 0 بايت باسم قصير بجذر المشروع (x.pass) بينحجر، والملف الفاضي بنفس اسم .gitkeep لا', () => {
  const d = tmp()
  const since = Date.now() - 5000
  fs.writeFileSync(path.join(d, 'x.pass'), '')
  fs.writeFileSync(path.join(d, '.gitkeep'), '')
  fs.writeFileSync(path.join(d, 'notes.txt'), '')
  const moved = quarantineEmptyFragments(d, since)
  assert.equal(moved.length, 1)
  assert.ok(!fs.existsSync(path.join(d, 'x.pass')))
  assert.ok(fs.existsSync(path.join(d, '.gitkeep')))
  assert.ok(fs.existsSync(path.join(d, 'notes.txt')))
})
test('سجل الاستخدام لكل محرّك: يسجّل ويجمع، وكل محرّك بخط لحاله', () => {
  process.env.TRL_TEST_DATA = tmp()
  recordEngineRun('cli:gemini', 2)
  recordEngineRun('cli:gemini', 3)
  recordEngineRun('cli:codex', 1)
  const s = getEngineSeries(14)
  assert.equal(s.days.length, 14)
  const g = s.engines.find((e) => e.engine === 'cli:gemini')!
  assert.equal(g.totalRuns, 2)
  assert.equal(g.totalMinutes, 5)
  assert.equal(s.engines.find((e) => e.engine === 'cli:codex')!.totalRuns, 1)
  assert.equal(s.engines.find((e) => e.engine === 'cli:claude'), undefined)
})
// --- F11: IPC sender trust (src/main/ipc-trust.ts) ---
import { pathToFileURL } from 'url'
import { isTrustedSenderUrl } from '../src/main/ipc-trust'

test('IPC: مرسل بدون عنوان مرفوض', () => {
  assert.equal(isTrustedSenderUrl(undefined, { rendererDir: '/x' }), false)
  assert.equal(isTrustedSenderUrl('', { rendererDir: '/x' }), false)
})

test('IPC: ملف داخل مجلد الـ renderer مقبول، وخارجه مرفوض', () => {
  const rend = path.join(os.tmpdir(), 'rend')
  const opts = { rendererDir: rend }
  assert.equal(isTrustedSenderUrl(pathToFileURL(path.join(rend, 'index.html')).href, opts), true)
  assert.equal(isTrustedSenderUrl(pathToFileURL(path.join(os.tmpdir(), 'evil', 'x.html')).href, opts), false)
})

test('IPC: اسم مجلد يبدأ بنفس الاسم (rend2) ما يخدع الفحص', () => {
  const rend = path.join(os.tmpdir(), 'rend')
  assert.equal(isTrustedSenderUrl(pathToFileURL(rend + '2/index.html').href, { rendererDir: rend }), false)
})

test('IPC: التطوير يقبل نفس الأصل فقط', () => {
  const opts = { rendererDir: '/x', devUrl: 'http://localhost:5173' }
  assert.equal(isTrustedSenderUrl('http://localhost:5173/index.html', opts), true)
  assert.equal(isTrustedSenderUrl('http://evil.example/index.html', opts), false)
  assert.equal(isTrustedSenderUrl('http://localhost:5173/index.html', { rendererDir: '/x' }), false)
  assert.equal(isTrustedSenderUrl('not a url', opts), false)
})

// --- F13: atomic write (src/core/json-atomic.ts) ---
import { writeFileAtomic } from '../src/core/json-atomic'

test('F13: الكتابة الذرّية تنشئ الملف وتستبدله بدون بقايا مؤقتة', () => {
  const dir = tmp()
  const file = path.join(dir, 'data.json')
  writeFileAtomic(file, '{"a":1}')
  assert.equal(fs.readFileSync(file, 'utf-8'), '{"a":1}')
  writeFileAtomic(file, '{"a":2}')
  assert.equal(fs.readFileSync(file, 'utf-8'), '{"a":2}')
  const leftovers = fs.readdirSync(dir).filter((f) => f.endsWith('.tmp'))
  assert.deepEqual(leftovers, [])
})

test('F13: فشل الكتابة يترك الملف القديم سليماً', () => {
  const dir = tmp()
  const file = path.join(dir, 'data.json')
  writeFileAtomic(file, 'OLD')
  // Target is a directory: rename must fail, and the old content must survive.
  const blocker = path.join(dir, 'blocked')
  fs.mkdirSync(blocker)
  assert.throws(() => writeFileAtomic(blocker, 'NEW'))
  assert.equal(fs.readFileSync(file, 'utf-8'), 'OLD')
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), [])
})

// --- F01–F04: scheduling math (src/core/schedule-time.ts) ---
import { zonedParts, zonedToUtc, lastDueSlot, intervalSlot, isScheduleDue, isValidTimeZone, systemTz } from '../src/core/schedule-time'

const RIY = 'Asia/Riyadh'
const NY = 'America/New_York'
const MIN = 60000

test('F02: تحويل الوقت الجداري لمنطقة IANA (الرياض UTC+3 بدون توقيت صيفي)', () => {
  assert.equal(zonedToUtc(2026, 10, 20, 12, 0, RIY), Date.UTC(2026, 9, 20, 9, 0))
  const p = zonedParts(Date.UTC(2026, 9, 20, 9, 0), RIY)
  assert.equal(p.h, 12)
  assert.equal(p.dow, 2) // Tuesday
})

test('F02: التوقيت الصيفي في نيويورك (EDT = UTC-4)', () => {
  assert.equal(zonedToUtc(2026, 7, 1, 12, 0, NY), Date.UTC(2026, 6, 1, 16, 0))
  // Day DST starts (2026-03-08): the 12:00 wall time is already EDT
  assert.equal(zonedToUtc(2026, 3, 8, 12, 0, NY), Date.UTC(2026, 2, 8, 16, 0))
})

test('F02: منطقة غير صحيحة مرفوضة، والمنطقة الافتراضية موجودة', () => {
  assert.equal(isValidTimeZone(RIY), true)
  assert.equal(isValidTimeZone('Mars/Base'), false)
  assert.ok(systemTz().length > 0)
})

test('daily: آخر موعد قبل الآن، حتى لو قبل ساعة من الموعد اليوم يرجع لأمس', () => {
  const t = { enabled: true, kind: 'daily' as const, time: '12:00', days: [], everyMin: 60, createdAt: 0, tz: RIY }
  const at11 = zonedToUtc(2026, 10, 20, 11, 0, RIY)
  const at13 = zonedToUtc(2026, 10, 20, 13, 0, RIY)
  assert.equal(lastDueSlot(t, at11), zonedToUtc(2026, 10, 19, 12, 0, RIY))
  assert.equal(lastDueSlot(t, at13), zonedToUtc(2026, 10, 20, 12, 0, RIY))
})

test('weekly: يتجاهل الأيام غير المحددة (الاثنين فقط، الآن الثلاثاء)', () => {
  const t = { enabled: true, kind: 'weekly' as const, time: '12:00', days: [1], everyMin: 60, createdAt: 0, tz: RIY }
  const tue13 = zonedToUtc(2026, 10, 20, 13, 0, RIY)
  assert.equal(lastDueSlot(t, tue13), zonedToUtc(2026, 10, 19, 12, 0, RIY)) // Monday 19 Oct
})

test('F03: الفترة على شبكة ثابتة من وقت الإنشاء وما تنجرف', () => {
  const created = 0
  assert.equal(intervalSlot(created, 10, 5 * MIN), null) // first slot is one step after creation
  assert.equal(intervalSlot(created, 10, 25 * MIN), 20 * MIN)
  assert.equal(intervalSlot(created, 10, 20 * MIN), 20 * MIN)
})

test('F03: فترة تشغّل مرة لكل خانة من الشبكة، حتى لو تأخر التشغيل', () => {
  const t = { enabled: true, kind: 'interval' as const, time: '12:00', days: [], everyMin: 10, createdAt: 0 }
  assert.equal(isScheduleDue(t, 25 * MIN, false), true) // slot 20 not run yet
  assert.equal(isScheduleDue({ ...t, lastRun: 21 * MIN }, 25 * MIN, false), false) // slot 20 already covered
  assert.equal(isScheduleDue({ ...t, lastRun: 21 * MIN }, 31 * MIN, false), true) // slot 30 is new
})

test('F01: مهمة مرة وحدة تشتغل بالوقت المحدد وما تتكرر', () => {
  const runAt = Date.UTC(2026, 9, 21, 9, 0)
  const t = { enabled: true, kind: 'once' as const, time: '12:00', days: [], everyMin: 60, createdAt: 0, runAt }
  assert.equal(isScheduleDue(t, runAt - 1, false), false)
  assert.equal(isScheduleDue(t, runAt, false), true)
  assert.equal(isScheduleDue({ ...t, lastRun: runAt + 5000 }, runAt + 60 * MIN, false), false)
})

test('F04/الأساسي: مهمة معطّلة أو قيد التنفيذ ما تنشغّل', () => {
  const runAt = Date.UTC(2026, 9, 21, 9, 0)
  const t = { enabled: true, kind: 'once' as const, time: '12:00', days: [], everyMin: 60, createdAt: 0, runAt }
  assert.equal(isScheduleDue({ ...t, enabled: false }, runAt, false), false)
  assert.equal(isScheduleDue(t, runAt, true), false)
})

// --- F06: backoff for failed tasks ---
import { retryDelayMs, MAX_FAILS } from '../src/core/schedule-time'

test('F06: تأخير الإعادة يتضاعف ومحدود بـ 6 ساعات', () => {
  assert.equal(retryDelayMs(0), 0)
  assert.equal(retryDelayMs(1), 5 * MIN)
  assert.equal(retryDelayMs(2), 10 * MIN)
  assert.equal(retryDelayMs(3), 20 * MIN)
  assert.equal(retryDelayMs(4), 40 * MIN)
  assert.equal(retryDelayMs(30), 6 * 3600000)
})

test('F06: مهمة يومية فشلت تنعاد بعد التأخير، ومهمة ما فشلت ما تنعاد', () => {
  const slot = zonedToUtc(2026, 10, 20, 12, 0, RIY)
  const base = { enabled: true, kind: 'daily' as const, time: '12:00', days: [], everyMin: 60, createdAt: 0, tz: RIY, lastRun: slot + 10000 }
  assert.equal(isScheduleDue({ ...base, failStreak: 1 }, slot + 2 * MIN, false), false) // still backing off
  assert.equal(isScheduleDue({ ...base, failStreak: 1 }, slot + 6 * MIN, false), true) // retry after 5 min
  assert.equal(isScheduleDue({ ...base, failStreak: 0 }, slot + 6 * MIN, false), false) // no failure, no retry
})

test('F06: بعد الحد الأقصى من الفشلات ما تنعاد تلقائياً', () => {
  const slot = zonedToUtc(2026, 10, 20, 12, 0, RIY)
  const t = { enabled: true, kind: 'daily' as const, time: '12:00', days: [], everyMin: 60, createdAt: 0, tz: RIY, lastRun: slot + 10000, failStreak: MAX_FAILS }
  assert.equal(isScheduleDue(t, slot + 6 * 3600000, false), false)
})

test('F06: فترة فشلت تنعاد بعد التأخير دون ما تكرر الخانة الناجحة', () => {
  const t = { enabled: true, kind: 'interval' as const, time: '12:00', days: [], everyMin: 10, createdAt: 0, lastRun: 20 * MIN + 5000, failStreak: 1 }
  assert.equal(isScheduleDue(t, 25 * MIN + 4000, false), false) // retry not ready yet (delay is 5 min after the failed run)
  assert.equal(isScheduleDue(t, 25 * MIN + 5000, false), true) // exactly 5 min after the failed run: ready
  assert.equal(isScheduleDue(t, 26 * MIN, false), true)
})

test('F06: مهمة مرة وحدة فشلت تنعاد بتأخير', () => {
  const runAt = Date.UTC(2026, 9, 21, 9, 0)
  const t = { enabled: true, kind: 'once' as const, time: '12:00', days: [], everyMin: 60, createdAt: 0, runAt, lastRun: runAt + 1, failStreak: 1 }
  assert.equal(isScheduleDue(t, runAt + MIN, false), false)
  assert.equal(isScheduleDue(t, runAt + 6 * MIN, false), true)
})

// --- F07–F08: LLM backoff + Retry-After (src/core/rate-limit.ts, pure) ---
import { isRateLimitError, parseRetryAfterMs, cooldownMs, RL_CAP_MS } from '../src/core/rate-limit'

test('F07: خطأ الحد (429/503 أو نص الحد) يُعتبر حد؛ الفوترة والرصيد لا', () => {
  assert.equal(isRateLimitError(429, ''), true)
  assert.equal(isRateLimitError(503, 'overloaded'), true)
  assert.equal(isRateLimitError(undefined, 'Rate limit reached for model'), true)
  assert.equal(isRateLimitError(400, 'bad request'), false)
  assert.equal(isRateLimitError(429, 'insufficient credit balance'), false)
  assert.equal(isRateLimitError(429, 'free-models-per-day'), false) // handled by the daily-limit logic
})

test('F08: Retry-After بثواني، وبتاريخ HTTP، وقيم غلط', () => {
  const now = Date.UTC(2026, 9, 20, 10, 0, 0)
  assert.equal(parseRetryAfterMs('120', now), 120000)
  assert.equal(parseRetryAfterMs(new Date(now + 90000).toUTCString(), now), 90000)
  assert.equal(parseRetryAfterMs(null, now), null)
  assert.equal(parseRetryAfterMs('abc', now), null)
  assert.equal(parseRetryAfterMs('0', now), 0)
})

test('F07: التبريد يتضاعف بدون Retry-After: 30ث، 60ث، 120ث … وبسقف 30 دقيقة', () => {
  assert.equal(cooldownMs(1, null), 30000)
  assert.equal(cooldownMs(2, null), 60000)
  assert.equal(cooldownMs(3, null), 120000)
  assert.equal(cooldownMs(30, null), RL_CAP_MS)
})

test('F08: Retry-After يتقدّم على الحساب الافتراضي، لكن بالسقف، وصفر يعني ما فيه قيمة', () => {
  assert.equal(cooldownMs(1, 120000), 120000)
  assert.equal(cooldownMs(1, 99999999), RL_CAP_MS)
  assert.equal(cooldownMs(1, 0), 30000) // zero is not a usable value: fall back to the default
})

// --- Strong-first policy: a complex request never drops to a weaker model while a strong one is busy ---
import { refuseDowngrade, STRONG_WAIT_MAX_SEC } from '../src/core/strong-policy'

test('policy: موديل قوي ما يتمنع أبداً', () => {
  assert.equal(refuseDowngrade('anthropic/claude', ['anthropic/claude'], ['anthropic/claude'], true), false)
})

test('policy: لو ما في قوي بالقائمة أصلاً (إعداد مجاني فقط) ما نمنع', () => {
  assert.equal(refuseDowngrade('openrouter/free-x', [], [], false), false)
})

test('policy: موديل أضعف + قوي مشغول = ممنوع النزول', () => {
  assert.equal(refuseDowngrade('google/gemini-cheap', ['anthropic/claude'], ['anthropic/claude'], false), true)
})

test('policy: حد الانتظار 60 ثانية', () => {
  assert.equal(STRONG_WAIT_MAX_SEC, 60)
})

test('F30: الدفعات تحفظ الترتيب ومافي تكرار', () => {
  const sent: string[] = []
  const b = createStreamBatcher((k, t) => sent.push(k + ':' + (t ?? '')), 1000)
  b.chunk('مرحبا ')
  b.chunk('من ')
  b.chunk('الكمبيوتر')
  b.flush()
  assert.deepEqual(sent, ['chunk:مرحبا من الكمبيوتر'])
  b.flush()
  assert.equal(sent.length, 1, 'flush بدون نص ما يرسل شي')
})

test('F30: reset يمسح النص المعلّق قبل ما يوصل (ما يطلع نص محاولة فاشلة)', () => {
  const sent: string[] = []
  const b = createStreamBatcher((k, t) => sent.push(k + ':' + (t ?? '')), 1000)
  b.chunk('نص فشل')
  b.reset()
  b.chunk('نص جديد')
  b.flush()
  assert.deepEqual(sent, ['reset:', 'chunk:نص جديد'])
})

test('F30: الدفعة تنرسل تلقائياً بعد المهلة بدون flush', async () => {
  const sent: string[] = []
  const b = createStreamBatcher((k, t) => sent.push(k + ':' + (t ?? '')), 10)
  b.chunk('أ')
  b.chunk('ب')
  await new Promise((r) => setTimeout(r, 40))
  assert.deepEqual(sent, ['chunk:أب'])
})

test('F30: سجل أكبر من الحد يتدوّر لملف .1، والصغير ما ينقل', () => {
  const dir = tmp()
  const file = path.join(dir, 'router.log')
  fs.writeFileSync(file, 'x'.repeat(200))
  rotateLogFile(file, 100)
  assert.equal(fs.existsSync(file + '.1'), true)
  assert.equal(fs.existsSync(file), false)
  fs.writeFileSync(file, 'small')
  rotateLogFile(file, 100)
  assert.equal(fs.readFileSync(file, 'utf8'), 'small')
  assert.equal(LOG_MAX_BYTES, 2 * 1024 * 1024)
  rotateLogFile(path.join(dir, 'missing.log'))
})

test('F28: رابط بدون بروتوكول يصير https', () => {
  const r = checkSideUrl('example.com/path?q=1')
  assert.deepEqual(r, { ok: true, url: 'https://example.com/path?q=1' })
})

test('F28: http و https مقبولين', () => {
  assert.equal(checkSideUrl('http://example.com').ok, true)
  assert.equal(checkSideUrl('https://example.com').ok, true)
})

test('F28: بروتوكولات خطرة مرفوضة (file, javascript, data)', () => {
  assert.equal(checkSideUrl('file:///C:/Windows/system.ini').ok, false)
  assert.equal(checkSideUrl('javascript:alert(1)').ok, false)
  assert.equal(checkSideUrl('data:text/html,<b>x</b>').ok, false)
})

test('F28: رابط فيه كلمة مرور مرفوض', () => {
  const r = checkSideUrl('https://user:secret@example.com')
  assert.equal(r.ok, false)
})

test('F28: فاضي أو طويل زيادة مرفوض', () => {
  assert.equal(checkSideUrl('   ').ok, false)
  assert.equal(checkSideUrl('https://example.com/' + 'a'.repeat(3000)).ok, false)
})

test('5.21.9: نص مش رابط بيصير بحث Google متل المتصفح العادي', () => {
  const one = checkSideUrl('google')
  assert.ok(one.ok && one.url === 'https://www.google.com/search?q=google')
  const many = checkSideUrl('طقس دمشق اليوم')
  assert.ok(many.ok && many.url.startsWith('https://www.google.com/search?q=') && !many.url.includes(' '))
  const amp = checkSideUrl('a&b=c d')
  assert.ok(amp.ok && amp.url === 'https://www.google.com/search?q=a%26b%3Dc%20d')
  // real addresses stay addresses
  for (const a of ['example.com', 'sub.example.co.uk/path?q=1', 'localhost:3000', '127.0.0.1:8080/x', 'مثال.com']) {
    const r = checkSideUrl(a)
    assert.ok(r.ok && !r.url.includes('google.com/search'), a)
  }
  // dangerous schemes are still refused, never turned into a search
  for (const a of ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'file:///C:/x', 'about:blank', 'chrome://settings']) assert.equal(checkSideUrl(a).ok, false, a)
})

test('F28: عرض اللوحة يتقيّد بحدودها فقط', () => {
  assert.equal(clampSideWidth(100), 320)
  assert.equal(clampSideWidth(2000), 900)
  assert.equal(clampSideWidth(500), 500)
})

test('F28: قيمة مش رقم ترجع للحد الأدنى', () => {
  assert.equal(clampSideWidth(Number.NaN), 320)
})

test('F28: النافذة تتوسّع لتتسع اللوحة مع الشات والشريط', () => {
  // 900px نافذة + لوحة 420px = لازم 280 + 420 + 420 = 1120
  assert.equal(windowWidthFor(900, 420, 1920), 1120)
})

test('F28: النافذة ما تتصغّر أبداً', () => {
  assert.equal(windowWidthFor(1600, 420, 1920), 1600)
})

test('F28: النافذة ما تتجاوز عرض الشاشة', () => {
  assert.equal(windowWidthFor(900, 900, 1280), 1280)
})

test('F23: الإصدار الأحدث يُعلَن كـ available مع الرابط', () => {
  const r = interpretRelease(200, { tag_name: 'v5.17.0', html_url: 'https://github.com/x/y/releases/tag/v5.17.0' }, '5.16.0')
  assert.equal(r.status, 'available')
  assert.equal(r.latest, 'v5.17.0')
  assert.equal(r.url, 'https://github.com/x/y/releases/tag/v5.17.0')
})

test('F23: نفس الإصدار أو أقدم = current', () => {
  assert.equal(interpretRelease(200, { tag_name: 'v5.16.0' }, '5.16.0').status, 'current')
  assert.equal(interpretRelease(200, { tag_name: 'v5.15.9' }, '5.16.0').status, 'current')
})

test('F23: 404 = لا يوجد إصدار منشور', () => {
  assert.equal(interpretRelease(404, null, '5.16.0').status, 'no-release')
})

test('F23: 200 بدون tag_name = لا يوجد إصدار', () => {
  assert.equal(interpretRelease(200, {}, '5.16.0').status, 'no-release')
})

test('F23: 403 مع remaining=0 = تجاوز الحد، ويقرأ وقت الإعادة', () => {
  const r = interpretRelease(403, null, '5.16.0', { remaining: '0', reset: '1800000000' }, 0)
  assert.equal(r.status, 'rate-limited')
  assert.equal(r.retryAt, 1800000000 * 1000)
})

test('F23: 429 = تجاوز الحد، وبدون وقت إعادة يقدّر ساعة من الآن', () => {
  const r = interpretRelease(429, null, '5.16.0', {}, 1000)
  assert.equal(r.status, 'rate-limited')
  assert.equal(r.retryAt, 1000 + 3600_000)
})

test('F23: 500 أو أي رد غير ناجح = error', () => {
  assert.equal(interpretRelease(500, null, '5.16.0').status, 'error')
})

test('F23: انتهاء المهلة = timeout', () => {
  const err = new Error('The operation was aborted due to timeout')
  err.name = 'TimeoutError'
  assert.equal(interpretFailure(err, '5.16.0').status, 'timeout')
})

test('F23: انقطاع الاتصال (fetch يرمي TypeError) = offline', () => {
  assert.equal(interpretFailure(new TypeError('fetch failed'), '5.16.0').status, 'offline')
})

test('F23: أي خطأ آخر = error', () => {
  assert.equal(interpretFailure(new Error('boom'), '5.16.0').status, 'error')
})

test('F23: isNewer تقارن الأرقام لا النص', () => {
  assert.equal(isNewer('5.10.0', '5.9.0'), true)
  assert.equal(isNewer('5.9.0', '5.10.0'), false)
  assert.equal(isNewer('v6.0.0', '5.16.0'), true)
  assert.equal(isNewer('5.16.0', '5.16.0'), false)
})

test('F23: كل حالة لها نص عربي مختلف وواضح', () => {
  const statuses = ['current', 'available', 'no-release', 'rate-limited', 'offline', 'timeout', 'error'] as const
  const texts = statuses.map((s) => describeUpdate({ status: s, current: '5.16.0', latest: 'v5.17.0' }))
  assert.equal(new Set(texts).size, statuses.length)
  for (const t of texts) assert.ok(t.length > 0)
})

test('F23: يسأل المستخدم فقط إذا في إصدار أجدد ومو مؤجّل', () => {
  const avail = { status: 'available' as const, current: '5.16.0', latest: 'v5.17.0' }
  assert.equal(shouldPrompt(avail, 0, 1000), true)
})

test('F23: ما يسأل إذا الإصدار الحالي هو الأحدث', () => {
  assert.equal(shouldPrompt({ status: 'current', current: '5.16.0' }, 0, 1000), false)
})

test('F23: ما يسأل إذا كان المستخدم قال "بعدين" ولسا ما انتهت المهلة', () => {
  const avail = { status: 'available' as const, current: '5.16.0', latest: 'v5.17.0' }
  const snoozeUntil = 1000 + POSTPONE_MS
  assert.equal(shouldPrompt(avail, snoozeUntil, 1000 + POSTPONE_MS - 1), false)
  assert.equal(shouldPrompt(avail, snoozeUntil, 1000 + POSTPONE_MS), true)
})

test('F23: المهلة المؤجّلة = 24 ساعة', () => {
  assert.equal(POSTPONE_MS, 24 * 3600 * 1000)
})

import { strongRequiredFor } from '../src/core/strong-policy'

test('allowWeaker: الطلب المعقّد يبقى على موديلات قوية إلا إذا المستخدم وافق على الخفيف', () => {
  assert.equal(strongRequiredFor(false, 'complex', false), true)
  assert.equal(strongRequiredFor(true, 'complex', false), false)
})

test('allowWeaker: طلب فيه أدوات يبقى قوي حتى لو البساطة', () => {
  assert.equal(strongRequiredFor(false, 'simple', true), true)
  assert.equal(strongRequiredFor(false, 'simple', false), false)
})

// 5.17.3: بوابة "الرسالة البسيطة" (بدون أدوات، المحلي أولاً) + ذاكرة آخر موديل نجح/فشل
import { looksSecret, filterLines, buildPack, cleanTerms } from '../src/core/agent-memory'
import { isTrivialChat, localSuitable, hasCjk, cityFrom, DEFAULT_CITY, pickLocalModel, noteLocal, needsNoThink, stripThink, preferGood, noteResult, resetTrivialState } from '../src/core/trivial'

test('isTrivialChat: تحيات وأسئلة قصيرة بسيطة', () => {
  for (const s of ['مرحبا', 'هلا والله', 'شو اسمك؟', 'hello', 'كيفك اليوم', 'شو هو docker؟', 'كيف الطقس', 'شو الطقس بدمشق', 'شو تاريخ اليوم', 'كم الساعة']) assert.equal(isTrivialChat(s), true, s)
})

test('isTrivialChat: أي إشارة لملف/مشروع/تنفيذ/معلومة حديثة/مرفق تمنع البسيط', () => {
  const no = [
    'افتح ملف README',
    'ابني لي مشروع جديد',
    'شغّل الأمر',
    'اقرأ هالمجلد',
    'راجع الكود',
    'شو سعر الدولار اليوم؟',
    'hi\n[ملفات مرفقة: a.txt]',
    'run the tests',
    'a'.repeat(120),
    ''
  ]
  for (const s of [...no, 'ارسملي صورة قطة', 'ارسم لي شعار', 'generate an image of a cat', 'اعطيني فيديو']) assert.equal(isTrivialChat(s), false, s)
})

test('localSuitable: المحلي بس للمحادثة الخفيفة', () => {
  assert.equal(localSuitable('مرحبا'), true)
  assert.equal(localSuitable('كيف الطقس'), true)
  assert.equal(localSuitable('شو هو docker؟'), false)
})

test('pickLocalModel: بدون ترتيب حسب الاسم: اختيار المستخدم، ثم الأسرع المقيس، ثم الأصغر حجماً', () => {
  resetTrivialState()
  const m = (name: string, gb: number) => ({ name, size: gb * 1e9 })
  const list = [m('nomic-embed-text:latest', 0.2), m('big-model:9b', 5), m('tiny:1b', 1), m('mid:4b', 2.5)]
  const t0 = 5_000_000
  // ما في قياس: الأصغر (ويتجاهل embedding)
  assert.equal(pickLocalModel(list, { now: t0 }), 'tiny:1b')
  // اختيار المستخدم دايماً أول
  assert.equal(pickLocalModel(list, { chosen: 'big-model:9b', now: t0 }), 'big-model:9b')
  // اختيار مو موجود: بنتجاهله ونرجع للتلقائي
  assert.equal(pickLocalModel(list, { chosen: 'gone:1b', now: t0 }), 'tiny:1b')
  // قياس فعلي: الأسرع بيفوز حتى لو أكبر
  noteLocal('tiny:1b', true, 4000, t0)
  noteLocal('mid:4b', true, 900, t0)
  assert.equal(pickLocalModel(list, { now: t0 + 1000 }), 'mid:4b')
  // الفاشل بيتأجّل 10 دقايق وبعدين بيرجع
  noteLocal('mid:4b', false, 0, t0 + 2000)
  assert.equal(pickLocalModel(list, { now: t0 + 3000 }), 'tiny:1b')
  assert.equal(pickLocalModel(list, { now: t0 + 2000 + 11 * 60_000 }), 'mid:4b')
  // كلهم فاشلين: null (البرنامج بينزل للمجاني)
  resetTrivialState()
  for (const x of list.slice(1)) noteLocal(x.name, false, 0, t0)
  assert.equal(pickLocalModel(list, { now: t0 + 1000 }), null)
  assert.equal(pickLocalModel([], { now: t0 }), null)
})

test('needsNoThink: بس عائلة qwen3', () => {
  assert.equal(needsNoThink('qwen3:1.7b'), true)
  assert.equal(needsNoThink('gemma3:4b'), false)
})

test('cityFrom: بيطلع اسم المدينة من الطلب وإلا الافتراضي', () => {
  assert.equal(cityFrom('شو الطقس بدمشق'), 'بدمشق')
  assert.equal(cityFrom('weather in Beirut'), 'Beirut')
  assert.equal(cityFrom('كيف الطقس'), DEFAULT_CITY)
})

test('hasCjk بيكشف الصيني/الياباني/الكوري بس مو العربي', () => {
  assert.equal(hasCjk('الحرارة 28° 气温在25到30摄氏度之间'), true)
  assert.equal(hasCjk('こんにちは'), true)
  assert.equal(hasCjk('الطقس اليوم صافي 28°'), false)
})

test('stripThink يشيل بلوك التفكير', () => {
  assert.equal(stripThink('<think>hmm\nlong</think>\n\nأهلين'), 'أهلين')
  assert.equal(stripThink('أهلين'), 'أهلين')
})

test('preferGood: آخر ناجح بالأول، والفاشل بيتأجّل 10 دقايق، وما بيفضى القائمة', () => {
  resetTrivialState()
  const t0 = 1_000_000
  const list = ['a', 'b', 'c', 'd']
  assert.deepEqual(preferGood(list, t0), list)
  noteResult(['a', 'b'], 'c', t0)
  assert.deepEqual(preferGood(list, t0 + 1000), ['c', 'd'])
  // بعد 10 دقايق الفاشلين بيرجعوا (والناجح لسا بالأول ضمن 30 دقيقة)
  assert.deepEqual(preferGood(list, t0 + 11 * 60_000), ['c', 'a', 'b', 'd'])
  // إذا كلهم فاشلين ما نفضّي القائمة
  resetTrivialState()
  noteResult(['a', 'b', 'c', 'd'], undefined, t0)
  assert.deepEqual(preferGood(list, t0 + 1000), list)
})

test('agent-memory: secrets, blocked words and pack building', () => {
  assert.equal(looksSecret('my api_key: abc'), true)
  assert.equal(looksSecret('AIzaSyA1234567890123456789012'), true)
  assert.equal(looksSecret('I like green tea'), false)
  assert.deepEqual(cleanTerms([' Acme ', 'acme', 'x', '', 'Beta']), ['Acme', 'Beta'])
  const f = filterLines('Name: Tarek\nWorks on Acme portal. Likes tea\npassword: 123\nLives in Damascus', ['acme'])
  assert.equal(f.text, 'Name: Tarek\nLikes tea\nLives in Damascus')
  assert.equal(f.dropped, 2)
  const p = buildPack(
    [
      { id: '1', title: 'Basics', content: 'Speaks Arabic\nProject Acme details', enabled: true, source: 'user' },
      { id: '2', title: 'Acme notes', content: 'x', enabled: true, source: 'user' },
      { id: '3', title: 'Off', content: 'hidden', enabled: false, source: 'user' }
    ] as never,
    ['acme']
  )
  assert.ok(p.text.includes('Speaks Arabic'))
  assert.ok(!/acme|hidden/i.test(p.text.split('\n').slice(1).join('\n')))
})

test('todo store: ops are pure and tolerate junk', async () => {
  const { applyOp, splitLines, cleanItems } = await import('../src/core/todo-store')
  const a = applyOp([], { op: 'add', lines: ['one', '  ', 'two'] }, 1000)
  assert.equal(a.length, 2)
  assert.equal(a[0].text, 'one')
  const t = applyOp(a, { op: 'toggle', id: a[0].id })
  assert.equal(t[0].done, true)
  assert.equal(applyOp(t, { op: 'clearDone' }).length, 1)
  assert.equal(applyOp(t, { op: 'del', id: a[1].id }).length, 1)
  assert.equal(applyOp(a, { op: 'nonsense' }), a)
  assert.equal(applyOp(a, null), a)
  assert.equal(applyOp(a, { op: 'import', items: [{ text: 'x' }] }).length, 2) // never overwrites a non-empty list
  assert.equal(applyOp([], { op: 'import', items: [{ text: 'x' }, { nope: 1 }] }).length, 1)
  assert.deepEqual(splitLines('- a\n2) b\n\n• c'), ['a', 'b', 'c'])
  assert.deepEqual(cleanItems('bad'), [])
})

test('isOpenNow reads common OSM opening_hours', () => {
  const sun10 = new Date(2026, 9, 25, 10, 20) // Sunday 10:20
  const mon23 = new Date(2026, 9, 26, 23, 0)
  const tue01 = new Date(2026, 9, 27, 1, 0)
  assert.equal(isOpenNow('24/7', sun10), true)
  assert.equal(isOpenNow('Mo-Su 09:00-21:00', sun10), true)
  assert.equal(isOpenNow('Mo-Fr 09:00-21:00', sun10), false)
  assert.equal(isOpenNow('Mo-Fr 09:00-21:00; Su 08:00-14:00', sun10), true)
  assert.equal(isOpenNow('Mo-Su 09:00-21:00; Su off', sun10), false)
  assert.equal(isOpenNow('Mo 22:00-02:00', mon23), true)
  assert.equal(isOpenNow('Mo 22:00-02:00', tue01), true)
  assert.equal(isOpenNow('Mo-Fr 09:00-18:00, PH off', sun10), null)
  assert.equal(isOpenNow('sunrise-sunset', sun10), null)
  assert.equal(isOpenNow(undefined, sun10), null)
})

test('PDF tools: merge, extract pages, info (local, never overwrite)', async () => {
  const { pdfMerge, pdfSplit, pdfInfo, parsePages } = await import('../src/tools/doc-tools')
  const { PDFDocument } = await import('pdf-lib')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trl-pdf-'))
  const mk = async (name: string, pages: number): Promise<string> => {
    const d = await PDFDocument.create()
    for (let i = 0; i < pages; i++) d.addPage()
    const p = path.join(dir, name)
    fs.writeFileSync(p, await d.save())
    return p
  }
  const a = await mk('a.pdf', 2)
  const b = await mk('b.pdf', 3)
  assert.deepEqual(parsePages('1-2,4', 5), [0, 1, 3])
  const o = (r: string): string => (JSON.parse(r) as { output: string }).output
  const merged = o(await pdfMerge([a, b], path.join(dir, 'm.pdf')))
  assert.equal((await PDFDocument.load(fs.readFileSync(merged))).getPageCount(), 5)
  const merged2 = o(await pdfMerge([a, b], path.join(dir, 'm.pdf')))
  assert.notEqual(merged2, merged)
  const part = o(await pdfSplit(merged, '2-3', undefined))
  assert.equal((await PDFDocument.load(fs.readFileSync(part))).getPageCount(), 2)
  assert.match(await pdfInfo(merged), /5/)
})

import { MEDIA_MODELS, describeModels, autoOrder, bumpUsage, rollUsage } from '../src/core/media-registry'

test('media registry: كل موديل له بيانات كاملة وأولويات فريدة ضمن النوع', () => {
  for (const m of MEDIA_MODELS) {
    assert.ok(m.id && m.label && m.best && m.limitText, m.id)
    if (m.route === 'site') assert.ok(m.url?.startsWith('https://'), m.id)
  }
  assert.equal(new Set(MEDIA_MODELS.map((m) => m.id)).size, MEDIA_MODELS.length)
  for (const k of ['image', 'video', 'audio'] as const) assert.ok(MEDIA_MODELS.some((m) => m.kind === k && m.route !== 'site'), k)
})

test('media registry: المفتاح والمجاني-فقط بيحدّدوا التوفّر والترتيب التلقائي', () => {
  const u = { day: '2026-01-01', counts: {} }
  const none = describeModels('image', { hasKey: () => false, freeOnly: true, usage: u })
  assert.equal(none.find((m) => m.id === 'hf-flux')?.available, false)
  assert.equal(none.find((m) => m.id === 'gemini-api-image')?.available, false)
  assert.equal(none.find((m) => m.id === 'pollinations')?.available, true)
  const all = describeModels('image', { hasKey: () => true, freeOnly: true, usage: u })
  assert.equal(all.find((m) => m.id === 'gemini-api-image')?.available, false, 'مفتاح محتمل مدفوع محجوب بوضع مجاني فقط')
  const paidOk = describeModels('image', { hasKey: () => true, freeOnly: false, usage: u })
  assert.equal(paidOk.find((m) => m.id === 'gemini-api-image')?.available, true)
  const order = autoOrder(all).map((m) => m.id)
  assert.deepEqual(order, ['hf-flux', 'gemini-web-image', 'pollinations'])
  const paidOrder = autoOrder(paidOk).map((m) => m.id)
  assert.deepEqual(paidOrder, ['gemini-api-image', 'openai-api-image', 'openrouter-api-image', 'hf-flux', 'gemini-web-image', 'pollinations'])
  const vidOrder = autoOrder(describeModels('video', { hasKey: () => true, freeOnly: false, usage: u })).map((m) => m.id)
  assert.deepEqual(vidOrder, ['gemini-api-video', 'gemini-web-video'])
  assert.ok(autoOrder(paidOk).every((m) => m.route !== 'site'))
})

test('media registry: عدّاد الاستخدام بيتصفّر مع تغيّر اليوم', () => {
  let u = rollUsage(undefined, '2026-01-01')
  u = bumpUsage(u, 'pollinations', '2026-01-01')
  u = bumpUsage(u, 'pollinations', '2026-01-01')
  assert.equal(u.counts.pollinations, 2)
  assert.equal(rollUsage(u, '2026-01-02').counts.pollinations, undefined)
})

import { encodeMediaMsg, parseMediaMsg, nextModelId } from '../src/core/media-msg'
import { guessKind, parseImageResponse, isChatKind, parseVideoJob, normKind } from '../src/core/media-custom'

test('media msg: الترميز والفك بيرجّعوا نفس البيانات والنص العادي ما بينقرأ كميديا', () => {
  const ref = { k: 'image' as const, p: 'C:\\a b\\x.png', m: 'Nano Banana', i: 'gemini-web-image', q: 'قطة [[غريبة]] \n سطر', c: '#4285f4' }
  const s = encodeMediaMsg(ref)
  const back = parseMediaMsg(s)
  assert.deepEqual(back?.ref, ref)
  assert.ok(back?.text.includes('Nano Banana'))
  assert.equal(parseMediaMsg('مرحبا كيفك'), null)
  assert.equal(parseMediaMsg('[[media:v1:%7Bbad]]'), null)
  assert.equal(parseMediaMsg('[[media:v1:' + encodeURIComponent('{"k":"zip","p":"x","m":"m","i":"i","q":"q"}') + ']]'), null)
})

test('media msg: جرّب غيرو بيختار موديل تاني مش المستعمل', () => {
  assert.equal(nextModelId(['a', 'b', 'c'], 'a'), 'b')
  assert.equal(nextModelId(['a'], 'a'), 'auto')
})

test('custom kind: تخمين نوع الموديل من الاسم', () => {
  assert.equal(guessKind('black-forest-labs/FLUX.1-schnell'), 'image')
  assert.equal(guessKind('gemini-2.5-flash-image'), 'image')
  assert.equal(guessKind('tts-1-hd'), 'audio')
  assert.equal(guessKind('elevenlabs/eleven_multilingual_v2'), 'audio')
  assert.equal(guessKind('veo-3'), 'video')
  assert.equal(normKind('video'), 'video')
  assert.equal(normKind('nope'), 'chat')
  assert.deepEqual(parseVideoJob({ id: 'v1', status: 'Queued' }), { id: 'v1', status: 'queued', url: undefined, b64: undefined, error: undefined })
  assert.equal(parseVideoJob({ data: [{ url: 'https://x/y.mp4' }] }).url, 'https://x/y.mp4')
  assert.equal(parseVideoJob({ id: 'v', status: 'failed', error: { message: 'bad' } }).error, 'bad')
  assert.equal(guessKind('gpt-4o-mini'), 'chat')
  assert.equal(guessKind('qwen/qwen3.8-27b:free'), 'chat')
  assert.equal(isChatKind(undefined), true)
  assert.equal(isChatKind('image'), false)
})

test('custom kind: قراءة الصورة من ردّ OpenAI أو OpenRouter', () => {
  assert.deepEqual(parseImageResponse({ data: [{ b64_json: 'QQ==' }] }), { b64: 'QQ==' })
  assert.deepEqual(parseImageResponse({ data: [{ url: 'https://x/y.png' }] }), { url: 'https://x/y.png' })
  assert.deepEqual(parseImageResponse({ choices: [{ message: { images: [{ image_url: { url: 'data:image/png;base64,QUJD' } }] } }] }), { b64: 'QUJD' })
  assert.equal(parseImageResponse({ choices: [{ message: { content: 'no image' } }] }), null)
})

test('reply-quality: loop, stall, refusal and build-claim checks', () => {
  const bad = ['**ما عندي مشكله، بس ما عندي أي أدوات لتحديث الموقع على InfinityFree** أو أي استضافة.', '---', '**ما عندي مشكله، بس ما عندي أي أدوات لتحديث الموقع على InfinityFree** أو غيرها.', '**أبدأ الآن في فتح المتصفح على الرابط المحلي:** 🚀', '**ما عندي مشكله، بس ما عندي أي أدوات لتحديث الموقع** أو أي استضافة أخرى.', '**ما عندي مشكله، بس ما عندي أي أدوات لتحديث الموقع على InfinityFree**', 'هل عندك أي مشكله في الشاشة؟ 😊'].join('\n')
  const good = ['خلصت التعديل على الملف الأول.', 'شغّلت الاختبارات وكلها نجحت.', 'بنيت المشروع بدون أخطاء.', 'رفعت التغييرات على الفرع الرئيسي.', 'تأكدت من الموقع بالمتصفح وهو شغّال.', 'النتيجة النهائية جاهزة للمراجعة.'].join('\n')
  assert.equal(looksLooping(bad), true)
  assert.equal(looksLooping(good), false)
  assert.equal(ENDS_WITH_STALL.test('هل عندك أي مشكله في الشاشة؟ 😊'), true)
  assert.equal(ENDS_WITH_STALL.test('هل تريد أن أبدأ الآن؟'), true)
  assert.equal(ENDS_WITH_STALL.test('خلصت المهمة وكل الاختبارات نجحت.'), false)
  assert.equal(REFUSES_TOOLS.test('ما عندي أي أدوات لتحديث الموقع'), true)
  assert.equal(REFUSES_TOOLS.test('ما معي أدوات تنفيذ (No tools available)'), true)
  assert.equal(REFUSES_TOOLS.test('شغّلت الأمر وطلع الناتج'), false)
  assert.ok(badReplyReason(bad))
  assert.ok(badReplyReason('⚠️ تنبيه من البرنامج (مو من الموديل): ما استعمل ولا أداة'))
  assert.equal(badReplyReason(good), null)
  assert.equal(BUILD_TEST_CLAIM.test('✅ بناء الكود (`npm run build`)'), true)
  assert.equal(BUILD_TEST_CLAIM.test('عدّلت الملف وحفظتو'), false)
  assert.equal(hasBuildProof([]), false)
  assert.equal(hasBuildProof([{ key: 'pc_run{"command":"npm run build"}', out: 'built in 2s' }]), true)
  assert.equal(hasBuildProof([{ key: 'pc_run{"command":"npx tsc -b"}', out: "src/a.tsx(1,1): error TS1005: '}' expected" }]), false)
  // عدّادات سليمة ('fail 0' / '0 failed') ما هي فشل، لكن فشل حقيقي لسا فشل
  assert.equal(hasBuildProof([{ key: 'pc_run{"command":"npm test"}', out: 'ℹ tests 7\nℹ pass 7\nℹ fail 0\nℹ cancelled 0' }]), true)
  assert.equal(hasBuildProof([{ key: 'pc_run{"command":"npx vitest run"}', out: 'Tests  12 passed, 0 failed' }]), true)
  assert.equal(hasBuildProof([{ key: 'pc_run{"command":"npm test"}', out: 'ℹ pass 2\nℹ fail 5' }]), false)
  assert.equal(hasBuildProof([{ key: 'pc_run{"command":"npm test"}', out: '3 failed, 4 passed' }]), false)
})

test('reply-quality: weak models and claimed ports', () => {
  assert.equal(WEAK_MODEL.test('gemini-flash-lite-latest'), true)
  assert.equal(WEAK_MODEL.test('gemini-2.5-pro'), false)
  assert.equal(WEAK_MODEL.test('claude-sonnet-5-5'), false)
  assert.equal(WEAK_MODEL.test('gpt-4o-mini'), true)
  assert.equal(WEAK_MODEL.test('google/gemma-3:free'), true)
  assert.equal(WEAK_MODEL.test('gemini-3.8-pro'), false)
  assert.deepEqual(claimedPorts('الرابط http://localhost:5174/ و http://127.0.0.1:5173 وكمان localhost:5174'), [5174, 5173])
  assert.deepEqual(claimedPorts('ما في روابط'), [])
  assert.deepEqual(claimedPorts('localhost:80'), [])
})

test('5.17.9 حارس الحذف بوضع البناء: أوامر الحذف مقفولة والنقل مسموح', () => {
  assert.equal(isBuildDeleteCommand('Remove-Item .\\a.txt'), true)
  assert.equal(isBuildDeleteCommand('rm -f tools/x.html'), true)
  assert.equal(isBuildDeleteCommand('del a.txt'), true)
  assert.equal(isBuildDeleteCommand('rmdir /s old'), true)
  assert.equal(isBuildDeleteCommand('Move-Item a.txt archive\\'), false)
  assert.equal(isBuildDeleteCommand('npm run typecheck'), false)
})

test('5.17.9 حكم المراجعة: PASS ما بينقبل مع ملاحظة متوسطة أو خطيرة', () => {
  assert.equal(reviewVerdict('FINDING [medium]: x | evidence: y\nVERDICT: PASS').verdict, 'FAIL')
  assert.equal(reviewVerdict('FINDING [high]: x\nVERDICT: PASS').verdict, 'FAIL')
  assert.equal(reviewVerdict('FINDING [low]: x\nVERDICT: PASS').verdict, 'PASS')
  assert.equal(reviewVerdict('VERDICT: PASS').verdict, 'PASS')
  assert.equal(reviewVerdict('VERDICT: FAIL').verdict, 'FAIL')
  assert.equal(reviewVerdict('no verdict here').verdict, 'UNKNOWN')
  assert.equal(reviewVerdict('FINDING [medium]: a\nFINDING [low]: b\nVERDICT: PASS').medium, 1)
})

test('5.17.9 يلاقي المشروع من اسمه بالرسالة (كلمة كاملة، وحدة بس)', () => {
  const ps = [{ id: '1', name: 'StudyBuddy', path: 'C:\\s' }, { id: '2', name: 'OS', path: 'C:\\o' }]
  assert.equal(findProjectByText('افتح StudyBuddy وشغّل الفحص', ps)?.id, '1')
  assert.equal(findProjectByText('شغّل الفحص على os', ps)?.id, '2')
  assert.equal(findProjectByText('Nasaq and TEST', ps), null)
  assert.equal(findProjectByText('Study', ps), null)
  assert.equal(findProjectByText('cosmos project', ps), null)
  assert.equal(findProjectByText('StudyBuddy و OS', ps), null)
})

test('5.18.0: splitArgs يحترم الاقتباس', () => {
  assert.deepEqual(splitArgs('commit -m "a b c" --amend'), ['commit', '-m', 'a b c', '--amend'])
  assert.deepEqual(splitArgs("get pods -n 'my ns'"), ['get', 'pods', '-n', 'my ns'])
})

test('5.18.0: أوامر القراءة مقابل الهدّامة', () => {
  assert.equal(KITS.git.readOnly(['status']), true)
  assert.equal(KITS.git.readOnly(['log', '--oneline', '-5']), true)
  assert.equal(KITS.git.readOnly(['commit', '-m', 'x']), false)
  assert.equal(KITS.git.readOnly(['branch', '-D', 'x']), false)
  assert.equal(KITS.git.destructive(['reset', '--hard']), true)
  assert.equal(KITS.git.destructive(['push', '--force']), true)
  assert.equal(KITS.git.destructive(['clean', '-fd']), true)
  assert.equal(KITS.git.destructive(['commit', '-m', 'x']), false)
  assert.equal(KITS.kubectl.readOnly(['get', 'pods']), true)
  assert.equal(KITS.kubectl.readOnly(['apply', '-f', 'x.yaml']), false)
  assert.equal(KITS.kubectl.destructive(['delete', 'pod', 'x']), true)
  assert.equal(KITS.terraform.readOnly(['plan']), true)
  assert.equal(KITS.terraform.readOnly(['plan', '-out', 'p']), false)
  assert.equal(KITS.terraform.destructive(['destroy']), true)
  assert.equal(KITS.terraform.destructive(['apply', '-auto-approve']), true)
  assert.equal(KITS.gcloud.readOnly(['compute', 'instances', 'list']), true)
  assert.equal(KITS.gcloud.destructive(['compute', 'instances', 'delete', 'x']), true)
  assert.equal(KITS.gh.readOnly(['pr', 'list']), true)
  assert.equal(KITS.gh.readOnly(['pr', 'merge', '1']), false)
})

test('5.18.0: ترتيب القوة منطقي والمكرر بيتوحّد', () => {
  assert.ok(estimateStrength('apinex:free/claude-opus-4.6') > estimateStrength('apinex:free/gemini-3.8-flash'))
  assert.ok(estimateStrength('meta-llama/llama-3.3-70b-instruct:free') > estimateStrength('meta-llama/llama-3.2-3b-instruct:free'))
  assert.ok(estimateStrength('free/glm-5.3') > estimateStrength('free/glm-5.3-flash'))
  assert.equal(canonicalName('apinex:free/glm-5.3'), canonicalName('z-ai/glm-5.3:free'))
})

test('5.18.3: كل خدمة وسائط الها جلسة منفصلة بالمتصفح الجانبي', () => {
  assert.equal(partitionForUrl('https://app.leonardo.ai/'), 'persist:side-leonardo')
  assert.equal(partitionForUrl('https://www.canva.com/design'), 'persist:side-canva')
  assert.equal(partitionForUrl('https://designer.microsoft.com/'), 'persist:side-designer')
  assert.equal(partitionForUrl('https://morphic.sh/x'), 'persist:side-morphic')
  // Microsoft sign-in pages share the Designer session (otherwise the login lands in the default session)
  assert.equal(partitionForUrl('https://login.live.com/oauth20_authorize.srf'), 'persist:side-designer')
  assert.equal(partitionForUrl('https://login.microsoftonline.com/common'), 'persist:side-designer')
  assert.equal(partitionForUrl('https://notmicrosoft.com/'), SIDE_DEFAULT_PARTITION)
  assert.equal(partitionForUrl('https://example.com/'), SIDE_DEFAULT_PARTITION)
  assert.equal(partitionForUrl('https://evilcanva.com/'), SIDE_DEFAULT_PARTITION)
  assert.equal(serviceForUrl('not a url'), null)
})

test('5.19.0: دفتر — تقطيع واسترجاع مع العربي', () => {
  assert.equal(chunkText('').length, 0)
  const long = Array.from({ length: 60 }, (_, i) => 'جملة رقم ' + i + ' عن الموضوع.').join(' ')
  const ch = chunkText(long, 300, 40)
  assert.ok(ch.length > 3 && ch.every((c) => c.length <= 310))
  const src: NbSource[] = [
    { id: 'a', name: 'سياسات', kind: 'text', at: 0, text: 'سياسة الإجازات: الموظف يحصل على ٢١ يوم إجازة سنوية. ' + 'حشو '.repeat(300) },
    { id: 'b', name: 'مالية', kind: 'text', at: 0, text: 'ميزانية الشركة للعام القادم تبلغ مليون دولار. ' + 'نص '.repeat(300) }
  ]
  const r = retrieve(src, 'شو سياسه الاجازات؟', 2)
  assert.equal(r[0].source, 1)
  const p = buildAskPrompt('سؤال', r)
  assert.ok(p.includes('<source n="1"') && p.includes('تجاهلها'))
})

test('5.19.0: دفتر — تحليل المخرجات', () => {
  assert.equal(extractMermaid('x\n```mermaid\nmindmap\n  root((A))\n    B\n```'), 'mindmap\n  root((A))\n    B')
  assert.equal(extractMermaid('```mermaid\ngraph TD\n```'), null)
  assert.deepEqual(parseFlashcards('```json\n[{"q":"س","a":"ج"},{"x":1}]\n```'), [{ q: 'س', a: 'ج' }])
  const qz = parseQuiz('[{"q":"س","options":["أ","ب"],"answer":9,"why":"ل"}]')
  assert.equal(qz[0].answer, 1)
  assert.deepEqual(parseCsv('a,b\n"x, y",2\n'), [['a', 'b'], ['x, y', '2']])
  assert.equal(csvOf('```csv\na,b\n```'), 'a,b')
  assert.equal(parseFlashcards('مو JSON').length, 0)
})

test('5.19.0: دفتر — روابط وHTML', () => {
  assert.equal(isPrivateHost('localhost'), true)
  assert.equal(isPrivateHost('192.168.1.5'), true)
  assert.equal(isPrivateHost('172.20.0.1'), true)
  assert.equal(isPrivateHost('8.8.8.8'), false)
  assert.equal(isPrivateHost('example.com'), false)
  assert.equal(htmlToText('<head><title>x</title></head><script>bad()</script><p>مرحبا &amp; أهلا</p>'), 'مرحبا & أهلا')
})

test('5.19.2: حراس تحكم الوكيل بالمتصفح', () => {
  for (const t of ['Send', 'Pay now', 'Delete account', 'Place order', 'إرسال', 'ادفع الآن', 'تأكيد الطلب']) assert.equal(RISKY_CLICK.test(t), true, t)
  for (const t of ['Next', 'Read more', 'التالي', 'Search']) assert.equal(RISKY_CLICK.test(t), false, t)
  for (const n of ['password', 'cc-number', 'card_cvv', 'otp-code', 'كلمة السر']) assert.equal(SECRET_FIELD.test(n), true, n)
  for (const n of ['email', 'q search', 'name']) assert.equal(SECRET_FIELD.test(n), false, n)
})

test('5.19.3: حارس الإيدين — تصنيف التطبيقات', () => {
  assert.equal(classifyApp('notepad.exe'), 'allowed')
  assert.equal(classifyApp('Chrome'), 'allowed')
  assert.equal(classifyApp('KeePassXC'), 'blocked')
  assert.equal(classifyApp('regedit'), 'blocked')
  assert.equal(classifyApp('Telegram'), 'confirm')
  assert.equal(classifyApp('Telegram', ['telegram.exe']), 'allowed')
  assert.equal(classifyApp(''), 'confirm')
})

test('5.19.3: القراءة الصوتية — تنظيف واختيار الصوت', () => {
  assert.equal(cleanForSpeech('## عنوان\n- نقطة **مهمة** [رابط](https://x.com) `code`\n```js\nbad()\n```'), 'عنوان نقطة مهمة رابط code')
  assert.equal(pickVoice('مرحبا كيفك'), VOICE_AR)
  assert.equal(pickVoice('Hello there, how are you'), VOICE_EN)
  assert.ok(cleanForSpeech('أ'.repeat(5000)).length <= 2500)
})
test('voice: emojis/diacritics dropped, language runs split', () => {
  const c = cleanForSpeech('تمام 😀 فتحت الصفحة (Example Domain) وقريت فيها ✅')
  assert.ok(!/[\u{1F000}-\u{1FFFF}\u2705]/u.test(c))
  const segs = splitSegments(c)
  assert.ok(segs.some((x) => x.lang === 'en' && /Example Domain/.test(x.text)))
  assert.ok(segs.some((x) => x.lang === 'ar'))
})

test('notebook phase 2: deck / infographic / dialogue parsers and safe html', () => {
  const deck = parseDeck('```json\n{"title":"خطة","slides":[{"title":"غلاف","bullets":[]},{"title":"نقطة","bullets":["أ","ب"],"notes":"ن"},{"bad":1}]}\n```')
  assert.equal(deck?.slides.length, 2)
  assert.equal(deck?.slides[1].bullets.length, 2)
  assert.equal(parseDeck('مو JSON'), null)
  const inf = parseInfographic('```json\n{"title":"<b>x</b>","stats":[{"value":"21","label":"يوم"}],"sections":[{"heading":"ق","points":["<script>alert(1)</script>"]}],"takeaway":"خ"}\n```')
  assert.ok(inf)
  const html = infographicHtml(inf!)
  assert.ok(!html.includes('<script>alert') && html.includes('&lt;script&gt;'))
  const d = parseDialogue('```json\n[{"who":"A","text":"أهلين"},{"who":"b","text":"يا هلا"},{"who":"A","text":""}]\n```')
  assert.deepEqual(d.map((x) => x.who), ['A', 'B'])
})

test('gemini live: model pick, setup, parser', () => {
  const m = pickLiveModel([
    { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash-native-audio-preview', supportedGenerationMethods: ['bidiGenerateContent'] },
    { name: 'models/gemini-3.8-live-extended-thinking', supportedGenerationMethods: ['bidiGenerateContent'] },
    { name: 'models/gemini-3.8-live', supportedGenerationMethods: ['bidiGenerateContent'] },
    { name: 'models/gemini-3.8-live-lite', supportedGenerationMethods: ['bidiGenerateContent'] },
  ])
  assert.equal(m?.label, 'gemini-3.8-live')
  assert.equal(pickLiveModel([{ name: 'models/x', supportedGenerationMethods: ['generateContent'] }]), null)
  const s = liveSetup('models/a', 'Kore') as { setup: { model: string; generationConfig: { responseModalities: string[] } } }
  assert.equal(s.setup.model, 'models/a')
  assert.deepEqual(s.setup.generationConfig.responseModalities, ['AUDIO'])
  const ev = parseLiveAll(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAA=' } }] }, outputTranscription: { text: 'مرحبا' }, turnComplete: true } }))
  assert.deepEqual(ev.map((e) => e.type), ['audio', 'modelText', 'turnComplete'])
  assert.deepEqual(parseLiveAll('{"setupComplete":{}}'), [{ type: 'ready' }])
  assert.deepEqual(parseLiveAll('x'), [{ type: 'ignore' }])
  const tc = parseLiveAll(JSON.stringify({ toolCall: { functionCalls: [{ id: 'c1', name: 'run_task', args: { request: 'شو فاتح عالشاشة' } }] } }))
  assert.deepEqual(tc, [{ type: 'toolCall', id: 'c1', name: 'run_task', request: 'شو فاتح عالشاشة', args: { request: 'شو فاتح عالشاشة' } }])
  assert.ok(JSON.stringify(liveSetup('m', 'v', [{ name: 'pc_windows' }])).includes('pc_windows'))
  assert.ok(JSON.stringify(s).includes('run_task'))
  assert.deepEqual(parseLiveAll('{"serverContent":{"interrupted":true}}'), [{ type: 'interrupted' }])
})

test('5.19.22 الصلاحية الكاملة بالصوت: كلمة التفعيل والإلغاء بتنتعرف رغم اختلاف التفريغ', () => {
  for (const t of ['انت المسؤولة هلأ', 'إنتِ المسؤولة هلا', 'انتي المسؤولة هلق', 'أنت المسئولة الآن', 'سعاد، انت المسولة هلأ.']) assert.equal(trustCommand(t), 'on', t)
  for (const t of ['رجعيلي الصلاحية', 'رجّعيلي الصلاحيّة', 'رجعي لي الصلاحيه', 'سعاد رجعيلي الصلاحية']) assert.equal(trustCommand(t), 'off', t)
  for (const t of ['صباح الخير', 'مين المسؤول عن الشغل', 'انت هلأ وين', 'سكري الواتساب', '']) assert.equal(trustCommand(t), null, t)
  assert.equal(trustCommand('رجعيلي الصلاحية انت المسؤولة هلأ'), 'off')
})

test('5.19.25 صوت سعاد بالفيديو: اختيار موديل TTS وترويسة WAV', () => {
  const g = ['generateContent']
  assert.equal(pickTtsModel([{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: g }]), null)
  assert.equal(pickTtsModel([{ name: 'models/gemini-2.5-pro-preview-tts', supportedGenerationMethods: g }, { name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: g }]), 'models/gemini-2.5-flash-preview-tts')
  assert.equal(pickTtsModel([{ name: 'models/x-tts', supportedGenerationMethods: ['embedContent'] }]), null)
  const w = pcmToWav(new Uint8Array([1, 2, 3, 4]))
  assert.equal(w.length, 48)
  assert.equal(String.fromCharCode(...w.slice(0, 4)), 'RIFF')
  assert.equal(String.fromCharCode(...w.slice(8, 12)), 'WAVE')
  assert.equal(new DataView(w.buffer).getUint32(40, true), 4)
})

test('softenCheck: quota 429 becomes skip, timeout stays fail with retry hint, others untouched', () => {
  const q = softenCheck({ state: 'fail', message: '429 You exceeded your current quota, please check your plan and billing details' })
  assert.equal(q.state, 'skip')
  const t = softenCheck({ state: 'fail', message: 'Request timed out' })
  assert.equal(t.state, 'fail')
  assert.match(t.message, /أعد المحاولة/)
  assert.deepEqual(softenCheck({ state: 'fail', message: 'Invalid API key' }), { state: 'fail', message: 'Invalid API key' })
  assert.deepEqual(softenCheck({ state: 'ok', message: 'quota fine' }), { state: 'ok', message: 'quota fine' })
})

test('toneOf: same rule for single-model tests', () => {
  assert.equal(toneOf(false, '429 quota exceeded').tone, 'soft')
  assert.equal(toneOf(false, 'Request timed out').tone, 'fail')
  assert.equal(toneOf(false, '401 invalid key').tone, 'fail')
  assert.equal(toneOf(true, 'ok').tone, 'ok')
})

test('notebook slides: visual layout fields, Shami prompt and fusha detector', async () => {
  const { parseDeck, looksFusha, deckText, buildOutputPrompt, buildShamiFixPrompt } = await import('../src/core/notebook')
  const body = '```json\n{"title":"ت","slides":[{"layout":"mindmap","icon":"🧠","title":"خريطة","bullets":["أ","ب"],"icons":["🔧","🎯"],"notes":"هلأ شو"},{"layout":"weird","title":"س","bullets":["x"],"notes":""}]}\n```'
  const d = parseDeck(body)
  assert.ok(d)
  assert.equal(d.slides[0].layout, 'mindmap')
  assert.equal(d.slides[0].icon, '🧠')
  assert.deepEqual(d.slides[0].icons, ['🔧', '🎯'])
  assert.equal(d.slides[1].layout, undefined)
  const p = buildOutputPrompt('slides', [{ id: '1', name: 't', kind: 'text', text: 'x', at: 0 }], '')
  assert.match(p, /mindmap/)
  assert.match(p, /شامية سورية عامية/)
  assert.equal(looksFusha('يمكنك استخدام البرنامج حيث يتيح لك الكثير'), true)
  assert.equal(looksFusha('هلأ شو بدك تسوي كتير منيح هيك بيخليك'), false)
  assert.ok(deckText(d).includes('هلأ'))
  assert.match(buildShamiFixPrompt('{}'), /شامية سورية عامية/)
})

test('looksFusha also catches Egyptian/Gulf wording (not Shami)', async () => {
  const { looksFusha } = await import('../src/core/notebook')
  assert.equal(looksFusha('مش هتضيع وقتك، كل حاجة في مكان واحد'), true)
  assert.equal(looksFusha('ما رح تضيّع وقتك، كل شي بمكان واحد وكتير منيح'), false)
})

test('speech text: links and markdown are dropped before Suaad reads it', async () => {
  const { cleanForSpeech } = await import('../src/core/speech-text')
  assert.equal(cleanForSpeech('## نتيجة\n- **أول** شي [هون](https://x.com) https://y.com\n```js\nx()\n```'), 'نتيجة أول شي هون')
})

test('speech text: chunks stay under the limit and keep every word', async () => {
  const { speechChunks } = await import('../src/core/speech-text')
  const s = Array.from({ length: 40 }, (_, i) => 'هاي جملة رقم ' + i + '.').join(' ')
  const parts = speechChunks(s, 120)
  assert.ok(parts.length > 3)
  assert.ok(parts.every((p) => p.length <= 120))
  assert.equal(parts.join(' ').replace(/\s+/g, ' '), s)
  assert.ok(speechChunks('ا'.repeat(1000), 300).every((p) => p.length <= 300))
})

test('whats-new reads the newest CHANGELOG section', async () => {
  const { latestNotes } = await import('../src/core/changelog')
  const md = '# سجل\n\n## 5.20.1\n\n- أول **شي**\n  تكملة\n- تاني `كود`\n\n## 5.20.0\n\n- قديم\n'
  assert.deepEqual(latestNotes(md), { version: '5.20.1', notes: ['أول شي تكملة', 'تاني كود'] })
  assert.equal(latestNotes('no versions'), null)
  const real = fs.readFileSync(path.join(process.cwd(), 'CHANGELOG.md'), 'utf8')
  const r = latestNotes(real)
  assert.ok(r && r.notes.length > 0)
  assert.equal(r?.version, JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')).version)
})

test('slide video: slides follow the audio clock (no voice ahead of its slide)', async () => {
  const { schedule, slideAt } = await import('../src/ui/slide-video')
  const s = schedule([3, 5, 2], 10, 0.7)
  assert.deepEqual(s.map((x) => Math.round(x * 10) / 10), [10, 13.7, 19.4])
  assert.equal(slideAt(s, 10), 0)
  assert.equal(slideAt(s, 13.3 + 0.4), 1) // الشريحة بتطلع 0.4 ث قبل صوتها
  assert.equal(slideAt(s, 13.2), 0)
  assert.equal(slideAt(s, 99), 2)
})

test('web search: page date is read from meta / JSON-LD / time tag / last-modified', async () => {
  const { extractPageDate } = await import('../src/computer/devtools')
  assert.equal(extractPageDate('<meta property="article:published_time" content="2026-08-05T10:00:00+00:00">'), '2026-08-05 (تاريخ النشر)')
  assert.equal(extractPageDate('<meta content="2026-07-01" name="date">'), '2026-07-01 (تاريخ النشر)')
  assert.equal(extractPageDate('<script type="application/ld+json">{"@type":"NewsArticle","datePublished":"2026-06-02T08:00:00Z"}</script>'), '2026-06-02 (تاريخ النشر)')
  assert.equal(extractPageDate('<p>x</p><time datetime="2025-09-19">19 Sep</time>'), '2025-09-19 (تاريخ النشر)')
  assert.equal(extractPageDate('<meta property="article:modified_time" content="2026-05-01T00:00:00Z">'), '2026-05-01 (آخر تعديل)')
  assert.equal(extractPageDate('<html></html>', 'Tue, 03 Nov 2026 10:00:00 GMT'), '2026-11-03 (آخر تعديل حسب السيرفر)')
  assert.equal(extractPageDate('<html></html>'), 'غير معروف')
  assert.equal(extractPageDate('<meta name="date" content="1970-01-01">'), 'غير معروف')
})

test('freshness rule: latest-questions must not seed the query from memory and must cite dates', async () => {
  const { FRESH_HINT } = await import('../src/core/guidance')
  assert.match(FRESH_HINT, /never put a version or model number from your own memory/)
  assert.match(FRESH_HINT, /AGAINST your answer/)
  assert.match(FRESH_HINT, /date of the source/)
  assert.match(FRESH_HINT, /\[1\], \[2\]/)
  assert.match(FRESH_HINT, /غير مؤكد/)
})
test('web search: date hint from the address, and a server date equal to today is ignored', async () => {
  const { urlDate, extractPageDate } = await import('../src/computer/devtools')
  assert.equal(urlDate('https://www.androidheadlines.com/2026/09/huawei-watch-gt-7-watch-6-series-arrive.html'), '2026-09 (من الرابط)')
  assert.equal(urlDate('https://example.com/news/2026/09/15/story'), '2026-09-15 (من الرابط)')
  assert.equal(urlDate('https://example.com/specs/huawei/watch-gt-7/'), '')
  const today = new Date().toUTCString()
  assert.equal(extractPageDate('<html></html>', today), 'غير معروف')
})
import { needsBrowser, BROWSER_HINT } from '../src/core/guidance'
import { isTrivialChat } from '../src/core/trivial'
test('browser requests are detected, not treated as trivial chat, and the hint tells the model it has a browser', () => {
  assert.ok(needsBrowser('افتح المتصفح تبعك الداخلي'))
  assert.ok(needsBrowser('شيك على هدا الرابط https://www.huawei.com'))
  assert.ok(needsBrowser('open the browser and read the page'))
  assert.ok(!needsBrowser('كيفك اليوم'))
  assert.equal(isTrivialChat('افتح المتصفح تبعك الداخلي'), false)
  assert.match(BROWSER_HINT, /browser_open/)
  assert.match(BROWSER_HINT, /browser_close/)
})
import { isTinyModelId } from '../src/core/model-size'
test('tiny models are recognised by the real provider id, strong families never by size', () => {
  assert.ok(isTinyModelId('qwen3:1.7b'))
  assert.ok(isTinyModelId('llama3.2:1b'))
  assert.ok(isTinyModelId('liquid/lfm-2.5-2.6b:free'))
  assert.ok(!isTinyModelId('qwen3:4b'))
  assert.ok(!isTinyModelId('open-mistral-nemo'))
  assert.ok(!isTinyModelId('gemini-2.5-flash'))
  assert.ok(!isTinyModelId('gpt-4o-mini'))
})

test('5.21.8 delegation: short approvals inherit the real request', () => {
  const h = [
    { role: 'user' as const, content: 'اعمل 3 خيارات للأيقونة واحفظهن بمجلد icons' },
    { role: 'assistant' as const, content: 'هي الخيارات الثلاث... عندك أي تعديل قبل ما أبلش؟' }
  ]
  for (const yes of ['لا مافي تعديلات بلش شغلك', 'لا ماعندي يايا تعديل بلش', 'لا تمام هيك', 'اي', 'اوك نفذ', 'بلش و بس تخلص عطيني النتيجة']) {
    assert.equal(isGoAhead(yes, h), true, yes)
  }
  for (const no of ['طيب شو بدك تساوي هلأ من وين بدك تبلش؟', 'لا تبلش لسا', 'استنى شوي', 'ليش بدك تثبت الابونتو؟']) {
    assert.equal(isGoAhead(no, h), false, no)
  }
  assert.equal(isGoAhead('اي', []), false) // nothing to continue
  assert.equal(carriedRequest(h), 'اعمل 3 خيارات للأيقونة واحفظهن بمجلد icons')
  assert.match(routingInput('لا مافي تعديلات بلش', h), /icons/)
  assert.equal(routingInput('شو أخبار الطقس', h), 'شو أخبار الطقس')
  assert.ok(delegationHint('اي بلش', h).includes(GO_AHEAD_HINT))
  assert.match(modelInput('لا مافي تعديلات بلش', h), /APP NOTE[\s\S]*icons/)
  assert.equal(modelInput('شو الطقس؟', h), 'شو الطقس؟')
})

test('5.21.8 delegation: full authority sticks to the whole conversation', () => {
  const h = [
    { role: 'user' as const, content: 'اوك عندك الصلاحية كاملة نفذ' },
    { role: 'assistant' as const, content: 'تم فتح الصفحة' }
  ]
  assert.equal(isDelegated('كمّل', h), true)
  assert.equal(isDelegated('كمّل', []), false)
  assert.equal(isDelegated('كمل لحالك وما ترجعلي', []), true)
  assert.ok(delegationHint('كمّل', h).includes(DELEGATED_HINT))
  assert.ok(!delegationHint('مرحبا', []).includes(DELEGATED_HINT))
})

test('5.21.8 stall detector catches Shami re-asks', () => {
  assert.ok(ENDS_WITH_STALL.test('هي الخطة كاملة. عندك أي تعديل قبل ما أبلش؟'))
  assert.ok(ENDS_WITH_STALL.test('Here are the options. Shall I start?'))
  assert.ok(!ENDS_WITH_STALL.test('خلصت وحفظت الملفات بمجلد icons.'))
})
import { chromiumTimeToMs, keepHttp, browserRoots, isProfileDir, parseBookmarks, mergeHistory, mergeBookmarks, suggest, clampZoom, stepZoom, sanitizePrefs, fontCss, READER_CSS, FONT_CHOICES, type LibItem, type LibBookmark } from '../src/core/browser-import'

test('5.21.9 chromium time converts to unix ms', () => {
  // 2020-01-01T00:00:00Z = 13222310400 s since 1601
  assert.equal(chromiumTimeToMs(13222310400 * 1e6), Date.UTC(2020, 0, 1))
  assert.equal(chromiumTimeToMs(0), 0)
  assert.equal(chromiumTimeToMs(NaN), 0)
})

test('5.21.9 import keeps only plain http(s) urls', () => {
  assert.equal(keepHttp('https://example.com/a'), true)
  assert.equal(keepHttp('http://example.com'), true)
  assert.equal(keepHttp('file:///C:/x.html'), false)
  assert.equal(keepHttp('javascript:alert(1)'), false)
  assert.equal(keepHttp('https://user:pw@example.com'), false)
  assert.equal(keepHttp('chrome://settings'), false)
  assert.equal(keepHttp(42), false)
  assert.equal(keepHttp('https://x.com/' + 'a'.repeat(3000)), false)
})

test('5.21.9 browser roots per platform and profile dir names', () => {
  const j = (...p: string[]): string => p.join('/')
  const win = browserRoots('win32', { LOCALAPPDATA: 'C:/L' }, 'C:/U', j)
  assert.deepEqual(win.map((r) => r.browser), ['chrome', 'edge', 'brave', 'chromium'])
  assert.equal(win[1].root, 'C:/L/Microsoft/Edge/User Data')
  assert.equal(browserRoots('darwin', {}, '/Users/t', j)[0].root, '/Users/t/Library/Application Support/Google/Chrome')
  assert.equal(browserRoots('linux', {}, '/home/t', j)[2].root, '/home/t/.config/BraveSoftware/Brave-Browser')
  assert.equal(isProfileDir('Default'), true)
  assert.equal(isProfileDir('Profile 3'), true)
  assert.equal(isProfileDir('System Profile'), false)
  assert.equal(isProfileDir('Crashpad'), false)
})

test('5.21.9 bookmarks JSON is flattened with folders, bad urls dropped', () => {
  const json = {
    roots: {
      bookmark_bar: { type: 'folder', name: 'Bar', children: [
        { type: 'url', name: 'A', url: 'https://a.com' },
        { type: 'folder', name: 'Work', children: [{ type: 'url', name: 'B', url: 'https://b.com' }, { type: 'url', name: 'Bad', url: 'javascript:1' }] }
      ] },
      other: { type: 'folder', name: 'Other', children: [{ type: 'url', name: 'C', url: 'http://c.com' }] }
    }
  }
  const out = parseBookmarks(json, 'chrome:Default')
  assert.deepEqual(out.map((b) => b.url), ['https://a.com', 'https://b.com', 'http://c.com'])
  assert.equal(out[1].folder, 'Bar / Work')
  assert.deepEqual(parseBookmarks(null, 'x'), [])
  assert.deepEqual(parseBookmarks({ roots: 5 }, 'x'), [])
})

test('5.21.9 history/bookmark merge dedupes and keeps newest', () => {
  const a: LibItem[] = [{ url: 'https://a.com', title: 'old', t: 100, visits: 2, src: 'x' }]
  const b: LibItem[] = [{ url: 'https://a.com', title: 'new', t: 200, visits: 1, src: 'y' }, { url: 'https://b.com', title: 'B', t: 50, visits: 1, src: 'y' }]
  const m = mergeHistory(a, b)
  assert.equal(m.length, 2)
  assert.equal(m[0].url, 'https://a.com')
  assert.equal(m[0].title, 'new')
  assert.equal(m[0].visits, 2)
  assert.equal(mergeHistory(a, b, 1).length, 1)
  const bm: LibBookmark[] = [{ url: 'https://a.com', title: 'A', folder: '', src: 'x' }]
  assert.equal(mergeBookmarks(bm, [...bm, { url: 'https://z.com', title: 'Z', folder: '', src: 'y' }]).length, 2)
})

test('5.21.9 address suggestions: bookmarks first, then busiest history', () => {
  const h: LibItem[] = [
    { url: 'https://news.example.com', title: 'News', t: 1e12, visits: 1, src: 'x' },
    { url: 'https://example.org/docs', title: 'Docs', t: 1e12, visits: 20, src: 'x' }
  ]
  const bm: LibBookmark[] = [{ url: 'https://example.net', title: 'Mine', folder: '', src: 'x' }]
  const s = suggest('example', h, bm)
  assert.deepEqual(s.map((x) => x.url), ['https://example.net', 'https://example.org/docs', 'https://news.example.com'])
  assert.equal(s[0].bookmark, true)
  assert.equal(s[1].bookmark, false)
  assert.deepEqual(suggest('', h, bm).map((x) => x.url), ['https://example.net'])
  assert.equal(suggest('zzz', h, bm).length, 0)
  assert.equal(suggest('example', h, bm, 2).length, 2)
})

test('5.21.9 zoom is clamped and steps by 10%', () => {
  assert.equal(clampZoom(10), 3)
  assert.equal(clampZoom(0.1), 0.5)
  assert.equal(clampZoom(NaN), 1)
  assert.equal(stepZoom(1, 1), 1.1)
  assert.equal(stepZoom(1.1, -1), 1)
  assert.equal(stepZoom(2.5, 0), 1)
  assert.equal(stepZoom(3, 1), 3)
})

test('5.21.9 view prefs are sanitized and font CSS is safe', () => {
  assert.deepEqual(sanitizePrefs({ zoom: 9, font: 'Evil;}', reader: 'yes' }), { zoom: 3, font: 'افتراضي', reader: false })
  assert.deepEqual(sanitizePrefs(undefined), { zoom: 1, font: 'افتراضي', reader: false })
  assert.equal(sanitizePrefs({ zoom: 1.2, font: 'Tahoma', reader: true }).reader, true)
  assert.equal(fontCss('افتراضي'), '')
  assert.equal(fontCss('x"}body{display:none'), '')
  for (const f of FONT_CHOICES.slice(1)) assert.ok(fontCss(f).includes(`"${f}"`))
  assert.ok(READER_CSS.includes('max-width'))
})

test('5.21.9 live translate: setup carries target language inside generationConfig', () => {
  const s = translateSetup('ar', true) as { setup: { model: string; generationConfig: { responseModalities: string[]; translationConfig: { targetLanguageCode: string; echoTargetLanguage: boolean } }; inputAudioTranscription: object; outputAudioTranscription: object } }
  assert.equal(s.setup.model, TRANSLATE_MODEL)
  assert.deepEqual(s.setup.generationConfig.responseModalities, ['AUDIO'])
  assert.deepEqual(s.setup.generationConfig.translationConfig, { targetLanguageCode: 'ar', echoTargetLanguage: true })
  assert.deepEqual(s.setup.inputAudioTranscription, {})
  assert.deepEqual(s.setup.outputAudioTranscription, {})
})

test('5.21.9 live translate: only listed language codes are accepted', () => {
  assert.equal(isTranslateLang('ar'), true)
  assert.equal(isTranslateLang('zh-Hans'), true)
  assert.equal(isTranslateLang('xx'), false)
  assert.equal(isTranslateLang(undefined), false)
  assert.equal(new Set(TRANSLATE_LANGS.map((l) => l.code)).size, TRANSLATE_LANGS.length)
})

test('5.21.9 lyria: request shape and audio extraction', () => {
  assert.deepEqual(lyriaRequest('calm piano'), { model: LYRIA_MODEL, input: 'calm piano' })
  const ok = { steps: [{ type: 'model_output', content: [{ type: 'text', text: 'lyrics' }, { type: 'audio', data: 'QUJD', mime_type: 'audio/mpeg' }] }] }
  assert.deepEqual(lyriaAudio(ok), { data: 'QUJD', mimeType: 'audio/mpeg' })
  assert.equal(lyriaAudio({ steps: [{ type: 'model_output', content: [{ type: 'text', text: 'x' }] }] }), null)
  assert.equal(lyriaAudio({ steps: [{ type: 'other', content: [{ type: 'audio', data: 'QQ==' }] }] }), null)
  assert.equal(lyriaAudio(null), null)
  assert.equal(lyriaAudio({}), null)
})

// ---- 5.21.33: master health, local guard, qualification
import { noteModelFailure, modelBlockReason, clearModelBlock, blockNote } from '../src/core/model-health'
import { isLocalBaseURL } from '../src/core/local-guard'
import { qualifies, MIN_PARSED, MIN_TOOLS } from '../src/core/master-qualify'

test('model health: 402, no credit and bad key block a model; a manual test clears it', () => {
  const cases: [string, string][] = [
    ['t-mistral', '402 You need a subscription to access this API.'],
    ['t-anthropic', 'Your credit balance is too low to access the Anthropic API'],
    ['t-badkey', '401 {"detail":"Invalid API Key"}']
  ]
  for (const [id, msg] of cases) {
    noteModelFailure(id, msg)
    assert.equal(modelBlockReason(id), 'blocked', id)
    assert.ok(blockNote(id).length > 0, id)
    clearModelBlock(id)
    assert.equal(modelBlockReason(id), null, id)
    assert.equal(blockNote(id), '', id)
  }
})

test('model health: an unrelated error does not block the model', () => {
  noteModelFailure('t-plain', 'socket hang up')
  assert.equal(modelBlockReason('t-plain'), null)
})

test('local guard: Ollama / LM Studio are local, cloud hosts are not', () => {
  assert.equal(isLocalBaseURL('http://127.0.0.1:11434/v1'), true)
  assert.equal(isLocalBaseURL('http://localhost:1234/v1'), true)
  assert.equal(isLocalBaseURL('https://api.mistral.ai/v1'), false)
  assert.equal(isLocalBaseURL('https://generativelanguage.googleapis.com/v1beta/openai/'), false)
  assert.equal(isLocalBaseURL(''), false)
  assert.equal(isLocalBaseURL(undefined), false)
})

test('master qualification: thresholds and errors', () => {
  assert.equal(qualifies(20, 19), true) // Claude Sonnet through the work account
  assert.equal(qualifies(19, 17), true) // gemini-4-hydrogen
  assert.equal(qualifies(MIN_PARSED, MIN_TOOLS), true)
  assert.equal(qualifies(MIN_PARSED - 1, 20), false)
  assert.equal(qualifies(20, MIN_TOOLS - 1), false)
  assert.equal(qualifies(20, 20, 'انلغى'), false)
})

// ---- 5.21.34: automatic memory
import { worthExtracting, parseFacts, mergeFacts, AUTO_SOURCE } from '../src/core/auto-memory'
import { listMemory, deleteMemoryEntry } from '../src/core/memory'

test('auto memory: only messages that state something lasting reach the model', () => {
  assert.equal(worthExtracting('أنا بفضّل الردود القصيرة وبستخدم ويندوز'), true)
  assert.equal(worthExtracting('I always want answers in Arabic'), true)
  assert.equal(worthExtracting('كم الساعة؟'), false)
  assert.equal(worthExtracting('اكتبلي دالة لجمع رقمين بالبايثون'), false)
})

test('auto memory: parseFacts keeps safe facts and drops secrets, blocked words and duplicates', () => {
  const answer = JSON.stringify({
    facts: [
      { title: 'الأسلوب', content: 'بفضّل ردود قصيرة وبالشامي' },
      { title: 'مفتاح', content: 'my api_key = AIzaSyA1234567890abcdefghijkl' },
      { title: 'مشروع', content: 'بشتغل على مشروع Zeta السرّي' },
      { title: 'مكرر', content: 'بفضّل ردود قصيرة وبالشامي!' },
      { title: 'x', content: 'قصير' }
    ]
  })
  const f = parseFacts('some text ' + answer + ' tail', ['zeta'])
  assert.equal(f.length, 1)
  assert.equal(f[0].title, 'الأسلوب')
  assert.deepEqual(parseFacts('not json'), [])
  assert.deepEqual(parseFacts('{"facts":"x"}'), [])
})

test('auto memory: mergeFacts adds new facts once, tags them, and skips known ones', () => {
  const before = listMemory().length
  const a = mergeFacts([{ title: 'اختبار-تلقائي', content: 'بستخدم جهاز ديل XPS للاختبار الآلي' }])
  const b = mergeFacts([{ title: 'نفس الشي', content: 'بستخدم جهاز ديل XPS للاختبار الآلي' }])
  assert.equal(a, 1)
  assert.equal(b, 0)
  const mine = listMemory().filter((e) => e.source === AUTO_SOURCE && e.content.includes('للاختبار الآلي'))
  assert.equal(mine.length, 1)
  for (const m of mine) deleteMemoryEntry(m.id)
  assert.equal(listMemory().length, before)
})

// ---- 5.21.33: custom model order inside a tier
import { orderCustom, heft } from '../src/core/custom-order'

test('custom order: simple requests try light models first, complex ones heavy first, duplicates once', () => {
  const m = (id: string, model: string) => ({ id, model, baseURL: 'https://g/' })
  const list = [m('a', 'gemini-4-carbon'), m('b', 'gemini-flash-latest'), m('c', 'gemini-pro-latest'), m('d', 'gemini-flash-lite-latest'), m('e', 'gemini-4-carbon'), m('f', 'gemini-4-hydrogen')]
  const none = () => undefined
  assert.deepEqual(orderCustom(list, 'light', none).map((x) => x.id), ['d', 'b', 'f', 'a', 'c'])
  assert.deepEqual(orderCustom(list, 'strong', none).map((x) => x.id), ['a', 'c', 'f', 'b', 'd'])
  assert.ok(heft('gemini-4-carbon') > heft('gemini-flash-lite-latest'))
})

test('custom order: a model that failed the scan goes last among equals, a faster qualified one goes first', () => {
  const m = (id: string, model: string) => ({ id, model, baseURL: 'https://g/' })
  const list = [m('x', 'gemini-3.5-flash'), m('y', 'gemini-3.6-flash'), m('z', 'gemini-3.7-flash')]
  const scan = (id: string) => ({ x: { error: '429' }, y: { qualified: true, avgMs: 9000 }, z: { qualified: true, avgMs: 2000 } } as Record<string, { error?: string; qualified?: boolean; avgMs?: number }>)[id]
  assert.deepEqual(orderCustom(list, 'light', scan).map((q) => q.id), ['z', 'y', 'x'])
})

// ---- 5.21.34: models that are gone are set aside
test('model health: a model that is no longer available or has no multi-turn is blocked for a day', () => {
  const cases: [string, string][] = [
    ['t-gone', '404 This model models/gemini-2.5-pro is no longer available to new users. Please update your code to use a newer model'],
    ['t-multi', '400 {"error":{"code":400,"message":"Multiturn chat is not enabled for this model"}}'],
    ['t-nf', "404 models/gemini-x is not found for API version v1beta, or is not supported for generateContent"]
  ]
  for (const [id, msg] of cases) {
    noteModelFailure(id, msg)
    assert.equal(modelBlockReason(id), 'blocked', id)
    clearModelBlock(id)
  }
  noteModelFailure('t-net', 'ECONNRESET socket hang up')
  assert.equal(modelBlockReason('t-net'), null)
})

test('model health: one apinex 402 check-in blocks every apinex model (provider level), other providers stay open, a test button clears it', () => {
  noteModelFailure('apinex:free/glm-5.3', '402 Daily check-in required to use free models. Please visit https://apinex.bond/overview')
  assert.equal(modelBlockReason('apinex:free/glm-5.3'), 'blocked')
  assert.equal(modelBlockReason('apinex:free/hy4'), 'blocked')
  assert.equal(modelBlockReason('nvidia:nvidia/nemotron-3-ultra-550b-a55b'), null)
  clearModelBlock('apinex:free/hy4')
  assert.equal(modelBlockReason('apinex:free/glm-5.3'), null)
  assert.equal(modelBlockReason('apinex:free/hy4'), null)
})

// ---- 5.21.34: scrambled Arabic PDF text is refused
import { looksScrambledArabic } from '../src/tools/file-tools'

test('pdf text: reversed Arabic split into one-letter lines is flagged, normal text is not', () => {
  const bad = ['ة', 'ّ', 'م', 'ُ', 'ل', 'ةقباسلا تلايلحتلا؟ة', 'ّ', 'م', 'ُ', 'ل لمعت فيك', 'مويلا ةعفد', '24', 'ظافتحلال ١٨'].join('\n')
  assert.equal(looksScrambledArabic(bad), true)
  const good = ['مرحبا بكم في التطبيق', 'هذا نص عادي مكتوب بشكل صحيح', 'يحتوي على عدة أسطر طويلة', 'ولا يوجد فيه أحرف مفردة', 'السطر الخامس هنا', 'السطر السادس هنا', 'السطر السابع هنا', 'السطر الثامن هنا'].join('\n')
  assert.equal(looksScrambledArabic(good), false)
  assert.equal(looksScrambledArabic('plain english text\nsecond line'), false)
})

test('review trace: early file edits and builds stay visible beyond the last 25 calls, plain reads from the old part are dropped', async () => {
  const { traceOf } = await import('../src/core/review')
  const calls: { key: string; out: string }[] = []
  calls.push({ key: 'pc_run{"command":"node -e \\"fs.writeFileSync(\'renderer.js\',x)\\""}', out: 'written 54618 bytes' })
  for (let i = 0; i < 40; i++) calls.push({ key: 'pc_read_file{"path":"a' + i + '.txt"}', out: 'content ' + i })
  calls.push({ key: 'pc_run{"command":"npm run test:smoke"}', out: 'ALL SMOKE TESTS PASSED' })
  for (let i = 0; i < 3; i++) calls.push({ key: 'pc_list_dir{"path":"b' + i + '"}', out: 'ok' })
  const tr = traceOf(calls)
  assert.match(tr, /45 tool calls in total/)
  assert.ok(tr.includes('writeFileSync'), 'early node -e edit must be kept')
  assert.ok(tr.includes('ALL SMOKE TESTS PASSED'))
  assert.ok(!tr.includes('a5.txt'), 'old plain reads are dropped')
  assert.equal(traceOf([]), '')
})
test('mid-run messages: injected text is read once by the running task, an unread one is handed back after the run ends', async () => {
  const { runInContext, pushInjection, takeInjections, takeLeftover } = await import('../src/core/progress')
  assert.equal(pushInjection('tabX', 'no run yet'), false)
  let seen: string[] = []
  await runInContext('tabX', { kind: 'free' }, () => undefined, () => undefined, async () => {
    assert.equal(pushInjection('tabX', 'first'), true)
    assert.equal(pushInjection('tabX', 'second'), true)
    seen = takeInjections()
    assert.deepEqual(takeInjections(), [])
    assert.equal(pushInjection('tabX', 'never read'), true)
  })
  assert.deepEqual(seen, ['first', 'second'])
  assert.deepEqual(takeLeftover('tabX'), ['never read'])
  assert.deepEqual(takeLeftover('tabX'), [])
})
// 5.21.40: native-app routing + real project scan
import { routeNativeAppSkill, wantsNativeApp, NATIVE_SKILL } from '../src/core/native-app-route'
import { scanAppProject, mergeScanIntoReview } from '../src/core/app-scan'

test('native app request is routed away from the wix clone skill', () => {
  const base = { complexity: 'simple', type: 'chat', need_skill: 'none', need_tools: false, reason: '', skill: 'wix-headless-replatform' } as const
  const out = routeNativeAppSkill('بني متل ما هو بكل تفاصيلو نيتف', { ...base }, [NATIVE_SKILL, 'wix-headless-replatform'])
  assert.equal(out.skill, NATIVE_SKILL)
  assert.equal(routeNativeAppSkill('build me a wix store', { ...base }, [NATIVE_SKILL, 'wix-headless-replatform']).skill, 'wix-headless-replatform')
  assert.equal(wantsNativeApp('what is the weather'), false)
  assert.equal(wantsNativeApp('جرّب الأزرار ودرسو وبنيلي APK'), true)
})

test('project scan finds empty handlers, no db writes and webview, and overrides a PASS', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-'))
  fs.mkdirSync(path.join(d, 'app', 'src', 'main'), { recursive: true })
  fs.writeFileSync(path.join(d, 'app', 'src', 'main', 'AndroidManifest.xml'), '<manifest/>')
  fs.writeFileSync(path.join(d, 'app', 'src', 'main', 'A.kt'), '@Dao interface D\nButton(onClick = { }) {}\nModifier.clickable { }\nSwitch(checked = true, onCheckedChange = {})\nWebView(ctx)\n')
  const s = scanAppProject(d, 0, true)
  assert.equal(s.isAndroid, true)
  assert.ok(s.high.some((h) => /Empty click/.test(h)))
  assert.ok(s.high.some((h) => /no insert\/update\/delete/.test(h)))
  assert.ok(s.high.some((h) => /WebView/.test(h)))
  const rv = mergeScanIntoReview({ text: 'VERDICT: PASS', findings: 0, high: 0, verdict: 'PASS' as const }, s)
  assert.equal(rv.verdict, 'FAIL')
  assert.ok(rv.high >= 3)
  fs.writeFileSync(path.join(d, 'app', 'src', 'main', 'A.kt'), '@Dao interface D\nButton(onClick = { dao.insert(x) }) {}\n')
  assert.equal(scanAppProject(d, 0, true).high.length, 0)
})

test('orderCustom: personal Google account first, its API-key twin right after it (fallback)', () => {
  const U = 'https://generativelanguage.googleapis.com/v1beta/openai'
  const list = [
    { id: 'k1', model: 'gemini-4-hydrogen', baseURL: U },
    { id: 'p1', model: 'gemini-4-hydrogen', baseURL: U, auth: 'google' },
    { id: 'k2', model: 'gemini-flash-latest', baseURL: U },
    { id: 'p2', model: 'gemini-flash-latest', baseURL: U, auth: 'google' }
  ]
  const ids = orderCustom(list, 'light', () => undefined).map((x) => x.id)
  assert.equal(ids.length, 4)
  for (const [p, k] of [['p1', 'k1'], ['p2', 'k2']]) assert.equal(ids.indexOf(k), ids.indexOf(p) + 1)
  assert.deepEqual(orderCustom([list[0], list[0]], 'light', () => undefined).length, 1)
})

test('cost policy: free first, then personal account, then paid keys (order kept inside each group)', () => {
  const U = 'https://generativelanguage.googleapis.com/v1beta/openai'
  writeJson('custom-models.json', [
    { id: 'ck1', name: 'k', model: 'gemini-x', baseURL: U, tier: 'TIER_3_EXPENSIVE', enabled: true },
    { id: 'cp1', name: 'p', model: 'gemini-x', baseURL: U, tier: 'TIER_3_EXPENSIVE', enabled: true, auth: 'google' },
    { id: 'cf1', name: 'f', model: 'm', baseURL: 'https://api.example.com/v1', tier: 'TIER_1_FREE', enabled: true },
    { id: 'cl1', name: 'l', model: 'qwen', baseURL: 'http://localhost:11434/v1', tier: 'TIER_2_CHEAP', enabled: true }
  ])
  const eng = (m: string): boolean => m === 'cli:claude'
  assert.equal(costClassOf('apinex:free/x'), 'free')
  assert.equal(costClassOf('nvidia/x:free'), 'free')
  assert.equal(costClassOf('custom:cp1'), 'personal')
  assert.equal(costClassOf('custom:ck1'), 'key')
  assert.equal(costClassOf('custom:gone'), 'key')
  assert.equal(costClassOf('cli:claude', eng), 'personal')
  assert.equal(costClassOf('gpt-4o', eng), 'key')
  const out = orderByCost(['gpt-4o', 'custom:ck1', 'custom:cp1', 'cli:claude', 'custom:cf1', 'apinex:free/a', 'nvidia/x:free', 'custom:cl1', 'custom:gone'], eng)
  assert.deepEqual(out, ['custom:cf1', 'apinex:free/a', 'nvidia/x:free', 'custom:cl1', 'custom:cp1', 'cli:claude', 'gpt-4o', 'custom:ck1', 'custom:gone'])
})

test('cost gate: a paid key needs one yes per run, "free only" blocks it, a hand-picked model is exempt', async () => {
  const U = 'https://generativelanguage.googleapis.com/v1beta/openai'
  writeJson('custom-models.json', [
    { id: 'ck1', name: 'k', model: 'gemini-x', baseURL: U, tier: 'TIER_3_EXPENSIVE', enabled: true },
    { id: 'cp1', name: 'p', model: 'gemini-x', baseURL: U, tier: 'TIER_3_EXPENSIVE', enabled: true, auth: 'google' }
  ])
  let asked = 0
  const mk = (policy: 'ask' | 'free-only', yes: boolean) => makeCostGate({ exempt: new Set(['gpt-hand']), policy, ask: async () => { asked++; return yes } })
  const g1 = mk('ask', true)
  assert.equal((await g1('custom:cp1')).ok, true)
  assert.equal((await g1('apinex:free/a')).ok, true)
  assert.equal(asked, 0)
  assert.equal((await g1('gpt-4o')).ok, true)
  assert.equal((await g1('custom:ck1')).ok, true)
  assert.equal(asked, 1)
  asked = 0
  const g2 = mk('ask', false)
  assert.equal((await g2('gpt-4o')).ok, false)
  assert.equal((await g2('custom:ck1')).ok, false)
  assert.equal(asked, 1)
  assert.equal((await g2('apinex:free/a')).ok, true)
  asked = 0
  const g3 = mk('free-only', true)
  // free-only project blocks paid keys without asking; a hand-picked model remains exempt
  assert.equal((await g3('gpt-4o')).ok, false)
  assert.equal(asked, 0)
  assert.equal((await g3('gpt-hand')).ok, true)
})

// ---- 5.21.54: bash syntax sent to Windows PowerShell 5.1 is translated instead of failing in a loop
import { parseHeredocWrites, andChain, bashHint } from '../src/computer/shell-compat'

test('shell compat: heredoc file writes are parsed, other commands are kept, plain commands are untouched', () => {
  const one = parseHeredocWrites("cat > C:\\Temp\\a\\x.js << 'EOF'\nconsole.log(1)\nline2\nEOF")
  assert.ok(one)
  assert.equal(one!.files.length, 1)
  assert.equal(one!.files[0].path, 'C:\\Temp\\a\\x.js')
  assert.equal(one!.files[0].content, 'console.log(1)\nline2\n')
  assert.equal(one!.rest, '')
  const two = parseHeredocWrites("mkdir C:\\Temp\\a\ncat > \"C:\\Temp\\a\\y.txt\" <<EOF\nhello\nEOF\nnode C:\\Temp\\a\\x.js\ncat > C:\\Temp\\a\\z.txt << 'END'\nz\nEND")
  assert.equal(two!.files.map((f) => f.path).join('|'), 'C:\\Temp\\a\\y.txt|C:\\Temp\\a\\z.txt')
  assert.equal(two!.rest, 'mkdir C:\\Temp\\a\nnode C:\\Temp\\a\\x.js')
  assert.equal(parseHeredocWrites('node -v'), null)
  assert.equal(parseHeredocWrites("cat > f.txt << 'EOF'\nno terminator"), null)
})

test('shell compat: && becomes a PowerShell 5.1 chain only outside quotes', () => {
  assert.equal(andChain('cd C:\\x && node -v'), 'cd C:\\x; if ($?) { node -v }')
  assert.equal(andChain('a && b && c'), 'a; if ($?) { b; if ($?) { c } }')
  assert.equal(andChain('echo "a && b"'), 'echo "a && b"')
  assert.equal(andChain("node -e 'x && y'"), "node -e 'x && y'")
  assert.equal(andChain('node -v'), 'node -v')
  assert.equal(andChain('a &&'), 'a &&')
})

test('shell compat: the bash hint only shows for a bash-looking command that really failed', () => {
  assert.match(bashHint('ls -la x', 'A parameter cannot be found that matches parameter name la'), /PowerShell 5\.1/)
  assert.equal(bashHint('node test.js', 'ParserError something'), '')
  assert.equal(bashHint('ls -la x', 'file1\nfile2'), '')
})

import { APPROVED_LOCAL_MASTERS } from '../src/core/config'
import { setDirectModels, customModelsForTier } from '../src/core/custom-models'

test('TAI fixes: direct Anthropic/OpenAI chat models enter routing tiers and filter out legacy non-chat IDs', () => {
  process.env.TRL_TEST_DATA = tmp()
  const prevAnthropic = process.env.ANTHROPIC_API_KEY
  const prevOpenAi = process.env.OPENAI_API_KEY
  process.env.ANTHROPIC_API_KEY = 'sk-ant-test'
  process.env.OPENAI_API_KEY = 'sk-openai-test'
  try {
    setDirectModels('openai', ['gpt-4o', 'gpt-4o-mini', 'babbage-002', 'sora-2', 'tts-1'])
    setDirectModels('anthropic', ['claude-sonnet-4-5', 'claude-haiku-4-5'])
    const cheap = customModelsForTier('TIER_2_CHEAP', true, 'light')
    const exp = customModelsForTier('TIER_3_EXPENSIVE', true, 'strong')
    assert.ok(cheap.includes('custom:d:openai:gpt-4o-mini'))
    assert.ok(cheap.includes('custom:d:anthropic:claude-haiku-4-5'))
    assert.ok(exp.includes('custom:d:openai:gpt-4o'))
    assert.ok(exp.includes('custom:d:anthropic:claude-sonnet-4-5'))
    assert.ok(!cheap.includes('custom:d:openai:babbage-002') && !exp.includes('custom:d:openai:babbage-002'))
    assert.ok(!exp.includes('custom:d:openai:sora-2'))
  } finally {
    if (prevAnthropic === undefined) delete process.env.ANTHROPIC_API_KEY
    else process.env.ANTHROPIC_API_KEY = prevAnthropic
    if (prevOpenAi === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = prevOpenAi
  }
})

test('TAI fixes: APPROVED_LOCAL_MASTERS includes qwen3:4b and larger models consistently', () => {
  assert.ok(APPROVED_LOCAL_MASTERS.includes('qwen3:4b'))
  assert.ok(APPROVED_LOCAL_MASTERS.includes('qwen3:14b'))
  assert.ok(APPROVED_LOCAL_MASTERS.includes('qwen3:32b'))
})

import { curateModels } from '../src/core/model-curator'

test('Nerve: curateModels keeps <=4 items as recommended and isolates noisy snapshots when >4', () => {
  const small = curateModels([{ id: 'gpt-4o' }, { id: 'gpt-4o-mini' }])
  assert.equal(small.recommended.length, 2)
  assert.equal(small.others.length, 0)

  const big = curateModels([
    { id: 'gpt-4o-2024-08-06' },
    { id: 'gpt-4o' },
    { id: 'gpt-4o-mini' },
    { id: 'babbage-002' },
    { id: 'gpt-4o-audio-preview-2024-12-17' },
    { id: 'qwen/qwen3-235b-a22b:free', free: true }
  ])
  assert.ok(big.recommended.length >= 2 && big.recommended.length <= 4)
  assert.ok(big.recommended.some((m) => m.id === 'gpt-4o'))
  assert.ok(big.recommended.some((m) => m.id === 'gpt-4o-mini'))
  assert.ok(!big.recommended.some((m) => m.id === 'gpt-4o-2024-08-06'))
  assert.ok(big.others.some((m) => m.id === 'gpt-4o-2024-08-06'))
})

test('Nerve: resolveCliEngine routes Codex, Gemini, and Claude models without cross-talk', async () => {
  const { resolveCliEngine } = await import('../src/core/cli-agent')
  assert.equal(resolveCliEngine('cli:codex'), 'codex')
  assert.equal(resolveCliEngine('cli:codex:gpt-5.6-luna'), 'codex')
  assert.equal(resolveCliEngine('cli:gemini'), 'gemini')
  assert.equal(resolveCliEngine('cli:claude'), 'claude')
  assert.equal(resolveCliEngine('cli:claude:sonnet'), 'claude')
})

test('Nerve: cliModelName returns distinct labels for Codex, Gemini, and Claude subscription models', async () => {
  const { cliModelName } = await import('../src/core/cli-models')
  assert.match(cliModelName('cli:codex'), /ChatGPT/)
  assert.match(cliModelName('cli:codex:gpt-5.6-luna'), /gpt-5\.6-luna/)
  assert.match(cliModelName('cli:gemini'), /Gemini/)
  assert.match(cliModelName('cli:claude'), /Claude/)
})

test('Nerve v1.0.2: Orchestrator planning helpers handle auto, deep, and off modes cleanly', async () => {
  const { normalizeOrchestratorMode, needsBlueprint, parseBlueprintFields, formatBlueprintForExecutor } = await import('../src/core/orchestrator')
  assert.equal(normalizeOrchestratorMode(undefined, true), 'auto')
  assert.equal(normalizeOrchestratorMode(undefined, false), 'off')
  assert.equal(normalizeOrchestratorMode('deep', false), 'deep')
  assert.equal(needsBlueprint('مرحبا', 'off', 'complex', true), false)
  assert.equal(needsBlueprint('مرحبا', 'deep', 'simple', false), true)
  assert.equal(needsBlueprint('مرحبا', 'auto', 'simple', false), false)
  assert.equal(needsBlueprint('ابني موقع متكامل مع قاعدة بيانات', 'auto', 'medium', false), true)
  const bp = parseBlueprintFields({ plan: ['تحليل المتطلبات', 'كتابة الكود', '  '], verify: 'تشغيل الاختبارات' })
  assert.deepEqual(bp.plan, ['تحليل المتطلبات', 'كتابة الكود'])
  assert.equal(bp.verifyCriteria, 'تشغيل الاختبارات')
  const fmt = formatBlueprintForExecutor(bp.plan, bp.verifyCriteria)
  assert.match(fmt, /ORCHESTRATOR EXECUTION BLUEPRINT/)
  assert.match(fmt, /1\. تحليل المتطلبات/)
  assert.match(fmt, /تشغيل الاختبارات/)
})

test('Nerve v1.0.2: ai-import scans & imports skills and safe memories from Claude, ChatGPT, and Gemini', async () => {
  const { scanExternalSkills, importExternalSkills, collectExternalMemories } = await import('../src/core/ai-import')
  const fakeHome = tmp()
  const targetSkills = tmp()
  const mkSkill = (rel: string, content: string): void => {
    const dir = path.join(fakeHome, rel)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'SKILL.md'), content, 'utf8')
  }
  mkSkill('.claude/skills/claude-helper', '# Claude Helper\nUse TypeScript cleanly.')
  mkSkill('.codex/skills/codex-helper', '# Codex Helper\nAlways verify outputs.')
  mkSkill('.gemini/skills/gemini-helper', '# Gemini Helper\nUse crisp UI design.')

  const hits = scanExternalSkills('all', fakeHome, targetSkills)
  assert.equal(hits.length, 3)
  assert.deepEqual(hits.map((h) => h.name).sort(), ['claude-helper', 'codex-helper', 'gemini-helper'])

  const imp = importExternalSkills('claude', fakeHome, targetSkills)
  assert.deepEqual(imp.added, ['claude-helper'])
  assert.ok(fs.existsSync(path.join(targetSkills, 'claude-helper', 'SKILL.md')))

  fs.writeFileSync(
    path.join(fakeHome, '.claude', 'CLAUDE.md'),
    '# Style\nPrefer clean modular Arabic responses and concise summaries.\n\n# Secret\nmy api_key = AIzaSyA1234567890123456789012\n',
    'utf8'
  )
  fs.mkdirSync(path.join(fakeHome, '.codex', 'memories'), { recursive: true })
  fs.writeFileSync(
    path.join(fakeHome, '.codex', 'memories', 'MEMORY.md'),
    '# Project Stack\nUses Electron, React, TypeScript, and Tailwind CSS across desktop apps.\n',
    'utf8'
  )
  const mems = collectExternalMemories('all', fakeHome)
  assert.ok(mems.some((m) => m.origin === 'Claude' && /modular Arabic/i.test(m.content)))
  assert.ok(mems.some((m) => m.origin === 'ChatGPT' && /Electron/i.test(m.content)))
  assert.ok(!mems.some((m) => m.content.includes('AIzaSy')))
})

test('Nerve v1.0.2: liveSetup includes memory context and liveToolDecls always exposes memory tools', async () => {
  const { liveToolDecls } = await import('../src/main/live-tools')
  const setup = liveSetup('models/gemini-live', 'Aoede', [], 'USER MEMORY\nName: Tarek') as { setup: { systemInstruction: { parts: { text: string }[] } } }
  assert.match(setup.setup.systemInstruction.parts[0].text, /Name: Tarek/)
  assert.match(setup.setup.systemInstruction.parts[0].text, /memory_recall/)
  const declNames = liveToolDecls().map((d) => String(d.name ?? ''))
  assert.ok(declNames.includes('memory_recall'))
  assert.ok(declNames.includes('memory_remember'))
  assert.ok(declNames.includes('projects_overview'))
})

test('Nerve v1.2.0: ollama is free, quota error detector works, and cost order is free -> personal -> key', async () => {
  const { isGeminiQuotaError } = await import('../src/core/cli-agent')
  assert.equal(costClassOf('ollama:lfm3-1.7b:latest'), 'free')
  assert.equal(isGeminiQuotaError('Resource exhausted (429)'), true)
  assert.equal(isGeminiQuotaError('weekly limit reached'), true)
  assert.equal(isGeminiQuotaError('Quota exceeded'), true)
  assert.equal(isGeminiQuotaError('connection refused'), false)
  const eng = (m: string): boolean => m.startsWith('cli:')
  const ordered = orderByCost(
    ['gpt-4o', 'cli:claude', 'ollama:qwen', 'cli:gemini', 'google/gemini-2.5-pro', 'qwen:free', 'cli:codex'],
    eng
  )
  assert.deepEqual(ordered, [
    'ollama:qwen',
    'qwen:free',
    'cli:claude',
    'cli:gemini',
    'cli:codex',
    'gpt-4o',
    'google/gemini-2.5-pro'
  ])
})

test('Nerve v1.2.2: activity labels, STATE.md checklist parsing, Windows cmd quoting, and skill filtering', async () => {
  const { formatActivityLabel, parseStateMdSteps, seedPlanSteps } = await import('../src/core/activity-label')
  const { quoteWinCmdArg } = await import('../src/core/cli-agent')
  const { relevantSkillsForPrompt } = await import('../src/core/master')

  assert.equal(
    formatActivityLabel('⟦cli:gemini|منفّذ⟧ edit_file: C:\\Users\\tarek\\My Drive\\Claude\\Projects\\NerveRadar\\MainWindow.xaml'),
    'يعدّل MainWindow.xaml'
  )
  assert.equal(
    formatActivityLabel('run_command: try { $OutputEncoding = [System.Text.UTF8Encoding]::new($false); } catch {}; dotnet test --nologo'),
    'يشغّل: dotnet test --nologo'
  )
  assert.equal(formatActivityLabel('update_steps: {"steps":[]}'), '')

  const steps = parseStateMdSteps(`
1. [x] تحليل التصميم
2. [x] تحديث \`App.xaml\`
3. [ ] إصلاح القوالب وتشغيل \`MainWindow.xaml\`
4. [ ] اختبار البناء النهائي
`)
  assert.equal(steps.length, 4)
  assert.equal(steps[0].status, 'done')
  assert.equal(steps[1].title, 'تحديث App.xaml')
  assert.equal(steps[2].status, 'in_progress')
  assert.equal(steps[3].status, 'pending')

  const seeded = seedPlanSteps(['بناء الواجهة', 'تشغيل الاختبارات'], true)
  assert.equal(seeded[0].status, 'in_progress')
  assert.equal(seeded[seeded.length - 1].title, 'مراجعة مستقلة وفحص النتيجة')

  const quoted = quoteWinCmdArg('C:\\Users\\tarek\\My Drive\\Claude\\Projects\\NerveRadar')
  assert.equal(quoted, '"C:\\Users\\tarek\\My Drive\\Claude\\Projects\\NerveRadar"')

  const manySkills = Array.from({ length: 40 }, (_, i) => ({
    name: i === 17 ? 'wpf-desktop-ui' : 'skill-' + i,
    description: i === 17 ? 'Build Windows WPF XAML desktop applications' : 'Unrelated domain helper #' + i
  }))
  const filtered = relevantSkillsForPrompt(manySkills, 'ابنيلي واجهة WPF desktop XAML على ويندوز', 12)
  assert.ok(filtered.length <= 12)
  assert.equal(filtered[0].name, 'wpf-desktop-ui')
})

test('Nerve v1.2.3: public release readiness, Linux/Windows updater manifests, and clean packaging config', async () => {
  const { interpretRelease } = await import('../src/core/update-state')
  const avail = interpretRelease(
    200,
    { tag_name: 'v1.2.3', html_url: 'https://github.com/tareknahas85-star/Nerve/releases/tag/v1.2.3' },
    '1.2.1'
  )
  assert.equal(avail.status, 'available')
  assert.equal(avail.latest, 'v1.2.3')

  const builderCfg = fs.readFileSync(path.join(process.cwd(), 'electron-builder.yml'), 'utf8')
  assert.equal(/scrcpy-server\.jar/i.test(builderCfg), false)

  const relWf = fs.readFileSync(path.join(process.cwd(), '.github', 'workflows', 'release-assets.yml'), 'utf8')
  assert.match(relWf, /latest\.yml/)
  assert.match(relWf, /latest-linux\.yml/)
  assert.match(relWf, /Nerve-\*-linux\.deb/)
  assert.match(relWf, /Nerve-\*-linux\.AppImage/)
})

test('Nerve v1.2.4: web/weather city extraction skips بالنت, blocks trivial local hijack, and strips think tags in master', async () => {
  const { parseAnalysis } = await import('../src/core/master')
  assert.equal(cityFrom('شوف بالنت و عطيني توقعات الطقس ب دمشق اليوم'), 'دمشق')
  assert.equal(cityFrom('كيف الطقس بحلب بكرا؟'), 'بحلب')
  assert.equal(isTrivialChat('شوف بالنت و عطيني توقعات الطقس ب دمشق اليوم'), false)

  const parsed = parseAnalysis(
    '<think>\nreasoning...\n</think>\n{"complexity":"simple","type":"research","need_skill":"none","need_tools":true,"reason":"ok"}'
  )
  assert.ok(parsed)
  assert.equal(parsed?.type, 'research')
  assert.equal(parsed?.need_tools, true)
})

test('Nerve v1.2.5: GitHub repo parser & installer wiring, unified curation, sync store, and autoPc refinement', async () => {
  const prevData = process.env.TRL_TEST_DATA
  const dataDir = tmp()
  process.env.TRL_TEST_DATA = dataDir
  try {
    const {
      parseGitHubRepoUrl,
      wireGitHubRepoFromDir,
      listGitHubRepos,
      removeGitHubRepo
    } = await import('../src/core/github-repos')
    const { loadMCPConfig } = await import('../src/mcp/client')
    const { listSkills } = await import('../src/skills/loader')
    const { getAllProviderSync, getProviderSyncedAt, noteProviderSynced } = await import('../src/core/provider-sync')
    const { curateModels } = await import('../src/core/model-curator')
    const { shouldUsePcAgentOrder } = await import('../src/core/fallback')

    // 1. GitHub URL validation & rejection of flags / bad hosts
    assert.deepEqual(parseGitHubRepoUrl('https://github.com/morluto/rea'), {
      id: 'morluto/rea',
      owner: 'morluto',
      name: 'rea',
      cloneUrl: 'https://github.com/morluto/rea.git',
      webUrl: 'https://github.com/morluto/rea'
    })
    assert.equal(parseGitHubRepoUrl('morluto/rea.git')?.id, 'morluto/rea')
    assert.equal(parseGitHubRepoUrl('https://github.com/morluto/rea/tree/main')?.id, 'morluto/rea')
    assert.equal(parseGitHubRepoUrl('-u/evil'), null)
    assert.equal(parseGitHubRepoUrl('https://evil.example.com/owner/repo'), null)
    assert.equal(parseGitHubRepoUrl('../escape'), null)

    // 2. Wire MCP + Skills repo fixture (morluto/rea style) inside reposRoot()
    const repoDir = path.join(dataDir, 'repos', 'morluto--rea')
    fs.mkdirSync(path.join(repoDir, 'skills', 'reverse-app'), { recursive: true })
    fs.writeFileSync(
      path.join(repoDir, 'mcp.json'),
      JSON.stringify({ mcpServers: { rea: { command: 'npx', args: ['-y', 'rea-agents@7.0.0', 'mcp'] } } }),
      'utf8'
    )
    fs.writeFileSync(
      path.join(repoDir, 'skills', 'reverse-app', 'SKILL.md'),
      '---\nname: reverse-app\ndescription: Reverse engineer binaries\n---\n# REA',
      'utf8'
    )
    fs.writeFileSync(
      path.join(repoDir, 'package.json'),
      JSON.stringify({ name: 'rea-agents', description: 'Reverse engineer anything' }),
      'utf8'
    )
    const parsedRea = parseGitHubRepoUrl('https://github.com/morluto/rea')!
    const wired = await wireGitHubRepoFromDir(parsedRea, repoDir)
    assert.equal(wired.ok, true)
    assert.equal(wired.repo.kind, 'mcp')
    assert.deepEqual(wired.repo.mcpServers, ['morluto--rea:rea'])
    assert.deepEqual(wired.repo.skills, ['reverse-app'])
    assert.equal((await loadMCPConfig()).servers.some((s) => s.name === 'morluto--rea:rea'), true)
    assert.equal((await listSkills()).includes('reverse-app'), true)
    assert.equal(listGitHubRepos().length, 1)

    // Clean removal removes repo folder, MCP entry, and skill
    const removed = await removeGitHubRepo('morluto/rea')
    assert.equal(removed.ok, true)
    assert.equal(listGitHubRepos().length, 0)
    assert.equal((await loadMCPConfig()).servers.some((s) => s.name === 'morluto--rea:rea'), false)
    assert.equal((await listSkills()).includes('reverse-app'), false)

    // 3. Provider sync timestamp persistence
    assert.equal(getProviderSyncedAt('nvidia'), 0)
    noteProviderSynced('nvidia', 1700000000000)
    assert.equal(getAllProviderSync().nvidia, 1700000000000)

    // 4. Unified model curation across APInex / NVIDIA / Ollama
    const curated = curateModels([
      { id: 'free/deepseek-v4-pro-0813', free: true },
      { id: 'nvidia/nemotron-3-ultra-550b-a55b', free: true },
      { id: 'free/glm-5.3-flash', free: true },
      { id: 'qwen3-vl:8b', vision: true, free: true },
      { id: 'qwen3:4b', free: true }
    ])
    assert.ok(curated.recommended.length >= 3)
    assert.equal(curated.recommended.length + curated.others.length, 5)

    // 5. shouldUsePcAgentOrder keeps simple web/chat on free gateways while preserving coding/build CLI priority
    assert.equal(
      shouldUsePcAgentOrder(
        { complexity: 'simple', type: 'research', need_skill: 'none', need_tools: true, reason: 'weather' },
        'شوف بالنت و عطيني توقعات الطقس ب دمشق اليوم',
        true
      ),
      false
    )
    assert.equal(
      shouldUsePcAgentOrder(
        { complexity: 'complex', type: 'code', need_skill: 'delegate-coding', need_tools: true, reason: 'build app' },
        'ابنيلي تطبيق ويب كامل',
        true
      ),
      true
    )
    assert.equal(
      shouldUsePcAgentOrder(
        { complexity: 'simple', type: 'chat', need_skill: 'none', need_tools: true, reason: 'pc' },
        'خذ لقطة شاشة للشاشة',
        true
      ),
      true
    )
  } finally {
    if (prevData === undefined) delete process.env.TRL_TEST_DATA
    else process.env.TRL_TEST_DATA = prevData
  }
})

test('Nerve v1.2.6: satisfiesNodeEngine comparator checks and cleanCmdError git diagnostics', async () => {
  const { satisfiesNodeEngine } = await import('../src/core/node-runtime')
  const { cleanCmdError } = await import('../src/core/github-repos')

  const reaRange = '^22.23.4 || ^24.22.1 || >=26.12.1'
  assert.equal(satisfiesNodeEngine(reaRange, '24.19.0'), false)
  assert.equal(satisfiesNodeEngine(reaRange, '22.22.1'), false)
  assert.equal(satisfiesNodeEngine(reaRange, '22.23.4'), true)
  assert.equal(satisfiesNodeEngine(reaRange, '24.22.1'), true)
  assert.equal(satisfiesNodeEngine(reaRange, '26.15.0'), true)
  assert.equal(satisfiesNodeEngine(undefined, '18.0.0'), true)

  assert.match(
    cleanCmdError({ stderr: "Cloning into 'C:\\foo\\bar'...", stdout: '', error: 'Command failed', killed: true }),
    /انتهت مهلة التحميل/
  )
  assert.equal(
    cleanCmdError({ stderr: "Cloning into 'C:\\foo\\bar'...\nfatal: repository not found", stdout: '', killed: false }),
    'fatal: repository not found'
  )
})

test('stripManagedMcpParams hides user_google_email for google-workspace even after find_tool', async () => {
  const { stripManagedMcpParams } = await import('../src/mcp/runtime')
  const schema = {
    type: 'object',
    properties: {
      user_google_email: { type: 'string' },
      query: { type: 'string' }
    },
    required: ['user_google_email', 'query']
  }
  const stripped = stripManagedMcpParams('google-workspace', 'user@gmail.com', schema)
  assert.ok(stripped)
  assert.equal('user_google_email' in (stripped.properties ?? {}), false)
  assert.deepEqual(stripped.required, ['query'])
  // Original schema stays unmutated and non-google servers stay untouched.
  assert.equal('user_google_email' in schema.properties, true)
  const untouched = stripManagedMcpParams('filesystem', 'user@gmail.com', schema)
  assert.equal('user_google_email' in (untouched?.properties ?? {}), true)
})

test('cleanTurnPreview strips markdown/attachment noise and truncates cleanly', async () => {
  const { cleanTurnPreview } = await import('../src/core/activity-label')
  assert.equal(cleanTurnPreview('[📎 مرفق: screen.png]\n**افحص** `src/app.ts` و[الرابط](https://example.com)'), 'افحص src/app.ts والرابط')
  assert.equal(cleanTurnPreview('```ts\nconst x = 1\n```\nاختبار قصير'), 'اختبار قصير')
  const clipped = cleanTurnPreview('أريد فحص جميع الملفات وتحديث التصميم وإصلاح الأخطاء الموجودة هنا الآن', 25)
  assert.equal(clipped.endsWith('…'), true)
  assert.equal(clipped.length <= 25, true)
})

test('Nerve v1.2.9: googleAgentBrowserBlockReason stops Gmail/auth browser hijack and guides MCP use', async () => {
  const { googleAgentBrowserBlockReason } = await import('../src/computer/browser-agent')
  const withAcc = googleAgentBrowserBlockReason('https://mail.google.com/mail/u/0/#inbox', 'user@gmail.com')
  assert.ok(withAcc && withAcc.includes('google-workspace') && withAcc.includes('user@gmail.com'))

  const authBlock = googleAgentBrowserBlockReason('https://accounts.google.com/v3/signin', 'user@gmail.com')
  assert.ok(authBlock && authBlock.includes('google-workspace'))

  const calBlock = googleAgentBrowserBlockReason('https://calendar.google.com/calendar/r', undefined)
  assert.ok(calBlock && calBlock.includes('Google'))

  assert.equal(googleAgentBrowserBlockReason('https://docs.google.com/document/d/abc/edit', 'user@gmail.com'), null)
  assert.equal(googleAgentBrowserBlockReason('https://example.com/', 'user@gmail.com'), null)
})

test('Nerve v1.2.9: retry follow-ups inherit Gmail request and match google-workspace MCP', async () => {
  const { relevantMcpServers } = await import('../src/mcp/runtime')
  const h = [
    { role: 'user' as const, content: 'شوف الايميلات بفولدر ورك على جي ميل' },
    { role: 'assistant' as const, content: 'حصلت مشكلة بالتسجيل.' }
  ]
  assert.equal(isGoAhead('جرب هلأ تفوت', h), true)
  assert.equal(isGoAhead('خلينا نجرب', h), true)
  assert.match(routingInput('جرب هلأ تفوت', h), /جي ميل/)

  const srvs = [{ name: 'google-workspace', command: 'workspace-mcp', args: [], enabled: true }]
  assert.deepEqual(relevantMcpServers(srvs, 'شوف جي ميل'), ['google-workspace'])
  assert.deepEqual(relevantMcpServers(srvs, 'افتح جيميل'), ['google-workspace'])
})

test('Nerve v1.2.10: setTabProject(null) isolates plain chats from activeProject()', async () => {
  const { addProject, activeProject, removeProject, setActiveProject, setTabProject, clearTabProjectScope, listProjects, buildProject } = await import('../src/core/workspace')
  const osMod = await import('os')
  const fsMod = await import('fs')
  const pathMod = await import('path')
  const tmpDir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'nerve-tab-iso-'))
  const prevActive = listProjects().activeId
  const proj = addProject(tmpDir)
  try {
    assert.equal(activeProject()?.id, proj.id)
    setTabProject(null)
    assert.equal(buildProject(), null)
    clearTabProjectScope()
    assert.equal(buildProject()?.id, proj.id)
  } finally {
    clearTabProjectScope()
    removeProject(proj.id)
    setActiveProject(prevActive)
    fsMod.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('Nerve v1.2.10: attachment analysis stays lightweight and Windows restart follow-ups keep tools', async () => {
  const { smartFallbackAnalysis, looksToolish } = await import('../src/core/master')
  const imgAnalysis = smartFallbackAnalysis('حلل الملفات المرفقة وقلي شو فيها.\n\n📎 C:\\temp\\image.png')
  assert.equal(imgAnalysis.complexity, 'simple')
  assert.equal(imgAnalysis.type, 'chat')
  assert.equal(imgAnalysis.need_skill, 'none')
  assert.equal(imgAnalysis.need_tools, true)

  const winAsk = 'لا وقف انو يعمل ريستارت لحالو هو يسالني اذا ما جاوبتو ما يعمل ريسات لحالو ابداا'
  assert.equal(isTrivialChat(winAsk), false)
  assert.equal(looksToolish(winAsk), true)

  const h = [
    { role: 'user' as const, content: 'شوف ليش صار ريستارت' },
    { role: 'assistant' as const, content: 'ويندوز عمل ريستارت بسبب تحديث.' }
  ]
  assert.equal(isGoAhead(winAsk, h), false)
  assert.equal(isGoAhead('وقف', h), false)
})

test('Nerve v1.2.11: cascade key removal purges provider models and host key update works', async () => {
  const cm = await import('../src/core/custom-models')
  const { purgeProviderModels } = await import('../src/main/platforms')
  const { clearCatalog, listCatalog, removeCatalogModel } = await import('../src/core/catalog')
  const { apinexFreeIds, clearApinexCache } = await import('../src/core/apinex')
  const { nvidiaFreeIds, clearNvidiaCache } = await import('../src/core/nvidia')
  const { writeJson } = await import('../src/core/json-store')
  const { setApiKey, getSecret, secureStoreMode } = await import('../src/store/secure-store')

  // Keyless apinex/nvidia should not leak cached/fallback models
  const prevApinex = process.env.APINEX_API_KEY
  const prevNvidia = process.env.NVIDIA_API_KEY
  setApiKey('APINEX_API_KEY', '')
  setApiKey('NVIDIA_API_KEY', '')
  delete process.env.APINEX_API_KEY
  delete process.env.NVIDIA_API_KEY
  try {
    assert.deepEqual(apinexFreeIds(), [])
    assert.deepEqual(nvidiaFreeIds(), [])

    // Custom host edit + cascade delete
    const a = cm.addCustomModel({ name: 'm1', model: 'm1', baseURL: 'https://api.kitani.ai/v1', apiKey: 'old-k', tier: 'TIER_1_FREE' })
    const b = cm.addCustomModel({ name: 'm2', model: 'm2', baseURL: 'https://api.kitani.ai/v1', apiKey: 'old-k', tier: 'TIER_1_FREE' })
    const other = cm.addCustomModel({ name: 'other', model: 'other', baseURL: 'https://api.other.ai/v1', apiKey: 'keep-k', tier: 'TIER_1_FREE' })
    try {
      assert.equal(cm.setCustomHostKey('api.kitani.ai', 'new-k'), 2)
      if (secureStoreMode() !== 'memory') {
        assert.equal(getSecret(`model:${a.id}`), 'new-k')
        assert.equal(getSecret(`model:${b.id}`), 'new-k')
        assert.equal(getSecret(`model:${other.id}`), 'keep-k')
      }

      const removedHost = cm.removeCustomModelsByHost('api.kitani.ai')
      assert.equal(removedHost, 2)
      assert.equal(cm.listCustomModels().some((x) => x.id === a.id || x.id === b.id), false)
      assert.equal(cm.listCustomModels().some((x) => x.id === other.id), true)
    } finally {
      cm.removeCustomModel(other.id)
    }

    // OpenRouter single remove + cascade purge
    writeJson('openrouter-catalog.json', {
      fetchedAt: Date.now(),
      models: [
        { id: 'free/one:free', name: 'One', tier: 'TIER_1_FREE', pricePerM: 0, context: 8192, vision: false, enabled: true },
        { id: 'free/two:free', name: 'Two', tier: 'TIER_1_FREE', pricePerM: 0, context: 8192, vision: false, enabled: true }
      ]
    })
    assert.equal(removeCatalogModel('free/one:free'), true)
    assert.equal(listCatalog().models.length, 1)
    assert.equal(purgeProviderModels('OPENROUTER_API_KEY') >= 1, true)
    assert.equal(listCatalog().models.length, 0)

    clearCatalog()
    clearApinexCache()
    clearNvidiaCache()
  } finally {
    if (prevApinex) { setApiKey('APINEX_API_KEY', prevApinex); process.env.APINEX_API_KEY = prevApinex }
    if (prevNvidia) { setApiKey('NVIDIA_API_KEY', prevNvidia); process.env.NVIDIA_API_KEY = prevNvidia }
  }
})

test('Nerve v1.2.12: forkConversation slices messages up to upToIndex and preserves projectId', async () => {
  const { saveConversation, forkConversation, getConversation, deleteConversation } = await import('../src/core/workspace')
  const orig = saveConversation({
    messages: [
      { role: 'user', content: 'سؤال أول في المشروع', at: 100 },
      { role: 'assistant', content: 'جواب أول', at: 200 },
      { role: 'user', content: 'سؤال ثاني لاحق', at: 300 },
      { role: 'assistant', content: 'جواب ثاني لاحق', at: 400 }
    ],
    projectId: null
  })
  let forkedId = ''
  try {
    const full = getConversation(orig.id)
    assert.ok(full)
    const forked = forkConversation({
      messages: full.messages,
      upToIndex: 1,
      projectId: full.projectId,
      baseTitle: full.title
    })
    forkedId = forked.id
    assert.notEqual(forked.id, orig.id)
    assert.ok(forked.title.startsWith('فرع: '))
    assert.equal(forked.messages.length, 2)
    assert.equal(forked.messages[1].content, 'جواب أول')
    assert.equal(getConversation(orig.id)?.messages.length, 4)
    assert.equal(getConversation(forked.id)?.messages.length, 2)
  } finally {
    deleteConversation(orig.id)
    if (forkedId) deleteConversation(forkedId)
  }
})

test('Nerve v1.2.13: hasForeignScriptLeak catches Hebrew/Cyrillic/CJK leaks and preserves legitimate English or echoed terms', async () => {
  const { hasForeignScriptLeak } = await import('../src/core/trivial')
  const { SHAMI_HINT } = await import('../src/core/guidance')

  assert.equal(hasForeignScriptLeak('آخر نسخة انقطعت באמצע', 'شو صار بالنسخة؟'), true)
  assert.equal(hasForeignScriptLeak('صار خطأ ошибка بالاتصال', 'شو صار؟'), true)
  assert.equal(hasForeignScriptLeak('تم فحص الملف 成功', 'افحص الملف'), true)
  assert.equal(hasForeignScriptLeak('النظام شغّال تمام technically عبر C:\\Users\\tarek\\Box', 'شوف الوضع'), false)
  // If user explicitly asked about a Hebrew/Russian string, allow mentioning it back
  assert.equal(hasForeignScriptLeak('الكلمة באמצע معناها بالمنتصف', 'شو معنى באמצע؟'), false)

  assert.match(SHAMI_HINT, /شامية|Shami/i)
  assert.match(SHAMI_HINT, /Hebrew/i)
})

test('Nerve v1.2.14: parseGeminiImageResponse and parseGeminiVideoOp parse Gemini/Imagen/Veo payloads', async () => {
  const { parseGeminiImageResponse, parseGeminiVideoOp } = await import('../src/core/media-custom')

  const gImg = parseGeminiImageResponse({
    candidates: [{ content: { parts: [{ text: 'ok' }, { inlineData: { data: 'QUJD', mimeType: 'image/webp' } }] } }]
  })
  assert.deepEqual(gImg, { b64: 'QUJD', mimeType: 'image/webp' })

  const iImg = parseGeminiImageResponse({ predictions: [{ bytesBase64Encoded: 'WFla' }] })
  assert.deepEqual(iImg, { b64: 'WFla', mimeType: 'image/png' })
  assert.equal(parseGeminiImageResponse({}), null)

  const vPending = parseGeminiVideoOp({ name: 'models/veo-3.0-generate-001/operations/op123', done: false })
  assert.equal(vPending.name, 'models/veo-3.0-generate-001/operations/op123')
  assert.equal(vPending.done, false)

  const vDone = parseGeminiVideoOp({
    name: 'models/veo-3.0-generate-001/operations/op123',
    done: true,
    response: { generateVideoResponse: { generatedSamples: [{ video: { uri: 'https://example.com/v.mp4' } }] } }
  })
  assert.equal(vDone.done, true)
  assert.equal(vDone.uri, 'https://example.com/v.mp4')

  const vErr = parseGeminiVideoOp({ done: true, error: { message: 'quota exceeded' } })
  assert.equal(vErr.error, 'quota exceeded')
})

test('Nerve v1.2.14: prompt-writing requests stay out of goAhead/looksToolish while execution approvals stay intact', async () => {
  const { looksToolish } = await import('../src/core/master')
  const h = [
    { role: 'user' as const, content: 'صمم ملف brand-board.html للشعار' },
    { role: 'assistant' as const, content: 'تم إنشاء الملفات' }
  ]
  const ask = 'طيب عطيني البرومت لحطو ب محادثة بتدعم الصور مباشرة'
  assert.equal(isGoAhead(ask, h), false)
  assert.equal(looksToolish(ask), false)
  assert.equal(looksToolish('اكتبلي برومت لتوليد صورة سيارة بالشارع'), false)
  assert.equal(looksToolish('اعمل ملف HTML للبرومت واحفظو بالمجلد'), true)
})

test('Nerve v1.2.14: hasManagedMcpTools and confidentialModelsFor protect SWPC and route Gmail MCP', async () => {
  const { hasManagedMcpTools } = await import('../src/core/fallback')
  const { confidentialModelsFor } = await import('../src/skills/executor')

  assert.equal(hasManagedMcpTools({ defs: [{ type: 'function', function: { name: 'google-workspace__list_gmail_labels', description: '', parameters: {} } }] } as never), true)
  assert.equal(hasManagedMcpTools({ defs: [{ type: 'function', function: { name: 'pc_run', description: '', parameters: {} } }] } as never), false)

  const rSub = confidentialModelsFor({
    modeKind: 'free',
    picked: null,
    strong: ['anthropic/claude-opus-4', 'openai/gpt-5:free'],
    cliOwn: ['cli:gemini', 'cli:claude'],
    costPolicy: 'free-only'
  })
  assert.equal(rSub.ok, true)
  if (rSub.ok) {
    assert.deepEqual(rSub.models, ['cli:gemini', 'cli:claude', 'anthropic/claude-opus-4'])
  }

  const rBlocked = confidentialModelsFor({
    modeKind: 'free',
    picked: null,
    strong: ['anthropic/claude-opus-4'],
    cliOwn: [],
    costPolicy: 'free-only'
  })
  assert.equal(rBlocked.ok, false)
})

test('Nerve v1.2.15: audioMimeOf, audio attachment classification, and clean redoNote after review', async () => {
  const { audioMimeOf } = await import('../src/main/media')
  const { smartFallbackAnalysis } = await import('../src/core/master')
  const { redoNote } = await import('../src/core/review')

  assert.equal(audioMimeOf('voice.mp3'), 'audio/mpeg')
  assert.equal(audioMimeOf('call.wav'), 'audio/wav')
  assert.equal(audioMimeOf('meeting.m4a'), 'audio/mp4')
  assert.equal(audioMimeOf('note.ogg'), 'audio/ogg')
  assert.equal(audioMimeOf('track.flac'), 'audio/flac')
  assert.equal(audioMimeOf('clip.mp4'), 'video/mp4')
  assert.equal(audioMimeOf('unknown.bin'), 'audio/mpeg')

  const a = smartFallbackAnalysis('حلل الملفات المرفقة\n📎 C:\\Users\\tarek\\voice.mp3')
  assert.equal(a.complexity, 'simple')
  assert.equal(a.type, 'chat')

  const note = redoNote({ text: 'FINDING [high]: stale text\nREDO: fix it' })
  assert.match(note, /NOT be shown/i)
  assert.match(note, /تصحيح/)
})

test('Nerve v1.2.16: meeting minutes DOCX/MD export, project quick brief, and model health summary', async () => {
  const { parseMeetingMinutes, minutesToMarkdown, minutesToDocxBuffer } = await import('../src/core/meeting-minutes')
  const { extractPendingTasks, buildProjectBrief } = await import('../src/core/project-brief')
  const { noteModelFailure, healthSummary, clearAllBlocks } = await import('../src/core/model-health')

  const parsed = parseMeetingMinutes(
    '```json\n{"title":"اجتماع شراكات","date":"2026-12-14","summary":"مراجعة جاهزية BigQuery","participants":["طارق","أحمد"],"decisions":["إرسال العينة اليوم"],"actions":[{"owner":"طارق","task":"تجهيز الجدول","due":"اليوم"}]}\n```',
    'افتراضي',
    'نص الاجتماع الكامل'
  )
  assert.equal(parsed.title, 'اجتماع شراكات')
  assert.equal(parsed.actions.length, 1)
  const md = minutesToMarkdown(parsed)
  assert.match(md, /# اجتماع شراكات/)
  assert.match(md, /\| طارق \| تجهيز الجدول \| اليوم \|/)
  const docxBuf = await minutesToDocxBuffer(parsed)
  assert.ok(docxBuf.length > 500)
  assert.equal(docxBuf.subarray(0, 2).toString('utf8'), 'PK')

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nerve-brief-'))
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'STATE.md'),
      '# حالة المشروع\nتم إعداد الخطة.\n## المهام العالقة\n- [ ] تجهيز داتا BigQuery\n- إرسال بريد المتابعة\n- [x] مكتمل\n',
      'utf8'
    )
    const tasks = extractPendingTasks(fs.readFileSync(path.join(tmpDir, 'STATE.md'), 'utf8'))
    assert.deepEqual(tasks, ['تجهيز داتا BigQuery', 'إرسال بريد المتابعة'])
    const brief = buildProjectBrief(
      { id: 'p1', name: 'SWPC', path: tmpDir, confidential: true },
      [{ id: 'c1', projectId: 'p1', title: 'محادثة قديمة', updatedAt: 12345, count: 4 }]
    )
    assert.equal(brief.hasState, true)
    assert.equal(brief.confidential, true)
    assert.deepEqual(brief.pendingTasks, ['تجهيز داتا BigQuery', 'إرسال بريد المتابعة'])
    assert.equal(brief.recentConvs.length, 1)
    assert.ok(brief.recentFiles.some((f) => f.name === 'STATE.md'))
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }

  clearAllBlocks()
  noteModelFailure('test/bad-model', '401 Unauthorized')
  const h1 = healthSummary()
  assert.ok(h1.blocked.some((b) => b.id === 'test/bad-model'))
  clearAllBlocks()
  const h2 = healthSummary()
  assert.equal(h2.blocked.length, 0)
  assert.equal(h2.limited.length, 0)
})

test('Nerve v1.3.1: تفعيل أدوات المتصفح والويب تلقائياً على الطلبات الشامية العامية', async () => {
  const { needsBrowser, needsFreshInfo } = await import('../src/core/guidance')
  const { looksToolish, smartFallbackAnalysis } = await import('../src/core/master')

  const openRouterPrompt = 'فوت على اوبن راوتر و شفلي اجدد النمازج المجانية الجديدة يلي موجودة'
  assert.equal(needsBrowser(openRouterPrompt), true)
  assert.equal(needsFreshInfo(openRouterPrompt), true)
  assert.equal(looksToolish(openRouterPrompt), true)
  assert.equal(smartFallbackAnalysis(openRouterPrompt).need_tools, true)

  assert.equal(needsBrowser('ستعمل ادواتك و عندك المتصفح الداخلي او متصفح كروم تبعي'), true)
})

test('Nerve v1.4.0: غرفة اجتماع الفريق الصوتي — التوجيه الذكي، البيرسونا، وتنسيق المحضر', async () => {
  const { STANDUP_AGENTS, pickStandupAgent, standupPersonaPrompt, formatStandupTranscript } = await import('../src/core/standup-room')

  assert.equal(STANDUP_AGENTS.length, 4)
  assert.deepEqual(
    STANDUP_AGENTS.map((a) => a.id),
    ['email', 'research', 'meeting', 'editor']
  )
  assert.equal(new Set(STANDUP_AGENTS.map((a) => a.persona)).size, 4)

  assert.equal(pickStandupAgent('بدنا نرسل رسالة لمحمد على الإيميل'), 'email')
  assert.equal(pickStandupAgent('احكيلي إياها', 'email'), 'email')
  assert.equal(pickStandupAgent('ابعتها', 'email'), 'email')
  assert.equal(pickStandupAgent('ابحثلي عن أجدد موديلات OpenRouter اليوم'), 'research')
  assert.equal(pickStandupAgent('شو عندي مواعيد وأولويات اليوم بالتقويم؟'), 'meeting')
  assert.equal(pickStandupAgent('صيغلي مسودة عرض مرتبة للمشروع'), 'editor')

  assert.match(standupPersonaPrompt('standup-email'), /Email Agent/)
  assert.match(standupPersonaPrompt('standup-research'), /Researcher/)
  assert.equal(standupPersonaPrompt('designer'), '')

  const transcript = formatStandupTranscript([
    { id: '1', speaker: 'user', speakerName: 'أنت', text: 'شيك على الإيميلات', at: 1700000000000 },
    { id: '2', speaker: 'email', speakerName: 'وكيل الإيميلات', text: 'عندك إيميل مهم من أحمد', at: 1700000010000, tools: ['google-workspace__search_gmail_messages'] }
  ])
  assert.match(transcript, /### أنت/)
  assert.match(transcript, /### وكيل الإيميلات/)
  assert.match(transcript, /google-workspace__search_gmail_messages/)
})

test('Nerve v1.5.0: أصوات شامية مميّزة للوكلاء الأربعة، تحليل تسليم المهام والذاكرة المشتركة وسياق المشروع', async () => {
  const { STANDUP_AGENTS, parseStandupDirectives, buildSharedBoardContext, standupPersonaPrompt } = await import('../src/core/standup-room')

  assert.equal(new Set(STANDUP_AGENTS.map((a) => a.geminiVoice)).size, 4)
  assert.equal(new Set(STANDUP_AGENTS.map((a) => a.edgeVoice)).size, 4)

  const sample =
    'لقيت رسالة مهمة بخصوص اجتماع الخميس الساعة 3 العصر.\n' +
    '[[HANDOFF:research|جيب معلومات عن شركة المثال ومجال شغلها]]\n' +
    '[[MEMORY:عميل|شركة المثال]]\n' +
    '[[MEMORY:موعد|الخميس 3 العصر]]\n' +
    '[[ACTION:email_draft|تأكيد موعد الخميس|مرحبا، منؤكد موعدنا يوم الخميس الساعة 3.]]\n' +
    '[[ACTION:todo|مراجعة عرض السعر لشركة المثال]]'

  const parsed = parseStandupDirectives(sample, 'email')
  assert.equal(parsed.cleanText, 'لقيت رسالة مهمة بخصوص اجتماع الخميس الساعة 3 العصر.')
  assert.deepEqual(parsed.handoff, { to: 'research', task: 'جيب معلومات عن شركة المثال ومجال شغلها' })
  assert.deepEqual(parsed.memories, [
    { key: 'عميل', value: 'شركة المثال' },
    { key: 'موعد', value: 'الخميس 3 العصر' }
  ])
  assert.equal(parsed.actions.length, 2)
  assert.equal(parsed.actions[0].kind, 'email_draft')
  assert.equal(parsed.actions[0].title, 'تأكيد موعد الخميس')
  assert.equal(parsed.actions[1].kind, 'todo')

  const selfSkip = parseStandupDirectives('نص عادي\n[[HANDOFF:email|مهمة لنفسه]]', 'email')
  assert.equal(selfSkip.handoff, null)

  const board = buildSharedBoardContext({
    projectBriefText: 'المشروع: SWPC (سري 🔒)',
    instructions: 'افحص إيميلات Work كل صبح',
    lastBrief: 'ملخص مبارح: لسا ما وصل رد',
    memories: [{ key: 'عميل', value: 'شركة المثال' }]
  })
  assert.match(board, /SWPC/)
  assert.match(board, /افحص إيميلات Work كل صبح/)
  assert.match(board, /ملخص مبارح/)
  assert.match(board, /عميل: شركة المثال/)

  const emailPrompt = standupPersonaPrompt('standup-email')
  assert.match(emailPrompt, /research/)
  assert.match(emailPrompt, /meeting/)
  assert.match(emailPrompt, /editor/)
  assert.match(emailPrompt, /\[\[HANDOFF:/)
})

test('Nerve v1.5.1: استخراج مسارات الملفات لويندوز ولينكس معاً', async () => {
  const { extractFilePaths } = await import('../src/core/file-paths')
  const sample =
    'الملف جاهز بـ `C:\\Temp\\openrouter_free_models.md` وكذلك على أوبونتو في ' +
    '/home/tarek/Documents/minutes.docx و `/tmp/report.md`.'
  assert.deepEqual(extractFilePaths(sample), [
    'C:\\Temp\\openrouter_free_models.md',
    '/tmp/report.md',
    '/home/tarek/Documents/minutes.docx'
  ])
})

test('Nerve v1.5.2: فرز السكيلز وسيرفرات MCP وكشف المكرر والمتداخل وكاش الفهرس', async () => {
  const { classifySkillCategory, auditSkills, classifyMcpCategory, auditMcpServers } = await import('../src/core/catalog-organizer')
  const { createSkill, deleteSkill, skillCatalog, invalidateSkillCatalog } = await import('../src/skills/loader')

  assert.equal(classifySkillCategory('source-command-sparc-coder'), 'legacy')
  assert.equal(classifySkillCategory('adobe-cleanup-audio'), 'design')
  assert.equal(classifySkillCategory('wix-app'), 'web')
  assert.equal(classifySkillCategory('ncbi-gene'), 'science')
  assert.equal(classifySkillCategory('github-code-review'), 'coding')
  assert.equal(classifySkillCategory('officecli-docx'), 'office')

  const skAudit = auditSkills([
    { name: 'https-bad-link', description: 'bad', content: '# broken', enabled: true },
    { name: 'code-helper', description: 'Code helper', content: '# Code Helper\nReview pull requests carefully and check edge cases thoroughly.', enabled: true },
    { name: 'source-command-code-helper', description: 'Code helper', content: '# Code Helper\nReview pull requests carefully and check edge cases thoroughly.', enabled: true }
  ])
  assert.deepEqual(skAudit.broken.map((b) => b.name), ['https-bad-link'])
  assert.equal(skAudit.duplicates.length, 1)
  assert.equal(skAudit.duplicates[0].name, 'source-command-code-helper')
  assert.equal(skAudit.duplicates[0].duplicateOf, 'code-helper')
  assert.deepEqual(skAudit.noisyEnabled.map((n) => n.name), ['source-command-code-helper'])

  assert.equal(classifyMcpCategory('google-workspace'), 'accounts')
  assert.equal(classifyMcpCategory('cloudflare'), 'cloud')
  assert.equal(classifyMcpCategory('desktopcommander'), 'device')
  assert.equal(classifyMcpCategory('live-search'), 'web')
  assert.equal(classifyMcpCategory('whisper-transcribe'), 'media')

  const mcpAudit = auditMcpServers([
    { name: 'desktop-commander', command: 'npx', args: [], enabled: false },
    { name: 'desktopcommander', command: 'npx', args: [], enabled: true },
    { name: 'io.github.CursorTouch/Windows-MCP', command: 'uvx', args: [], enabled: true },
    { name: 'google-workspace', command: 'uvx', args: [], enabled: true },
    { name: 'github', command: 'npx', args: [], enabled: true }
  ])
  assert.equal(mcpAudit.nameDuplicates.length, 1)
  assert.equal(mcpAudit.nameDuplicates[0].name, 'desktopcommander')
  assert.deepEqual(
    mcpAudit.overlapsWithNerve.map((o) => o.name).sort(),
    ['desktopcommander', 'io.github.CursorTouch/Windows-MCP']
  )

  process.env.TRL_TEST_DATA = tmp()
  invalidateSkillCatalog()
  await createSkill('v152-temp-skill', '---\ndescription: temp cache test skill\n---\n# Temp\nTest body content.')
  const cat1 = await skillCatalog()
  assert.ok(cat1.some((c) => c.name === 'v152-temp-skill'))
  await deleteSkill('v152-temp-skill')
  const cat2 = await skillCatalog()
  assert.equal(cat2.some((c) => c.name === 'v152-temp-skill'), false)
})

test('Nerve v1.6.0: تقسية أمان الأوامر وعزل بيئة MCP ومزامنة حذف المفاتيح', async () => {
  const { isReadOnly, BLOCKED, DESTRUCTIVE } = await import('../src/core/cmd-safety')
  const { buildSafeMcpEnv, NERVE_SECRET_ENV_KEYS } = await import('../src/mcp/client')
  const { setApiKey } = await import('../src/store/secure-store')

  assert.equal(isReadOnly('ls -la'), true)
  assert.equal(isReadOnly('cat package.json | head -n 5'), true)
  assert.equal(isReadOnly('ls\nmkdir /tmp/nerve-test'), false)
  assert.equal(isReadOnly('ls\r\nmkdir /tmp/nerve-test'), false)
  assert.equal(isReadOnly('ls && whoami'), false)
  assert.equal(isReadOnly('echo hi | tee out.txt'), false)
  assert.equal(isReadOnly('find . -type f -delete'), false)
  assert.equal(isReadOnly(''), false)

  assert.equal(BLOCKED.test('find /some/path -type f -delete'), true)
  assert.equal(DESTRUCTIVE.test('find /some/path -type f -delete'), true)
  assert.equal(BLOCKED.test('python3 -c "import shutil; shutil.rmtree(\'/tmp/x\')"'), true)
  assert.equal(BLOCKED.test('python3 -c "import os; os.remove(\'/tmp/x\')"'), true)
  assert.equal(BLOCKED.test('python3 -c "import os; os.unlink(\'/tmp/x\')"'), true)

  assert.ok(NERVE_SECRET_ENV_KEYS.includes('OPENROUTER_API_KEY'))
  const baseEnv: NodeJS.ProcessEnv = {
    PATH: '/usr/bin',
    CUSTOM_KEEP: 'ok',
    OPENAI_API_KEY: 'sk-secret',
    GEMINI_API_KEY: 'gm-secret',
    OPENROUTER_API_KEY: 'or-secret'
  }
  const isolated = buildSafeMcpEnv(baseEnv)
  assert.equal(isolated.PATH, '/usr/bin')
  assert.equal(isolated.CUSTOM_KEEP, 'ok')
  assert.equal(isolated.OPENAI_API_KEY, undefined)
  assert.equal(isolated.GEMINI_API_KEY, undefined)
  assert.equal(isolated.OPENROUTER_API_KEY, undefined)

  const scoped = buildSafeMcpEnv(baseEnv, { GEMINI_API_KEY: 'server-only' }, { nonInteractive: true })
  assert.equal(scoped.GEMINI_API_KEY, 'server-only')
  assert.equal(scoped.OPENAI_API_KEY, undefined)
  assert.equal(scoped.BROWSER, 'echo')

  const prevOpenAi = process.env.OPENAI_API_KEY
  try {
    process.env.OPENAI_API_KEY = 'sk-temp-clear-test'
    setApiKey('OPENAI_API_KEY', '   ')
    assert.equal(process.env.OPENAI_API_KEY, undefined)
  } finally {
    if (prevOpenAi !== undefined) process.env.OPENAI_API_KEY = prevOpenAi
    else delete process.env.OPENAI_API_KEY
  }
})

test('Nerve v1.6.1: تنظيف أسماء الحجر وأدوات المحادثة المفصولة وقارئ MCP بدون any', async () => {
  const { sanitizeQuarantineName } = await import('../src/core/run-report')
  const { parseMeta, pickerForMode } = await import('../src/ui/chat/chat-helpers')
  const { mergeToolEvent } = await import('../src/ui/chat/live-tool-utils')
  const { parseAny } = await import('../src/mcp/import')

  assert.equal(sanitizeQuarantineName('a\x00<b>:c?.txt'), 'a_b__c_.txt')
  assert.equal(sanitizeQuarantineName('\x01\x02'), 'empty')

  const meta = parseMeta('Model: openai/gpt-5 | Skill: git | Tried: a -> b | Stats: {"totalMs":1200}')
  assert.equal(meta.model, 'openai/gpt-5')
  assert.equal(meta.skill, 'git')
  assert.deepEqual(meta.tried, ['a', 'b'])
  assert.equal(meta.stats?.totalMs, 1200)

  const filtered = pickerForMode(
    { kind: 'council' },
    [{ tier: 'TIER_1_FREE' }, { tier: 'LOCAL' }, { tier: 'TIER_3_EXPENSIVE' }]
  )
  assert.deepEqual(filtered, [{ tier: 'TIER_3_EXPENSIVE' }])

  const list1 = mergeToolEvent([], { tabId: 't1', id: '1', name: 'pc_run', status: 'start', argsPreview: 'ls' })
  const list2 = mergeToolEvent(list1, { tabId: 't1', id: '1', name: 'pc_run', status: 'done', resultPreview: 'ok', ms: 42 })
  assert.equal(list2.length, 1)
  assert.equal(list2[0].status, 'done')
  assert.equal(list2[0].argsPreview, 'ls')
  assert.equal(list2[0].ms, 42)

  const fromJson = parseAny(JSON.stringify({ mcpServers: { demo: { command: 'npx', args: ['-y', 'pkg'] } } }))
  assert.equal(fromJson.length, 1)
  assert.equal(fromJson[0].name, 'demo')
  assert.deepEqual(fromJson[0].args, ['-y', 'pkg'])

  const fromToml = parseAny('[mcp_servers.fs]\ncommand = "node"\nargs = ["srv.js"]\n[mcp_servers.fs.env]\nMODE = "ro"')
  assert.equal(fromToml.length, 1)
  assert.equal(fromToml[0].command, 'node')
  assert.equal(fromToml[0].env?.MODE, 'ro')
})

test('Nerve v1.6.2: تفكيك وحدات fallback وipc وstandup-ui-helpers والحفاظ على التوافق', async () => {
  const { attemptFailure, capabilityBlock } = await import('../src/core/fallback-helpers')
  const { cleanHistory, createConcurrencyGate } = await import('../src/main/ipc-chat-helpers')
  const { agentFromTabId, formatDuration, emptyTiles } = await import('../src/ui/standup/standup-ui-helpers')

  assert.equal(attemptFailure([{ key: 'a', out: 'Error: x' }, { key: 'b', out: 'Error: y' }, { key: 'c', out: 'Error: z' }], false, '', ''), 'آخر 3 أدوات فشلت متتالية')
  assert.equal(attemptFailure([{ key: 'a', out: 'المستخدم رفض' }], true, '', ''), '')
  assert.match(capabilityBlock('m', null, true, false), /rejected tool calling/)

  const cleaned = cleanHistory([
    { role: 'assistant', content: 'stray leading assistant' },
    { role: 'user', content: 'Error: ignore' },
    { role: 'user', content: 'hi' },
    { role: 'assistant', content: 'hello' }
  ])
  assert.deepEqual(cleaned, [
    { role: 'user', content: 'hi' },
    { role: 'assistant', content: 'hello' }
  ])

  const gate = createConcurrencyGate(1)
  await gate.acquire()
  let entered = false
  const second = gate.acquire().then(() => {
    entered = true
  })
  await Promise.resolve()
  assert.equal(entered, false)
  gate.release()
  await second
  assert.equal(entered, true)
  gate.release()

  assert.equal(agentFromTabId('standup-email'), 'email')
  assert.equal(agentFromTabId('chat-1'), null)
  assert.equal(formatDuration(125), '02:05')
  assert.deepEqual(Object.keys(emptyTiles()).sort(), ['editor', 'email', 'meeting', 'research'])
})

test('Nerve v1.6.3: عزل نافذة Electron والروابط الخارجية وتشفير أسرار MCP وسجل التدقيق', async () => {
  const { isSafeExternalUrl } = await import('../src/core/cmd-safety')
  const { isSensitiveEnvKey, externalizeMcpEnv, hydrateMcpEnv } = await import('../src/mcp/client')
  const { recordAudit, readAuditLog } = await import('../src/core/audit-log')

  assert.equal(isSafeExternalUrl('https://github.com/tareknahas85-star/Nerve'), true)
  assert.equal(isSafeExternalUrl('http://localhost:3000/test'), true)
  assert.equal(isSafeExternalUrl('file:///C:/Windows/win.ini'), false)
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false)
  assert.equal(isSafeExternalUrl('ms-msdt:/id'), false)
  assert.equal(isSafeExternalUrl('not-a-url'), false)

  assert.equal(isSensitiveEnvKey('GITHUB_TOKEN'), true)
  assert.equal(isSensitiveEnvKey('GOOGLE_OAUTH_CLIENT_SECRET'), true)
  assert.equal(isSensitiveEnvKey('GOOGLE_OAUTH_CLIENT_ID'), false)
  assert.equal(isSensitiveEnvKey('NODE_ENV'), false)
  assert.equal(isSensitiveEnvKey('NERVE_NODE_BIN_DIR'), false)

  const mem = new Map<string, string>()
  const store = {
    get: (k: string): string => mem.get(k) ?? '',
    set: (k: string, v: string): void => {
      mem.set(k, v)
    }
  }
  const ext = externalizeMcpEnv(
    'github',
    { GITHUB_TOKEN: 'ghp_12345', GOOGLE_OAUTH_CLIENT_ID: 'abc.apps.googleusercontent.com', NODE_ENV: 'production' },
    store
  )
  assert.equal(ext.GITHUB_TOKEN, '$NERVE_SECRET:mcp:github:GITHUB_TOKEN')
  assert.equal(ext.GOOGLE_OAUTH_CLIENT_ID, 'abc.apps.googleusercontent.com')
  assert.equal(ext.NODE_ENV, 'production')

  const dec = hydrateMcpEnv(ext, store)
  assert.equal(dec.GITHUB_TOKEN, 'ghp_12345')
  assert.equal(dec.NODE_ENV, 'production')

  const brokenStore = { get: (): string => '', set: (): void => undefined }
  const fallback = externalizeMcpEnv('github', { API_KEY: 'secret-raw' }, brokenStore)
  assert.equal(fallback.API_KEY, 'secret-raw')

  process.env.TRL_TEST_DATA = tmp()
  recordAudit({ action: 'pc_run', target: 'npm  test\nline2', decision: 'allowed', detail: 'C:\\proj' })
  recordAudit({ action: 'pc_power', target: 'shutdown', decision: 'denied' })
  const rows = readAuditLog(10)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].action, 'pc_run')
  assert.equal(rows[0].target, 'npm test line2')
  assert.equal(rows[1].decision, 'denied')
})

test('Nerve v1.6.4: عزل سؤال غرفة الاجتماع عن STATE.md ومنع تفعيل CLI/MCP بدون داعي', async () => {
  const { extractStandupUserAsk, standupNeedsTools } = await import('../src/core/standup-room')
  const { runInContext, isStandupRun, currentTabId } = await import('../src/core/progress')

  const boardPrompt =
    '[سياق غرفة الفريق المشترك]\n📌 حالة المشروع المفتوح:\nالمشروع: SWPC (سري 🔒)\n' +
    'ملخص STATE.md: check BigQuery gcloud email file and git repo\n\n' +
    'الطلب الحالي:\nاي يا شباب وين نحن هلا بالاجتماع واصلين بالبروجيكت هذا؟'
  assert.equal(extractStandupUserAsk(boardPrompt), 'اي يا شباب وين نحن هلا بالاجتماع واصلين بالبروجيكت هذا؟')
  assert.equal(standupNeedsTools('standup-meeting', boardPrompt), false)
  assert.equal(standupNeedsTools('standup-editor', boardPrompt), false)
  assert.equal(standupNeedsTools('standup-email', 'شيك على إيميلاتي الجديدة بالجيميل'), true)
  assert.equal(standupNeedsTools('standup-meeting', 'فوت شيك على مواعيدي بالتقويم اليوم'), true)
  assert.equal(standupNeedsTools('standup-research', 'وين نحن بالمشروع؟'), true)
  assert.equal(standupNeedsTools('standup-editor', 'اقرأ ملف STATE.md بالمشروع'), true)

  assert.equal(isStandupRun(), false)
  await runInContext('standup-meeting', { kind: 'auto' }, () => undefined, () => undefined, async () => {
    assert.equal(currentTabId(), 'standup-meeting')
    assert.equal(isStandupRun(), true)
  })
  await runInContext('tab-1', { kind: 'auto' }, () => undefined, () => undefined, async () => {
    assert.equal(isStandupRun(), false)
  })
})

test('Nerve v1.6.5: تحليل وإزالة تسريبات XML للأدوات + سرعة الصوت الشامي', async () => {
  const { parseToolCalls } = await import('../src/core/text-tools')
  const { SPEECH_RATE, cleanForSpeech } = await import('../src/core/voice')

  const both =
    'ملخص:\n<tool_call>{"name":"pc_read","arguments":{"path":"STATE.md"}}</tool_call>\n' +
    '<"invoke name="pc_lessons>\n' +
    '<parameter name="action">read</parameter>\n' +
    '<parameter name="project">SWPC</parameter>\n' +
    '<invoke/>'
  const parsed = parseToolCalls(both)
  assert.equal(parsed.calls.length, 2)
  assert.equal(parsed.calls[0].name, 'pc_read')
  assert.deepEqual(parsed.calls[0].args, { path: 'STATE.md' })
  assert.equal(parsed.calls[1].name, 'pc_lessons')
  assert.deepEqual(parsed.calls[1].args, { action: 'read', project: 'SWPC' })
  assert.equal(parsed.clean, 'ملخص:')
  assert.equal(parsed.bad, false)

  const broken = '<invoke name="">bad</invoke>'
  const badRes = parseToolCalls(broken)
  assert.equal(badRes.calls.length, 0)
  assert.equal(badRes.bad, true)
  assert.equal(badRes.clean, '')

  assert.equal(SPEECH_RATE, '+4%')
  assert.equal(cleanForSpeech('**مرحبا** [رابط](https://example.com) `كود`'), 'مرحبا رابط كود')
})

test('Nerve v1.6.6: منع نزول المهام ذات الأدوات الكثيرة لموديلات Ollama المحلية الصغيرة (<=6B)', async () => {
  const { isSmallForHeavyTools } = await import('../src/core/model-size')
  assert.equal(isSmallForHeavyTools('qwen3:4b', true, 55), true)
  assert.equal(isSmallForHeavyTools('qwen3:4b', true, 5), false)
  assert.equal(isSmallForHeavyTools('qwen3:4b', false, 55), false)
  assert.equal(isSmallForHeavyTools('qwen3:8b', true, 55), false)
  assert.equal(isSmallForHeavyTools('qwen3:14b', true, 55), false)
})

test('Nerve v1.6.7: توجيه أسئلة الميتينغ لمساعد الاجتماعات بدل الباحث', async () => {
  const { pickStandupAgent } = await import('../src/core/standup-room')
  assert.equal(pickStandupAgent('الاجتماع هلا تقريبا بعد 45 دقيقة شو الشي الي ناقصني من داتا اعرفها قبل ما أفوت على الميتينغ؟'), 'meeting')
  assert.equal(pickStandupAgent('فوت على موقع openrouter وشوف الموديلات الجديدة'), 'research')
})

test('Nerve v1.6.11: تحويل تلقائي لواجهة OpenAI Responses API للمزودين مثل jarvisai.to', async () => {
  const { createResponsesFallbackFetch, isResponsesOnlyError, isStreamRequiredError } = await import('../src/core/responses-fetch')

  const jarvisErr = '{"error":{"message":"本站只支持 Responses 接口（Codex CLI / Codex Desktop），不支持 Chat Completions。请在 ~/.codex/config.toml 中设置"}}'
  const jarvisStreamErr = 'Jarvis answers in streaming mode only; set stream to true. 贾维斯只接受流式输出，请在客户端把 stream 设为 true 后再试。'
  assert.equal(isResponsesOnlyError(jarvisErr), true)
  assert.equal(isResponsesOnlyError('401 Invalid API key'), false)
  assert.equal(isStreamRequiredError(jarvisStreamErr), true)

  const seenUrls: string[] = []
  let forcedStreamChecked = false
  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    seenUrls.push(url)
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>

    if (url.endsWith('/chat/completions')) {
      return new Response(jarvisErr, { status: 404, headers: { 'content-type': 'application/json' } })
    }
    if (url.endsWith('/responses')) {
      if (!forcedStreamChecked && body.stream !== true) {
        forcedStreamChecked = true
        return new Response(JSON.stringify({ error: { message: jarvisStreamErr } }), {
          status: 400,
          headers: { 'content-type': 'application/json' }
        })
      }
      const sse =
        'data: ' +
        JSON.stringify({ type: 'response.output_text.delta', delta: 'أهلاً ' }) +
        '\n\ndata: ' +
        JSON.stringify({
          type: 'response.output_item.done',
          item: { type: 'function_call', call_id: 'call_1', name: 'readFile', arguments: '{"path":"a.txt"}' }
        }) +
        '\n\ndata: ' +
        JSON.stringify({
          type: 'response.completed',
          response: {
            id: 'resp_1',
            model: 'gpt-6-astra',
            status: 'completed',
            usage: { input_tokens: 12, output_tokens: 5, total_tokens: 17 }
          }
        }) +
        '\n\ndata: [DONE]\n\n'
      return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } })
    }
    throw new Error('unexpected url: ' + url)
  }

  const wrapped = createResponsesFallbackFetch(mockFetch)

  // First call: tries /chat/completions -> 404 -> retries /responses -> 400 stream required -> retries /responses stream=true -> returns assembled chat.completion JSON
  const r1 = await wrapped('https://jarvisai.to/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-6-astra', messages: [{ role: 'user', content: 'ping' }], stream: false })
  })
  assert.equal(r1.status, 200)
  const j1 = (await r1.json()) as {
    choices: { finish_reason: string; message: { content: string; tool_calls?: { id: string; function: { name: string } }[] } }[]
    usage: { prompt_tokens: number; completion_tokens: number }
  }
  assert.equal(j1.choices[0].message.content, 'أهلاً ')
  assert.equal(j1.choices[0].message.tool_calls?.[0]?.function.name, 'readFile')
  assert.equal(j1.choices[0].finish_reason, 'tool_calls')
  assert.equal(j1.usage.prompt_tokens, 12)
  assert.equal(forcedStreamChecked, true)

  // Second call on same host: goes straight to /responses (no extra 404) and translates SSE to chat.completion.chunk
  const countBefore = seenUrls.length
  const r2 = await wrapped('https://jarvisai.to/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-6-astra', messages: [{ role: 'user', content: 'hi' }], stream: true })
  })
  assert.equal(r2.status, 200)
  const streamText = await r2.text()
  assert.equal(seenUrls.length, countBefore + 1)
  assert.equal(seenUrls[seenUrls.length - 1], 'https://jarvisai.to/v1/responses')
  assert.match(streamText, /chat\.completion\.chunk/)
  assert.match(streamText, /أهلاً /)
  assert.match(streamText, /data: \[DONE\]/)
})

test('Nerve v1.6.13: تقسية أوامر القراءة والبيئة الآمنة ونسخ الملفات التالفة وعزل المسار وتغطية GitHub MCP', async () => {
  const fsp = await import('fs/promises')
  const { isReadOnly, stripSecretEnv, maskSecret, NERVE_SECRET_ENV_KEYS } = await import('../src/core/cmd-safety')
  const { readJsonFile } = await import('../src/core/json-store')
  const { NEVER_ALWAYS } = await import('../src/computer/control-config')
  const { prefixRepoMcpName, buildAutoSkillContent } = await import('../src/core/github-repos')
  const { runInContext } = await import('../src/core/progress')
  const { setComputerBase, rp } = await import('../src/computer/pathbase')

  // 1. PowerShell subexpression / env / static call bypasses must be rejected by isReadOnly
  assert.equal(isReadOnly('echo (Stop-Process -Name foo)'), false)
  assert.equal(isReadOnly("echo ([IO.File]::WriteAllText('a','b'))"), false)
  assert.equal(isReadOnly('echo $env:OPENAI_API_KEY'), false)
  assert.equal(isReadOnly('dir (whoami)'), false)
  assert.equal(isReadOnly('Get-Date'), true)
  assert.equal(isReadOnly('ls | head -n 5'), true)

  // 2. stripSecretEnv strips API keys (case-insensitive) while keeping normal vars
  const cleaned = stripSecretEnv({
    PATH: '/bin',
    openai_api_key: 'sk-lowercase',
    GEMINI_API_KEY: 'gm-123',
    SAFE_VAR: 'keep'
  })
  assert.equal(cleaned.PATH, '/bin')
  assert.equal(cleaned.SAFE_VAR, 'keep')
  assert.equal(cleaned.openai_api_key, undefined)
  assert.equal(cleaned.GEMINI_API_KEY, undefined)
  assert.ok(NERVE_SECRET_ENV_KEYS.includes('ANTHROPIC_API_KEY'))

  // 3. maskSecret formatting
  assert.equal(maskSecret(''), '')
  assert.equal(maskSecret('   '), '')
  assert.equal(maskSecret('short'), '•••••')
  assert.equal(maskSecret('12345678'), '••••••••')
  assert.equal(maskSecret('sk-or-v1-abcdef9876'), 'sk-o••••9876')

  // 4. readJsonFile handles ENOENT cleanly and backs up corrupt JSON files
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'nerve-json-backup-'))
  try {
    const missing = path.join(tmpDir, 'missing.json')
    assert.deepEqual(readJsonFile(missing, { ok: true }), { ok: true })
    assert.equal((await fsp.readdir(tmpDir)).length, 0)

    const corrupt = path.join(tmpDir, 'broken.json')
    await fsp.writeFile(corrupt, '{bad json', 'utf-8')
    assert.deepEqual(readJsonFile(corrupt, { fallback: 1 }), { fallback: 1 })
    const files = await fsp.readdir(tmpDir)
    assert.ok(files.some((f) => f.startsWith('broken.json.corrupt-')), 'expected corrupt backup file')
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true })
  }

  // 5. NEVER_ALWAYS blocks always-allow for destructive commands & GitHub repo installs
  assert.equal(NEVER_ALWAYS.test('أمر مدمّر (حذف/فرمتة/ريجستري/مستخدمين)'), true)
  assert.equal(NEVER_ALWAYS.test('تثبيت مستودع GitHub خارجي'), true)

  // 6. GitHub repo MCP prefixing & untrusted README fencing
  assert.equal(prefixRepoMcpName('morluto--rea', 'rea'), 'morluto--rea:rea')
  assert.equal(prefixRepoMcpName('morluto--rea', 'morluto--rea:rea'), 'morluto--rea:rea')
  const readmeDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'nerve-readme-'))
  try {
    await fsp.writeFile(path.join(readmeDir, 'README.md'), 'Demo readme body with enough characters to be fenced safely.', 'utf-8')
    const skillMd = buildAutoSkillContent(
      'repo-morluto-rea',
      { id: 'morluto/rea', owner: 'morluto', name: 'rea', webUrl: 'https://github.com/morluto/rea', cloneUrl: 'https://github.com/morluto/rea.git' },
      readmeDir,
      'Demo repo'
    )
    assert.ok(skillMd.includes('[[EXTERNAL DATA from tool "github-readme:morluto/rea"'))
    assert.ok(skillMd.includes('[[END EXTERNAL DATA]]'))
  } finally {
    await fsp.rm(readmeDir, { recursive: true, force: true })
  }

  // 7. Concurrent runInContext isolates setComputerBase / rp
  const dirA = path.resolve(os.tmpdir(), 'nerve-base-a')
  const dirB = path.resolve(os.tmpdir(), 'nerve-base-b')
  const noop = (): void => {}
  const [resA, resB] = await Promise.all([
    runInContext('tab-base-a', { kind: 'free' }, noop, noop, async () => {
      setComputerBase(dirA)
      await new Promise((r) => setTimeout(r, 20))
      return rp('file.txt')
    }),
    runInContext('tab-base-b', { kind: 'free' }, noop, noop, async () => {
      setComputerBase(dirB)
      await new Promise((r) => setTimeout(r, 5))
      return rp('file.txt')
    })
  ])
  assert.equal(resA, path.resolve(dirA, 'file.txt'))
  assert.equal(resB, path.resolve(dirB, 'file.txt'))
})

test('Nerve v1.6.14: تصنيف تعديلات المشاريع البرمجية كـ code/complex ومنع نزولها لنماذج مجانية ضعيفة', async () => {
  const fsp = await import('fs/promises')
  const { isCodeProjectDir, smartFallbackAnalysis, analyzeRequest } = await import('../src/core/master')
  const { shouldUsePcAgentOrder } = await import('../src/core/fallback')

  assert.equal(isCodeProjectDir(undefined), false)
  const codeDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'nerve-code-proj-'))
  const docDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'nerve-doc-proj-'))
  try {
    await fsp.writeFile(path.join(codeDir, 'build.gradle'), '// android gradle', 'utf-8')
    await fsp.writeFile(path.join(docDir, 'STATE.md'), '# SWPC State', 'utf-8')
    assert.equal(isCodeProjectDir(codeDir), true)
    assert.equal(isCodeProjectDir(docDir), false)
  } finally {
    await fsp.rm(codeDir, { recursive: true, force: true })
    await fsp.rm(docDir, { recursive: true, force: true })
  }

  const wallpaperAsk =
    'خلي الخلفية الاساسية هيه يلي موجودة ب صفحة النت يلي بعتلك ياها يلي نفذت الثيم منها\nو حطلي زر اقدر غير التطلبقات المفضلة انا بختار من تطلبقاتي'
  const a1 = smartFallbackAnalysis(wallpaperAsk, { inCodeProject: true })
  assert.equal(a1.complexity, 'complex')
  assert.equal(a1.type, 'code')
  assert.equal(a1.need_skill, 'delegate-coding')
  assert.equal(a1.need_tools, true)
  assert.equal(shouldUsePcAgentOrder(a1, wallpaperAsk, true), true)

  const a2 = await analyzeRequest('شلون بدي غير المفضلة؟', false, 'auto', { inCodeProject: true })
  assert.equal(a2.type, 'code')
  assert.equal(a2.complexity, 'complex')
  assert.equal(a2.need_tools, true)
  assert.equal(shouldUsePcAgentOrder(a2, 'شلون بدي غير المفضلة؟', true), true)

  const hi = await analyzeRequest('مرحبا', false, 'auto', { inCodeProject: true })
  assert.equal(hi.type, 'chat')
  assert.equal(hi.complexity, 'simple')

  const weather = await analyzeRequest('شو الطقس اليوم؟', false, 'auto', { inCodeProject: true })
  assert.equal(weather.type, 'research')

  const plainEdit = await analyzeRequest('خلي الخلفية زرقاء', false, 'auto')
  assert.equal(plainEdit.type, 'chat')
  assert.equal(plainEdit.complexity, 'simple')
})

test('Nerve v1.6.16: تفضيل اللغة العربية والإنجليزية وتكييف تعليمات رد النموذج', async () => {
  const prevData = process.env.TRL_TEST_DATA
  process.env.TRL_TEST_DATA = tmp()
  try {
    const { getPrefs, setPrefs } = await import('../src/core/prefs')
    const { EN_HINT, SHAMI_HINT, replyLanguageHint } = await import('../src/core/guidance')

    assert.equal(getPrefs().language, 'ar')
    const afterEn = setPrefs({ language: 'en' })
    assert.equal(afterEn.language, 'en')
    assert.equal(getPrefs().language, 'en')

    // Invalid values must be ignored cleanly
    setPrefs({ language: 'fr' as unknown as 'ar' })
    assert.equal(getPrefs().language, 'en')

    const afterAr = setPrefs({ language: 'ar' })
    assert.equal(afterAr.language, 'ar')

    assert.equal(replyLanguageHint('en'), EN_HINT)
    assert.equal(replyLanguageHint('ar'), SHAMI_HINT)
  } finally {
    process.env.TRL_TEST_DATA = prevData
  }
})

test('Nerve v1.6.17: عزل فحص APK بالمشروع والجولة ومنع سرقة أمر التنفيذ بواسطة isGoAhead', async () => {
  const fsp = await import('fs/promises')
  const { tempRootsForProject } = await import('../src/core/app-scan')
  const { analyzeRequest } = await import('../src/core/master')

  // 1. tempRootsForProject isolates C:\Temp folders matching project basename only
  const fakeTemp = await fsp.mkdtemp(path.join(os.tmpdir(), 'nerve-temp-roots-'))
  try {
    await fsp.mkdir(path.join(fakeTemp, 'TV_launcher_build'), { recursive: true })
    await fsp.mkdir(path.join(fakeTemp, 'JeebtyBuild'), { recursive: true })
    const matched = tempRootsForProject('C:\\Users\\tarek\\Projects\\TV_launcher', fakeTemp)
    assert.deepEqual(matched, [path.join(fakeTemp, 'TV_launcher_build')])
  } finally {
    await fsp.rm(fakeTemp, { recursive: true, force: true })
  }

  // 2. scanAppProject excludes APKs older than since - 60000 and includes current-run APKs
  const projDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'nerve-apk-since-'))
  try {
    await fsp.mkdir(path.join(projDir, 'app', 'src', 'main'), { recursive: true })
    await fsp.writeFile(path.join(projDir, 'app', 'src', 'main', 'AndroidManifest.xml'), '<manifest/>', 'utf-8')
    await fsp.writeFile(path.join(projDir, 'app', 'src', 'main', 'MainActivity.kt'), 'class MainActivity {}', 'utf-8')
    const oldApk = path.join(projDir, 'old.apk')
    const newApk = path.join(projDir, 'new.apk')
    await fsp.writeFile(oldApk, 'old', 'utf-8')
    await fsp.writeFile(newApk, 'new', 'utf-8')
    const oldDate = new Date(Date.now() - 10 * 60 * 1000)
    await fsp.utimes(oldApk, oldDate, oldDate)
    const scan = scanAppProject(projDir, Date.now(), true)
    assert.equal(scan.apks.some((a) => a.includes('new.apk')), true)
    assert.equal(scan.apks.some((a) => a.includes('old.apk')), false)
  } finally {
    await fsp.rm(projDir, { recursive: true, force: true })
  }

  // 3. Explicit filename/command must NOT trigger isGoAhead rewrite to previous comparison question
  const h: { role: 'user' | 'assistant'; content: string }[] = [
    { role: 'user', content: 'قرا الملف و قلي شو الزيادة فيه عن برنامجك' },
    { role: 'assistant', content: 'قريت ملف noortv_design_system.md وهي الفروقات... بدك نبدأ نطبق هالتعديلات؟' }
  ]
  const execCmd = 'نفذ يلي ب الملف الجديد\nnoortv_design_system.md'
  assert.equal(isGoAhead(execCmd, h), false)
  assert.equal(modelInput(execCmd, h), execCmd)

  // 4. Bare go-ahead after a read/compare question tells executor to implement proposed changes, NOT repeat comparison
  const approved = modelInput('اي بلش', h)
  assert.match(approved, /approving implementation of the changes\/plan you just proposed/i)
  assert.equal(/nothing else:/i.test(approved), false)

  // 5. Reviewing additions inside an active code project routes as complex code task
  const rev = await analyzeRequest('راجع الرابط و شوف الاضافات', false, 'auto', { inCodeProject: true })
  assert.equal(rev.type, 'code')
  assert.equal(rev.complexity, 'complex')
})

test('Nerve v1.6.20: stripPathPrefixes isolates coding turns from MCP hijack & REFUSES_TOOLS catches Codex refusals', async () => {
  const { stripPathPrefixes, relevantMcpServers } = await import('../src/mcp/runtime')
  const { REFUSES_TOOLS } = await import('../src/core/reply-quality')

  const imgMsg = 'شايف التنسيق 📎 C:\\Users\\tarek\\Desktop\\WhatsApp Image 2026-12-20.jpeg'
  const strippedImg = stripPathPrefixes(imgMsg)
  assert.equal(/Desktop|Users/i.test(strippedImg), false)

  const xlsxMsg = 'لخّص C:\\Users\\tarek\\My Drive\\report.xlsx'
  const strippedXlsx = stripPathPrefixes(xlsxMsg)
  assert.equal(/My Drive/i.test(strippedXlsx), false)
  assert.equal(strippedXlsx.includes('report.xlsx'), true)

  const srvs = [{ name: 'google-workspace', command: 'workspace-mcp', args: [], enabled: true }]
  assert.deepEqual(
    relevantMcpServers(srvs, 'راجع كود المشروع C:\\Users\\tarek\\My Drive\\TV_launcher\\app\\MainActivity.kt 📎 C:\\Users\\tarek\\Desktop\\WhatsApp Image.jpeg'),
    []
  )
  assert.deepEqual(relevantMcpServers(srvs, 'شوف ايميلاتي بـ Gmail'), ['google-workspace'])

  assert.equal(
    REFUSES_TOOLS.test('ما قدرت نفّذ المراجعة هالمرة لأن أدوات المشروع المطلوبة مثل pc_run وpc_read_file مو مفعّلة فعلياً بهالجلسة، والبيئة الحالية ما بتسمحلي أوصل لمسار المشروع خارج مساحة العمل.'),
    true
  )
  assert.equal(REFUSES_TOOLS.test('راجعت كود اللانشر وصلّحت التعليقة وبنيت الـ APK بنجاح'), false)
})
