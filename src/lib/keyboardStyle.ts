import { useSyncExternalStore } from 'react'

/** How the on-screen keyboard is drawn, to match the physical board's colourway. */
export type KeyboardStyle = 'dark' | 'white'

export const KEYBOARD_STYLES: { value: KeyboardStyle; label: string }[] = [
  { value: 'dark', label: 'Dark' },
  { value: 'white', label: 'White' },
]

const KEY = 'keyboard-style'
const listeners = new Set<() => void>()

/** A stored value, or the default (dark) for anything missing or unknown. */
export function parseKeyboardStyle(v: string | null | undefined): KeyboardStyle {
  return v === 'white' ? 'white' : 'dark'
}

function read(): KeyboardStyle {
  try {
    return parseKeyboardStyle(localStorage.getItem(KEY))
  } catch {
    return 'dark'
  }
}

export function setKeyboardStyle(style: KeyboardStyle) {
  try {
    localStorage.setItem(KEY, style)
  } catch {
    // Storage can be unavailable; the choice still applies until the app restarts.
  }
  current = style
  listeners.forEach((l) => l())
}

let current: KeyboardStyle | null = null

function subscribe(l: () => void) {
  listeners.add(l)
  // Another window (or tab, in the browser) changed it.
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      current = parseKeyboardStyle(e.newValue)
      l()
    }
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(l)
    window.removeEventListener('storage', onStorage)
  }
}

function snapshot(): KeyboardStyle {
  if (current === null) current = read()
  return current
}

/** The chosen keyboard style; every Keyboard re-renders when it changes. */
export function useKeyboardStyle(): KeyboardStyle {
  return useSyncExternalStore(subscribe, snapshot, () => 'dark')
}
