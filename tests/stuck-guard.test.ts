import test from 'node:test'
import assert from 'node:assert/strict'
import { errorSignature, StuckTracker } from '../src/core/stuck-guard'
import { installClaimWithoutProof } from '../src/core/claim-proof'

test('stuck guard: same crash code repeats -> hint on the 3rd, stop on the 6th, clean output never counts', () => {
  const t = new StuckTracker()
  const levels = [1, 2, 3, 4, 5, 6].map((i) => t.note('install exit: -1073741819\nFaulting module System.dll Exception code: 0xc0000005 offset ' + i).level)
  assert.deepEqual(levels, ['ok', 'ok', 'hint', 'ok', 'ok', 'stop'])
  assert.equal(new StuckTracker().note('Build complete, 0 errors').level, 'ok')
  assert.equal(errorSignature('all good'), null)
})

test('stuck guard: retries match even when paths and numbers differ', () => {
  const a = errorSignature('Error: ENOENT cannot find C:\\Temp\\a1\\x.exe line 10')
  const b = errorSignature('Error: ENOENT cannot find C:\\Temp\\b2\\x.exe line 99')
  assert.equal(a, b)
})

test('claim proof: "installer works" with no install command that exited 0 is flagged; a real run clears it', () => {
  assert.equal(installClaimWithoutProof('NSIS installer: التثبيت الصامت اشتغل', []), true)
  assert.equal(installClaimWithoutProof('خلص', [{ name: 'pc_write_file', key: 'pc_write_file{"path":"STATE.md","content":"NSIS installer works"}', out: 'ok' }]), true)
  assert.equal(installClaimWithoutProof('NSIS installer works', [{ name: 'pc_run', key: 'pc_run{"command":"setup.exe /S"}', out: 'install exit: 0' }]), false)
  assert.equal(installClaimWithoutProof('NSIS installer works', [{ name: 'pc_run', key: 'pc_run{"command":"setup.exe /S"}', out: 'install exit: -1073741819' }]), true)
})