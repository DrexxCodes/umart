'use client'

import Link from 'next/link'
import { useTheme } from 'next-themes'
import { Moon, Sun, Home, Grid, MessageCircle, User, History, Menu, X, Store, ShieldAlert, Gift } from 'lucide-react'
import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/lib/firebase'

const PROTECTED_PREFIXES = ['/creator', '/admin', '/chat', '/dashboard', '/disputes', '/transactions', '/referrals']

function isProtected(href: string) {
  return PROTECTED_PREFIXES.some((prefix) => href.startsWith(prefix))
}

function getIsCreatorCookie(): boolean {
  if (typeof document === 'undefined') return false
  const match = document.cookie.match(/(?:^|;\s*)__isCreator=([^;]*)/)
  return match?.[1] === 'true'
}

export function BuyerNav() {
  const { theme, setTheme } = useTheme()
  const [isOpen, setIsOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [isCreator, setIsCreator] = useState(false)
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    setMounted(true)
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setIsLoggedIn(!!user)
      setAuthReady(true)
      setIsCreator(getIsCreatorCookie())
    })
    return unsubscribe
  }, [])

  const toggleMenu = () => setIsOpen(!isOpen)

  const navItems = [
    { label: 'Home',        href: '/',             icon: Home },
    { label: 'Categories',  href: '/categories',   icon: Grid },
    { label: 'Chat',        href: '/chat',          icon: MessageCircle },
    { label: 'Referrals',   href: '/referrals',    icon: Gift },
    { label: 'Profile',     href: '/profile',       icon: User },
    { label: 'History',     href: '/transactions',  icon: History },
    { label: 'Disputes',    href: '/disputes',      icon: ShieldAlert },
  ]

  const sellerItem = {
    label: isCreator ? 'Switch to Seller' : 'Sell with U Mart',
    href: isCreator ? '/creator/dashboard' : '/seller/upgrade',
  }

  function handleNavClick(e: React.MouseEvent<HTMLAnchorElement>, href: string) {
    // Until Firebase has restored the login we don't know; the server decides then
    if (authReady && isProtected(href) && !isLoggedIn) {
      e.preventDefault()
      router.push(`/auth/login?redirect=${encodeURIComponent(href)}`)
      setIsOpen(false)
    }
  }

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href))

  return (
    <nav className="sticky top-0 z-50 w-full px-3 pt-3 sm:px-6">
      <div className="mx-auto max-w-7xl rounded-[1.75rem] border border-border bg-card/90 px-3 shadow-sm backdrop-blur">
        <div className="flex h-14 items-center justify-between gap-2">
          <Link href="/" className="flex flex-shrink-0 items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">UM</span>
            <span className="hidden font-bold sm:inline">U Mart</span>
          </Link>

          <div className="hidden items-center gap-0.5 rounded-full bg-muted/60 p-1 lg:flex">
            {navItems.map((item) => {
              const Icon = item.icon
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleNavClick(e, item.href)}
                  aria-current={isActive(item.href) ? 'page' : undefined}
                  aria-label={item.label}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive(item.href) ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${isActive(item.href) ? 'text-price' : ''}`} />
                  <span className="hidden xl:inline">{item.label}</span>
                </Link>
              )
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="rounded-full p-2 transition-colors hover:bg-muted"
              aria-label="Toggle theme"
            >
              {mounted ? (
                theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />
              ) : (
                <span className="block h-5 w-5" />
              )}
            </button>
            {mounted && (
              <Link
                href={sellerItem.href}
                onClick={(e) => handleNavClick(e, sellerItem.href)}
                className="flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-ink-foreground transition-opacity hover:opacity-90"
              >
                <Store className="h-4 w-4" />
                <span className="hidden sm:inline">{sellerItem.label}</span>
                <span className="sm:hidden">Sell</span>
              </Link>
            )}
            <button onClick={toggleMenu} className="rounded-full p-2 transition-colors hover:bg-muted lg:hidden" aria-label="Toggle menu" aria-expanded={isOpen}>
              {isOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {isOpen && (
          <div className="grid grid-cols-2 gap-1.5 pb-3 lg:hidden">
            {navItems.map((item) => {
              const Icon = item.icon
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={(e) => { handleNavClick(e, item.href); setIsOpen(false) }}
                  className={`flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium ${
                    isActive(item.href) ? 'bg-ink text-ink-foreground' : 'bg-muted/60'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </nav>
  )
}
