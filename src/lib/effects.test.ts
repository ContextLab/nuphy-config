import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effect, effectFrame } from './effects.ts'

// Two rows of three LEDs: 0-2 and 3-5.
const board = { rows: [[0, 3], [3, 6]] as [number, number][], keyLeds: 6 }
const rgbOn = { name: 'effect', rgb: true, level: 100 }

test('Breath and Ray light the whole board one colour, which changes over time', () => {
  for (const name of ['Breath', 'Ray']) {
    const fx = effect([4, 1][['Breath', 'Ray'].indexOf(name)])
    assert.equal(fx.name, name)
    const now = effectFrame(fx, rgbOn, board, 0)
    assert.equal(new Set(now.map(String)).size, 1, `${name}: one colour across the board`)
    assert.notDeepEqual(effectFrame(fx, rgbOn, board, 3)[0], now[0], `${name}: the colour cycles`)
  }
})

test('Rise colours by row, not across each row', () => {
  const f = effectFrame(effect(7), rgbOn, board, 0)
  assert.deepEqual(f[0], f[2], 'same colour along a row')
  assert.notDeepEqual(f[0], f[3], 'rows differ')
})

test('Wave keeps the rainbow across each row', () => {
  const f = effectFrame(effect(6), rgbOn, board, 0)
  assert.notDeepEqual(f[0], f[2])
})

test('Flower is pastel: every channel stays well above zero', () => {
  const f = effectFrame(effect(5), rgbOn, board, 0)
  for (const c of f) assert.ok(Math.min(...c) >= 100, `pastel ${c}`)
})

test('With RGB off every effect is the chosen colour, at the brightness level', () => {
  const f = effectFrame(effect(4), { name: 'effect', rgb: false, color: [200, 100, 0], level: 50 }, board, 0)
  assert.deepEqual(f, Array(6).fill([100, 50, 0]))
})

test('Ripple, Galaxy and Flower no longer look the same in the preview', () => {
  const looks = [11, 9, 5].map((m) => `${effect(m).look}/${effect(m).colors ?? 'keys'}`)
  assert.equal(new Set(looks).size, 3, looks.join(' '))
})
