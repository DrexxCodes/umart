import { NextRequest, NextResponse } from 'next/server'
import { adminDb, adminAuth } from '@/lib/firebase-admin'
import { Timestamp, FieldValue } from 'firebase-admin/firestore'
import { addChatProduct, toChatProduct, type ChatProduct } from '@/lib/chat-products'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { userId, productId } = body
    let { sellerId, productName } = body
    const authHeader = req.headers.get('authorization')

    if (!authHeader || !userId) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    let uid: string
    try {
      uid = (await adminAuth.verifyIdToken(authHeader.replace('Bearer ', ''))).uid
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid or expired token' }, { status: 401 })
    }
    if (uid !== userId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 })
    }

    // The product decides who the seller is — never the request body
    let aiEnabled = false
    let product: ChatProduct | null = null
    if (productId) {
      const productData = (await adminDb.collection('products').doc(String(productId)).get()).data()
      if (!productData) {
        return NextResponse.json({ success: false, error: 'Product not found' }, { status: 404 })
      }
      if (productData.flagged === true) {
        return NextResponse.json(
          { success: false, error: 'This listing has been flagged by the platform and is currently unavailable.' },
          { status: 403 }
        )
      }
      sellerId = productData.userId
      productName = productData.title ?? productName
      aiEnabled = productData.aiConfig?.enabled === true
      product = toChatProduct(String(productId), productData, productName)
    }

    if (!sellerId || sellerId === userId) {
      return NextResponse.json({ success: false, error: 'You cannot start this chat' }, { status: 400 })
    }

    const existingChat = await adminDb
      .collection('chats')
      .where('participantIds', 'array-contains', userId)
      .get()

    const existing = existingChat.docs.find((d) => {
      const data = d.data()
      return data.participantIds.includes(sellerId) && data.creatorId === sellerId
    })

    if (existing) {
      // Same pair, another product: remember both and point the chat (and the AI) at the new one
      if (product) {
        const current = existing.data()
        const previousId: string | undefined = current.productId
        let products: ChatProduct[] = current.products ?? []
        // Chats created before the product list existed
        if (!products.length && previousId) {
          const previous = (await adminDb.collection('products').doc(previousId).get()).data()
          products = [toChatProduct(previousId, previous, current.productName)]
        }
        const update: Record<string, any> = { products: addChatProduct(products, product) }

        if (previousId !== product.id) {
          // Each product keeps its own negotiation, so returning to one doesn't reset
          // its price or lose track of its open invoice
          if (previousId && current.aiState) update[`aiStates.${previousId}`] = current.aiState
          Object.assign(update, {
            productId: product.id,
            productName: product.name,
            aiEnabled,
            aiState: current.aiStates?.[product.id] ?? FieldValue.delete(),
            productSince: Timestamp.now(),
            updatedAt: Timestamp.now(),
          })
          await existing.ref.collection('messages').add({
            senderId: 'system',
            senderName: 'Umart System',
            text: `Now asking about: ${product.name}`,
            createdAt: Timestamp.now(),
            isAI: false,
            isSystemAdmin: true,
            isCreator: false,
            type: 'system-info',
          })
        }
        await existing.ref.update(update)
      }
      return NextResponse.json(
        { success: true, data: { chatId: existing.id }, message: 'Chat already exists' },
        { status: 200 }
      )
    }

    const chatRef = adminDb.collection('chats').doc()
    const batch = adminDb.batch()

    const userDoc = await adminDb.collection('users').doc(userId).get()
    const sellerDoc = await adminDb.collection('users').doc(sellerId).get()

    const userName = userDoc.data()?.fullname || 'User'
    const sellerName = sellerDoc.data()?.fullname || 'Seller'

    const chatData = {
      id: chatRef.id,
      participantIds: [userId, sellerId],
      creatorId: sellerId,           // seller is the creator/product owner
      aiEnabled,
      humanTookOver: false,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
      lastMessage: '',
      lastMessageTime: null,
      productId: productId || null,
      productName: productName || null,
      products: product ? [product] : [],
    }

    batch.set(chatRef, chatData)

    batch.set(chatRef.collection('participants').doc(userId), {
      userId, username: userName, joinedAt: Timestamp.now(),
    })
    batch.set(chatRef.collection('participants').doc(sellerId), {
      userId: sellerId, username: sellerName, joinedAt: Timestamp.now(),
    })

    batch.set(
      adminDb.collection('users').doc(userId).collection('chats').doc(chatRef.id),
      { chatId: chatRef.id, participantId: sellerId, participantName: sellerName, addedBy: 'setup', createdAt: Timestamp.now() }
    )
    batch.set(
      adminDb.collection('users').doc(sellerId).collection('chats').doc(chatRef.id),
      { chatId: chatRef.id, participantId: userId, participantName: userName, addedBy: userId, createdAt: Timestamp.now() }
    )

    await batch.commit()

    return NextResponse.json(
      { success: true, data: { chatId: chatRef.id }, message: 'Chat created successfully' },
      { status: 201 }
    )
  } catch (error: any) {
    console.error('Error creating chat:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to create chat' },
      { status: 500 }
    )
  }
}
