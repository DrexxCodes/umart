'use client'

import { useEffect, useState } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { toast } from 'sonner'
import { auth } from '@/lib/firebase'
import type { PayoutSettings } from '@/lib/payouts'

const request = async (init?: RequestInit) => {
  const res = await fetch('/api/admin/payout-settings', {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser?.getIdToken()}` },
  })
  const result = await res.json()
  if (!result.success) throw new Error(result.error)
  return result
}

export default function AdminPayoutsPage() {
  const [settings, setSettings] = useState<PayoutSettings | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => onAuthStateChanged(auth, (user) => {
    if (user) request().then((r) => setSettings(r.data)).catch((e) => toast.error(e.message))
  }), [])

  if (!settings) return <p className="p-6 text-sm text-muted-foreground">Loading…</p>

  const set = (patch: Partial<PayoutSettings>) => setSettings({ ...settings, ...patch })

  const save = async () => {
    setSaving(true)
    try {
      await request({ method: 'PUT', body: JSON.stringify(settings) })
      toast.success('Payout settings saved')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-5 px-4 py-6 text-sm">
      <div>
        <h1 className="text-2xl font-bold">Payouts</h1>
        <p className="text-muted-foreground">To flag or disable one seller, use Manage user on the Users page.</p>
      </div>
      <label className="flex items-center gap-3">
        <input type="checkbox" checked={settings.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
        Allow withdrawals
      </label>
      <label className="block space-y-1">
        <span className="font-medium">Days after payment before a sale can be withdrawn</span>
        <input type="number" min={0} max={90} value={settings.holdDays} onChange={(e) => set({ holdDays: Math.trunc(Number(e.target.value)) })}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-base" />
      </label>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1" checked={settings.automatic} onChange={(e) => set({ automatic: e.target.checked })} />
        <span>
          Pay automatically with Paystack Transfers
          <span className="block text-muted-foreground">Money leaves your Paystack balance without approval. Turn off transfer OTP in Paystack first. When off, requests wait in the Pay Queue.</span>
        </span>
      </label>
      <button onClick={save} disabled={saving} className="w-full rounded-full bg-primary py-3 font-semibold text-primary-foreground disabled:opacity-50">
        {saving ? 'Saving…' : 'Save'}
      </button>
    </div>
  )
}
