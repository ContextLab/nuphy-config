import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isBlocked, resetWrites } from './blocked.ts'

test('Boot, Reset and Debug are blocked; ordinary keys are not', () => {
  assert.equal(isBlocked(0x7e00), true)
  assert.equal(isBlocked(0x7e13), true)
  assert.equal(isBlocked(0x7e27), true)
  assert.equal(isBlocked(0x0004), false)
})

test('resetting a layer writes every changed key except blocked stock words', () => {
  // Stock Mac Fn1 has Reset at index 42; the user had remapped it and two other keys.
  const defaults = Array(98).fill(1)
  defaults[42] = 0x7e13
  defaults[5] = 0x003a
  const keys = [...defaults]
  keys[5] = 0x0004
  keys[42] = 0x0005
  keys[60] = 0x0006
  assert.deepEqual(resetWrites(keys, defaults), [
    { index: 5, word: 0x003a },
    { index: 60, word: 1 },
  ])
})
