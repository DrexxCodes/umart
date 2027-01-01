'use client'

import { UserAvatar } from '@/components/user-avatar'
import { useEffect, useState, useCallback } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import {
  collection, query, onSnapshot, doc, type DocumentData,
} from 'firebase/firestore'
import { auth, db } from '@/lib/firebase'
import { formatRelativeTime } from '@/lib/timestamp'
import { getChatList, saveChatList } from '@/lib/chat-cache'
import { Card } from '@/components/ui/card'
import { Loader2, MessageCircle, Eye } from 'lucide-react'

interface ChatItem {
  chatId: string
  participantName: string
  participantId: string
  lastMessage: string
  /** Milliseconds since epoch, so it can be stored on the device */
  lastMessageTime: number | null
  lastMessageSenderName?: string
  createdAt?: number | null
  unreadCount: number
}

interface ChatListProps {
  selectedChatId?: string
  onSelectChat: (chatId: string) => void
}

export function ChatList({ selectedChatId, onSelectChat }: ChatListProps) {
  const [chats,   setChats]   = useState<ChatItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error,   setError]   = useState('')

  // ── Sort helper: most recent message first, fallback to createdAt ─────────
  const sortChats = useCallback((list: ChatItem[]) =>
    [...list].sort((a, b) => {
      const ta = a.lastMessageTime ?? a.createdAt
      const tb = b.lastMessageTime ?? b.createdAt
      if (!ta && !tb) return 0
      if (!ta) return 1
      if (!tb) return -1
      return tb - ta
    }), [])

  useEffect(() => {
    let unsubscribeSnapshot: (() => void) | null = null
    const chatUnsubscribers   = new Map<string, () => void>()
    const unreadUnsubscribers = new Map<string, () => void>()

    let cancelled = false
    // What's currently on screen; starts as the copy stored on this device
    const latest = new Map<string, ChatItem>()

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      if (!user) { setLoading(false); return }

      const stored = await getChatList<ChatItem>(user.uid)
      if (cancelled) return
      if (stored?.length) {
        stored.forEach((c) => latest.set(c.chatId, c))
        setChats(sortChats(stored))
        setLoading(false)
      }

      const publish = (map: Map<string, ChatItem>) => {
        map.forEach((c, id) => latest.set(id, c))
        const list = sortChats(Array.from(map.values()))
        setChats(list)
        saveChatList(user.uid, list)
      }

      const userChatsRef = collection(db, 'users', user.uid, 'chats')

      // NOTE: We intentionally do NOT orderBy here because:
      //  1. Some docs may not have lastMessageTime yet → Firestore composite index required
      //  2. We sort client-side in real-time via sortChats() so ordering is always correct
      //     and updates instantly whenever lastMessageTime changes on the main chat doc.
      const q = query(userChatsRef)

      unsubscribeSnapshot = onSnapshot(
        q,
        (snapshot: DocumentData) => {
          if (snapshot.empty) {
            // Offline, an empty answer means "unknown", so keep the stored list
            if (!snapshot.metadata.fromCache) { setChats([]); saveChatList(user.uid, []) }
            setLoading(false)
            return
          }

          // Clean up old per-chat listeners before rebuilding
          chatUnsubscribers.forEach(u => u())
          chatUnsubscribers.clear()
          unreadUnsubscribers.forEach(u => u())
          unreadUnsubscribers.clear()

          const chatsMap = new Map<string, ChatItem>()

          snapshot.docs.forEach((chatRefDoc: DocumentData) => {
            const ref = chatRefDoc.data()
            const chatId = ref.chatId as string

            // ── Seed from sub-doc immediately (includes unreadCount) ─────
            chatsMap.set(chatId, {
              chatId,
              participantName:       ref.participantName   || 'Unknown',
              participantId:         ref.participantId     || '',
              lastMessage:           latest.get(chatId)?.lastMessage ?? '',
              lastMessageTime:       ref.lastMessageTime?.toMillis?.() ?? latest.get(chatId)?.lastMessageTime ?? null,
              lastMessageSenderName: latest.get(chatId)?.lastMessageSenderName ?? '',
              createdAt:             ref.createdAt?.toMillis?.() ?? null,
              // Read unreadCount from the userChats sub-doc directly.
              // api/chat/send increments this via FieldValue.increment so it
              // updates the instant a message is sent — no extra query needed.
              unreadCount:           (ref.unreadCount as number) ?? 0,
            })

            // ── Listen to main chat doc for lastMessage / lastMessageTime ──
            // This is the source of truth for sorting — updates here trigger re-sort.
            const unsubChat = onSnapshot(
              doc(db, 'chats', chatId),
              (chatDoc) => {
                if (!chatDoc.exists()) return
                const d = chatDoc.data()!
                const existing = chatsMap.get(chatId)
                if (!existing) return
                const lastMessageTime = d.lastMessageTime?.toMillis?.() ?? existing.lastMessageTime
                chatsMap.set(chatId, {
                  ...existing,
                  lastMessage:           d.lastMessage          || '',
                  lastMessageTime,
                  lastMessageSenderName: d.lastMessageSenderName || '',
                })
                publish(chatsMap)
              },
              (err: unknown) => console.error(`Error listening to chat ${chatId}:`, err)
            )
            chatUnsubscribers.set(chatId, unsubChat)

            // ── Listen to the userChats sub-doc for real-time unreadCount ─
            // This single-doc listener is cheap and fires the instant
            // api/chat/send writes FieldValue.increment(1) to it.
            // No subcollection query over messages needed.
            const unsubUnseen = onSnapshot(
              doc(db, 'users', user.uid, 'chats', chatId),
              (subDoc) => {
                const existing = chatsMap.get(chatId)
                if (!existing || !subDoc.exists()) return
                const count = (subDoc.data()?.unreadCount as number) ?? 0
                if (existing.unreadCount === count) return // no change
                chatsMap.set(chatId, { ...existing, unreadCount: count })
                publish(chatsMap)
              },
              (err: unknown) => console.error(`Unread count error for ${chatId}:`, err)
            )
            unreadUnsubscribers.set(chatId, unsubUnseen)
          })

          publish(chatsMap)
          setLoading(false)
        },
        (err) => {
          console.error('Error listening to chats:', err)
          setError('Failed to load chats')
          setLoading(false)
        }
      )
    })

    return () => {
      cancelled = true
      unsubscribeAuth()
      unsubscribeSnapshot?.()
      chatUnsubscribers.forEach(u => u())
      unreadUnsubscribers.forEach(u => u())
    }
  }, [sortChats])

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-primary mb-2" />
        <p className="text-muted-foreground">Loading chats...</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-destructive">{error}</p>
      </div>
    )
  }

  if (chats.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <MessageCircle className="w-12 h-12 text-muted-foreground mb-3 opacity-50" />
        <p className="text-muted-foreground">No chats yet</p>
        <p className="text-sm text-muted-foreground mt-1">Start a conversation with a seller</p>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {chats.map((chat) => {
        // The open chat is being read right now
        const hasUnread = chat.unreadCount > 0 && chat.chatId !== selectedChatId
        return (
          <Card
            key={chat.chatId}
            className={`p-4 cursor-pointer transition-colors ${
              selectedChatId === chat.chatId
                ? 'bg-primary/10 border-primary'
                : hasUnread
                ? 'bg-primary/5 border-primary/30 hover:bg-primary/10'
                : 'hover:bg-muted/50'
            }`}
            onClick={() => onSelectChat(chat.chatId)}
          >
            <div className="flex justify-between items-start mb-1.5">
              {/* Name + unread badge */}
              <div className="flex items-center gap-2 min-w-0">
                <UserAvatar seed={chat.participantId || chat.chatId} />
                <h3 className={`font-semibold text-sm truncate ${hasUnread ? 'text-foreground' : 'text-foreground/80'}`}>
                  {chat.participantName || `Chat: ${chat.chatId.slice(0, 8)}`}
                </h3>
                {hasUnread && (
                  <span className="shrink-0 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold">
                    {chat.unreadCount > 99 ? '99+' : chat.unreadCount}
                  </span>
                )}
              </div>

              {/* Timestamp */}
              {chat.lastMessageTime && (
                <span className="text-xs text-muted-foreground shrink-0 ml-2">
                  {formatRelativeTime(chat.lastMessageTime)}
                </span>
              )}
            </div>

            {/* Last message preview + seen eye */}
            <div className="flex items-center gap-1.5">
              <p className={`text-sm truncate flex-1 ${hasUnread ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>
                {chat.lastMessageSenderName ? (
                  <span>
                    <strong>{chat.lastMessageSenderName}:</strong>{' '}
                    {chat.lastMessage || 'No messages yet'}
                  </span>
                ) : (
                  chat.lastMessage || 'No messages yet'
                )}
              </p>
              {/* Eye icon when there are no unread messages and a last message exists */}
              {!hasUnread && chat.lastMessage && (
                <Eye className="w-3.5 h-3.5 text-muted-foreground/50 shrink-0" />
              )}
            </div>
          </Card>
        )
      })}
    </div>
  )
}
