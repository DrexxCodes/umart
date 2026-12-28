'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { onIdTokenChanged, User } from 'firebase/auth'
import { auth } from '@/lib/firebase'
import { clearChatCache } from '@/lib/chat-cache'

interface AuthContextType {
  user: User | null
  loading: boolean
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
})

export function useAuth() {
  return useContext(AuthContext)
}

// Swaps the Firebase ID token for a long-lived HttpOnly session cookie.
async function persistToken(user: User): Promise<boolean> {
  try {
    const token = await user.getIdToken()
    const res = await fetch('/api/users/cookies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
    return res.ok
  } catch (error) {
    console.error('[auth-provider] Error persisting token:', error)
    return false
  }
}

const RENEW_AFTER_MS = 60 * 60 * 1000

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let renewedAt = 0
    const renew = async (firebaseUser: User) => {
      if (await persistToken(firebaseUser)) renewedAt = Date.now()
    }

    // Fires on sign-in, sign-out and each hourly token refresh
    const unsubscribe = onIdTokenChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser)

      if (firebaseUser) {
        // Ask the browser not to evict the stored login (and push token) when space runs low
        navigator.storage?.persist?.().catch(() => {})
        await renew(firebaseUser)
      } else {
        // User signed out — remove stored chats and clear the session cookie
        await clearChatCache()
        try {
          await fetch('/api/users/cookies', {
            method: 'DELETE',
          })
        } catch {
          // Best-effort; cookie will expire on its own
        }
      }

      setLoading(false)
    })

    // A PWA can sleep for days: renew the cookie when it comes back
    const handleVisibilityChange = () => {
      const current = auth.currentUser
      if (document.visibilityState === 'visible' && current && Date.now() - renewedAt > RENEW_AFTER_MS) {
        renew(current)
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      unsubscribe()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading }}>
      {children}
    </AuthContext.Provider>
  )
}
