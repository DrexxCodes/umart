'use client'

// Phone-only behaviour: pull down to refresh, and no pinch zoom.
import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { toast } from 'sonner'

const TRIGGER = 70
const MAX = 110

// Screens with unsaved form input, where a reload would lose work
const NO_REFRESH = [
  /^\/auth/,
  /^\/seller\/upgrade/,
  /^\/creator\/product\/create/,
  /^\/creator\/product\/my-products\/.+/,
  /^\/creator\/invoice$/,
  /^\/creator\/catalogue/,
]

/** True when something between the finger and the page should get the swipe instead. */
function ownsGesture(target: EventTarget | null): boolean {
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return true
  let el = target instanceof Element ? target : null
  while (el && el !== document.body) {
    if (el.matches('[data-no-ptr], input, textarea, select, [role="slider"]')) return true
    if (el.scrollTop > 0) return true
    el = el.parentElement
  }
  return false
}

export function MobileGestures() {
  const pathname = usePathname()
  const [pull, setPull] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const distance = useRef(0)

  // iOS Safari ignores user-scalable=no; its pinch arrives as "gesture" events
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return
    const block = (e: Event) => e.preventDefault()
    document.addEventListener('gesturestart', block)
    document.addEventListener('gesturechange', block)
    return () => {
      document.removeEventListener('gesturestart', block)
      document.removeEventListener('gesturechange', block)
    }
  }, [])

  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return
    if (NO_REFRESH.some((re) => re.test(pathname))) return

    let start: { x: number; y: number } | null = null
    const set = (value: number) => {
      distance.current = value
      setPull(value)
    }
    const onStart = (e: TouchEvent) => {
      start = e.touches.length === 1 && window.scrollY <= 0 && !ownsGesture(e.target)
        ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
        : null
    }
    const onMove = (e: TouchEvent) => {
      if (!start) return
      const dx = e.touches[0].clientX - start.x
      const dy = e.touches[0].clientY - start.y
      // A second finger, a sideways swipe or a page scroll cancels the pull
      if (e.touches.length > 1 || window.scrollY > 0 || (!distance.current && Math.abs(dx) > Math.abs(dy))) {
        start = null
        set(0)
        return
      }
      set(dy > 0 ? Math.min(MAX, dy * 0.5) : 0)
    }
    const onEnd = () => {
      const go = !!start && distance.current >= TRIGGER
      start = null
      if (!go) return set(0)
      if (!navigator.onLine) {
        set(0)
        toast.error("You're offline. Reconnect and try again.")
        return
      }
      setRefreshing(true)
      window.location.reload()
    }

    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: true })
    document.addEventListener('touchend', onEnd)
    document.addEventListener('touchcancel', onEnd)
    return () => {
      set(0)
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', onEnd)
    }
  }, [pathname])

  if (!pull && !refreshing) return null
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-[80] flex justify-center"
      style={{ transform: `translateY(${(refreshing ? TRIGGER : pull) - 40}px)` }}
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card shadow-lg">
        <RefreshCw
          className={`h-5 w-5 ${refreshing ? 'animate-spin text-primary' : pull >= TRIGGER ? 'text-primary' : 'text-muted-foreground'}`}
          style={refreshing ? undefined : { transform: `rotate(${pull * 3}deg)` }}
        />
        <span className="sr-only">{refreshing ? 'Refreshing' : 'Pull to refresh'}</span>
      </span>
    </div>
  )
}
