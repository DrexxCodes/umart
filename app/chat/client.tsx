'use client'

import { useState, useEffect } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/lib/firebase'
import { useRouter, useSearchParams } from 'next/navigation'
import { ChatLayout } from './components/ChatLayout'

export function ChatClient() {
  const router       = useRouter()
  const searchParams = useSearchParams()
  const [openId, setOpenId] = useState<string | undefined>()
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [loading, setLoading] = useState(true)

  // Auto-open chat when ?open=<chatId> is present in the URL (e.g. redirected
  // from the product page after calling /api/chat/create).
  // We read from window.location directly to avoid stale closure issues.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const id = params.get('open') || params.get('chatId')
    if (id) {
      setOpenId(id)
      // Clean the URL so a refresh doesn't re-select
      router.replace('/chat')
    }
  }, [router, searchParams])

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setIsAuthenticated(true)
      } else {
        router.push('/auth/login?redirect=/chat')
      }
      setLoading(false)
    })
    return () => unsubscribe()
  }, [router])

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100dvh-70px-var(--tabbar,0px))]">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    )
  }

  if (!isAuthenticated) return null

  return <ChatLayout openId={openId} className="h-[calc(100dvh-var(--tabbar,0px))] lg:h-[calc(100dvh-70px)]" />
}
