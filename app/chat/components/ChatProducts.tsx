import Link from 'next/link'
import { Package } from 'lucide-react'
import type { ChatProduct } from '@/lib/chat-products'

export function ChatProducts({ products, currentId }: { products: ChatProduct[]; currentId?: string }) {
  if (!products.length) return null
  return (
    <div className="shrink-0 border-b border-border px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-1.5">
        {products.length === 1 ? 'Product in this chat' : `${products.length} products in this chat`}
      </p>
      <div className="flex gap-2 overflow-x-auto">
        {products.map((p) => (
          <Link
            key={p.id}
            href={`/product/${p.id}`}
            className={`flex shrink-0 items-center gap-2 rounded-xl border p-1.5 pr-3 transition-colors hover:bg-muted/60 ${
              p.id === currentId ? 'border-primary bg-primary/5' : 'border-border'
            }`}
          >
            {p.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.image} alt="" className="h-9 w-9 rounded-lg object-cover" />
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted">
                <Package className="h-4 w-4 text-muted-foreground" />
              </span>
            )}
            <span className="min-w-0">
              <span className="block max-w-36 truncate text-xs font-medium">{p.name}</span>
              <span className="block text-[10px] text-muted-foreground">
                {p.price != null && `₦${p.price.toLocaleString('en-NG')}`}
                {p.id === currentId && products.length > 1 && <span className="text-primary"> · Current</span>}
              </span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}
