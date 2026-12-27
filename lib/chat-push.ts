// lib/chat-push.ts — instant chat push. No queue, no debounce document:
// one send per message; notifications for the same chat replace each other via `tag`.
import { sendPushToUser } from './fcm'

export async function pushChatMessage(input: {
  chatId: string
  recipientId: string
  sellerId?: string
  senderName: string
  text: string
}): Promise<void> {
  const { chatId, recipientId, sellerId, senderName, text } = input
  const page = recipientId === sellerId ? '/creator/chat' : '/chat'
  await sendPushToUser(recipientId, {
    title: senderName,
    body: text.length > 140 ? `${text.slice(0, 137)}…` : text,
    url: `${page}?chatId=${encodeURIComponent(chatId)}`,
    tag: `chat_${chatId}`,
    data: { chatId },
  })
}
