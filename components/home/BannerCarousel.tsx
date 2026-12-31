'use client'

// Home banners: swipeable, moves every 6 seconds, kept on the device for 15 minutes.
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { BANNER_CACHE_KEY, BANNER_SIZE, type Banner } from '@/lib/banners'

const TTL = 15 * 60 * 1000
const SLIDE_MS = 6000

function readCache(): { at: number; items: Banner[] } | null {
  try {
    const data = JSON.parse(localStorage.getItem(BANNER_CACHE_KEY) ?? 'null')
    return data && Array.isArray(data.items) ? data : null
  } catch {
    return null
  }
}

function useBanners() {
  const [items, setItems] = useState<Banner[]>([])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let stopped = false

    const load = async () => {
      const cache = readCache()
      if (cache) setItems(cache.items)
      let wait = cache ? TTL - (Date.now() - cache.at) : 0

      if (wait <= 0) {
        wait = TTL
        try {
          const result = await (await fetch('/api/banners')).json()
          if (result.success) {
            if (!stopped) setItems(result.data)
            localStorage.setItem(BANNER_CACHE_KEY, JSON.stringify({ at: Date.now(), items: result.data }))
          }
        } catch { /* offline: keep what we have */ }
      }
      if (!stopped) timer = setTimeout(load, wait)
    }

    load()
    return () => { stopped = true; clearTimeout(timer) }
  }, [])

  return items
}

// Lets Cloudinary send a smaller file in the best format for the device
const optimised = (url: string) => url.replace('/image/upload/', `/image/upload/f_auto,q_auto,c_limit,w_${BANNER_SIZE.width}/`)

export function BannerCarousel() {
  const items = useBanners()
  const track = useRef<HTMLDivElement>(null)
  const held = useRef(false)
  const [active, setActive] = useState(0)

  const offsetOf = (i: number) => {
    const el = track.current!
    return (el.children[i] as HTMLElement).offsetLeft - (el.children[0] as HTMLElement).offsetLeft
  }

  useEffect(() => {
    if (items.length < 2) return
    // Restarts after every move, so a manual swipe also gets the full 6 seconds
    let timer = setTimeout(function next() {
      const el = track.current
      if (!el || held.current || document.hidden) return void (timer = setTimeout(next, SLIDE_MS))
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4
      el.scrollTo({ left: atEnd || active + 1 >= items.length ? 0 : offsetOf(active + 1), behavior: 'smooth' })
    }, SLIDE_MS)
    return () => clearTimeout(timer)
  }, [active, items.length])

  if (!items.length) return null

  const onScroll = () => {
    const el = track.current!
    let nearest = 0
    items.forEach((_, i) => {
      if (Math.abs(offsetOf(i) - el.scrollLeft) < Math.abs(offsetOf(nearest) - el.scrollLeft)) nearest = i
    })
    setActive(nearest)
  }

  return (
    <section className="mt-4" aria-label="Promotions">
      <div
        ref={track}
        onScroll={onScroll}
        onPointerDown={() => { held.current = true }}
        onPointerUp={() => { held.current = false }}
        onPointerCancel={() => { held.current = false }}
        onPointerLeave={() => { held.current = false }}
        onTouchEnd={() => { held.current = false }}
        className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain"
      >
        {items.map((banner, i) => {
          const image = (
            <img
              src={optimised(banner.imageUrl)}
              alt={`Promotion ${i + 1}`}
              width={BANNER_SIZE.width}
              height={BANNER_SIZE.height}
              loading={i === 0 ? 'eager' : 'lazy'}
              className="h-full w-full object-cover"
            />
          )
          const className = 'block aspect-[2/1] w-full shrink-0 snap-start overflow-hidden rounded-3xl bg-muted md:w-[640px]'
          return banner.linkType === 'external' ? (
            <a key={banner.id} href={banner.link} target="_blank" rel="noopener noreferrer" className={className}>{image}</a>
          ) : (
            <Link key={banner.id} href={banner.link} className={className}>{image}</Link>
          )
        })}
      </div>

      {items.length > 1 && (
        <div className="mt-2 flex justify-center gap-1.5" aria-hidden>
          {items.map((b, i) => (
            <span key={b.id} className={`h-1.5 rounded-full transition-all ${i === active ? 'w-4 bg-foreground' : 'w-1.5 bg-border'}`} />
          ))}
        </div>
      )}
    </section>
  )
}
