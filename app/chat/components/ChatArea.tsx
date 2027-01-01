'use client'

import { useEffect, useState, useRef, useCallback } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { onSnapshot, doc } from 'firebase/firestore'
import { getThread, mergeMessages, saveMessages, syncCursor, type CachedMessage } from '@/lib/chat-cache'
import { messagesQuery, toMessage } from '@/lib/chat-sync'
import { auth, db } from '@/lib/firebase'
import { UserAvatar } from '@/components/user-avatar'
import { convertToDate, formatTime, getChatDayLabel, getDayKey } from '@/lib/timestamp'
import { Loader2, ArrowLeftRight, ChevronLeft } from 'lucide-react'
import { ChatProducts } from './ChatProducts'
import type { ChatProduct } from '@/lib/chat-products'
import { useBubbleSide } from '@/hooks/useBubbleSide'
import { ChatSenderBubble } from './ChatSenderBubble'
import { ChatRecipientBubble } from './ChatRecipientBubble'
import { ChatBox } from './ChatBox'
import { ChatParticipantEmails, type ParticipantInfo } from '@/components/chat-participant-emails'

type Message = CachedMessage

interface ChatAreaProps {
  chatId?: string
  /** Shown as the back button on phones */
  onBack?: () => void
  /** Jump to another conversation from the products sheet */
  onOpenChat?: (chatId: string) => void
}

interface ChatInfo {
  productId?: string
  productName?: string
  aiEnabled?: boolean
  humanTookOver?: boolean
  creatorId?: string
  products?: ChatProduct[]
}

// ── Day separator ────────────────────────────────────────────────────────────
function DaySeparator({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 my-3 px-2">
      <div className="flex-1 h-px bg-border/60" />
      <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70 px-2 py-0.5 rounded-full bg-muted/60 select-none">
        {label}
      </span>
      <div className="flex-1 h-px bg-border/60" />
    </div>
  )
}

// ── System notice: flat text, no bubble or sender name ───────────────────────
function SystemMessage({ text, timestamp, isError }: { text: string; timestamp: Date; isError: boolean }) {
  return (
    <p
      className={`my-1 px-6 text-center text-xs leading-relaxed break-words whitespace-pre-wrap ${
        isError ? 'text-destructive' : 'text-muted-foreground'
      }`}
    >
      {text}
      <span className="ml-1.5 text-[10px] opacity-60">{formatTime(timestamp)}</span>
    </p>
  )
}

// ── Group messages by day ────────────────────────────────────────────────────
function groupByDay(messages: Message[]): Array<{ dayKey: string; label: string; messages: Message[] }> {
  const groups: Map<string, Message[]> = new Map()
  for (const msg of messages) {
    const date = convertToDate(msg.createdAt)
    const key  = getDayKey(date)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(msg)
  }
  return Array.from(groups.entries()).map(([dayKey, msgs]) => ({
    dayKey,
    label:    getChatDayLabel(convertToDate(msgs[0].createdAt)),
    messages: msgs,
  }))
}

export function ChatArea({ chatId, onBack, onOpenChat }: ChatAreaProps) {
  const [messages,        setMessages]        = useState<Message[]>([])
  const [loading,         setLoading]         = useState(true)
  const [error,           setError]           = useState('')
  const [currentUserId,   setCurrentUserId]   = useState<string | null>(null)
  const [messageSending,  setMessageSending]  = useState(false)
  const [chatInfo,        setChatInfo]        = useState<ChatInfo | null>(null)
  const [participants,    setParticipants]    = useState<ParticipantInfo[]>([])
  const [takeoverLoading, setTakeoverLoading] = useState(false)

  const scrollContainerRef  = useRef<HTMLDivElement>(null)
  const initialScrollDone   = useRef(false)
  const isFirstLoad         = useRef(true)
  // One "seen" request at a time; anything arriving meanwhile is queued
  const markingRef          = useRef(false)
  const queuedSeenRef       = useRef<string | null>(null)
  const { mySide, otherSide, toggle: toggleSide } = useBubbleSide()

  // ── Auth ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      if (u) setCurrentUserId(u.uid)
    })
    return () => unsub()
  }, [])

  // ── Scroll to bottom ──────────────────────────────────────────────────────
  // Scrolls the message list only. scrollIntoView also scrolls the page, which
  // slid the header (and its back button) under the navbar on phones.
  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = scrollContainerRef.current
    el?.scrollTo({ top: el.scrollHeight, behavior })
  }, [])

  // Keep the newest message visible when the keyboard opens
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const onResize = () => {
      const el = scrollContainerRef.current
      if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 400) {
        requestAnimationFrame(() => scrollToBottom('instant'))
      }
    }
    viewport.addEventListener('resize', onResize)
    return () => viewport.removeEventListener('resize', onResize)
  }, [scrollToBottom])

  // ── Mark messages as seen while the chat is on screen ─────────────────────
  const markAsSeen = useCallback(async (cId: string) => {
    if (document.visibilityState !== 'visible') return
    if (markingRef.current) { queuedSeenRef.current = cId; return }
    markingRef.current = true
    try {
      let next: string | null = cId
      while (next) {
        const token = await auth.currentUser?.getIdToken()
        if (!token) return
        await fetch('/api/chat/seen', {
          method:  'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body:    JSON.stringify({ chatId: next }),
        })
        next = queuedSeenRef.current
        queuedSeenRef.current = null
      }
    } catch (err) {
      console.error('[ChatArea] markAsSeen error:', err)
    } finally {
      markingRef.current = false
    }
  }, [])

  // Messages that arrived while the tab was hidden are read when you come back
  useEffect(() => {
    if (!chatId || !currentUserId) return
    const onVisible = () => { markAsSeen(chatId) }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [chatId, currentUserId, markAsSeen])

  // ── Fetch participants ────────────────────────────────────────────────────
  useEffect(() => {
    if (!chatId) { setParticipants([]); return }
    ;(async () => {
      try {
        const user = auth.currentUser
        if (!user) return
        const token = await user.getIdToken()
        const res   = await fetch(`/api/chat/${chatId}?participantsOnly=1`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        const result = await res.json()
        if (result.success && result.data.participants) {
          setParticipants(result.data.participants)
        }
      } catch { /* non-critical */ }
    })()
  }, [chatId, currentUserId])

  // ── Real-time message listener + cache + seen mark ────────────────────────
  useEffect(() => {
    if (!chatId) {
      setMessages([])
      setChatInfo(null)
      setLoading(false)
      setError('')
      initialScrollDone.current = false
      isFirstLoad.current = true
      return
    }

    // Never show the previous chat's messages while this one loads
    setMessages([])
    setChatInfo(null)
    setParticipants([])
    setLoading(true)
    let cancelled = false

    let unsubMessages: (() => void) | null = null
    let unsubChat: (() => void) | null     = null

    let openMarked = false

    const setup = async () => {
      try {
        setError('')

        const user = auth.currentUser
        if (!user) return // re-runs once auth is ready (currentUserId)

        // Chat info listener
        unsubChat = onSnapshot(
          doc(db, 'chats', chatId),
          (snap) => {
            if (snap.exists()) {
              const d = snap.data()
              setChatInfo({
                productId:     d?.productId,
                productName:   d?.productName,
                aiEnabled:     d?.aiEnabled     ?? false,
                humanTookOver: d?.humanTookOver ?? false,
                creatorId:     d?.creatorId,
                products:      d?.products,
              })
            } else {
              setError('Chat not found')
            }
          },
          (err) => { console.error('Chat info error:', err); setError('Failed to load chat info') }
        )

        // Show what's on this device first, then listen only for what it lacks
        let all: Message[] = (await getThread(user.uid, chatId))?.messages ?? []
        if (cancelled) return
        if (all.length) {
          setMessages(all)
          setLoading(false)
          setTimeout(() => {
            scrollToBottom('instant')
            isFirstLoad.current = false
          }, 60)
        }

        unsubMessages = onSnapshot(
          messagesQuery(chatId, syncCursor(all)),
          (snap) => {
            const incoming = snap.docs.map(toMessage)
            all = mergeMessages(all, incoming)

            setMessages(all)
            saveMessages(user.uid, chatId, incoming)
            setLoading(false)

            // On open, and again whenever an unread message from someone else arrives
            const hasUnseen = snap.docs.some((d) => d.data().seen === false && d.data().senderId !== user.uid)
            if (!openMarked || hasUnseen) {
              openMarked = true
              markAsSeen(chatId)
            }

            if (isFirstLoad.current) {
              isFirstLoad.current = false
              setTimeout(() => {
                scrollToBottom('instant')
                initialScrollDone.current = true
              }, 60)
            } else {
              const el = scrollContainerRef.current
              if (el) {
                const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
                if (distanceFromBottom < 200) setTimeout(() => scrollToBottom('smooth'), 60)
              }
            }
          },
          (err) => {
            console.error('Messages error:', err)
            setError('Failed to load messages: ' + err.message)
            setLoading(false)
          }
        )
      } catch (err: any) {
        console.error('Setup error:', err)
        setError(err.message || 'Failed to load messages')
        setLoading(false)
      }
    }

    setup()

    return () => {
      cancelled = true
      unsubMessages?.()
      unsubChat?.()
      initialScrollDone.current = false
      isFirstLoad.current = true
    }
  }, [chatId, currentUserId, scrollToBottom, markAsSeen])

  // ── Send message ──────────────────────────────────────────────────────────
  const handleSendMessage = async (text: string) => {
    if (!chatId || !text.trim()) return
    try {
      setMessageSending(true)
      const user = auth.currentUser
      if (!user) return
      const token = await user.getIdToken()
      const res   = await fetch('/api/chat/send', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body:    JSON.stringify({ chatId, text }),
      })
      const result = await res.json()
      if (!result.success) throw new Error(result.error || 'Failed to send message')
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message')
      throw err // keeps the text in the box
    } finally {
      setMessageSending(false)
    }
  }

  // ── Takeover / hand back ──────────────────────────────────────────────────
  const handleTakeover = async () => {
    if (!chatId) return
    try {
      setTakeoverLoading(true)
      const user = auth.currentUser
      if (!user) return
      const token = await user.getIdToken()
      const res = await fetch('/api/chat/takeover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ chatId }),
      })
      const result = await res.json()
      if (!result.success) setError(result.error || 'Failed to take over chat')
    } catch { setError('Failed to take over chat') }
    finally { setTakeoverLoading(false) }
  }

  const handleHandBackToAI = async () => {
    if (!chatId) return
    try {
      setTakeoverLoading(true)
      const user = auth.currentUser
      if (!user) return
      const token = await user.getIdToken()
      await fetch('/api/chat/takeover', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ chatId }),
      })
    } catch { /* ignore */ }
    finally { setTakeoverLoading(false) }
  }

  // ── Empty state ───────────────────────────────────────────────────────────
  if (!chatId) {
    return (
      <div className="flex items-center justify-center h-full bg-muted/20">
        <p className="text-sm text-muted-foreground">Select a conversation to start chatting</p>
      </div>
    )
  }

  const backButton = onBack && (
    <button
      type="button"
      onClick={onBack}
      aria-label="Back to conversations"
      className="-ml-2 flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-full active:bg-muted md:hidden"
    >
      <ChevronLeft className="h-6 w-6" />
    </button>
  )

  if (loading && messages.length === 0) {
    return (
      <div className="flex h-full flex-col">
        <div className="px-4 py-1 md:hidden">{backButton}</div>
        <div className="flex flex-1 flex-col items-center justify-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Loading messages…</p>
        </div>
      </div>
    )
  }

  const isSellerView  = !!currentUserId && currentUserId === chatInfo?.creatorId
  const isAIActive    = !!chatInfo?.aiEnabled && !chatInfo?.humanTookOver
  const dayGroups     = groupByDay(messages)
  const otherUid      = participants.find((p) => p.uid !== currentUserId)?.uid
  const otherName     = participants.find((p) => p.uid !== currentUserId)?.fullname
  const products: ChatProduct[] = chatInfo?.products?.length
    ? chatInfo.products
    : chatInfo?.productId
      ? [{ id: chatInfo.productId, name: chatInfo.productName || 'View product', image: null, price: null }]
      : []

  return (
    <div className="flex h-full min-h-0 flex-col">

      {/* ── Top bar ── */}
      <div className="flex min-h-12 items-center gap-2 px-4 py-1 border-b border-border shrink-0">
        {backButton}
        {otherUid && <UserAvatar seed={otherUid} className="h-9 w-9" />}
        <h2 className="min-w-0 flex-1 truncate text-sm font-bold">{otherName ?? 'Chat'}</h2>

        <button
          type="button"
          onClick={toggleSide}
          title="Switch which side your messages appear on"
          className="flex shrink-0 items-center gap-1 rounded-full border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted"
        >
          <ArrowLeftRight className="h-3 w-3" />
          Me: {mySide === 'right' ? 'Right' : 'Left'}
        </button>

        {participants.length > 0 && (
          <ChatParticipantEmails participants={participants} currentUserId={currentUserId} />
        )}
      </div>

      {/* ── Who is in control (seller only) ── */}
      {isSellerView && chatInfo?.aiEnabled && (
        <div className={`flex shrink-0 items-center gap-2 px-4 py-1.5 text-xs font-medium ${
          isAIActive
            ? 'bg-primary/10 text-primary'
            : 'bg-primary/10 text-primary'
        }`}>
          <span>{isAIActive ? '🤖 Clara is negotiating for you' : '👤 You are in control'}</span>
          <button
            onClick={isAIActive ? handleTakeover : handleHandBackToAI}
            disabled={takeoverLoading}
            className={`ml-auto rounded-full px-3 py-1 text-white transition-colors disabled:opacity-50 ${
              isAIActive ? 'bg-primary hover:bg-primary/90' : 'bg-primary hover:bg-primary/90'
            }`}
          >
            {takeoverLoading ? 'Switching…' : isAIActive ? 'Take Over' : 'Hand Back to Clara'}
          </button>
        </div>
      )}

      <ChatProducts
        key={`products-${chatId}`}
        chatId={chatId}
        products={products}
        currentId={chatInfo?.productId}
        onOpenChat={onOpenChat}
      />

      {/* ── Messages ── */}
      <div
        ref={scrollContainerRef}
        data-no-ptr
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-3 px-2 space-y-0.5"
      >
        <div className="mx-2 mb-3 bg-destructive/8 border border-destructive/20 rounded-xl p-3">
          <p className="text-xs text-destructive/80 leading-relaxed">
            ⚠️ Never make direct payments to sellers. Report anyone who asks.
          </p>
        </div>

        {error && (
          <div className="mx-2 mb-2 text-center text-xs text-destructive">{error}</div>
        )}

        {messages.length === 0 && (
          <div className="flex items-center justify-center py-16">
            <p className="text-sm text-muted-foreground">No messages yet. Say hello! 👋</p>
          </div>
        )}

        {dayGroups.map((group) => (
          <div key={group.dayKey}>
            <DaySeparator label={group.label} />

            {group.messages.map((message, idx) => {
              const prevMsg  = group.messages[idx - 1]
              const showName = !prevMsg || prevMsg.senderId !== message.senderId
              const msgDate  = convertToDate(message.createdAt)
              const isMine   = message.senderId === currentUserId

              return (
                <div
                  key={message.id}
                  className={idx > 0 && group.messages[idx - 1].senderId === message.senderId ? 'mt-0.5' : 'mt-2'}
                >
                  {message.senderId === 'system' ? (
                    <SystemMessage
                      text={message.text}
                      timestamp={msgDate}
                      isError={message.type === 'system-error'}
                    />
                  ) : isMine ? (
                    <ChatSenderBubble
                      text={message.text}
                      senderName={message.senderName}
                      timestamp={msgDate}
                      isSystemAdmin={message.isSystemAdmin}
                      isCreator={message.isCreator}
                      showName={showName}
                      seen={message.seen ?? false}
                      side={mySide}
                    />
                  ) : (
                    <ChatRecipientBubble
                      text={message.text}
                      senderName={message.senderName}
                      timestamp={msgDate}
                      isSystemAdmin={message.isSystemAdmin}
                      isCreator={message.isCreator}
                      isAI={message.isAI}
                      type={message.type}
                      paymentReferenceId={message.paymentReferenceId}
                      agreedAmount={message.agreedAmount}
                      grandPrice={message.grandPrice}
                      showName={showName}
                      // Clara speaks for the seller, so she sits on the seller's side
                      side={isSellerView && message.isAI ? mySide : otherSide}
                      canPay={!isSellerView}
                    />
                  )}
                </div>
              )
            })}
          </div>
        ))}

        <div className="h-1" />
      </div>

      {/* The seller only reads while Clara is in control */}
      {isSellerView && isAIActive ? (
        <div className="shrink-0 border-t border-border bg-primary/10 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-center text-xs text-primary md:pb-3">
          Read only while Clara handles this chat. Tap <strong>Take Over</strong> to reply.
        </div>
      ) : (
        <ChatBox
          key={`box-${chatId}`}
          chatId={chatId}
          onSendMessage={handleSendMessage}
          disabled={!chatInfo}
          isLoading={messageSending}
        />
      )}
    </div>
  )
}
