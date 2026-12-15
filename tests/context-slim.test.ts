import test from 'node:test'
import assert from 'node:assert/strict'
import { slimOldContext } from '../src/core/context-slim'

test('context slim: old file contents and tool outputs shrink, the recent tail and the first message stay intact', () => {
  const big = 'x'.repeat(8000)
  const msgs: Parameters<typeof slimOldContext>[0] = [{ role: 'user', content: 'task ' + big }]
  for (let i = 0; i < 6; i++) {
    msgs.push({ role: 'assistant', content: null, tool_calls: [{ type: 'function', id: 'c' + i, function: { name: 'pc_write_file', arguments: JSON.stringify({ path: 'a.js', content: big }) } }] })
    msgs.push({ role: 'tool', tool_call_id: 'c' + i, content: big })
  }
  const saved = slimOldContext(msgs, 4)
  assert.ok(saved > 20000)
  assert.equal((msgs[0].content as string).length, 5 + 8000)
  const msg1Calls = msgs[1].tool_calls ?? []
  const a1 = JSON.parse(msg1Calls[0].function.arguments)
  assert.equal(a1.path, 'a.js')
  assert.ok(a1.content.length < 400)
  assert.ok((msgs[2].content as string).length < 1100)
  const tail = msgs[msgs.length - 1]
  assert.equal((tail.content as string).length, 8000)
  const lastCalls = msgs[msgs.length - 2].tool_calls ?? []
  const lastCall = JSON.parse(lastCalls[0].function.arguments)
  assert.equal(lastCall.content.length, 8000)
})