import test from 'node:test'
import assert from 'node:assert/strict'
import { pickNvidiaModels, isNvidiaModel, nvidiaModelId } from '../src/core/nvidia'

test('nvidia: ids carry the prefix and keep the bare model name', () => {
  const ids = pickNvidiaModels([])
  assert.ok(ids.length >= 3)
  assert.ok(ids.every(isNvidiaModel))
  assert.equal(nvidiaModelId('nvidia:meta/llama-3.3-70b-instruct'), 'meta/llama-3.3-70b-instruct')
  assert.equal(isNvidiaModel('nvidia/nemotron-3.5-super-vl:free'), false)
})

test('nvidia: preferred first, then other chat models; embeddings and the like are dropped', () => {
  const ids = pickNvidiaModels(['meta/llama-3.3-70b-instruct', 'nvidia/nv-embed-v1', 'some/other-model'])
  assert.deepEqual(ids, ['nvidia:meta/llama-3.3-70b-instruct', 'nvidia:some/other-model'])
})
test('nvidia: tool-less/tiny models from the live list never reach the chain; verified nemotron-ultra leads', () => {
  const live = ['bigcode/starcoder2-15b', 'google/gemma-3-4b-it', 'google/gemma-3-12b-it', 'nvidia/ai-synthetic-video-detector', 'nvidia/nemotron-3-ultra-550b-a55b', 'z-ai/glm-5.3-flash']
  const ids = pickNvidiaModels(live)
  assert.equal(ids[0], 'nvidia:nvidia/nemotron-3-ultra-550b-a55b')
  assert.ok(!ids.some((i) => /starcoder|gemma-3|detector/.test(i)))
})
