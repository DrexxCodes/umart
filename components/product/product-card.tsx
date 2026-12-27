import Link from 'next/link'
import Image from 'next/image'
import { MapPin, ImageOff, ArrowUpRight } from 'lucide-react'

export interface ProductCardData {
  id: string
  title: string
  price: number
  location: string
  condition: string
  image?: string | null
}

export function ProductCard({ product, index = 0 }: { product: ProductCardData; index?: number }) {
  return (
    <Link href={`/product/${product.id}`} className="group block fade-up" style={{ animationDelay: `${Math.min(index, 12) * 28}ms` }}>
      <article className="product-card-hover flex h-full flex-col rounded-2xl bg-card p-2">
        <div className="relative aspect-square overflow-hidden rounded-xl bg-muted/60">
          {product.image ? (
            <Image
              src={product.image}
              alt={product.title}
              fill
              className="card-img-zoom object-cover"
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 22vw"
            />
          ) : (
            <div className="flex h-full items-center justify-center">
              <ImageOff className="h-6 w-6 text-muted-foreground/40" />
            </div>
          )}
          {product.condition && (
            <span className="absolute left-2 top-2 rounded-full bg-card/90 px-2.5 py-1 text-[0.65rem] font-semibold text-card-foreground backdrop-blur">
              {product.condition}
            </span>
          )}
          <span className="absolute inset-x-2 bottom-2 hidden translate-y-2 items-center justify-center gap-1 rounded-full bg-ink py-2 text-xs font-semibold text-ink-foreground opacity-0 transition-all group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100 md:flex">
            View item <ArrowUpRight className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="flex flex-1 flex-col gap-1 px-1.5 pb-1.5 pt-2.5">
          <p className="line-clamp-2 text-sm font-semibold leading-snug text-card-foreground">{product.title}</p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="h-3 w-3 flex-shrink-0" />
            <span className="truncate">{product.location}</span>
          </p>
          <p className="mt-auto pt-1.5 text-base font-extrabold tracking-tight text-price">
            ₦{Number(product.price).toLocaleString()}
          </p>
        </div>
      </article>
    </Link>
  )
}

export function ProductCardSkeleton() {
  return (
    <div className="animate-pulse rounded-2xl bg-card p-2">
      <div className="aspect-square rounded-xl bg-muted" />
      <div className="space-y-2 px-1.5 py-3">
        <div className="h-3 w-3/4 rounded-full bg-muted" />
        <div className="h-3 w-1/2 rounded-full bg-muted" />
        <div className="h-4 w-2/5 rounded-full bg-muted" />
      </div>
    </div>
  )
}
