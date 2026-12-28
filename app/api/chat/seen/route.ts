// app/api/chat/seen/route.ts
// Called when the recipient opens a chat. Marks all messages with
// seen: false that were NOT sent by the current user as seen: true.
// Also clears the pendingNotifications debounce doc so a push isn't
// sent for messages the user already read.

import { NextRequest, NextResponse } from 'next/server'
import { adminDb, adminAuth } from '@/lib/firebase-admin'

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization')
    if (!authHeader) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const { chatId } = await req.json()
    if (!chatId) {
      return NextResponse.json({ success: false, error: 'Missing chatId' }, { status: 400 })
    }

    const token = authHeader.replace('Bearer ', '')
    const decodedToken = await adminAuth.verifyIdToken(token)
    const userId = decodedToken.uid

    // Verify the user is a participant
    const chatSnap = await adminDb.collection('chats').doc(chatId).get()
    if (!chatSnap.exists) {
      return NextResponse.json({ success: false, error: 'Chat not found' }, { status: 404 })
    }
    const chatData = chatSnap.data()!
    if (!chatData.participantIds.includes(userId)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 })
    }

    // Reset the badge first, so nothing below can stop it from clearing
    await adminDb
      .collection('users')
      .doc(userId)
      .collection('chats')
      .doc(chatId)
      .update({ unreadCount: 0 })
      .catch((err) => console.error('[chat/seen] could not reset unread count:', err))

    // Single-field query (no composite index needed); own messages filtered here
    const unseenSnap = await adminDb
      .collection('chats')
      .doc(chatId)
      .collection('messages')
      .where('seen', '==', false)
      .get()
    const docs = unseenSnap.docs.filter((d) => d.data().senderId !== userId)

    // Firestore batch limit is 500 writes
    for (let i = 0; i < docs.length; i += 500) {
      const batch = adminDb.batch()
      docs.slice(i, i + 500).forEach((d) => batch.update(d.ref, { seen: true }))
      await batch.commit()
    }

    // Drop any pending push for messages already read
    await adminDb.collection('pendingNotifications').doc(`${chatId}_${userId}`).delete().catch(() => {})

    return NextResponse.json({ success: true, marked: docs.length })
  } catch (error: any) {
    console.error('[chat/seen] Error:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to mark messages as seen' },
      { status: 500 }
    )
  }
}
