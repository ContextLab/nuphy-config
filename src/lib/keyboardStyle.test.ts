// Run with `pnpm test` (Node's built-in test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { KEYBOARD_STYLES, parseKeyboardStyle } from './keyboardStyle.ts'

test('parseKeyboardStyle defaults to dark for anything but a stored "white"', () => {
  assert.equal(parseKeyboardStyle('white'), 'white')
  assert.equal(parseKeyboardStyle('dark'), 'dark')
  assert.equal(parseKeyboardStyle(null), 'dark')
  assert.equal(parseKeyboardStyle(undefined), 'dark')
  assert.equal(parseKeyboardStyle('WHITE'), 'dark')
  assert.equal(parseKeyboardStyle('graphite'), 'dark')
})

test('the Device page offers Dark first (the default), then White', () => {
  assert.deepEqual(
    KEYBOARD_STYLES.map((s) => s.value),
    ['dark', 'white'],
  )
  for (const s of KEYBOARD_STYLES) assert.equal(parseKeyboardStyle(s.value), s.value)
})
