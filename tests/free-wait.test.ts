import test from 'node:test'
import assert from 'node:assert/strict'
import { noteRateLimit, noteModelOk, freeResumeInfo } from '../src/core/model-health'

test('free wait: a rate-limit cooldown gives a short wait that ends within 30 minutes', () => {
  noteRateLimit('t-wait', Object.assign(new Error('429 rate limit exceeded'), { status: 429 }))
  const w = freeResumeInfo()
  assert.equal(w.kind, 'short')
  assert.ok(w.sec >= 5 && w.sec <= 1800, String(w.sec))
  noteModelOk('t-wait')
})

test('free wait: always returns a positive wait', () => {
  assert.ok(freeResumeInfo().sec > 0)
})
