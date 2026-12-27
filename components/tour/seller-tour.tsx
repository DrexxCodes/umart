'use client'
// components/tour/seller-tour.tsx — spotlight walkthrough of the seller area.
// Targets elements by data-tour="…"; if a target is hidden (e.g. sidebar on a
// phone) the step is shown as a centred card instead.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'

const SEEN_KEY = 'umart_seller_tour_v1'
export const START_TOUR_EVENT = 'umart:start-seller-tour'

const STEPS: { target?: string; title: string; body: string }[] = [
  { title: 'Welcome to your seller space', body: 'A one-minute walk through where everything lives. You can leave at any time.' },
  { target: 'stats', title: 'Your numbers', body: 'Listings, money waiting on unpaid invoices, what you have earned and how many sales are complete.' },
  { target: 'sales-chart', title: 'Sales over time', body: 'Your payouts from paid sales over the last 14 days.' },
  { target: 'create', title: 'List a product', body: 'Add photos, price and details here. You can switch on the AI negotiator and set the lowest price it may accept — buyers never see it.' },
  { target: 'products', title: 'Manage listings', body: 'Edit prices, update details or take a listing offline.' },
  { target: 'chats', title: 'Talk to buyers', body: 'Messages land here. Press "take over" in any chat to reply yourself instead of the AI.' },
  { target: 'invoice', title: 'Send an invoice', body: 'Bill a buyer directly. Their payment is held in escrow.' },
  { target: 'transactions', title: 'Get paid', body: 'Track payments and request a withdrawal once the buyer confirms delivery.' },
  { target: 'disputes', title: 'Disputes', body: 'If a buyer raises a problem with an order, respond here.' },
]

type Box = { top: number; left: number; width: number; height: number }

function findTarget(name?: string): HTMLElement | null {
  if (!name) return null
  return (
    [...document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)].find((el) => el.offsetParent !== null && el.getBoundingClientRect().width > 0) ??
    null
  )
}

export function SellerTour({ autoStart }: { autoStart: boolean }) {
  const [step, setStep] = useState<number | null>(null)
  const [box, setBox] = useState<Box | null>(null)
  const cardRef = useRef<HTMLDivElement>(null)

  const close = useCallback(() => {
    setStep(null)
    try { localStorage.setItem(SEEN_KEY, '1') } catch {}
  }, [])

  useEffect(() => {
    const start = () => setStep(0)
    window.addEventListener(START_TOUR_EVENT, start)
    return () => window.removeEventListener(START_TOUR_EVENT, start)
  }, [])

  useEffect(() => {
    if (!autoStart) return
    try { if (localStorage.getItem(SEEN_KEY)) return } catch { return }
    // wait until the dashboard data has rendered
    const timer = setInterval(() => {
      if (findTarget('stats')) {
        clearInterval(timer)
        setStep(0)
      }
    }, 500)
    return () => clearInterval(timer)
  }, [autoStart])

  useLayoutEffect(() => {
    if (step === null) return
    const measure = () => {
      const el = findTarget(STEPS[step].target)
      if (!el) return setBox(null)
      const r = el.getBoundingClientRect()
      setBox({ top: r.top - 6, left: r.left - 6, width: r.width + 12, height: r.height + 12 })
    }
    findTarget(STEPS[step].target)?.scrollIntoView({ block: 'center' })
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    cardRef.current?.focus()
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [step])

  useEffect(() => {
    if (step === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      if (e.key === 'ArrowRight') setStep((s) => (s !== null && s < STEPS.length - 1 ? s + 1 : s))
      if (e.key === 'ArrowLeft') setStep((s) => (s ? s - 1 : s))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, close])

  if (step === null) return null
  const current = STEPS[step]
  const last = step === STEPS.length - 1

  // Place the card beside, below or above the highlighted element
  let position: React.CSSProperties = { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }
  if (box) {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const width = Math.min(340, vw - 24)
    const clampX = (x: number) => Math.max(12, Math.min(x, vw - width - 12))
    if (box.left + box.width + width + 24 < vw && box.width < 320) {
      position = { top: Math.max(12, Math.min(box.top, vh - 230)), left: box.left + box.width + 12 }
    } else if (box.top + box.height + 230 < vh) {
      position = { top: box.top + box.height + 12, left: clampX(box.left) }
    } else if (box.top > 230) {
      position = { bottom: vh - box.top + 12, left: clampX(box.left) }
    } else {
      position = { bottom: 16, left: clampX((vw - width) / 2) }
    }
  }

  return (
    <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-label="Seller dashboard tour">
      {box ? (
        <div
          className="pointer-events-none fixed rounded-2xl ring-2 ring-price transition-all duration-300"
          style={{ ...box, boxShadow: '0 0 0 9999px rgb(10 12 16 / 0.62)' }}
        />
      ) : (
        <div className="fixed inset-0 bg-black/60" />
      )}
      <div ref={cardRef} tabIndex={-1} className="fixed w-[min(340px,calc(100vw-24px))] rounded-2xl bg-card p-5 text-card-foreground shadow-2xl outline-none" style={position}>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-base font-bold">{current.title}</h2>
          <button onClick={close} aria-label="Close tour" className="rounded-full p-1 hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1.5 text-sm text-muted-foreground">{current.body}</p>
        <div className="mt-4 flex items-center justify-between">
          <span className="text-xs tabular-nums text-muted-foreground">{step + 1} of {STEPS.length}</span>
          <div className="flex gap-2">
            {step > 0 && (
              <button onClick={() => setStep(step - 1)} className="rounded-full border border-border px-3.5 py-1.5 text-sm font-medium">
                Back
              </button>
            )}
            <button onClick={() => (last ? close() : setStep(step + 1))} className="rounded-full bg-ink px-4 py-1.5 text-sm font-semibold text-ink-foreground">
              {last ? 'Finish' : step === 0 ? 'Show me' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
