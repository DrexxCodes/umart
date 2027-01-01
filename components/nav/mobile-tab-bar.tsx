'use client'

// Bottom menu for phones and tablets: the essentials as tabs, everything else in a "More" sheet.
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTheme } from 'next-themes'
import { useEffect, useState, type MouseEvent } from 'react'
import * as Sheet from '@radix-ui/react-dialog'
import { Ellipsis, Moon, Sun, X, type LucideIcon } from 'lucide-react'

export interface TabItem {
  label: string
  href: string
  icon: LucideIcon
  /** Target name for the seller tour */
  tour?: string
  /** Active only on this exact path, for section roots like /admin */
  exact?: boolean
}

interface MobileTabBarProps {
  tabs: TabItem[]
  more: TabItem[]
  onNavigate?: (e: MouseEvent<HTMLAnchorElement>, href: string) => void
  /** Extra button inside the sheet, e.g. the seller tour */
  action?: { label: string; icon: LucideIcon; onClick: () => void }
}

export function MobileTabBar({ tabs, more, onNavigate, action }: MobileTabBarProps) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const { resolvedTheme, setTheme } = useTheme()
  const dark = resolvedTheme === 'dark'

  useEffect(() => { setOpen(false) }, [pathname])

  const isActive = ({ href, exact }: TabItem) => (exact || href === '/' ? pathname === href : pathname.startsWith(href))
  const tabClass = (active: boolean) =>
    `flex h-16 min-w-0 flex-1 touch-manipulation flex-col items-center justify-center gap-1 text-[11px] font-medium ${
      active ? 'text-price' : 'text-muted-foreground'
    }`

  return (
    <nav
      data-tab-bar
      aria-label="Main menu"
      className="fixed inset-x-0 bottom-0 z-50 flex border-t border-border bg-card pb-[calc(0.5rem+env(safe-area-inset-bottom))] lg:hidden"
    >
      {tabs.map((item) => {
        const { label, href, icon: Icon, tour } = item
        return (
        <Link
          key={href}
          href={href}
          data-tour={tour}
          onClick={(e) => onNavigate?.(e, href)}
          aria-current={isActive(item) ? 'page' : undefined}
          className={tabClass(isActive(item))}
        >
          <Icon className="h-5 w-5" />
          <span className="max-w-full truncate">{label}</span>
        </Link>
        )
      })}

      <Sheet.Root open={open} onOpenChange={setOpen}>
        <Sheet.Trigger className={tabClass(open || more.some(isActive))}>
          <Ellipsis className="h-5 w-5" />
          <span>More</span>
        </Sheet.Trigger>
        <Sheet.Portal>
          <Sheet.Overlay className="fixed inset-0 z-[60] bg-black/60 lg:hidden" />
          <Sheet.Content
            aria-describedby={undefined}
            data-no-ptr
            className="fixed inset-x-0 bottom-0 z-[70] max-h-[80dvh] overflow-y-auto rounded-t-3xl border-t border-border bg-background p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom lg:hidden"
          >
            <div className="mb-3 flex items-center justify-between">
              <Sheet.Title className="font-bold">More</Sheet.Title>
              <Sheet.Close aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-muted">
                <X className="h-5 w-5" />
              </Sheet.Close>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {more.map((item) => {
                const { label, href, icon: Icon } = item
                return (
                <Link
                  key={href}
                  href={href}
                  onClick={(e) => { onNavigate?.(e, href); setOpen(false) }}
                  aria-current={isActive(item) ? 'page' : undefined}
                  className={`flex flex-col items-center gap-2 rounded-2xl px-2 py-4 text-center text-xs font-medium ${
                    isActive(item) ? 'bg-ink text-ink-foreground' : 'bg-muted/60'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  {label}
                </Link>
                )
              })}
              <button
                type="button"
                onClick={() => setTheme(dark ? 'light' : 'dark')}
                className="flex flex-col items-center gap-2 rounded-2xl bg-muted/60 px-2 py-4 text-center text-xs font-medium"
              >
                {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
                {dark ? 'Light mode' : 'Dark mode'}
              </button>
              {action && (
                <button
                  type="button"
                  onClick={() => { setOpen(false); action.onClick() }}
                  className="flex flex-col items-center gap-2 rounded-2xl bg-muted/60 px-2 py-4 text-center text-xs font-medium"
                >
                  <action.icon className="h-5 w-5" />
                  {action.label}
                </button>
              )}
            </div>
          </Sheet.Content>
        </Sheet.Portal>
      </Sheet.Root>
    </nav>
  )
}
