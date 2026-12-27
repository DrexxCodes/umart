'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTheme } from 'next-themes'
import {
  Moon, Sun, LayoutDashboard, Plus, Package, MessageCircle,
  DollarSign, BadgeDollarSign, Menu, X, ShieldAlert, BookOpen, Compass, Store,
} from 'lucide-react'
import { useState, useEffect } from 'react'
import { SellerTour, START_TOUR_EVENT } from '@/components/tour/seller-tour'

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

export function CreatorNav() {
  const { theme, setTheme } = useTheme()
  const pathname = usePathname()
  const [isOpen, setIsOpen] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => { setMounted(true) }, [])
  useEffect(() => { setIsOpen(false) }, [pathname])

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
    setIsOpen(false)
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
            <Link href="/creator/product/create" className="hidden items-center gap-1.5 rounded-full bg-price px-4 py-2 text-sm font-semibold text-white sm:flex">
              <Plus className="h-4 w-4" /> New listing
            </Link>
            <button onClick={startTour} aria-label="Take the tour" className="rounded-full p-2 hover:bg-muted lg:hidden">
              <Compass className="h-5 w-5" />
            </button>
            <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme" className="rounded-full p-2 hover:bg-muted">
              {!mounted ? <div className="h-5 w-5" /> : theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            <button onClick={() => setIsOpen(!isOpen)} aria-label="Toggle menu" aria-expanded={isOpen} className="rounded-full p-2 hover:bg-muted lg:hidden">
              {isOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {isOpen && (
          <nav className="absolute inset-x-0 top-16 flex flex-col gap-1 border-b border-border bg-card p-3 shadow-lg lg:hidden">
            {links}
          </nav>
        )}
      </header>

      <SellerTour autoStart={pathname === '/creator/dashboard'} />
    </>
  )
}
