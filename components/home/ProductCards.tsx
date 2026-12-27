'use client'

import { Loader2, SearchX } from 'lucide-react'
import { ProductCard, ProductCardSkeleton } from '@/components/product/product-card'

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

interface ProductCardsProps {
  products: Product[]
  isLoading?: boolean
  hasSearched?: boolean
}

export function ProductCards({ products, isLoading = false, hasSearched = false }: ProductCardsProps) {

  if (isLoading) {
    return (
      <div>
        <div className="flex items-center gap-2 mb-4 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin text-primary" />
          <span>Searching…</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 8 }).map((_, i) => <ProductCardSkeleton key={i} />)}
        </div>
      </div>
    )
  }

  if (!hasSearched) return null

  if (products.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-20 rounded-xl border border-dashed border-border bg-muted/30 text-center">
        <SearchX className="w-10 h-10 text-muted-foreground/40" />
        <p className="font-semibold text-foreground/70">No results found</p>
        <p className="text-sm text-muted-foreground">Try different keywords or loosen your filters</p>
      </div>
    )
  }

  return (
    <div>
      {/* Results count */}
      <div className="flex items-center gap-1.5 mb-4 text-sm text-muted-foreground">
        <span className="font-bold text-primary">{products.length}</span>
        <span>result{products.length !== 1 ? 's' : ''} found</span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
        {products.map((product, i) => (
          <ProductCard key={product.id} index={i} product={{ ...product, image: product.images?.[0]?.trim() || null }} />
        ))}
      </div>
    </div>
  )
}