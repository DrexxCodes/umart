import { NextRequest, NextResponse } from 'next/server'
import { adminDb, adminAuth } from '@/lib/firebase-admin'
import { Timestamp, FieldValue } from 'firebase-admin/firestore'
import { after } from 'next/server'
import { pushChatMessage } from '@/lib/chat-push'
import { runNegotiationTurn } from '@/lib/ai/negotiator'
import { rateLimit } from '@/lib/rate-limit'

export const maxDuration = 60

export async function POST(req: NextRequest) {
  try {
    const { chatId, text: rawText } = await req.json()
    const authHeader = req.headers.get('authorization')
    const text = typeof rawText === 'string' ? rawText.trim() : ''

    if (!authHeader || typeof chatId !== 'string' || !chatId || !text) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }
    if (text.length > 2000) {
      return NextResponse.json({ success: false, error: 'Message is too long' }, { status: 413 })
    }

    let userId: string
    try {
      userId = (await adminAuth.verifyIdToken(authHeader.replace('Bearer ', ''))).uid
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid or expired token' }, { status: 401 })
    }

    const rl = await rateLimit(`chat-send:${userId}`, { limit: 30, windowSeconds: 30 })
    if (!rl.success) {
      return NextResponse.json({ success: false, error: 'You are sending messages too quickly.' }, { status: 429 })
    }

    const chatSnapshot = await adminDb.collection('chats').doc(chatId).get()
    if (!chatSnapshot.exists) {
      return NextResponse.json({ success: false, error: 'Chat not found' }, { status: 404 })
    }

    const chatData = chatSnapshot.data()!
    if (!chatData.participantIds.includes(userId)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 })
    }

    // Clara and the seller are never both active: until the seller takes over they only read
    if (userId === chatData.creatorId && chatData.aiEnabled === true && !chatData.humanTookOver) {
      return NextResponse.json(
        { success: false, error: 'Clara is handling this chat. Take over to reply.' },
        { status: 409 },
      )
    }

    // Fetch sender info in parallel with the chat read already done above
    const senderDoc = await adminDb.collection('users').doc(userId).get()
    const senderName = senderDoc.data()?.fullname || 'User'
    const senderRoles = senderDoc.data()?.roles || {}
    const isCreator = senderRoles.isCreator || false

    const recipientId = (chatData.participantIds as string[]).find((id) => id !== userId)

    const now = Timestamp.now()
    const messageRef = adminDb.collection('chats').doc(chatId).collection('messages').doc()
    const batch = adminDb.batch()

    // ── Write message ─────────────────────────────────────────────────────────
    batch.set(messageRef, {
      senderId: userId,
      senderName,
      text,
      createdAt: now,
      isSystemAdmin: senderRoles.isAdmin || false,
      isCreator,
      isAI: false,
      seen: false,
    })

    // ── Update the main chat doc ──────────────────────────────────────────────
    batch.update(adminDb.collection('chats').doc(chatId), {
      lastMessage: text,
      lastMessageTime: now,
      lastMessageSenderName: senderName,
      updatedAt: now,
    })

    // ── Update each participant's chats sub-doc so ChatList sorts correctly ───
    // Also increment unreadCount on the RECIPIENT so the badge appears instantly
    // without waiting for the Firestore unseen-messages query to settle.
    for (const participantId of chatData.participantIds as string[]) {
      const isRecipient = participantId !== userId
      batch.set(
        adminDb.collection('users').doc(participantId).collection('chats').doc(chatId),
        {
          lastMessageTime: now,
          ...(isRecipient ? { unreadCount: FieldValue.increment(1) } : {}),
        },
        { merge: true }
      )
    }

    await batch.commit()

    // ── After the response: push first (instant), then the AI turn ──────────
    // after() keeps the serverless function alive until this work finishes.
    // "Buyer" means "not the seller of THIS chat" — sellers can also be buyers.
    const fromBuyer = userId !== chatData.creatorId && !senderRoles.isAdmin
    const runAI = fromBuyer && chatData.aiEnabled === true && !chatData.humanTookOver

    after(async () => {
      const jobs: Promise<unknown>[] = []
      if (recipientId) {
        jobs.push(
          pushChatMessage({ chatId, recipientId, sellerId: chatData.creatorId, senderName, text })
            .catch((err) => console.error('[chat/send] push failed:', err)),
        )
      }
      if (runAI) {
        jobs.push(runNegotiationTurn(chatId).catch((err) => console.error('[chat/send] AI turn failed:', err)))
      }
      await Promise.all(jobs)
    })

    return NextResponse.json(
      {
        success: true,
        data: {
          id: messageRef.id,
          senderId: userId,
          text,
          createdAt: new Date(),
        },
      },
      { status: 201 }
    )
  } catch (error: any) {
    console.error('Error sending message:', error)
    return NextResponse.json({ success: false, error: 'Failed to send message' }, { status: 500 })
  }
}
