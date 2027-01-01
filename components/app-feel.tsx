'use client'

import { useEffect } from 'react'

/** Installed app only: no long-press menu on links and pictures (Android; iOS is handled in CSS). */
export function AppFeel() {
  useEffect(() => {
    const block = (e: Event) => {
      if (!window.matchMedia('(display-mode: standalone) and (pointer: coarse)').matches) return
      if ((e.target as Element).closest?.('a, img, button, nav')) e.preventDefault()
    }
    document.addEventListener('contextmenu', block)
    return () => document.removeEventListener('contextmenu', block)
  }, [])
  return null
}
