// GET /api/chat/:chatId/products — every product this person has messaged a seller about.
import { NextRequest, NextResponse } from 'next/server'
import { adminAuth, adminDb } from '@/lib/firebase-admin'
import { toChatProduct, type ChatProduct, type ListedChatProduct } from '@/lib/chat-products'

const SWITCH_PREFIX = 'Now asking about: '

export async function GET(req: NextRequest, { params }: { params: Promise<{ chatId: string }> }) {
  let uid: string
  try {
    uid = (await adminAuth.verifyIdToken(req.headers.get('authorization')?.substring(7) ?? '')).uid
  } catch {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { chatId } = await params
    const chatRef = adminDb.collection('chats').doc(chatId)
    const chat = (await chatRef.get()).data()
    if (!chat) return NextResponse.json({ success: false, error: 'Chat not found' }, { status: 404 })
    if (!chat.participantIds?.includes(uid)) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    // Oldest first; a Map keeps each product once
    const known = new Map<string, ChatProduct>()
    const remember = (id: unknown, stored?: ChatProduct, name?: string) => {
      if (typeof id === 'string' && id && !known.has(id)) {
        known.set(id, stored ?? { id, name: name ?? 'Product', image: null, price: null })
      }
    }

    // Older chats didn't store a product list: recover it from invoices and
    // from the "Now asking about" notes left in the conversation
    const [invoices, notes] = await Promise.all([
      adminDb.collection('references').where('chatId', '==', chatId).get(),
      chatRef.collection('messages').where('type', '==', 'system-info').get(),
    ])
    for (const invoice of invoices.docs) {
      for (const item of invoice.data().items ?? []) remember(item.productId, undefined, item.productName)
    }
    const titles = new Set(
      notes.docs
        .map((d) => String(d.data().text ?? ''))
        .filter((t) => t.startsWith(SWITCH_PREFIX))
        .map((t) => t.slice(SWITCH_PREFIX.length)),
    )
    if (titles.size) {
      const listings = await adminDb.collection('products').where('userId', '==', chat.creatorId).get()
      for (const d of listings.docs) if (titles.has(d.data().title)) remember(d.id)
    }
    for (const p of (chat.products ?? []) as ChatProduct[]) {
      known.delete(p.id) // the stored list has the true order
      remember(p.id, p)
    }
    remember(chat.productId, undefined, chat.productName)

    // Other sellers, for the buyer only
    const otherChats = uid === chat.creatorId
      ? []
      : (await adminDb.collection('chats').where('participantIds', 'array-contains', uid).get()).docs
          .filter((d) => d.id !== chatId && d.data().creatorId !== uid)
          .map((d) => {
            const data = d.data()
            const stored: ChatProduct[] = data.products?.length
              ? data.products
              : data.productId
                ? [{ id: data.productId, name: data.productName ?? 'Product', image: null, price: null }]
                : []
            return { chatId: d.id, stored, updatedAt: data.updatedAt?.toMillis?.() ?? 0 }
          })
          .filter((c) => c.stored.length)
          .sort((a, b) => b.updatedAt - a.updatedAt)

    // Current cover, price and availability
    const ids = [...new Set([...known.keys(), ...otherChats.flatMap((c) => c.stored.map((p) => p.id))])]
    const docs = ids.length ? await adminDb.getAll(...ids.map((id) => adminDb.collection('products').doc(id))) : []
    const live = new Map(docs.map((d) => [d.id, d.data()]))

    const listed = (p: ChatProduct, current: boolean): ListedChatProduct => {
      const data = live.get(p.id)
      return {
        ...(data ? toChatProduct(p.id, data, p.name) : p),
        available: !!data && data.status === 'active' && !data.flagged,
        current,
      }
    }

    const names = await Promise.all(
      otherChats.map(async (c) =>
        (await adminDb.collection('users').doc(uid).collection('chats').doc(c.chatId).get()).data()?.participantName,
      ),
    )

    return NextResponse.json({
      success: true,
      data: {
        products: [...known.values()].reverse().map((p) => listed(p, p.id === chat.productId)),
        others: otherChats.map((c, i) => ({
          chatId: c.chatId,
          sellerName: names[i] ?? 'Seller',
          products: [...c.stored].reverse().map((p) => listed(p, false)),
        })),
      },
    })
  } catch (error) {
    console.error('[chat/products]', error)
    return NextResponse.json({ success: false, error: 'Failed to load products' }, { status: 500 })
  }
}
