'use client'
// Search results with a filter sidebar, removable chips and sorting.
// Refines the already-fetched results in the browser, so it is instant.
import { useEffect, useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { ProductCards } from './ProductCards'

export interface ResultProduct {
  id: string
  title: string
  brand: string
  model?: string
  images: string[]
  location: string
  price: number
  condition: string
}

type Sort = 'newest' | 'low' | 'high'

export function SearchResults({ products, isLoading, query }: { products: ResultProduct[]; isLoading: boolean; query: string }) {
  const [conditions, setConditions] = useState<string[]>([])
  const [places, setPlaces] = useState<string[]>([])
  const [sort, setSort] = useState<Sort>('newest')

  useEffect(() => {
    setConditions([])
    setPlaces([])
  }, [products])

  const options = useMemo(
    () => ({
      conditions: [...new Set(products.map((p) => p.condition).filter(Boolean))],
      places: [...new Set(products.map((p) => p.location).filter(Boolean))].slice(0, 12),
    }),
    [products],
  )

  const visible = useMemo(() => {
    const list = products.filter(
      (p) => (!conditions.length || conditions.includes(p.condition)) && (!places.length || places.includes(p.location)),
    )
    if (sort === 'low') list.sort((a, b) => a.price - b.price)
    if (sort === 'high') list.sort((a, b) => b.price - a.price)
    return list
  }, [products, conditions, places, sort])

  const toggle = (set: React.Dispatch<React.SetStateAction<string[]>>, value: string) =>
    set((current) => (current.includes(value) ? current.filter((v) => v !== value) : [...current, value]))

  const chips = [
    ...conditions.map((v) => ({ v, remove: () => toggle(setConditions, v) })),
    ...places.map((v) => ({ v, remove: () => toggle(setPlaces, v) })),
  ]

  const group = (title: string, values: string[], selected: string[], set: React.Dispatch<React.SetStateAction<string[]>>) =>
    values.length > 0 && (
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-bold">{title}</legend>
        {values.map((value) => (
          <label key={value} className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={selected.includes(value)} onChange={() => toggle(set, value)} className="h-4 w-4 accent-[var(--price)]" />
            {value}
          </label>
        ))}
      </fieldset>
    )

  if (isLoading) return <ProductCards products={[]} isLoading hasSearched />

  return (
    <div className="flex flex-col gap-5 lg:flex-row">
      {products.length > 0 && (
        <aside className="h-fit flex-shrink-0 space-y-5 rounded-2xl bg-card p-5 lg:w-56">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Filter</h2>
            {chips.length > 0 && (
              <button onClick={() => { setConditions([]); setPlaces([]) }} className="text-xs font-semibold text-price hover:underline">
                Clear all
              </button>
            )}
          </div>
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {chips.map((c) => (
                <button key={c.v} onClick={c.remove} className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
                  {c.v} <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-5 lg:grid-cols-1">
            {group('Condition', options.conditions, conditions, setConditions)}
            {group('Location', options.places, places, setPlaces)}
          </div>
        </aside>
      )}
      <div className="min-w-0 flex-1">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {query ? <>Results for <span className="font-semibold text-price">&ldquo;{query}&rdquo;</span></> : 'Filtered results'}
          </p>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort results" className="rounded-full border border-border bg-card px-3 py-1.5 text-sm">
            <option value="newest">Newest first</option>
            <option value="low">Price: low to high</option>
            <option value="high">Price: high to low</option>
          </select>
        </div>
        <ProductCards products={visible} hasSearched />
      </div>
    </div>
  )
}
