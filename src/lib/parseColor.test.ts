import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseColor } from './parseColor.ts'

test('hex in its usual spellings', () => {
  assert.deepEqual(parseColor('#9600ff'), [150, 0, 255])
  assert.deepEqual(parseColor('9600FF'), [150, 0, 255])
  assert.deepEqual(parseColor(' #f80 '), [255, 136, 0])
  assert.deepEqual(parseColor('0x9600ff'), [150, 0, 255])
})

test('RGB as numbers, with or without rgb()', () => {
  assert.deepEqual(parseColor('150, 0, 255'), [150, 0, 255])
  assert.deepEqual(parseColor('150 0 255'), [150, 0, 255])
  assert.deepEqual(parseColor('rgb(150, 0, 255)'), [150, 0, 255])
  assert.deepEqual(parseColor('RGB(150 0 255)'), [150, 0, 255])
})

test('anything else is refused, not guessed', () => {
  for (const bad of ['', 'purple', '#12345', '#ggg', '256, 0, 0', '1, 2', '1, 2, 3, 4', '-1 0 0', '1.5 2 3']) {
    assert.equal(parseColor(bad), null, JSON.stringify(bad))
  }
})
