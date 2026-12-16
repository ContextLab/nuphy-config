/**
 * The animations the keyboard runs by itself (light-state main mode), as NuPhy IO names them,
 * with which settings each one takes. `look` picks how the on-screen board hints at it.
 */
export type Effect = {
  mode: number
  name: string
  color: boolean
  speed: boolean
  /** Labels for direction 0 and 1, when it has one. */
  direction?: [string, string]
  /**
   * How the on-screen board hints at the motion, as seen on an ANSI Air75 V3 (fw 1.0.17.6): a sweep
   * across (wave) or down (rise) or diagonally (sweep), from the middle out (center), spinning round a
   * point above and right of centre (swirl), each half spinning its own way (twin-swirl), the whole
   * board breathing (breathe) or pulsing fast (flash), keys flickering (twinkle), drops that light and
   * fade (drops), keys lit by typing (reactive), or nothing moving (still).
   */
  look: 'wave' | 'rise' | 'sweep' | 'center' | 'swirl' | 'twin-swirl' | 'breathe' | 'flash' | 'twinkle' | 'drops' | 'reactive' | 'still'
  /**
   * How it colours the keys with RGB on: a rainbow across each row (keys, the default), one colour
   * for the whole board that cycles (board), a colour per row (rows), a rainbow along the diagonal
   * (diagonal), a colour per key at random (scatter, and a pale one with gaps: ribbon), a light
   * blue-green (cool), red on `keys` only (keys-only), or red blades on white (windmill). The rainbow
   * is saturated because the engine sends full red with it.
   */
  colors?: 'keys' | 'board' | 'rows' | 'diagonal' | 'scatter' | 'ribbon' | 'cool' | 'keys-only' | 'windmill'
  /** For keys-only: the keys it lights. */
  keys?: string[]
}

export const EFFECTS: Effect[] = [
  { mode: 6, name: 'Wave', color: true, speed: true, direction: ['→', '←'], look: 'wave' },
  { mode: 4, name: 'Breath', color: true, speed: true, look: 'breathe', colors: 'board' },
  { mode: 1, name: 'Ray', color: true, speed: true, look: 'flash', colors: 'board' },
  { mode: 7, name: 'Rise', color: true, speed: true, direction: ['↓', '↑'], look: 'rise', colors: 'rows' },
  { mode: 8, name: 'Spout', color: true, speed: true, direction: ['→', '←'], look: 'center' },
  { mode: 10, name: 'Rotation', color: true, speed: true, direction: ['↓', '↑'], look: 'swirl' },
  { mode: 11, name: 'Ripple', color: true, speed: true, look: 'reactive' },
  { mode: 9, name: 'Galaxy', color: true, speed: true, look: 'center' },
  { mode: 5, name: 'Flower', color: true, speed: true, look: 'twinkle', colors: 'scatter' },
  { mode: 15, name: 'Rain', color: true, speed: true, look: 'drops', colors: 'cool' },
  { mode: 12, name: 'Point', color: true, speed: true, look: 'reactive', colors: 'cool' },
  { mode: 13, name: 'Grid', color: true, speed: true, look: 'reactive' },
  { mode: 14, name: 'Flow', color: true, speed: true, look: 'sweep', colors: 'diagonal' },
  { mode: 2, name: 'Stair', color: true, speed: false, look: 'still' },
  { mode: 16, name: 'Ribbon', color: false, speed: true, look: 'wave', colors: 'ribbon' },
  { mode: 20, name: 'Diagonal', color: false, speed: true, look: 'twin-swirl' },
  { mode: 17, name: 'Gaming', color: false, speed: true, look: 'still', colors: 'keys-only', keys: ['esc', 'w', 'a', 's', 'd', 'up', 'down', 'left', 'right'] },
  { mode: 18, name: 'Identify', color: false, speed: true, look: 'still', colors: 'keys-only', keys: ['f', 'j', 'up'] },
  { mode: 19, name: 'Windmill', color: false, speed: true, look: 'swirl', colors: 'windmill' },
]

export function effect(mode?: number) {
  return EFFECTS.find((e) => e.mode === mode) ?? EFFECTS[0]
}

/** The shapes the keyboard can draw itself (main mode 22), by index. */
export const FIRMWARE_SHAPES = ['Heart', 'Smiley', 'Crying face', 'Butterfly', 'Crescent moon', 'Right arrow', 'Left arrow', 'Four-leaf clover']

type RGB = [number, number, number]

function hue(h: number): RGB {
  const i = Math.floor(h * 6)
  const f = h * 6 - i
  const q = 1 - f
  const rgb = [[1, f, 0], [q, 1, 0], [0, 1, f], [0, q, 1], [f, 0, 1], [1, 0, q]][((i % 6) + 6) % 6]
  return rgb.map((v) => Math.floor(v * 255)) as RGB
}

/** Seconds for the board-wide colour to go once round the rainbow. */
const CYCLE = 6

/** Where Rotation and Windmill spin: just above and right of the middle (fractions of the board). */
export const SPIN_CENTER = [0.6, 0.4] as const

/** A stable pseudo-random number in [0, 1) for a LED, so scattered colours don't jump between renders. */
function scatter(led: number) {
  return ((led * 0.618034 + 0.31) * 7.13) % 1
}

type Place = { id: string; led: number; x: number; y: number; w: number }

/**
 * The preview's colours for an effect at `seconds` into it. The keyboard runs the animation itself;
 * this matches how it colours the keys (`Effect.colors`); the motion is CSS (`Effect.look`). Effects
 * without a colour setting (`Effect.color` false) are always multicolour on the keyboard.
 */
export function effectFrame(
  fx: Effect,
  base: { rgb?: boolean; color?: RGB; level?: number },
  board: { rows: [number, number][]; keyLeds: number; keys?: Place[]; width?: number; height?: number },
  seconds: number,
): RGB[] {
  const level = Math.max(0, Math.min(100, base.level ?? 100)) / 100
  const frame: RGB[] = Array.from({ length: board.keyLeds }, () => [0, 0, 0])
  const rows = board.rows.length
  const at = new Map((board.keys ?? []).map((k) => [k.led, k]))
  const lit = new Set(fx.keys ?? [])
  const rainbow = base.rgb !== false || !fx.color
  board.rows.forEach(([start, end], r) => {
    for (let led = start; led < end; led++) {
      const t = (led - start) / Math.max(1, end - start - 1)
      const k = at.get(led)
      const x = k && board.width ? (k.x + k.w / 2) / board.width : t
      const y = k && board.height ? k.y / Math.max(1, board.height - 1) : r / Math.max(1, rows - 1)
      let c: RGB
      if (!rainbow) c = base.color ?? [255, 170, 110]
      else if (fx.colors === 'board') c = hue((seconds / CYCLE) % 1)
      else if (fx.colors === 'rows') c = hue((r / Math.max(1, rows)) * 0.83)
      else if (fx.colors === 'diagonal') c = hue((k ? (k.x + k.w / 2 + k.y) / ((board.width ?? 1) + (board.height ?? 1)) : (x + y) / 2) * 0.83)
      else if (fx.colors === 'scatter') c = hue(scatter(led))
      else if (fx.colors === 'ribbon') c = scatter(led) < 0.25 ? [0, 0, 0] : (hue(scatter(led * 3 + 1)).map((v) => Math.floor(110 + v * 0.55)) as RGB)
      else if (fx.colors === 'cool') c = hue(0.42 + scatter(led) * 0.14).map((v) => Math.floor(70 + v * 0.7)) as RGB
      else if (fx.colors === 'keys-only') c = k && lit.has(k.id) ? [255, 0, 0] : [0, 0, 0]
      else if (fx.colors === 'windmill') {
        const angle = Math.atan2(y - SPIN_CENTER[1], x - SPIN_CENTER[0])
        c = Math.sin(angle * 3) > 0.2 ? [255, 40, 40] : [255, 255, 255]
      } else c = hue(t * 0.83)
      frame[led] = c.map((v) => Math.floor(v * level)) as RGB
    }
  })
  return frame
}
