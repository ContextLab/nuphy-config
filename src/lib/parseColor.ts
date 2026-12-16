/**
 * A colour typed by hand: hex (#9600ff, 9600ff, #f80, 0x9600ff) or RGB (150, 0, 255 / 150 0 255 /
 * rgb(150, 0, 255)). Returns null for anything else rather than guessing.
 */
export function parseColor(text: string): [number, number, number] | null {
  const s = text.trim().toLowerCase()
  const hex = s.match(/^(?:#|0x)?([0-9a-f]{3}|[0-9a-f]{6})$/)
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1]
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
  }
  const rgb = s.match(/^(?:rgb\(\s*)?(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})(?:\s*\))?$/)
  if (!rgb) return null
  const c = rgb.slice(1, 4).map(Number)
  return c.every((v) => v <= 255) ? (c as [number, number, number]) : null
}
