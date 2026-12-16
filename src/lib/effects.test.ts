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

test("The keyboard's rainbow is saturated in every effect: each colour has a full and an empty channel", () => {
  // The firmware sweeps the hue of the colour it's sent; the engine sends full red (engine.rs
  // rainbow_effects_send_a_saturated_colour), and a real Air75 V3 then shows a saturated rainbow.
  for (const fx of [6, 4, 1, 7, 8, 9, 5].map(effect)) {
    for (const s of [0, 2, 4]) {
      for (const c of effectFrame(fx, rgbOn, board, s)) assert.ok(Math.max(...c) >= 250 && Math.min(...c) <= 5, `${fx.name} saturated ${c}`)
    }
  }
})

test('One colour stays saturated: pure red is sent and shown as pure red', () => {
  const f = effectFrame(effect(6), { name: 'effect', rgb: false, color: [255, 0, 0], level: 100 }, board, 0)
  assert.deepEqual(f[0], [255, 0, 0])
})

test('With RGB off every effect is the chosen colour, at the brightness level', () => {
  const f = effectFrame(effect(4), { name: 'effect', rgb: false, color: [200, 100, 0], level: 50 }, board, 0)
  assert.deepEqual(f, Array(6).fill([100, 50, 0]))
})

test('Ripple, Galaxy and Flower no longer look the same in the preview', () => {
  const looks = [11, 9, 5].map((m) => `${effect(m).look}/${effect(m).colors ?? 'keys'}`)
  assert.equal(new Set(looks).size, 3, looks.join(' '))
})

// A 3x2 board with real key ids, for effects coloured by position or by key.
const grid = {
  rows: [[0, 3], [3, 6]] as [number, number][],
  keyLeds: 6,
  width: 3,
  height: 2,
  keys: [
    { id: 'esc', led: 0, x: 0, y: 0, w: 1 }, { id: 'w', led: 1, x: 1, y: 0, w: 1 }, { id: 'f', led: 2, x: 2, y: 0, w: 1 },
    { id: 'a', led: 3, x: 0, y: 1, w: 1 }, { id: 'up', led: 4, x: 1, y: 1, w: 1 }, { id: 'j', led: 5, x: 2, y: 1, w: 1 },
  ],
}
const RED = [255, 0, 0]
const DARK = [0, 0, 0]

test('Gaming lights Esc, WASD and the arrows red; the rest is dark', () => {
  const f = effectFrame(effect(17), rgbOn, grid, 0)
  assert.deepEqual(f, [RED, RED, DARK, RED, RED, DARK])
  assert.equal(effect(17).look, 'still')
})

test('Identify lights F, J and Up red; the rest is dark', () => {
  const f = effectFrame(effect(18), rgbOn, grid, 0)
  assert.deepEqual(f, [DARK, DARK, RED, DARK, RED, RED])
  assert.equal(effect(18).look, 'still')
})

test('Stair is a still rainbow', () => {
  assert.equal(effect(2).look, 'still')
})

test('Flow runs its rainbow diagonally: keys on the same diagonal match', () => {
  const f = effectFrame(effect(14), rgbOn, grid, 0)
  assert.deepEqual(f[1], f[3], 'one right = one down')
  assert.notDeepEqual(f[0], f[4])
})

test('Rain and Point use a light blue-green palette', () => {
  for (const m of [15, 12]) {
    for (const [r, g, b] of effectFrame(effect(m), rgbOn, grid, 0)) assert.ok(g > r && b > r, `${effect(m).name} ${[r, g, b]}`)
  }
})

test('Flower and Ribbon scatter colours key by key instead of sweeping across', () => {
  const sweep = effectFrame(effect(6), rgbOn, grid, 0)
  for (const m of [5, 16]) assert.notDeepEqual(effectFrame(effect(m), rgbOn, grid, 0), sweep, effect(m).name)
})

test('Windmill has red blades on white', () => {
  const f = effectFrame(effect(19), rgbOn, grid, 0)
  assert.ok(f.some(([r, g, b]) => r > 200 && g < 120 && b < 120), 'a red blade')
  assert.ok(f.some(([r, g, b]) => r > 200 && g > 200 && b > 200), 'white behind it')
})

test('Each moving effect gets the motion seen on the keyboard', () => {
  const look = (m: number) => effect(m).look
  assert.equal(look(9), 'center') // Galaxy: from the middle out to the edges
  assert.equal(look(8), 'center') // Spout: the same
  assert.equal(look(10), 'swirl') // Rotation
  assert.equal(look(19), 'swirl') // Windmill
  assert.equal(look(20), 'twin-swirl') // Diagonal: each half spins its own way
  assert.equal(look(14), 'sweep') // Flow
  assert.equal(look(15), 'drops') // Rain
  for (const m of [11, 12, 13]) assert.equal(look(m), 'reactive', effect(m).name) // lit by key presses
})
