// lib/avatar-photos.ts — browser side: asks once for all avatars on screen, keeps answers 15 minutes.
import { auth } from './firebase'

const TTL = 15 * 60 * 1000
const known = new Map<string, { url: string; at: number }>()
const waiting = new Map<string, Array<(url: string) => void>>()

export function setPhoto(uid: string, url: string) {
  known.set(uid, { url, at: Date.now() })
}

export function getPhoto(uid: string): Promise<string> {
  const hit = known.get(uid)
  if (hit && Date.now() - hit.at < TTL) return Promise.resolve(hit.url)

  return new Promise((resolve) => {
    if (!waiting.size) setTimeout(flush, 20)
    waiting.set(uid, [...(waiting.get(uid) ?? []), resolve])
  })
}

async function flush() {
  const batch = new Map(waiting)
  waiting.clear()
  const ids = [...batch.keys()]
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50)
    let data: Record<string, string> = {}
    try {
      const token = await auth.currentUser?.getIdToken()
      if (token) {
        const res = await fetch(`/api/users/avatars?ids=${chunk.map(encodeURIComponent).join(',')}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        const result = await res.json()
        if (result.success) {
          data = result.data
          chunk.forEach((id) => setPhoto(id, data[id] ?? ''))
        }
      }
    } catch { /* show the generated face */ }
    chunk.forEach((id) => batch.get(id)?.forEach((done) => done(data[id] ?? '')))
  }
}
