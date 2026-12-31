'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTheme } from 'next-themes'
import {
  Moon, Sun, LayoutDashboard, Plus, Package, MessageCircle,
  DollarSign, BadgeDollarSign, ShieldAlert, BookOpen, Compass, Store,
} from 'lucide-react'
import { useState, useEffect } from 'react'
import { SellerTour, START_TOUR_EVENT } from '@/components/tour/seller-tour'
import { MobileTabBar } from './mobile-tab-bar'

const navItems = [
  { tour: 'dashboard',    label: 'Dashboard',      href: '/creator/dashboard',           icon: LayoutDashboard },
  { tour: 'create',       label: 'Create Product', href: '/creator/product/create',      icon: Plus },
  { tour: 'products',     label: 'My Products',    href: '/creator/product/my-products', icon: Package },
  { tour: 'chats',        label: 'Chats',          href: '/creator/chat',                icon: MessageCircle },
  { tour: 'invoice',      label: 'Invoice',        href: '/creator/invoice',             icon: BadgeDollarSign },
  { tour: 'transactions', label: 'Transactions',   href: '/creator/transactions',        icon: DollarSign },
  { tour: 'disputes',     label: 'Disputes',       href: '/creator/disputes',            icon: ShieldAlert },
  { tour: 'catalogue',    label: 'Catalogue',      href: '/creator/catalogue',           icon: BookOpen },
]

// Shown on the bottom bar, with shorter names so they fit
const TAB_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  products: 'Products',
  chats: 'Chats',
  transactions: 'Payments',
}

const tabs = navItems.filter((i) => i.tour in TAB_LABELS).map((i) => ({ ...i, label: TAB_LABELS[i.tour] }))
const more = [
  ...navItems.filter((i) => !(i.tour in TAB_LABELS)),
  { label: 'Back to shopping', href: '/', icon: Store },
]

export function CreatorNav() {
  const { theme, setTheme } = useTheme()
  const pathname = usePathname()
  const [mounted, setMounted] = useState(false)

  useEffect(() => { setMounted(true) }, [])

  const current = navItems.find((i) => pathname.startsWith(i.href))?.label ?? 'Seller'

  const links = navItems.map((item) => {
    const Icon = item.icon
    const active = pathname.startsWith(item.href)
    return (
      <Link
        key={item.href}
        href={item.href}
        data-tour={item.tour}
        aria-current={active ? 'page' : undefined}
        className={`flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium transition-colors ${
          active ? 'bg-ink text-ink-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
        }`}
      >
        <Icon className="h-4 w-4" />
        {item.label}
      </Link>
    )
  })

  const brand = (
    <Link href="/creator/dashboard" className="flex items-center gap-2">
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">UM</span>
      <span className="font-bold">U Mart Seller</span>
    </Link>
  )

  const startTour = () => {
    window.dispatchEvent(new Event(START_TOUR_EVENT))
  }

  return (
    <>
      {/* Sidebar (large screens) */}
      <aside data-creator-shell className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col gap-6 overflow-y-auto border-r border-border bg-card p-4 lg:flex">
        {brand}
        <nav className="flex flex-col gap-1">{links}</nav>
        <div className="mt-auto space-y-2">
          <div className="rounded-2xl bg-muted/60 p-4">
            <p className="text-sm font-semibold">New here?</p>
            <p className="mt-1 text-xs text-muted-foreground">Take the guided tour of your dashboard.</p>
            <button onClick={startTour} className="mt-3 flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-xs font-semibold shadow-sm">
              <Compass className="h-3.5 w-3.5 text-price" /> Start tour
            </button>
          </div>
          <Link href="/" className="flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted">
            <Store className="h-4 w-4" /> Back to shopping
          </Link>
        </div>
      </aside>

      {/* Top bar (64px: chat pages size themselves against it) */}
      <header className="sticky top-0 z-40 h-16 border-b border-border bg-card/90 backdrop-blur">
        <div className="flex h-full items-center justify-between gap-3 px-4 sm:px-6">
          <div className="lg:hidden">{brand}</div>
          <p className="hidden text-lg font-bold lg:block">{current}</p>
          <div className="flex items-center gap-1.5">
            <Link href="/creator/product/create" aria-label="New listing" className="flex items-center gap-1.5 rounded-full bg-price p-2 text-sm font-semibold text-white sm:px-4">
              <Plus className="h-4 w-4" /> <span className="hidden sm:inline">New listing</span>
            </Link>
            <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme" className="hidden rounded-full p-2 hover:bg-muted lg:block">
              {!mounted ? <div className="h-5 w-5" /> : theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      <MobileTabBar tabs={tabs} more={more} action={{ label: 'Take the tour', icon: Compass, onClick: startTour }} />

      <SellerTour autoStart={pathname === '/creator/dashboard'} />
    </>
  )
}
