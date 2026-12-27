'use client'

import { useEffect, useState, useRef } from 'react'
import Link from 'next/link'
import { ArrowRight, Flame } from 'lucide-react'
import { ProductCard, ProductCardSkeleton } from '@/components/product/product-card'

interface ListingProduct {
  id: string
  title: string
  image: string | null
  price: number
  location: string
  condition: string
  category: string
}

interface CacheEntry {
  data: ListingProduct[]
  fetchedAt: number
}

const CACHE_KEY = 'umart_listing_cache'
const CACHE_TTL_MS = 2 * 60 * 1000 // 2 minutes

function sessionShuffle<T>(arr: T[]): T[] {
  let seed = parseInt(sessionStorage.getItem('umart_shuffle_seed') || '0')
  if (!seed) {
    seed = Math.floor(Math.random() * 1_000_000)
    sessionStorage.setItem('umart_shuffle_seed', String(seed))
  }
  let s = seed
  const rand = () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff
    return (s >>> 0) / 0xffffffff
  }
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function readCache(): { data: ListingProduct[]; stale: boolean } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const entry: CacheEntry = JSON.parse(raw)
    const age = Date.now() - entry.fetchedAt
    if (age > CACHE_TTL_MS * 2) {
      // Fully expired (> 4 min) — treat as nothing
      localStorage.removeItem(CACHE_KEY)
      return null
    }
    return { data: entry.data, stale: age > CACHE_TTL_MS }
  } catch { return null }
}

function writeCache(data: ListingProduct[]) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ data, fetchedAt: Date.now() }))
  } catch { /* storage full — skip */ }
}

export function ProductList() {
  const [products, setProducts] = useState<ListingProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const hasFetched = useRef(false)

  useEffect(() => {
    if (hasFetched.current) return
    hasFetched.current = true

    const cached = readCache()

    if (cached) {
      // Serve cached data immediately — user sees products right away
      setProducts(sessionShuffle(cached.data))
      setLoading(false)

      if (cached.stale) {
        // Cache is between 2–4 min old: revalidate in the background
        // without showing a loading state (burst revalidation)
        fetch('/api/products/listings')
          .then((r) => r.json())
          .then((result) => {
            if (result.success && Array.isArray(result.data)) {
              writeCache(result.data)
              setProducts(sessionShuffle(result.data))
            }
          })
          .catch(() => { /* silently keep stale data */ })
      }
      return
    }

    // No cache at all — full fetch with loading state
    fetch('/api/products/listings')
      .then((r) => r.json())
      .then((result) => {
        if (result.success && Array.isArray(result.data)) {
          writeCache(result.data)
          setProducts(sessionShuffle(result.data))
        } else {
          setError(true)
        }
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false))
  }, [])

  return (
    <section>
      {/* Section header */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2">
          <Flame className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-bold tracking-tight text-foreground">Fresh Listings</h2>
        </div>
        <Link
          href="/categories"
          className="flex items-center gap-1 text-sm font-semibold text-primary hover:opacity-80 transition-opacity"
        >
          Browse all <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {error ? (
        <p className="text-center py-16 text-muted-foreground text-sm">
          Could not load listings right now.
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
          {loading
            ? Array.from({ length: 10 }).map((_, i) => <ProductCardSkeleton key={i} />)
            : products.map((product, i) => <ProductCard key={product.id} product={product} index={i} />)}
        </div>
      )}
    </section>
  )
}