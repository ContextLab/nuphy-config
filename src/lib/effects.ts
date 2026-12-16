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
  look: 'wave' | 'rise' | 'breathe' | 'twinkle' | 'flash' | 'reactive'
  /**
   * How the keyboard colours it with RGB on, as seen on an ANSI Air75 V3 (fw 1.0.17.6): a rainbow
   * across each row (keys, the default), one colour for the whole board that cycles (board), a
   * colour per row (rows), or a pale rainbow (pastel).
   */
  colors?: 'keys' | 'board' | 'rows' | 'pastel'
}

export const EFFECTS: Effect[] = [
  { mode: 6, name: 'Wave', color: true, speed: true, direction: ['→', '←'], look: 'wave' },
  { mode: 4, name: 'Breath', color: true, speed: true, look: 'breathe', colors: 'board' },
  { mode: 1, name: 'Ray', color: true, speed: true, look: 'flash', colors: 'board' },
  { mode: 7, name: 'Rise', color: true, speed: true, direction: ['↓', '↑'], look: 'rise', colors: 'rows' },
  { mode: 8, name: 'Spout', color: true, speed: true, direction: ['→', '←'], look: 'wave' },
  { mode: 10, name: 'Rotation', color: true, speed: true, direction: ['↓', '↑'], look: 'rise' },
  { mode: 11, name: 'Ripple', color: true, speed: true, look: 'reactive' },
  { mode: 9, name: 'Galaxy', color: true, speed: true, look: 'twinkle' },
  { mode: 5, name: 'Flower', color: true, speed: true, look: 'twinkle', colors: 'pastel' },
  { mode: 15, name: 'Rain', color: true, speed: true, look: 'rise' },
  { mode: 12, name: 'Point', color: true, speed: true, look: 'twinkle' },
  { mode: 13, name: 'Grid', color: true, speed: true, look: 'twinkle' },
  { mode: 14, name: 'Flow', color: true, speed: true, look: 'wave' },
  { mode: 2, name: 'Stair', color: true, speed: false, look: 'wave' },
  { mode: 16, name: 'Ribbon', color: false, speed: true, look: 'wave' },
  { mode: 20, name: 'Diagonal', color: false, speed: true, look: 'wave' },
  { mode: 17, name: 'Gaming', color: false, speed: true, look: 'twinkle' },
  { mode: 18, name: 'Identify', color: false, speed: true, look: 'twinkle' },
  { mode: 19, name: 'Windmill', color: false, speed: true, look: 'rise' },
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

/**
 * The preview's colours for an effect at `seconds` into it. The keyboard runs the animation itself;
 * this only matches how it colours the keys (`Effect.colors`). The motion is CSS (`Effect.look`).
 */
export function effectFrame(
  fx: Effect,
  base: { rgb?: boolean; color?: RGB; level?: number },
  board: { rows: [number, number][]; keyLeds: number },
  seconds: number,
): RGB[] {
  const level = Math.max(0, Math.min(100, base.level ?? 100)) / 100
  const frame: RGB[] = Array.from({ length: board.keyLeds }, () => [0, 0, 0])
  const rows = board.rows.length
  board.rows.forEach(([start, end], r) => {
    for (let led = start; led < end; led++) {
      const t = (led - start) / Math.max(1, end - start - 1)
      let c: RGB
      if (base.rgb === false) c = base.color ?? [255, 170, 110]
      else if (fx.colors === 'board') c = hue((seconds / CYCLE) % 1)
      else if (fx.colors === 'rows') c = hue((r / Math.max(1, rows)) * 0.83)
      else if (fx.colors === 'pastel') c = hue(t * 0.83).map((v) => Math.floor(110 + v * 0.55)) as RGB
      else c = hue(t * 0.83)
      frame[led] = c.map((v) => Math.floor(v * level)) as RGB
    }
  })
  return frame
}
