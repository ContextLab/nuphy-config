// Key words the backend refuses to write (src-tauri/src/engine.rs BLOCKED_WORDS): Boot, Reset and the
// factory Debug function. The UI skips them so a layer reset doesn't stop halfway on a stock Fn layer.
export const BLOCKED_WORDS: readonly number[] = [0x7e00, 0x7e13, 0x7e27]

export const isBlocked = (word: number) => BLOCKED_WORDS.includes(word)

/** The key writes that put `keys` back to `defaults`, leaving out keys whose stock word is blocked. */
export function resetWrites(keys: readonly number[], defaults: readonly number[]): { index: number; word: number }[] {
  const out: { index: number; word: number }[] = []
  keys.forEach((w, index) => {
    if (w !== defaults[index] && !isBlocked(defaults[index])) out.push({ index, word: defaults[index] })
  })
  return out
}
