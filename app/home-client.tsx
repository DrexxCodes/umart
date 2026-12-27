'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { BuyerNav } from '@/components/nav/buyer-nav'
import { SearchBar, SearchFilters } from '@/components/home/SearchBar'
import { SearchResults } from '@/components/home/SearchResults'
import { HERO_IMAGE } from '@/lib/imagery'

const POPULAR = ['iPhone', 'Laptop', 'Headphones', 'Generator', 'Sneakers']
import { ProductList } from '@/components/home/ProductList'

interface Product {
  id: string
  title: string
  brand: string
  model?: string
  images: string[]
  location: string
  price: number
  condition: string
}

export default function HomePage() {
  const [products, setProducts] = useState<Product[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)
  const [lastQuery, setLastQuery] = useState('')
  const [categories, setCategories] = useState<{ id: string; displayName: string }[]>([])

  useEffect(() => {
    fetch('/api/creator/products/categories')
      .then((r) => r.json())
      .then((r) => r.success && setCategories(r.data.filter((c: { isActive: boolean }) => c.isActive)))
      .catch(() => {})
  }, [])

  const handleSearch = async (filters: SearchFilters) => {
    setIsLoading(true)
    setHasSearched(true)
    setLastQuery(filters.query)
    try {
      const params = new URLSearchParams()
      if (filters.query) params.append('q', filters.query)
      if (filters.minPrice > 0) params.append('minPrice', filters.minPrice.toString())
      if (filters.maxPrice !== Infinity) params.append('maxPrice', filters.maxPrice.toString())
      if (filters.location) params.append('location', filters.location)
      if (filters.maxAge) params.append('maxAge', filters.maxAge.toString())

      const response = await fetch(`/api/products?${params}`)
      const result = await response.json()
      if (result.success) setProducts(result.data)
    } catch (error) {
      console.error('Search error:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const quickSearch = (term: string) =>
    handleSearch({ query: term, minPrice: 0, maxPrice: Infinity, location: '', maxAge: null })

  return (
    <div className="min-h-screen bg-background text-foreground">
      <BuyerNav />

      <div className="max-w-7xl mx-auto px-3 sm:px-6 pb-16">
        {/* Search */}
        <section className="mx-auto max-w-2xl pt-5">
          <SearchBar onSearch={handleSearch} isLoading={isLoading} />
          <div className="mt-2.5 flex items-center justify-center gap-x-4 gap-y-1 flex-wrap text-xs text-muted-foreground">
            {POPULAR.map((term) => (
              <button key={term} onClick={() => quickSearch(term)} className="hover:text-foreground hover:underline">
                {term}
              </button>
            ))}
          </div>
        </section>

        {/* Category chips */}
        <div className="no-scrollbar mt-5 flex gap-2 overflow-x-auto pb-1">
          <span className="flex-shrink-0 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-ink-foreground">All</span>
          {categories.map((c) => (
            <Link
              key={c.id}
              href={`/categories/${c.id}?name=${encodeURIComponent(c.displayName)}`}
              className="flex-shrink-0 rounded-full bg-card px-5 py-2.5 text-sm font-medium hover:shadow-sm"
            >
              {c.displayName}
            </Link>
          ))}
        </div>

        {!hasSearched && (
          <section className="mt-4 grid overflow-hidden rounded-3xl bg-card md:grid-cols-2">
            <div className="flex flex-col justify-center gap-4 p-7 sm:p-10">
              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.05]">
                Good finds, fair prices, money held safe.
              </h1>
              <p className="max-w-md text-muted-foreground">
                Buy from sellers near you. Haggle in chat, and your payment stays in escrow until you confirm delivery.
              </p>
              <div className="flex flex-wrap gap-2">
                <Link href="/categories" className="rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-ink-foreground">
                  Browse categories
                </Link>
                <Link href="/seller/upgrade" className="rounded-full border border-border px-5 py-2.5 text-sm font-semibold hover:bg-muted">
                  Start selling
                </Link>
              </div>
            </div>
            <div className="relative min-h-52 bg-gradient-to-br from-amber-200 to-orange-300 md:min-h-80">
              <Image src={HERO_IMAGE} alt="" fill priority className="object-cover" sizes="(max-width: 768px) 100vw, 50vw" />
            </div>
          </section>
        )}

        <section className="mt-6">
          {hasSearched ? (
            <SearchResults products={products} isLoading={isLoading} query={lastQuery} />
          ) : (
            <ProductList />
          )}
        </section>
      </div>
    </div>
  )
}
