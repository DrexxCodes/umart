'use client'

import { useEffect, useState } from 'react'
import { avatarUri } from '@/lib/avatar'
import { getPhoto } from '@/lib/avatar-photos'

const square = (url: string) => url.replace('/image/upload/', '/image/upload/c_fill,g_face,w_192,h_192,f_auto,q_auto/')

/** The seller's uploaded photo if there is one, otherwise the generated face. */
export function UserAvatar({ seed, photo, className = 'h-10 w-10' }: { seed: string; photo?: string; className?: string }) {
  const [found, setFound] = useState({ seed: '', url: '' })

  useEffect(() => {
    if (photo !== undefined) return
    let stale = false
    getPhoto(seed).then((url) => { if (!stale) setFound({ seed, url }) })
    return () => { stale = true }
  }, [seed, photo])

  const url = photo ?? (found.seed === seed ? found.url : '')
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url ? square(url) : avatarUri(seed)} alt="" className={`${className} shrink-0 rounded-full bg-muted object-cover`} />
}
