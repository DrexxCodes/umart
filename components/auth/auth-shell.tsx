'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'

// Unsplash License: all three by Vitaly Gariev
const PHOTOS = [
  { id: 'photo-1753161024519-d588290724d9', alt: 'A woman smiling with shopping bags in a clothing store' },
  { id: 'photo-1758525223388-e7e9fd56386b', alt: 'Two friends taking a selfie with their shopping bags' },
  { id: 'photo-1758519291442-6a34815b0ae3', alt: 'A man paying online with his phone and card' },
]

const SHUFFLE_EVERY_MS = 6000

// Crossfades between the photos in random order, never repeating one back to back
function PhotoShuffle() {
  // Picked after mount so the server and browser render the same HTML
  const [active, setActive] = useState<number | null>(null)

  useEffect(() => {
    setActive(Math.floor(Math.random() * PHOTOS.length))
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const timer = setInterval(() => {
      setActive((current) => ((current ?? 0) + 1 + Math.floor(Math.random() * (PHOTOS.length - 1))) % PHOTOS.length)
    }, SHUFFLE_EVERY_MS)
    return () => clearInterval(timer)
  }, [])

  return (
    <>
      {PHOTOS.map((photo, i) => (
        <Image
          key={photo.id}
          src={`https://images.unsplash.com/${photo.id}?auto=format&fit=crop&w=1600&q=80`}
          alt={photo.alt}
          aria-hidden={i !== active}
          fill
          sizes="(min-width: 1024px) 50vw, 1px"
          className={`object-cover transition-opacity duration-1000 ${i === active ? 'opacity-100' : 'opacity-0'}`}
        />
      ))}
    </>
  )
}

// Login and signup: form only on small screens, photo beside it from lg up
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-2">
      <aside className="relative hidden bg-muted lg:sticky lg:top-0 lg:block lg:h-screen">
        <PhotoShuffle />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-10 text-white xl:p-14">
          <p className="max-w-md text-3xl font-bold leading-tight xl:text-4xl">Buy and sell with confidence.</p>
          <p className="mt-3 max-w-md text-sm text-white/80">
            Your payment is held in escrow until delivery is confirmed.
          </p>
          <p className="mt-6 text-xs text-white/60">
            Photos by{' '}
            <a href="https://unsplash.com/@silverkblack" target="_blank" rel="noopener noreferrer" className="underline">
              Vitaly Gariev
            </a>{' '}
            on Unsplash
          </p>
        </div>
      </aside>

      <div className="flex items-center justify-center px-4 py-8 sm:px-6 lg:px-8">{children}</div>
    </div>
  )
}
