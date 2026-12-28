// lib/chat-sync.ts — reads chat messages from Firestore, only what the device lacks.
import { collection, orderBy, query, Timestamp, where, type DocumentData, type QueryDocumentSnapshot } from 'firebase/firestore'
import { db } from './firebase'
import type { CachedMessage } from './chat-cache'

export function toMessage(doc: QueryDocumentSnapshot<DocumentData>): CachedMessage {
  const data = doc.data()
  return {
    id:                 doc.id,
    senderId:           data.senderId,
    senderName:         data.senderName || 'User',
    text:               data.text,
    createdAt:          data.createdAt?.toMillis?.() ?? Date.now(),
    isSystemAdmin:      data.isSystemAdmin || false,
    isCreator:          data.isCreator     || false,
    isAI:               data.isAI          || false,
    type:               data.type,
    paymentReferenceId: data.paymentReferenceId,
    agreedAmount:       data.agreedAmount,
    grandPrice:         data.grandPrice,
    seen:               data.seen          ?? null,
  }
}

export function messagesQuery(chatId: string, since: number | null) {
  const messages = collection(db, 'chats', chatId, 'messages')
  return since == null
    ? query(messages, orderBy('createdAt', 'asc'))
    : query(messages, where('createdAt', '>=', Timestamp.fromMillis(since)), orderBy('createdAt', 'asc'))
}
