'use client'

// Loading screen for the installed app. The first launch saves the photos; later launches show one.
import { useEffect, useState } from 'react'

const CACHE = 'umart-splash-v1'
// position keeps the people in frame when the photo is cropped to a tall screen
const PHOTOS = [
  { src: '/splash/1.jpg', position: '65% center' },
  { src: '/splash/2.jpg', position: '40% center' },
  { src: '/splash/3.jpg', position: '50% center' },
]
const MIN_MS = 2000
const MAX_MS = 8000

/** Shuffled order: all three are seen before one repeats. */
function nextPhoto() {
  let bag: number[] = []
  try { bag = JSON.parse(localStorage.getItem('umart_splash_bag') ?? '[]') } catch {}
  if (!bag.length) bag = PHOTOS.map((_, i) => i).sort(() => Math.random() - 0.5)
  const index = bag.pop()!
  try { localStorage.setItem('umart_splash_bag', JSON.stringify(bag)) } catch {}
  return PHOTOS[index] ?? PHOTOS[0]
}

export function SplashScreen() {
  const [photo, setPhoto] = useState<{ url: string; position: string } | null>(null)
  const [firstRun, setFirstRun] = useState(false)
  const [phase, setPhase] = useState<'show' | 'fade' | 'gone'>('show')

  useEffect(() => {
    // Hidden by CSS in a browser tab, or already shown this launch
    const installed = window.matchMedia('(display-mode: standalone)').matches
    if (!installed || document.documentElement.classList.contains('splash-done')) {
      setPhase('gone')
      return
    }
    try { sessionStorage.setItem('umart_splash_done', '1') } catch {}

    const started = Date.now()
    let url = ''
    const timers: ReturnType<typeof setTimeout>[] = []
    const finish = () => {
      timers.push(setTimeout(() => {
        setPhase('fade')
        timers.push(setTimeout(() => setPhase('gone'), 400))
      }, Math.max(0, MIN_MS - (Date.now() - started))))
    }
    timers.push(setTimeout(finish, MAX_MS))

    ;(async () => {
      try {
        const cache = await caches.open(CACHE)
        const saved = await Promise.all(PHOTOS.map((p) => cache.match(p.src)))
        if (saved.every(Boolean)) {
          const pick = nextPhoto()
          url = URL.createObjectURL(await (await cache.match(pick.src))!.blob())
          setPhoto({ url, position: pick.position })
        } else {
          setFirstRun(true)
          await cache.addAll(PHOTOS.map((p) => p.src))
        }
      } catch { /* offline or no storage: keep the plain screen */ }
      finish()
    })()

    return () => {
      timers.forEach(clearTimeout)
      if (url) URL.revokeObjectURL(url)
    }
  }, [])

  if (phase === 'gone') return null

  return (
    <div id="splash" role="status" className={`fixed inset-0 z-[100] bg-primary text-white transition-opacity duration-300 ${phase === 'fade' ? 'opacity-0' : ''}`}>
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo.url} alt="" className="h-full w-full object-cover" style={{ objectPosition: photo.position }} />
      )}
      <div className="absolute inset-x-0 bottom-0 flex h-1/2 flex-col items-center justify-end gap-4 bg-gradient-to-t from-black via-black/75 to-transparent px-6 pb-[calc(3rem+env(safe-area-inset-bottom))] text-center">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-lg font-bold">UM</span>
          <span className="text-3xl font-bold">Umart</span>
        </div>
        <p className="text-sm text-white/90">{firstRun ? 'We are setting up things for you...' : 'Good finds, fair prices.'}</p>
        <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-white/30 border-t-white" aria-label="Loading" />
      </div>
    </div>
  )
}
