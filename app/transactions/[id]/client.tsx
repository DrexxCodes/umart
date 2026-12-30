'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/lib/firebase'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Loader2, ChevronLeft, CheckCircle, Clock, XCircle, ShieldAlert, Star, RotateCcw, Check } from 'lucide-react'
import { BuyerNav } from '@/components/nav/buyer-nav'
import { ReviewDialog } from '@/components/review-dialog'
import { AlreadyPaid, PaymentButton } from '@/components/payment'

interface TransactionDetail {
  refId: string
  type: string
  sellerId: string
  buyerId: string
  buyerName: string | null
  buyerEmail: string | null
  buyerPhone: string | null
  items: Array<{ productName: string; quantity: number; price: number }>
  itemsTotal: number
  shippingFee: number
  platformFee: number
  grandPrice: number
  status: 'pending' | 'paid' | 'failed' | 'disputing' | string
  valueReceived: boolean
  confirmedValue: boolean
  withdrawn?: boolean
  paidAt?: string | null
  createdAt: any
  updatedAt: any
}

type OrderState = 'awaiting_payment' | 'failed' | 'paid' | 'completed' | 'disputing' | 'refunded' | 'unknown'

/** What is really happening with the order: the stored status plus the buyer's confirmation. */
function orderState(t: TransactionDetail): OrderState {
  if (t.status === 'refunded') return 'refunded'
  if (t.status === 'disputing') return 'disputing'
  if (t.status === 'paid') return t.valueReceived || t.confirmedValue ? 'completed' : 'paid'
  if (t.status === 'pending') return 'awaiting_payment'
  if (t.status === 'failed') return 'failed'
  return 'unknown'
}

const STATES: Record<OrderState, { label: string; hint: string; icon: typeof Clock; classes: string }> = {
  awaiting_payment: { label: 'Awaiting payment', hint: 'Pay to secure this order. Umart holds the money until you confirm you have your item.', icon: Clock, classes: 'bg-yellow-100 text-yellow-800 border-yellow-200' },
  failed:    { label: 'Payment failed', hint: 'The last payment did not go through. You can try again.', icon: XCircle, classes: 'bg-red-100 text-red-700 border-red-200' },
  paid:      { label: 'Paid, in escrow', hint: 'Umart is holding your money until you confirm you have your item.', icon: CheckCircle, classes: 'bg-blue-100 text-blue-700 border-blue-200' },
  completed: { label: 'Completed', hint: 'You confirmed this order.', icon: CheckCircle, classes: 'bg-green-100 text-green-700 border-green-200' },
  disputing: { label: 'In dispute', hint: 'This order is under review. Confirmation is disabled until it is resolved.', icon: ShieldAlert, classes: 'bg-amber-100 text-amber-800 border-amber-200' },
  refunded:  { label: 'Refunded', hint: 'This order was refunded to you.', icon: RotateCcw, classes: 'bg-slate-100 text-slate-700 border-slate-200' },
  unknown:   { label: 'Status unavailable', hint: 'Please contact support about this order.', icon: ShieldAlert, classes: 'bg-slate-100 text-slate-700 border-slate-200' },
}

// ── Main page ─────────────────────────────────────────────────────────────────
export function TransactionDetailClient() {
  const params = useParams()
  const router = useRouter()
  const id = params.id as string

  const [transaction, setTransaction] = useState<TransactionDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [confirmingValue, setConfirmingValue] = useState(false)
  const [confirmError, setConfirmError] = useState('')
  const [showReview, setShowReview] = useState(false)
  const [reviewed, setReviewed] = useState(false)
  const [checking, setChecking] = useState(false)
  const [paymentNote, setPaymentNote] = useState('')

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (user) setIsAuthenticated(true)
      else router.push('/auth/login')
    })
    return () => unsub()
  }, [router])

  const fetchTransaction = useCallback(async (): Promise<TransactionDetail> => {
    const token = await auth.currentUser!.getIdToken()
    const res = await fetch(`/api/transactions?type=purchase&refId=${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    const result = await res.json()
    if (!result.success) throw new Error(result.error || 'Failed to load transaction')
    return result.data
  }, [id])

  // Ask Paystack about an unpaid order: it may have been paid without us hearing
  const syncPayment = useCallback(async () => {
    setChecking(true)
    setPaymentNote('')
    try {
      const token = await auth.currentUser!.getIdToken()
      const res = await fetch(`/api/payment/status?refId=${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const result = await res.json()
      if (!result.success) throw new Error(result.error)
      if (result.status === 'paid') setTransaction(await fetchTransaction())
      else if (result.status === 'cancelled') setPaymentNote(result.userMessage)
    } catch {
      setPaymentNote("We couldn't check with Paystack just now. If you've already paid, don't pay again; refresh in a moment.")
    } finally {
      setChecking(false)
    }
  }, [id, fetchTransaction])

  useEffect(() => {
    if (!isAuthenticated) return
    ;(async () => {
      try {
        setLoading(true)
        setError('')
        const data = await fetchTransaction()
        setTransaction(data)
        if (data.status === 'pending' || data.status === 'failed') void syncPayment()
      } catch (err: any) {
        setError(err.message || 'Failed to load transaction')
      } finally {
        setLoading(false)
      }
    })()
  }, [isAuthenticated, fetchTransaction, syncPayment])

  const handleConfirmValueReceived = async () => {
    if (!transaction) return
    try {
      setConfirmingValue(true)
      setConfirmError('')
      const user = auth.currentUser
      if (!user) return
      const token = await user.getIdToken()
      const res = await fetch('/api/transactions/value', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ refId: transaction.refId }),
      })
      const result = await res.json()
      if (result.success) {
        setTransaction((prev) => prev ? { ...prev, valueReceived: true, confirmedValue: true } : null)
      } else {
        setConfirmError(result.error || 'Failed to confirm value received')
      }
    } catch (err: any) {
      setConfirmError(err.message || 'Failed to confirm value received')
    } finally {
      setConfirmingValue(false)
    }
  }

  const formatDate = (timestamp: any) => {
    if (!timestamp) return '—'
    const seconds = timestamp._seconds ?? timestamp.seconds
    const date = seconds ? new Date(seconds * 1000) : new Date(timestamp)
    if (isNaN(date.getTime())) return '—'
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <BuyerNav />
        <div className="flex items-center justify-center min-h-[calc(100vh-60px)]">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <p className="text-muted-foreground text-sm">Loading transaction...</p>
          </div>
        </div>
      </div>
    )
  }

  if (!transaction) {
    return (
      <div className="min-h-screen bg-background">
        <BuyerNav />
        <div className="max-w-2xl mx-auto p-6">
          <Button variant="ghost" onClick={() => router.back()} className="mb-6 -ml-2">
            <ChevronLeft className="w-4 h-4 mr-1" />Back
          </Button>
          <Card className="p-8 text-center space-y-4">
            <XCircle className="w-10 h-10 text-destructive mx-auto" />
            <p className="text-destructive font-medium">{error || 'Transaction not found'}</p>
            <Button variant="outline" onClick={() => router.push('/transactions')}>View All Transactions</Button>
          </Card>
        </div>
      </div>
    )
  }

  const state = orderState(transaction)
  const { label, hint, icon: StateIcon, classes } = STATES[state]
  const payable = state === 'awaiting_payment' || state === 'failed'
  const isPaid = state === 'paid' || state === 'completed' || state === 'disputing'
  const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`

  const steps = [
    { label: 'Order created', done: true, detail: formatDate(transaction.createdAt) },
    { label: 'Payment received', done: isPaid || state === 'refunded', detail: transaction.paidAt ? formatDate(transaction.paidAt) : null },
    ...(state === 'refunded'
      ? [{ label: 'Refunded', done: true, detail: null }]
      : [
          { label: 'You confirm you got your item', done: state === 'completed', detail: null },
          { label: 'Seller paid out', done: !!transaction.withdrawn, detail: null },
        ]),
  ]

  return (
    <div className="min-h-screen bg-background">
      <BuyerNav />
      <div className="mx-auto max-w-2xl px-4 py-8 lg:max-w-6xl">

        {/* Back + Header */}
        <div className="mb-6">
          <Button variant="ghost" onClick={() => router.back()} className="-ml-2 mb-4">
            <ChevronLeft className="w-4 h-4 mr-1" />Back
          </Button>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold lg:text-3xl">Transaction Details</h1>
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${classes}`}>
              <StateIcon className="w-3.5 h-3.5" />{label}
            </span>
          </div>
          <p className="font-mono text-sm text-muted-foreground mt-1 break-all">{transaction.refId}</p>
        </div>

        {/* Phones: actions first. Large screens: details left, actions pinned right */}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">

          <aside className="space-y-6 lg:sticky lg:top-28 lg:col-start-2 lg:row-start-1">
            <Card className="p-6 space-y-4">
              <div>
                <p className="text-xs text-muted-foreground">{isPaid ? 'Amount paid' : 'Order total'}</p>
                <p className="text-3xl font-bold">{naira(transaction.grandPrice)}</p>
                <p className="mt-2 text-sm text-muted-foreground">{hint}</p>
              </div>

              {payable && (
                <div className="flex flex-col items-center gap-3">
                  {checking ? (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" />Checking payment status…
                    </p>
                  ) : (
                    paymentNote && <p className="text-center text-xs text-muted-foreground">{paymentNote}</p>
                  )}
                  <PaymentButton
                    refId={transaction.refId}
                    label={`Pay ${naira(transaction.grandPrice)} now`}
                    className="w-full"
                    disabled={checking}
                    onClose={syncPayment}
                  />
                  <AlreadyPaid refId={transaction.refId} onConfirmed={async () => setTransaction(await fetchTransaction())} />
                </div>
              )}

              {state === 'paid' && (
                <div>
                  {confirmError && (
                    <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3 mb-3">
                      <p className="text-destructive text-xs">{confirmError}</p>
                    </div>
                  )}
                  <Button onClick={handleConfirmValueReceived} disabled={confirmingValue} className="w-full" size="lg">
                    {confirmingValue ? (
                      <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Confirming...</>
                    ) : (
                      <><CheckCircle className="w-4 h-4 mr-2" />Confirm Value Received</>
                    )}
                  </Button>
                  <p className="text-xs text-muted-foreground mt-2 text-center">
                    Confirm only after you have your item and are satisfied. This releases payment to the seller.
                  </p>
                </div>
              )}

              {state === 'completed' && (!reviewed ? (
                <Button variant="outline" className="w-full gap-2" onClick={() => setShowReview(true)}>
                  <Star className="w-4 h-4" />Leave a Review
                </Button>
              ) : (
                <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground py-2">
                  <CheckCircle className="w-4 h-4 text-green-500" />Review submitted — thank you!
                </div>
              ))}

              {state === 'disputing' && (
                <Button variant="outline" className="w-full" onClick={() => router.push('/disputes')}>View disputes</Button>
              )}
            </Card>

            <Card className="p-6">
              <h2 className="text-base font-semibold mb-4">Order progress</h2>
              <ol className="space-y-4">
                {steps.map((step) => (
                  <li key={step.label} className="flex gap-3">
                    <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${step.done ? 'border-green-500 bg-green-500 text-white' : 'border-muted-foreground/40'}`}>
                      {step.done && <Check className="h-3 w-3" strokeWidth={3} />}
                    </span>
                    <div>
                      <p className={`text-sm ${step.done ? 'font-medium' : 'text-muted-foreground'}`}>{step.label}</p>
                      {step.detail && <p className="text-xs text-muted-foreground">{step.detail}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          </aside>

          <div className="space-y-6 lg:col-start-1 lg:row-start-1">
            {/* Items */}
            <Card className="p-6">
              <h2 className="text-base font-semibold mb-4">Items Ordered</h2>
              <div className="divide-y divide-border">
                {transaction.items.map((item, i) => (
                  <div key={i} className="flex justify-between items-start gap-4 py-3 text-sm first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="font-medium break-words">{item.productName}</p>
                      <p className="text-xs text-muted-foreground">Qty: {item.quantity}</p>
                    </div>
                    <p className="font-semibold">{naira(item.price * item.quantity)}</p>
                  </div>
                ))}
              </div>
            </Card>

            {/* Pricing */}
            <Card className="p-6">
              <h2 className="text-base font-semibold mb-4">Pricing Summary</h2>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-muted-foreground">
                  <span>Items Total</span><span>{naira(transaction.itemsTotal)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Shipping Fee</span><span>{naira(transaction.shippingFee)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Platform Fee (2.5% + ₦100)</span><span>{naira(transaction.platformFee)}</span>
                </div>
                <div className="flex justify-between font-bold text-base border-t border-border pt-3 mt-1">
                  <span>Grand Total</span>
                  <span className="text-primary">{naira(transaction.grandPrice)}</span>
                </div>
              </div>
            </Card>

            {/* Transaction Info */}
            <Card className="p-6">
              <h2 className="text-base font-semibold mb-4">Transaction Info</h2>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">Created</p>
                  <p className="font-medium">{formatDate(transaction.createdAt)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">Last Updated</p>
                  <p className="font-medium">{formatDate(transaction.updatedAt)}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-xs text-muted-foreground mb-0.5">Reference ID</p>
                  <p className="font-mono text-xs break-all">{transaction.refId}</p>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>

      {showReview && (
        <ReviewDialog
          transaction={transaction}
          onClose={() => setShowReview(false)}
          onSubmitted={() => { setShowReview(false); setReviewed(true) }}
        />
      )}
    </div>
  )
}
