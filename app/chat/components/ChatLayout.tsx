'use client'

// The two-pane chat screen shared by buyers (/chat) and sellers (/creator/chat).
// Phones show one pane at a time; an open conversation covers the whole screen.
import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { ChatList } from './ChatList'
import { ChatArea } from './ChatArea'

const isPhone = () => window.matchMedia('(max-width: 767px)').matches

/** The area not covered by the keyboard, so the header can't be pushed off screen. */
function useVisibleViewport(active: boolean): CSSProperties | undefined {
  const [style, setStyle] = useState<CSSProperties>()
  useEffect(() => {
    const viewport = window.visualViewport
    if (!active || !viewport) return
    const update = () => setStyle(isPhone() ? { height: viewport.height, top: viewport.offsetTop } : undefined)
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      setStyle(undefined)
    }
  }, [active])
  return style
}

export function ChatLayout({ openId, className }: { openId?: string; className: string }) {
  const [selected, setSelected] = useState<string | undefined>()
  const viewportStyle = useVisibleViewport(!!selected)

  // Lets the notification handler stay quiet about the chat on screen
  useEffect(() => {
    if (!selected) return
    document.body.dataset.openChat = selected
    return () => { delete document.body.dataset.openChat }
  }, [selected])

  // Opened from a link or a notification
  useEffect(() => {
    if (openId) setSelected(openId)
  }, [openId])

  const open = useCallback((chatId: string) => {
    setSelected(chatId)
    // A history entry, so the phone's back gesture returns to the list instead of leaving chat
    if (isPhone() && !window.history.state?.umChat) {
      window.history.pushState({ ...window.history.state, umChat: true }, '')
    }
  }, [])

  const back = useCallback(() => {
    setSelected(undefined) // at once; don't wait for the history event
    if (window.history.state?.umChat) window.history.back()
  }, [])

  useEffect(() => {
    const onPop = () => {
      if (isPhone() && !window.history.state?.umChat) setSelected(undefined)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  return (
    <div className={`${className} bg-background`}>
      <div className="mx-auto flex h-full max-w-7xl md:gap-4 md:p-4">
        {/* Conversation list */}
        <div className={`${selected ? 'hidden md:flex' : 'flex'} min-h-0 w-full flex-col bg-card md:w-1/3 md:rounded-lg md:border md:border-border`}>
          <h2 className="border-b border-border p-4 font-bold">Conversations</h2>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            <ChatList selectedChatId={selected} onSelectChat={open} />
          </div>
        </div>

        {/* Open conversation */}
        <div
          data-no-ptr
          style={viewportStyle}
          className={`${selected ? 'flex max-md:fixed max-md:inset-x-0 max-md:top-0 max-md:z-[55] max-md:h-dvh' : 'hidden md:flex'} min-h-0 flex-col overflow-hidden bg-card md:w-2/3 md:rounded-lg md:border md:border-border`}
        >
          <div className="min-h-0 flex-1">
            <ChatArea chatId={selected} onBack={back} onOpenChat={open} />
          </div>
        </div>
      </div>
    </div>
  )
}
