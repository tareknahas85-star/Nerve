import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileEvidence } from '../src/core/review'

test('review: fileEvidence lists real files and skips node_modules', () => {
  const d = mkdtempSync(join(tmpdir(), 'alto-rev-'))
  mkdirSync(join(d, 'src'))
  mkdirSync(join(d, 'node_modules'))
  writeFileSync(join(d, 'README.md'), 'hello')
  writeFileSync(join(d, 'src', 'main.js'), 'x')
  writeFileSync(join(d, 'node_modules', 'junk.js'), 'x')
  const out = fileEvidence(d)
  assert.match(out, /README\.md \(5 B\)/)
  assert.match(out, /src\/main\.js/)
  assert.doesNotMatch(out, /junk\.js/)
  assert.match(out, /EXISTS/)
})

test('review: fileEvidence is empty without a folder or for a missing one', () => {
  assert.equal(fileEvidence(undefined), '')
  assert.equal(fileEvidence(join(tmpdir(), 'alto-definitely-missing-' + Date.now())), '')
})
