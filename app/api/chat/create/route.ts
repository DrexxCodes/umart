import { NextRequest, NextResponse } from 'next/server'
import { adminDb, adminAuth } from '@/lib/firebase-admin'
import { Timestamp, FieldValue } from 'firebase-admin/firestore'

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
      // Same pair, different product: point the chat (and the AI) at the new one
      if (productId && existing.data().productId !== productId) {
        await existing.ref.update({
          productId,
          productName: productName || null,
          aiEnabled,
          aiState: FieldValue.delete(),
          productSince: Timestamp.now(),
          updatedAt: Timestamp.now(),
        })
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
