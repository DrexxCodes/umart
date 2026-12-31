'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { BuyerNav } from '@/components/nav/buyer-nav'
import { SearchBar, SearchFilters } from '@/components/home/SearchBar'
import { SearchResults } from '@/components/home/SearchResults'
import { BannerCarousel } from '@/components/home/BannerCarousel'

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

        {!hasSearched && <BannerCarousel />}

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
