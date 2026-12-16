import { SPIN_CENTER, type Effect } from '../lib/effects'
import { AnimatePresence, motion } from 'motion/react'
import { useState, type ReactNode, type SVGProps } from 'react'
import { glow, type RGB } from '../lib/color'
import { ACCENT, type Board, type Key } from '../lib/layout'
import { useKeyboardStyle } from '../lib/keyboardStyle'
import { useLayout } from '../lib/useLayout'
import { KeyIcon } from './icons'

const U = 60 // px per key unit in the drawing
const PAD_X = 26 // case bezel left and right (the side lights sit in it)
const PAD_Y = 22
const GAP = 3 // between keycaps

/**
 * Where a board's side lights are drawn: bars in the bezel, as [side, first row, rows tall, LEDs].
 * The Air boards have ten each side of the top row. Halo's light bar runs down both sides; Kick75
 * and Node have five LEDs, drawn on the left edge (where they sit on the case is a guess).
 */
function rails(b: Board): { side: 'left' | 'right'; top: number; rows: number; leds: number }[] {
  if (b.family === 'air75' || b.family === 'air') return [{ side: 'left', top: 0, rows: 1, leds: 10 }, { side: 'right', top: 0, rows: 1, leds: 10 }]
  if (b.family === 'halo') {
    const half = Math.ceil(b.sideLeds / 2)
    return [{ side: 'left', top: 0, rows: b.height, leds: half }, { side: 'right', top: 0, rows: b.height, leds: b.sideLeds - half }]
  }
  return [{ side: 'left', top: 0, rows: Math.min(2, b.height), leds: b.sideLeds }]
}

export type SideView = { mode: number; brightness: number; speed: number; color: RGB }

/** A hint of the keyboard's own animation; the real thing runs on the keyboard. */
export type Motion = { look: Effect['look']; seconds: number; reverse?: boolean }

type Props = {
  /** One colour per key LED. */
  frame: RGB[]
  side?: SideView
  /** Keys not in here fade back, to point at the ones that matter on this page. */
  focus?: Set<string>
  /** Outline some keys, e.g. the ones Karabiner remaps. */
  rings?: Record<string, string>
  /** A small caption on the keycap, under its legend. */
  badges?: Record<string, string>
  /** Brings the side lights forward (and the keys back). */
  sideFocus?: boolean
  painting?: { color: RGB | null }
  motion?: Motion
  /** Replace what's printed on keys, e.g. with what they're mapped to. `faint` for pass-through keys. */
  legends?: Record<string, { label: string; faint?: boolean }>
  onKeyDown?: (key: Key, e: React.PointerEvent) => void
  onKeyEnter?: (key: Key, e: React.PointerEvent) => void
  tip?: (key: Key) => ReactNode
}

/** The keyboard in the current layout (useLayout), drawn to scale with what each LED is showing. */
export function Keyboard({ frame, side, focus, rings, badges, sideFocus, painting, motion: anim, legends, onKeyDown, onKeyEnter, tip }: Props) {
  const [hover, setHover] = useState<Key | null>(null)
  const board = useLayout()
  const { keys: KEYS, title, width: WIDTH, height: HEIGHT, accessory } = board
  const W = WIDTH * U + PAD_X * 2
  const H = HEIGHT * U + PAD_Y * 2
  const phase = (k: Key) => keyPhase(k, board)
  // White caps: accents are solid caps, legends stay printed grey, and LED light shows as a glow
  // around the cap and a light tint on it (index.css [data-caps='white']).
  const caps = useKeyboardStyle()
  const white = caps === 'white'

  const sideGlow = side && side.mode !== 4 ? glow(side.color.map((v) => (v * side.brightness) / 100)) : null
  const breathe = side?.mode === 3
  const neon = side?.mode === 1
  const breatheSeconds = 1.4 + (side?.speed ?? 2) * 0.7

  const rail = (r: ReturnType<typeof rails>[number]) =>
    Array.from({ length: r.leds }, (_, i) => {
      const x = r.side === 'left' ? PAD_X / 2 - 1 : W - PAD_X / 2 + 1
      const top = PAD_Y + r.top * U + GAP + 2
      const seg = (r.rows * U - GAP * 2 - 4) / r.leds
      return (
        <rect
          key={`${r.side}-${i}`}
          x={x - 2}
          y={top + i * seg + 0.6}
          width={4}
          height={seg - 1.2}
          rx={1.2}
          className="rail-seg"
          style={{ fill: sideGlow ? sideGlow.color : 'var(--kb-rail-off)', opacity: sideGlow ? 0.4 + sideGlow.strength * 0.6 : 1 }}
        />
      )
    })

  const knobX = accessory ? PAD_X + accessory.x * U + U / 2 : 0
  const knobY = accessory ? PAD_Y + accessory.y * U + U / 2 : 0

  return (
    <div
      data-caps={caps}
      className={`kb${painting ? ' painting' : ''}${sideFocus ? ' side-focus' : ''}${anim ? ` anim anim-${anim.look}${anim.reverse ? ' reverse' : ''}` : ''}`}
      style={anim ? ({ '--anim': `${anim.seconds}s` } as React.CSSProperties) : undefined}
      onPointerLeave={() => setHover(null)}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="kb-svg" role="img" aria-label={title}>
        <defs>
          <filter id="kb-bloom" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="9" />
          </filter>
          <filter id="kb-rail-bloom" x="-300%" y="-50%" width="700%" height="200%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
          <linearGradient id="kb-case" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--kb-case-top)" />
            <stop offset="1" stopColor="var(--kb-case-bottom)" />
          </linearGradient>
          <linearGradient id="kb-cap" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--kb-cap-top)" />
            <stop offset="1" stopColor="var(--kb-cap)" />
          </linearGradient>
          <radialGradient id="kb-knob" cx="0.4" cy="0.35" r="0.7">
            <stop offset="0" stopColor="#ff8a5c" />
            <stop offset="1" stopColor="#e2502a" />
          </radialGradient>
        </defs>

        <rect x={1} y={1} width={W - 2} height={H - 2} rx={22} fill="url(#kb-case)" className="kb-case" />
        <rect x={PAD_X - 4} y={PAD_Y - 4} width={WIDTH * U + 8} height={HEIGHT * U + 8} rx={8} className="kb-well" />

        {/* Side lights: two short bars beside the function row. Bloom first, then the LEDs. */}
        <g className={`rails${breathe ? ' breathe' : ''}${neon ? ' neon' : ''}`} style={{ animationDuration: `${breatheSeconds}s` }}>
          {sideGlow && <g filter="url(#kb-rail-bloom)">{rails(board).map(rail)}</g>}
          {rails(board).map(rail)}
        </g>

        {/* Light spilling out from under the keys, one blur for all of them. */}
        <g filter="url(#kb-bloom)" className="blooms">
          {KEYS.map((k) => {
            const g = glow(frame[k.led] ?? [0, 0, 0])
            const dim = focus && !focus.has(k.id)
            return (
              <Outline
                key={k.id}
                of={k}
                unit={U}
                x={PAD_X + k.x * U}
                y={PAD_Y + k.y * U}
                w={k.w * U}
                h={(k.h ?? 1) * U}
                r={12}
                className="bloom"
                style={{ fill: g.color, opacity: g.strength * (dim ? 0.25 : 1), ...phase(k) }}
              />
            )
          })}
        </g>

        {KEYS.map((key) => {
          const legend = legends?.[key.id]
          const k: Key = legend ? { ...key, label: legend.label, sub: undefined, icon: undefined } : key
          const c = frame[k.led] ?? [0, 0, 0]
          const g = glow(c)
          const x = PAD_X + k.x * U + GAP
          const y = PAD_Y + k.y * U + GAP
          const w = k.w * U - GAP * 2
          const h = U - GAP * 2 // the legend row; ISO Enter's lower part hangs below it
          const full = (k.h ?? 1) * U - GAP * 2
          const shape = { of: k, unit: U, x, y, w, h: full }
          const inset = { ...shape, x: x + 4, y: y + 3, w: w - 8, h: full - 10 }
          const outer = { ...shape, x: x - 1.5, y: y - 1.5, w: w + 3, h: full + 3 }
          const cx = x + w / 2
          const dim = focus && !focus.has(k.id)
          const ring = rings?.[k.id]
          const badge = badges?.[k.id]
          const lit = g.strength > 0.04
          // Words get the small caps size; so do two-glyph kanji like 変換, which are as wide as a word.
          const words = (k.label.length > 2 && !/^F\d+$/.test(k.label)) || (!!legend && k.label.length > 1) || /[^\x00-\x7f]{2}/.test(k.label)
          const inkColor = lit && !white ? g.color : 'var(--kb-legend)'
          const iconOnly = !!k.icon && !k.label
          const accent = board.family === 'air75' ? ACCENT[k.id] : undefined
          const ink = lit && !white ? { fill: g.color, opacity: 0.6 + g.strength * 0.4 } : undefined
          const twoLine = !!k.sub && !badge
          return (
            <g
              key={k.id}
              className={`key${dim ? ' dim' : ''}${hover?.id === k.id ? ' hover' : ''}${legend?.faint ? ' faint' : ''}`}
              style={phase(k)}
              onPointerDown={(e) => onKeyDown?.(key, e)}
              onPointerEnter={(e) => {
                setHover(key)
                onKeyEnter?.(key, e)
              }}
            >
              <Outline {...shape} r={8} className="cap" fill="url(#kb-cap)" />
              {accent && <Outline {...shape} r={8} className="accent" style={{ fill: accent, opacity: white ? 1 : lit ? 0.16 : 0.28 }} />}
              <Outline {...shape} r={8} className="tint" style={{ fill: g.color, opacity: lit ? (white ? (accent ? 0.03 : 0.08) + g.strength * (accent ? 0.04 : 0.12) : 0.04 + g.strength * 0.08) : 0 }} />
              <Outline {...inset} r={6} className={`face${accent ? ' on-accent' : ''}`} />
              {twoLine && (
                <text x={cx} y={y + 21} className="legend sub" style={ink}>
                  {k.sub}
                </text>
              )}
              {k.icon && (
                <g style={lit && !white ? { opacity: 0.6 + g.strength * 0.4 } : undefined}>
                  <KeyIcon name={k.icon} x={iconOnly ? cx - 9 : cx - 6.5} y={iconOnly ? y + h / 2 - 11 : y + 9} size={iconOnly ? 18 : 13} color={inkColor} />
                </g>
              )}
              {k.label && (
                <text x={cx} y={k.icon ? y + 39 : twoLine ? y + 39 : badge ? y + 26 : y + 31} className={`legend${words ? ' words' : ''}${k.icon ? ' fkey' : ''}`} style={ink}>
                  {k.label}
                </text>
              )}
              {badge && (
                <text x={cx} y={y + h - 11} className="badge-text">
                  {badge}
                </text>
              )}
              {ring && <Outline {...outer} r={9.5} className="ring" style={{ stroke: ring }} />}
              {painting && hover?.id === k.id && (
                <Outline
                  {...outer}
                  r={9.5}
                  className="ring brush"
                  style={{ stroke: painting.color ? glow(painting.color).color : 'var(--muted)', strokeDasharray: painting.color ? undefined : '4 4' }}
                />
              )}
            </g>
          )
        })}

        {/* The knob: a cap with a dial on it (Kick75's is a bare dial). Node has a touch bar. None of them light. */}
        {accessory?.kind === 'knob' && (
          <g className="knob">
            <rect x={knobX - U / 2 + GAP} y={knobY - U / 2 + GAP} width={U - GAP * 2} height={U - GAP * 2} rx={8} fill="url(#kb-cap)" className="cap" />
            <circle cx={knobX} cy={knobY - 2} r={17} fill="url(#kb-knob)" className="knob-dial" />
            <path d={`M${knobX - 7} ${knobY + 5} L${knobX + 7} ${knobY - 9}`} className="knob-line" />
          </g>
        )}
        {accessory?.kind === 'roundknob' && (
          <g className="knob">
            <circle cx={knobX} cy={knobY} r={U / 2 - GAP} fill="url(#kb-knob)" className="knob-dial" />
            <path d={`M${knobX - 7} ${knobY + 7} L${knobX + 7} ${knobY - 7}`} className="knob-line" />
          </g>
        )}
        {accessory?.kind === 'touchbar' && (
          <rect x={PAD_X + accessory.x * U + GAP} y={PAD_Y + accessory.y * U + GAP} width={accessory.w * U - GAP * 2} height={accessory.h * U - GAP * 2} rx={(accessory.h * U) / 2} fill="url(#kb-cap)" className="cap" />
        )}
      </svg>

      <AnimatePresence>
        {hover && tip && (
          <motion.div
            key={hover.id}
            className="kb-tip"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.08 } }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            style={{
              left: `${((PAD_X + (hover.x + hover.w / 2) * U) / W) * 100}%`,
              top: `${((PAD_Y + hover.y * U) / H) * 100}%`,
            }}
          >
            {tip(hover)}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

type OutlineProps = { of: Key; unit: number; x: number; y: number; w: number; h: number; r: number } & Omit<SVGProps<SVGPathElement>, 'x' | 'y' | 'r'>

/**
 * A keycap's outline at (x, y), w by h: a rounded rectangle, or for a tall key (ISO Enter) an
 * upside-down L whose lower part is `k.w2` wide and flush right. Insets carry over: the lower part
 * loses as much width as the top does.
 */
function Outline({ of: k, unit, x, y, w, h, r, ...rest }: OutlineProps) {
  if (!k.h || !k.w2) return <rect x={x} y={y} width={w} height={h} rx={r} {...(rest as SVGProps<SVGRectElement>)} />
  const lower = w - (k.w - k.w2) * unit
  const top = h - (k.h - 1) * unit
  return <path d={rounded([[x, y], [x + w, y], [x + w, y + h], [x + w - lower, y + h], [x + w - lower, y + top], [x, y + top]], r)} {...rest} />
}

/** A closed path through the points with each corner rounded off by r (concave ones too). */
function rounded(points: [number, number][], r: number) {
  const n = points.length
  const toward = ([ax, ay]: number[], [bx, by]: number[]) => {
    const d = Math.hypot(bx - ax, by - ay)
    const t = Math.min(r, d / 2) / d
    return [ax + (bx - ax) * t, ay + (by - ay) * t]
  }
  let d = ''
  points.forEach((p, i) => {
    const a = toward(p, points[(i + n - 1) % n])
    const b = toward(p, points[(i + 1) % n])
    d += `${i ? 'L' : 'M'}${a[0]} ${a[1]}Q${p[0]} ${p[1]} ${b[0]} ${b[1]}`
  })
  return d + 'Z'
}

/** Where in an animation cycle each key sits, for the CSS that hints at keyboard effects. */
function keyPhase(k: Key, b: Board) {
  const x = (k.x + k.w / 2) / b.width
  const y = k.y / Math.max(1, b.height - 1)
  const turn = (cx: number, cy: number) => (Math.atan2(y - cy, x - cx) / (2 * Math.PI) + 1) % 1
  return {
    '--x': x,
    '--y': y,
    '--r': ((k.led * 37) % 23) / 23,
    // From the middle out, round the spin point, and along the diagonal from the top left.
    '--c': Math.abs(x - 0.5) * 2,
    '--a': turn(SPIN_CENTER[0], SPIN_CENTER[1]),
    // Diagonal: the left half turns clockwise round its own middle, the right half the other way.
    '--t': x < 0.5 ? turn(0.25, 0.5) : 1 - turn(0.75, 0.5),
    '--s': (k.x + k.w / 2 + k.y) / (b.width + b.height),
  } as React.CSSProperties
}

/** A thumbnail of a set of LEDs, for lists and the preset gallery. */
export function MiniBoard({ leds, base }: { leds: Record<string, RGB>; base?: RGB[] }) {
  const { keys: KEYS, width, height, accessory } = useLayout()
  const u = 10
  return (
    <svg viewBox={`0 0 ${width * u + 8} ${height * u + 8}`} className="mini">
      {KEYS.map((k) => {
        const c = leds[k.led] ?? base?.[k.led]
        const g = c ? glow(c) : null
        return (
          <Outline
            key={k.id}
            of={k}
            unit={u}
            x={4 + k.x * u + 1}
            y={4 + k.y * u + 1}
            w={k.w * u - 2}
            h={(k.h ?? 1) * u - 2}
            r={2}
            style={g && g.strength > 0 ? { fill: g.color, opacity: 0.35 + g.strength * 0.65 } : undefined}
            className={g && g.strength > 0 ? 'on' : 'off'}
          />
        )
      })}
      {accessory && accessory.kind !== 'touchbar' && <circle cx={4 + accessory.x * u + u / 2} cy={4 + accessory.y * u + u / 2} r={3} className="mini-knob" />}
    </svg>
  )
}
