'use client'

import { useSyncExternalStore } from 'react'

export type BubbleSide = 'left' | 'right'

const KEY = 'umart_bubble_side'
const EVENT = 'umart:bubble-side'
let memory: BubbleSide = 'right'

function read(): BubbleSide {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'left' || saved === 'right') return saved
  } catch {}
  return memory
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(EVENT, onChange)
    window.removeEventListener('storage', onChange)
  }
}

/** Which side YOUR messages sit on. The other person's go on the opposite side. */
export function useBubbleSide() {
  const mySide = useSyncExternalStore<BubbleSide>(subscribe, read, () => 'right')
  const toggle = () => {
    memory = mySide === 'right' ? 'left' : 'right'
    try {
      localStorage.setItem(KEY, memory)
    } catch {}
    window.dispatchEvent(new Event(EVENT))
  }
  return { mySide, otherSide: (mySide === 'right' ? 'left' : 'right') as BubbleSide, toggle }
}
