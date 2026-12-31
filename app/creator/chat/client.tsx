'use client'

import { useState, useEffect } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/lib/firebase'
import { useRouter, useSearchParams } from 'next/navigation'
import { ChatLayout } from '@/app/chat/components/ChatLayout'
import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

export function CreatorChatClient() {
  const router = useRouter()
  const [openId, setOpenId] = useState<string | undefined>()
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const searchParams = useSearchParams()

  // Opened from a push notification: /creator/chat?chatId=…
  useEffect(() => {
    const id = searchParams.get('chatId')
    if (id) {
      setOpenId(id)
      router.replace('/creator/chat')
    }
  }, [router, searchParams])

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        if (user) {
          setIsAuthenticated(true)
          setError(null)
        } else {
          router.push('/auth/login?redirect=/creator/chat')
        }
        setLoading(false)
      },
      (err) => {
        setError(err.message)
        setLoading(false)
      }
    )
    return () => unsubscribe()
  }, [router])

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100dvh-64px-var(--tabbar,0px))]">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-muted-foreground">Loading chat...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100dvh-64px)] p-4">
        <Card className="p-6 max-w-md">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-destructive flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="font-semibold text-destructive mb-1">Error Loading Chat</h3>
              <p className="text-sm text-muted-foreground">{error}</p>
              <Button onClick={() => window.location.reload()} className="mt-4" size="sm">
                Reload Page
              </Button>
            </div>
          </div>
        </Card>
      </div>
    )
  }

  if (!isAuthenticated) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100dvh-64px-var(--tabbar,0px))]">
        <p className="text-muted-foreground">Redirecting to login...</p>
      </div>
    )
  }

  return <ChatLayout openId={openId} className="h-[calc(100dvh-64px-var(--tabbar,0px))]" />
}
