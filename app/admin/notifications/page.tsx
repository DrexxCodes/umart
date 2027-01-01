'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { auth } from '@/lib/firebase'

const field = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-base sm:text-sm'

export default function AdminNotificationsPage() {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [url, setUrl] = useState('/')
  const [buyers, setBuyers] = useState(true)
  const [sellers, setSellers] = useState(true)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  const audience = buyers && sellers ? 'all buyers and sellers' : buyers ? 'buyers' : 'sellers'
  const ready = !!title.trim() && !!body.trim() && (buyers || sellers)

  const call = async (method: 'POST' | 'PUT', payload?: object) => {
    setBusy(true)
    try {
      const res = await fetch('/api/admin/broadcast', {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser?.getIdToken()}` },
        body: payload && JSON.stringify(payload),
      })
      const result = await res.json()
      if (!result.success) throw new Error(result.error)
      return result
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  const send = async () => {
    if (await call('POST', { title, body, url, buyers, sellers })) {
      toast.success('Notification sent')
      setTitle(''); setBody('')
    }
    setConfirming(false)
  }

  const enrol = async () => {
    const result = await call('PUT')
    if (result) toast.success(`${result.devices} devices added`)
  }

  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-6" onChange={() => setConfirming(false)}>
      <div>
        <h1 className="text-2xl font-bold">Push notifications</h1>
        <p className="text-sm text-muted-foreground">Reaches people who allowed notifications. Buyers means everyone without a seller account.</p>
      </div>

      <input aria-label="Title" className={field} placeholder="Title" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea aria-label="Message" className={field} placeholder="Message" rows={3} maxLength={240} value={body} onChange={(e) => setBody(e.target.value)} />
      <input aria-label="Page to open" className={field} placeholder="Page to open, e.g. /categories" value={url} onChange={(e) => setUrl(e.target.value.trim())} />

      <div className="flex gap-6 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={buyers} onChange={(e) => setBuyers(e.target.checked)} /> Buyers</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={sellers} onChange={(e) => setSellers(e.target.checked)} /> Sellers</label>
      </div>

      <button disabled={!ready || busy} onClick={() => (confirming ? send() : setConfirming(true))}
        className="w-full rounded-full bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">
        {busy ? 'Working…' : confirming ? `Tap again to send to ${audience}` : 'Send notification'}
      </button>

      <div className="rounded-xl border border-border p-4 text-sm">
        <p className="mb-2 text-muted-foreground">Run once after this update, to include devices that registered before it.</p>
        <button onClick={enrol} disabled={busy} className="rounded-full border border-border px-4 py-2 font-semibold disabled:opacity-50">Add existing devices</button>
      </div>
    </div>
  )
}
