'use client'

import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { auth } from '@/lib/firebase'
import ImageUploader from '../categories/components/ImageUploader'
import {
  APP_PAGES, BANNER_CACHE_KEY, BANNER_SIZE, MAX_BANNERS, isValidLink,
  type Banner, type BannerLinkType,
} from '@/lib/banners'

const field = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-base sm:text-sm'

export default function AdminBannersPage() {
  const [items, setItems] = useState<Banner[]>([])
  const [categories, setCategories] = useState<{ id: string; displayName: string }[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch('/api/banners')
      .then((r) => r.json())
      .then((r) => (r.success ? setItems(r.data) : setLoadFailed(true)))
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false))
    fetch('/api/creator/products/categories')
      .then((r) => r.json())
      .then((r) => r.success && setCategories(r.data.filter((c: { isActive: boolean }) => c.isActive)))
      .catch(() => {})
  }, [])

  const update = (id: string, patch: Partial<Banner>) =>
    setItems((list) => list.map((b) => (b.id === id ? { ...b, ...patch } : b)))

  const move = (i: number, step: number) =>
    setItems((list) => {
      const next = [...list]
      ;[next[i], next[i + step]] = [next[i + step], next[i]]
      return next
    })

  const add = () =>
    setItems((list) => [...list, { id: crypto.randomUUID(), imageUrl: '', imagePublicId: '', linkType: 'page', link: APP_PAGES[0].href }])

  const save = async () => {
    const bad = items.findIndex((b) => !b.imageUrl || !isValidLink(b.linkType, b.link))
    if (bad >= 0) return void toast.error(`Banner ${bad + 1} needs an image and a valid link`)
    setSaving(true)
    try {
      const token = await auth.currentUser?.getIdToken()
      const res = await fetch('/api/banners', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ items }),
      })
      const result = await res.json()
      if (!result.success) throw new Error(result.error)
      try { localStorage.removeItem(BANNER_CACHE_KEY) } catch {}
      toast.success('Banners saved')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save banners')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-6 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold">Banners</h1>
        <p className="text-sm text-muted-foreground">
          Up to {MAX_BANNERS} images on the home page. Best size: <strong>{BANNER_SIZE.width} × {BANNER_SIZE.height} px</strong> (2:1),
          JPG or WEBP, ideally under 500 KB. Keep text away from the edges.
        </p>
      </div>

      {loading ? (
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" />
      ) : loadFailed ? (
        <p className="text-sm text-destructive">Couldn’t load the banners. Refresh the page before making changes.</p>
      ) : (
        <>
          {items.map((banner, i) => (
            <div key={banner.id} className="space-y-3 rounded-xl border border-border bg-card p-4">
              <div className="flex items-center gap-1">
                <p className="mr-auto text-sm font-semibold">Banner {i + 1}</p>
                <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up" className="rounded-lg p-2 hover:bg-muted disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                <button onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label="Move down" className="rounded-lg p-2 hover:bg-muted disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                <button onClick={() => setItems((l) => l.filter((b) => b.id !== banner.id))} aria-label="Remove banner" className="rounded-lg p-2 text-destructive hover:bg-muted"><Trash2 className="h-4 w-4" /></button>
              </div>

              <ImageUploader
                value={banner.imageUrl}
                publicId={banner.imagePublicId}
                onChange={(imageUrl, imagePublicId) => update(banner.id, { imageUrl, imagePublicId })}
                onClear={() => update(banner.id, { imageUrl: '', imagePublicId: '' })}
              />

              <select
                aria-label="Link type"
                className={field}
                value={banner.linkType}
                onChange={(e) => {
                  const linkType = e.target.value as BannerLinkType
                  update(banner.id, { linkType, link: linkType === 'page' ? APP_PAGES[0].href : '' })
                }}
              >
                <option value="page">A page in the app</option>
                <option value="category">A category page</option>
                <option value="external">An external link</option>
              </select>

              {banner.linkType === 'external' ? (
                <input aria-label="External link" type="url" className={field} placeholder="https://example.com" value={banner.link}
                  onChange={(e) => update(banner.id, { link: e.target.value.trim() })} />
              ) : (
                <select aria-label="Destination" className={field} value={banner.link} onChange={(e) => update(banner.id, { link: e.target.value })}>
                  {banner.linkType === 'page' ? (
                    APP_PAGES.map((p) => <option key={p.href} value={p.href}>{p.label}</option>)
                  ) : (
                    <>
                      <option value="">Choose a category</option>
                      {categories.map((c) => (
                        <option key={c.id} value={`/categories/${c.id}?name=${encodeURIComponent(c.displayName)}`}>{c.displayName}</option>
                      ))}
                    </>
                  )}
                </select>
              )}
            </div>
          ))}

          <div className="flex gap-2">
            <button onClick={add} disabled={items.length >= MAX_BANNERS} className="flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-sm font-semibold disabled:opacity-40">
              <Plus className="h-4 w-4" /> Add banner ({items.length}/{MAX_BANNERS})
            </button>
            <button onClick={save} disabled={saving} className="ml-auto rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
