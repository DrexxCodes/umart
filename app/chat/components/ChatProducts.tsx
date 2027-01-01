'use client'

// The product under discussion, plus a sheet (phones) / drawer (larger screens)
// listing every product this person has messaged a seller about.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import * as Sheet from '@radix-ui/react-dialog'
import { Loader2, Package, ShoppingBag, X } from 'lucide-react'
import { auth } from '@/lib/firebase'
import type { ChatProduct, ChatProductsResponse, ListedChatProduct } from '@/lib/chat-products'

interface Props {
  chatId: string
  products: ChatProduct[]
  currentId?: string
  onOpenChat?: (chatId: string) => void
}

function Cover({ product, className }: { product: ChatProduct; className: string }) {
  return product.image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={product.image} alt="" className={`${className} shrink-0 object-cover`} />
  ) : (
    <span className={`${className} flex shrink-0 items-center justify-center bg-muted`}>
      <Package className="h-5 w-5 text-muted-foreground" />
    </span>
  )
}

const price = (p: ChatProduct) => (p.price != null ? `₦${p.price.toLocaleString('en-NG')}` : '')

export function ChatProducts({ chatId, products, currentId, onOpenChat }: Props) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<ChatProductsResponse | null>(null)
  const [error, setError] = useState('')

  const load = async () => {
    setError('')
    try {
      const token = await auth.currentUser?.getIdToken()
      const res = await fetch(`/api/chat/${chatId}/products`, { headers: { Authorization: `Bearer ${token}` } })
      const result = await res.json()
      if (!result.success) throw new Error(result.error)
      setData(result.data)
    } catch {
      setError('Could not load products. Close this and try again.')
    }
  }

  // The tray holds one item: the product added last
  const last = products.find((p) => p.id === currentId) ?? products[products.length - 1]
  const missingImage = !!last && !last.image

  // Older chats saved no picture, so look it up
  useEffect(() => {
    if (missingImage && auth.currentUser) load()
  }, [missingImage, last?.id])

  if (!last) return null
  const current = { ...last, image: last.image ?? data?.products.find((p) => p.id === last.id)?.image ?? null }

  const row = (p: ListedChatProduct) => {
    const body = (
      <>
        <Cover product={p} className="h-20 w-20 rounded-xl" />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm font-medium">{p.name}</span>
          <span className="mt-0.5 block text-sm font-semibold text-primary">{price(p)}</span>
          {p.current && <span className="text-xs text-muted-foreground">Currently discussing</span>}
          {!p.available && <span className="text-xs text-destructive">No longer available</span>}
        </span>
      </>
    )
    const style = `flex items-center gap-3 rounded-2xl border p-2 ${p.current ? 'border-primary bg-primary/5' : 'border-border'}`
    return p.available ? (
      <Link key={p.id} href={`/product/${p.id}`} className={`${style} hover:bg-muted/60`}>{body}</Link>
    ) : (
      <div key={p.id} className={`${style} opacity-70`}>{body}</div>
    )
  }

  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
      <Link href={`/product/${current.id}`} className="flex min-w-0 flex-1 items-center gap-2">
        <Cover product={current} className="h-10 w-10 rounded-lg" />
        <span className="min-w-0">
          <span className="block truncate text-xs font-medium">{current.name}</span>
          <span className="block text-[11px] text-muted-foreground">{price(current)}</span>
        </span>
      </Link>

      <Sheet.Root
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (next) load()
        }}
      >
        <Sheet.Trigger className="flex shrink-0 items-center gap-1.5 rounded-full border border-border px-3 py-2 text-xs font-semibold hover:bg-muted">
          <ShoppingBag className="h-3.5 w-3.5" />
          All products
        </Sheet.Trigger>
        <Sheet.Portal>
          <Sheet.Overlay className="fixed inset-0 z-[60] bg-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <Sheet.Content
            data-no-ptr
            aria-describedby={undefined}
            className="fixed inset-x-0 bottom-0 z-[70] flex max-h-[80dvh] flex-col rounded-t-3xl border-t border-border bg-background shadow-2xl data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-96 md:rounded-none md:border-l md:border-t-0 md:data-[state=open]:slide-in-from-right"
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <Sheet.Title className="font-bold">Products you&apos;ve chatted about</Sheet.Title>
              <Sheet.Close aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-muted">
                <X className="h-5 w-5" />
              </Sheet.Close>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto overscroll-contain p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              {error && <p className="text-sm text-destructive">{error}</p>}
              {!data && !error && <Loader2 className="mx-auto my-8 h-6 w-6 animate-spin text-primary" />}

              {data && (
                <>
                  <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">In this chat</p>
                  {data.products.map(row)}

                  {data.others.map((group) => (
                    <div key={group.chatId} className="space-y-2 pt-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                          With {group.sellerName}
                        </p>
                        {onOpenChat && (
                          <button
                            onClick={() => { setOpen(false); onOpenChat(group.chatId) }}
                            className="shrink-0 text-xs font-semibold text-primary"
                          >
                            Open chat
                          </button>
                        )}
                      </div>
                      {group.products.map(row)}
                    </div>
                  ))}
                </>
              )}
            </div>
          </Sheet.Content>
        </Sheet.Portal>
      </Sheet.Root>
    </div>
  )
}
