import test from 'node:test'
import assert from 'node:assert/strict'
import { foldSystemPrompt, needsNoSystem } from '../src/core/system-fold'

test('system fold: the Gemma 400 message is recognised, other errors are not', () => {
  assert.equal(needsNoSystem('400 Developer instruction is not enabled for this model'), true)
  assert.equal(needsNoSystem('429 rate limit exceeded'), false)
  assert.equal(needsNoSystem('400 invalid api key'), false)
})

test('system fold: the system prompt moves into the first user message', () => {
  const p = {
    model: 'x',
    messages: [
      { role: 'system', content: 'be brief' },
      { role: 'user', content: 'hello' },
      { role: 'assistant', content: 'hi' },
      { role: 'user', content: 'again' }
    ]
  }
  const r = foldSystemPrompt(p)
  assert.equal(
    r.messages.some((m) => m.role === 'system'),
    false
  )
  assert.equal(r.messages.length, 3)
  assert.match(String(r.messages[0].content), /be brief[\s\S]*hello/)
  assert.equal(r.messages[2].content, 'again')
  assert.equal(p.messages.length, 4)
})

test('system fold: no system message means nothing changes', () => {
  const p = { messages: [{ role: 'user', content: 'hi' }] }
  assert.equal(foldSystemPrompt(p), p)
})
