'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/lib/firebase'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Loader2, ArrowRight, CheckCircle, ShieldCheck, XCircle, ShieldAlert, Star } from 'lucide-react'
import { BuyerNav } from '@/components/nav/buyer-nav'
import { PaymentButton, AlreadyPaid } from '@/components/payment'
import { ReviewDialog } from '@/components/review-dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/dialog'

interface Transaction {
  id: string
  refId: string
  sellerId: string
  buyerName: string
  buyerEmail: string
  buyerPhone: string
  items: Array<{ productName: string; quantity: number; price: number }>
  itemsTotal: number
  shippingFee: number
  platformFee: number
  grandPrice: number
  buyerBearsBurden: boolean
  status: 'pending' | 'paid' | 'failed' | 'disputing' | string
  valueReceived: boolean
  confirmedValue: boolean
  createdAt: any
}

type PayDialogScreen = 'confirm' | 'loading' | 'closed'

export function TransactionsClient() {
  const router = useRouter()
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false)
  const [payDialogOpen, setPayDialogOpen] = useState(false)
  const [payScreen, setPayScreen] = useState<PayDialogScreen>('confirm')
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null)
  const [confirmingValue, setConfirmingValue] = useState(false)
  const [reviewTransaction, setReviewTransaction] = useState<Transaction | null>(null)
  const [reviewedRefs, setReviewedRefs] = useState<Set<string>>(new Set())
  // UX: track which transaction the user clicked so we can show a row-level spinner
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null)

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) setIsAuthenticated(true)
      else router.push('/auth/login')
    })
    return () => unsubscribe()
  }, [router])

  useEffect(() => {
    if (!isAuthenticated) return
    const fetchTransactions = async () => {
      try {
        setLoading(true)
        const user = auth.currentUser
        if (!user) return
        const token = await user.getIdToken()
        const response = await fetch('/api/transactions?type=purchase', {
          headers: { Authorization: `Bearer ${token}` },
        })
        const result = await response.json()
        if (result.success) setTransactions(result.data)
        else setError(result.error || 'Failed to load transactions')
      } catch (err: any) {
        setError(err.message || 'Failed to load transactions')
      } finally {
        setLoading(false)
      }
    }
    fetchTransactions()
  }, [isAuthenticated])

  // Updates a single transaction's status in state — used by AlreadyPaid
  const syncTransactionStatus = (refId: string, status: string) => {
    setTransactions((prev) =>
      prev.map((t) => t.refId === refId ? { ...t, status } : t)
    )
  }

  const handleConfirmValue = async () => {
    if (!selectedTransaction) return
    try {
      setConfirmingValue(true)
      const user = auth.currentUser
      if (!user) return
      const token = await user.getIdToken()
      const response = await fetch('/api/payment/value', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ refId: selectedTransaction.refId }),
      })
      const result = await response.json()
      if (result.success) {
        setTransactions((prev) =>
          prev.map((t) =>
            t.refId === selectedTransaction.refId ? { ...t, valueReceived: true, confirmedValue: true } : t
          )
        )
        setConfirmDialogOpen(false)
        setSelectedTransaction(null)
      } else {
        setError(result.error || 'Failed to confirm value received')
      }
    } catch (err: any) {
      setError(err.message || 'Failed to confirm value received')
    } finally {
      setConfirmingValue(false)
    }
  }

  const openConfirmDialog = (transaction: Transaction, e: React.MouseEvent) => {
    e.stopPropagation()
    setSelectedTransaction(transaction)
    setConfirmDialogOpen(true)
  }

  const openPayDialog = (transaction: Transaction, e: React.MouseEvent) => {
    e.stopPropagation()
    setSelectedTransaction(transaction)
    setPayScreen('confirm')
    setPayDialogOpen(true)
  }

  const handleRowClick = (refId: string) => {
    setNavigatingTo(refId)
    router.push(`/transactions/${refId}`)
  }

  const formatDate = (timestamp: any) => {
    if (!timestamp) return ''
    const seconds = timestamp._seconds ?? timestamp.seconds
    const date = seconds ? new Date(seconds * 1000) : new Date(timestamp)
    if (isNaN(date.getTime())) return ''
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
  }

  const getStatusBadge = (status: string) => {
    const styles: Record<string, string> = {
      paid:      'bg-green-100 text-green-800 border-green-200',
      pending:   'bg-yellow-100 text-yellow-800 border-yellow-200',
      failed:    'bg-red-100 text-red-800 border-red-200',
      disputing: 'bg-amber-100 text-amber-800 border-amber-200',
    }
    const icons: Record<string, React.ReactNode> = {
      disputing: <ShieldAlert className="w-3 h-3 inline mr-0.5" />,
    }
    return (
      <span className={`text-xs px-2 py-1 rounded border inline-flex items-center gap-1 ${styles[status] || styles.pending}`}>
        {icons[status]}
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    )
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <BuyerNav />
        <div className="flex items-center justify-center min-h-[calc(100vh-60px)]">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <p className="text-muted-foreground">Loading transactions...</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <BuyerNav />
      <div className="mx-auto w-full max-w-4xl px-4 py-5 sm:p-6">
        <div className="mb-5 sm:mb-8">
          <h1 className="mb-1 text-2xl font-bold sm:text-4xl">My Transactions</h1>
          <p className="text-sm text-muted-foreground sm:text-base">
            Tap a transaction to view details or confirm value received
          </p>
        </div>

        {error && (
          <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-4 mb-6">
            <p className="text-destructive text-sm">{error}</p>
          </div>
        )}

        {transactions.length === 0 ? (
          <Card className="p-8 text-center">
            <p className="text-muted-foreground mb-4">No transactions yet</p>
            <Button onClick={() => router.push('/')}>Browse Products</Button>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:gap-4">
            {transactions.map((transaction) => {
              const isDisputing = transaction.status === 'disputing'
              const hasConfirmedValue = transaction.valueReceived || transaction.confirmedValue
              const isNavigating = navigatingTo === transaction.refId
              const reviewed = reviewedRefs.has(transaction.refId)
              const [first, ...rest] = transaction.items
              return (
                <Card
                  key={transaction.refId}
                  className="min-w-0 overflow-hidden rounded-2xl transition-shadow hover:shadow-lg"
                >
                  {/* Tap anywhere here for details */}
                  <button
                    type="button"
                    className="relative block w-full p-4 text-left sm:p-6"
                    onClick={() => handleRowClick(transaction.refId)}
                  >
                    {isNavigating && (
                      <span className="absolute inset-0 z-10 flex items-center justify-center bg-background/60">
                        <Loader2 className="w-5 h-5 animate-spin text-primary" />
                      </span>
                    )}

                    <span className="flex flex-wrap items-center gap-2">
                      {getStatusBadge(transaction.status)}
                      {hasConfirmedValue && (
                        <span className="inline-flex items-center gap-1 rounded bg-green-100 px-2 py-1 text-xs text-green-800">
                          <CheckCircle className="w-3 h-3" />
                          Value Confirmed
                        </span>
                      )}
                      <span className="ml-auto text-xs text-muted-foreground">{formatDate(transaction.createdAt)}</span>
                    </span>

                    <span className="mt-3 flex items-end justify-between gap-3">
                      <span className="min-w-0">
                        <span className="line-clamp-2 break-words font-semibold">
                          {first ? `${first.productName} × ${first.quantity}` : 'Order'}
                        </span>
                        {rest.length > 0 && (
                          <span className="block text-xs text-muted-foreground">
                            and {rest.length} more item{rest.length > 1 ? 's' : ''}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-lg font-bold text-primary">
                        ₦{transaction.grandPrice.toLocaleString()}
                      </span>
                    </span>

                    <span className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="min-w-0 truncate font-mono">{transaction.refId}</span>
                      <ArrowRight className="ml-auto h-4 w-4 shrink-0" />
                    </span>
                  </button>

                  {/* Actions: full width on phones */}
                  {(transaction.status === 'pending' || transaction.status === 'paid' || hasConfirmedValue) && (
                    <div className="flex flex-col items-stretch gap-2 border-t border-border p-3 sm:flex-row sm:items-center sm:justify-end sm:px-6">
                      {transaction.status === 'pending' && (
                        <>
                          <div className="order-2 text-center sm:order-1 sm:mr-auto [&>span]:mx-auto">
                            <AlreadyPaid
                              refId={transaction.refId}
                              onConfirmed={() => syncTransactionStatus(transaction.refId, 'paid')}
                              onFailed={() => syncTransactionStatus(transaction.refId, 'failed')}
                            />
                          </div>
                          <Button className="order-1 sm:order-2" onClick={(e) => openPayDialog(transaction, e)}>
                            Pay Now
                          </Button>
                        </>
                      )}

                      {transaction.status === 'paid' && !hasConfirmedValue && (
                        <Button onClick={(e) => openConfirmDialog(transaction, e)}>Confirm Value Received</Button>
                      )}

                      {hasConfirmedValue && !reviewed && (
                        <Button variant="outline" className="gap-1.5" onClick={() => setReviewTransaction(transaction)}>
                          <Star className="w-3 h-3" />
                          Review
                        </Button>
                      )}
                      {reviewed && (
                        <span className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
                          <CheckCircle className="w-3 h-3 text-green-500" />
                          Reviewed
                        </span>
                      )}
                    </div>
                  )}
                  {isDisputing && (
                    <p className="flex items-center gap-1.5 border-t border-border bg-amber-500/10 px-4 py-2 text-xs text-amber-700 dark:text-amber-300 sm:px-6">
                      <ShieldAlert className="w-3 h-3" />
                      This order is in dispute
                    </p>
                  )}
                </Card>
              )
            })}
          </div>
        )}
      </div>

      {/* Review dialog */}
      {reviewTransaction && (
        <ReviewDialog
          transaction={reviewTransaction}
          onClose={() => setReviewTransaction(null)}
          onSubmitted={() => {
            setReviewedRefs((prev) => new Set([...prev, reviewTransaction.refId]))
            setReviewTransaction(null)
          }}
        />
      )}

      {/* ── Pay Dialog ─────────────────────────────────────────────────────── */}
      <AlertDialog
        open={payDialogOpen}
        onOpenChange={(open) => {
          if (!open && payScreen === 'confirm') setPayDialogOpen(false)
        }}
      >
        <AlertDialogContent>
          {payScreen === 'confirm' && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Complete Your Payment</AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-3">
                    <div className="flex items-start gap-2 bg-primary/5 border border-primary/20 rounded-lg p-3">
                      <ShieldCheck className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                      <p className="text-sm text-foreground font-medium">
                        We only pay the seller when you get your items.
                      </p>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      You will be charged{' '}
                      <strong className="text-foreground text-base">
                        ₦{selectedTransaction?.grandPrice.toLocaleString()}
                      </strong>
                      . This amount is held securely in escrow until you confirm delivery.
                    </p>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="flex-col sm:flex-row gap-2">
                <AlertDialogCancel onClick={() => setPayDialogOpen(false)}>
                  Cancel
                </AlertDialogCancel>
                {selectedTransaction && (
                  <PaymentButton
                    refId={selectedTransaction.refId}
                    label={`Pay ₦${selectedTransaction.grandPrice.toLocaleString()}`}
                    onMounting={() => { setPayScreen('loading'); setPayDialogOpen(false) }}
                    onClose={() => { setPayScreen('closed'); setPayDialogOpen(true) }}
                  />
                )}
              </AlertDialogFooter>
            </>
          )}

          {payScreen === 'loading' && (
            <div className="flex flex-col items-center gap-4 py-6 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <div>
                <p className="font-semibold text-base">Please hold…</p>
                <p className="text-sm text-muted-foreground mt-1">
                  We're opening the secure payment window for you.
                </p>
              </div>
            </div>
          )}

          {payScreen === 'closed' && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2">
                  <XCircle className="w-5 h-5 text-muted-foreground" />
                  Payment Window Closed
                </AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">
                      Looks like you closed the payment popup without completing payment.
                      Your order is still saved, you can pay anytime from your transactions.
                    </p>
                    {selectedTransaction && (
                      <div className="flex justify-center pt-1">
                        <AlreadyPaid
                          refId={selectedTransaction.refId}
                          onConfirmed={() => {
                            syncTransactionStatus(selectedTransaction.refId, 'paid')
                            setPayDialogOpen(false)
                          }}
                          onFailed={() => {
                            syncTransactionStatus(selectedTransaction.refId, 'failed')
                            setPayDialogOpen(false)
                          }}
                        />
                      </div>
                    )}
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="flex-col sm:flex-row gap-2">
                <AlertDialogCancel onClick={() => setPayDialogOpen(false)}>Dismiss</AlertDialogCancel>
                {selectedTransaction && (
                  <PaymentButton
                    refId={selectedTransaction.refId}
                    label="Try Again"
                    onMounting={() => { setPayScreen('loading'); setPayDialogOpen(false) }}
                    onClose={() => { setPayScreen('closed'); setPayDialogOpen(true) }}
                  />
                )}
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Confirm Value Dialog ───────────────────────────────────────────── */}
      <AlertDialog open={confirmDialogOpen} onOpenChange={setConfirmDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-primary" />
              Confirm Value Received
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  We will pay out the seller{' '}
                  <strong className="text-foreground">
                    ₦{selectedTransaction?.grandPrice.toLocaleString()}
                  </strong>{' '}
                  immediately once you confirm.
                </p>
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/8 px-3 py-2.5">
                  <p className="text-amber-700 dark:text-amber-300 font-medium text-xs">
                    ⚠️ Only confirm if you have received what you ordered. If you have not yet
                    received your item or there is a problem, create a dispute instead.
                  </p>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col sm:flex-row gap-2">
            <AlertDialogCancel disabled={confirmingValue}>Cancel</AlertDialogCancel>
            <button
              onClick={() => {
                setConfirmDialogOpen(false)
                if (selectedTransaction) router.push('/disputes')
              }}
              disabled={confirmingValue}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm font-medium text-destructive hover:bg-destructive/20 transition-colors disabled:opacity-50"
            >
              Create Dispute Instead
            </button>
            <AlertDialogAction onClick={handleConfirmValue} disabled={confirmingValue}>
              {confirmingValue ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Confirming...</>
              ) : (
                'Yes, I Got It — Confirm'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
