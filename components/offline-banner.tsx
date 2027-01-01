'use client'

import { useEffect, useState } from 'react'
import { WifiOff } from 'lucide-react'

export function OfflineBanner() {
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  if (!offline) return null

  return (
    <div role="alert" className="fixed inset-x-0 bottom-[var(--tabbar,0px)] z-[80] flex items-center justify-center gap-2 bg-foreground px-4 py-2 text-sm font-medium text-background">
      <WifiOff className="h-4 w-4" /> You’re offline. Check your connection.
    </div>
  )
}
