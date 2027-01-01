'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/lib/firebase'
import { unregisterPush } from '@/lib/push-client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Loader2, Mail, Phone, Calendar, Shield, Ban, LayoutDashboard } from 'lucide-react'
import { BuyerNav } from '@/components/nav/buyer-nav'
import { ProfilePhoto } from '@/components/profile-photo'

interface UserData {
  uid: string
  username: string
  fullname: string
  email: string
  phone: string
  createdAt: string
  roles: {
    isCreator: boolean
    isAdmin: boolean
  }
  restrictions: {
    isBanned: boolean
    isCreatorBanned: boolean
    isPaymentBanned: boolean
  }
}

export function ProfileClient() {
  const router = useRouter()
  const [userData, setUserData] = useState<UserData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [isAuthenticated, setIsAuthenticated] = useState(false)

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setIsAuthenticated(true)
      } else {
        router.push('/auth/login')
      }
    })

    return () => unsubscribe()
  }, [router])

  useEffect(() => {
    if (!isAuthenticated) return

    const fetchUserProfile = async () => {
      try {
        setLoading(true)
        const user = auth.currentUser
        if (!user) return

        const token = await user.getIdToken()

        const response = await fetch('/api/users', {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        })

        const result = await response.json()

        if (result.success) {
          setUserData(result.data)
        } else {
          setError(result.message || 'Failed to load profile')
        }
      } catch (err: any) {
        console.error('Error fetching profile:', err)
        setError(err.message || 'Failed to load profile')
      } finally {
        setLoading(false)
      }
    }

    fetchUserProfile()
  }, [isAuthenticated])

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <BuyerNav />
        <div className="flex items-center justify-center min-h-[calc(100vh-60px)]">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <p className="text-muted-foreground">Loading profile...</p>
          </div>
        </div>
      </div>
    )
  }

  if (error || !userData) {
    return (
      <div className="min-h-screen bg-background">
        <BuyerNav />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
          <Card className="p-8 text-center">
            <p className="text-destructive mb-4">{error || 'Profile not found'}</p>
            <Button onClick={() => router.push('/')}>Go Home</Button>
          </Card>
        </div>
      </div>
    )
  }

  const { roles, restrictions } = userData
  const details = [
    { icon: Mail, label: 'Email', value: userData.email },
    // Some accounts saved an email address as the phone number
    { icon: Phone, label: 'Phone', value: userData.phone?.includes('@') ? 'Not added' : userData.phone },
    { icon: Calendar, label: 'Member since', value: formatDate(userData.createdAt) },
  ]
  const groups = [
    {
      icon: Shield,
      title: 'Roles',
      rows: [
        ['Creator account', roles.isCreator ? 'Active' : 'Inactive', roles.isCreator],
        ['Admin', roles.isAdmin ? 'Active' : 'Inactive', roles.isAdmin],
      ] as const,
    },
    {
      icon: Ban,
      title: 'Account status',
      rows: [
        ['Account', restrictions.isBanned ? 'Banned' : 'Active', !restrictions.isBanned],
        ['Selling', restrictions.isCreatorBanned ? 'Restricted' : 'Active', !restrictions.isCreatorBanned],
        ['Payments', restrictions.isPaymentBanned ? 'Restricted' : 'Active', !restrictions.isPaymentBanned],
      ] as const,
    },
  ]

  return (
    <div className="min-h-screen bg-background">
      <BuyerNav />
      <div className="mx-auto max-w-xl space-y-4 px-4 py-6">
        <Card className="flex flex-col items-center gap-2 p-6 text-center">
          <ProfilePhoto uid={auth.currentUser?.uid ?? userData.username} canUpload={roles.isCreator} />
          <h1 className="text-2xl font-bold break-words">{userData.fullname}</h1>
          <p className="text-sm text-muted-foreground">@{userData.username}</p>
        </Card>

        <Card className="gap-0 divide-y divide-border px-4 py-1">
          {details.map(({ icon: Icon, label, value }) => (
            <div key={label} className="flex items-center gap-3 py-3">
              <Icon className="h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="break-all text-sm font-medium">{value}</p>
              </div>
            </div>
          ))}
        </Card>

        {roles.isAdmin && (
          <Button asChild className="h-11 w-full rounded-full">
            <Link href="/admin">
              <LayoutDashboard className="h-4 w-4" /> Open admin page
            </Link>
          </Button>
        )}

        {groups.map(({ icon: Icon, title, rows }) => (
          <Card key={title} className="gap-0 px-4 py-4">
            <h2 className="mb-1 flex items-center gap-2 font-semibold">
              <Icon className="h-4 w-4 text-primary" /> {title}
            </h2>
            <div className="divide-y divide-border">
              {rows.map(([label, value, good]) => (
                <div key={label} className="flex items-center justify-between py-3 text-sm">
                  <span>{label}</span>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${good ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>
                    {value}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        ))}

            <Button
              variant="destructive"
              className="h-11 w-full rounded-full"
              onClick={async () => {
                try {
                  await unregisterPush()

                  // Clear server-side cookies
                  await fetch('/api/users/logout', {
                    method: 'POST',
                  })
                  
                  // Sign out from Firebase
                  await auth.signOut()
                  
                  // Redirect to login
                  router.push('/auth/login')
                } catch (error) {
                  console.error('Sign out error:', error)
                  // Still try to sign out from Firebase even if API call fails
                  await auth.signOut()
                  router.push('/auth/login')
                }
              }}
            >
              Sign Out
            </Button>
      </div>
    </div>
  )
}
