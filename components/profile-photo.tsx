'use client'

import { useEffect, useState } from 'react'
import { Camera, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { auth } from '@/lib/firebase'
import { uploadImageToCloudinary } from '@/lib/cloudinary'
import { getPhoto, setPhoto } from '@/lib/avatar-photos'
import { UserAvatar } from './user-avatar'

export function ProfilePhoto({ uid, canUpload }: { uid: string; canUpload: boolean }) {
  const [photo, setUrl] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { getPhoto(uid).then(setUrl) }, [uid])

  const save = async (url: string | null) => {
    const res = await fetch('/api/users/photo', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser?.getIdToken()}` },
      body: JSON.stringify({ url }),
    })
    const result = await res.json()
    if (!result.success) throw new Error(result.error)
    setPhoto(uid, url ?? '')
    setUrl(url ?? '')
  }

  const run = async (task: () => Promise<void>) => {
    setBusy(true)
    try { await task() }
    catch (err) { toast.error(err instanceof Error ? err.message : 'Could not update your photo') }
    finally { setBusy(false) }
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <UserAvatar seed={uid} photo={photo} className="h-24 w-24" />
      {canUpload && (
        <div className="flex items-center gap-3 text-sm font-semibold">
          <label className="flex cursor-pointer items-center gap-1.5 text-primary">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
            Upload photo
            <input type="file" accept="image/*" className="sr-only" disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                if (file.size > 5 * 1024 * 1024) return void toast.error('Image must be under 5 MB')
                run(async () => save((await uploadImageToCloudinary(file)).secure_url))
              }} />
          </label>
          {photo && <button disabled={busy} onClick={() => run(() => save(null))} className="text-muted-foreground">Use avatar</button>}
        </div>
      )}
    </div>
  )
}
