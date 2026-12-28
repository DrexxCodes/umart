// lib/chat-products.ts — the products discussed in one buyer–seller chat.
export interface ChatProduct {
  id: string
  name: string
  image: string | null
  price: number | null
}

export function toChatProduct(id: string, data?: Record<string, any>, fallbackName?: string): ChatProduct {
  return {
    id,
    name: data?.title ?? fallbackName ?? 'Product',
    image: Array.isArray(data?.images) ? (data.images[0] ?? null) : null,
    price: Number(data?.price) || null,
  }
}

/** Adds or refreshes a product, keeping the order in which products were first discussed. */
export function addChatProduct(list: ChatProduct[], next: ChatProduct): ChatProduct[] {
  return list.some((p) => p.id === next.id)
    ? list.map((p) => (p.id === next.id ? next : p))
    : [...list, next]
}

export interface ListedChatProduct extends ChatProduct {
  /** False once the listing is deleted, inactive or flagged */
  available: boolean
  current: boolean
}

export interface ChatProductsResponse {
  /** Discussed in this conversation, newest first */
  products: ListedChatProduct[]
  /** Buyers only: what they asked other sellers about */
  others: Array<{ chatId: string; sellerName: string; products: ListedChatProduct[] }>
}
