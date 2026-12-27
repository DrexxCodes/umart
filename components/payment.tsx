'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { auth } from '@/lib/firebase'

export interface PaymentButtonProps {
  refId: string
  disabled?: boolean
  className?: string
  label?: string
  onSuccess?: () => void
  onClose?: () => void
  onMounting?: () => void
}

type LoadingState = 'idle' | 'starting' | 'open'

export function PaymentButton({
  refId,
  disabled = false,
  className,
  label = 'Pay Now',
  onSuccess,
  onClose,
  onMounting,
}: PaymentButtonProps) {
  const router = useRouter()
  const [loadingState, setLoadingState] = useState<LoadingState>('idle')

  const isLoading = loadingState !== 'idle'
  const loadingLabel =
    loadingState === 'starting' ? 'Starting Transaction...' : 'Opening payment...'

  const showReceipt = () => {
    onSuccess?.()
    router.push(`/receipt?refId=${encodeURIComponent(refId)}`)
  }

  const handlePay = async () => {
    setLoadingState('starting')
    try {
      const user = auth.currentUser
      if (!user) throw new Error('You must be signed in to pay.')

      const res = await fetch('/api/payment/initialize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${await user.getIdToken()}`,
        },
        body: JSON.stringify({ refId }),
      })
      const result = await res.json()
      if (!result.success) throw new Error(result.error || 'Could not start payment.')

      if (result.alreadyPaid) {
        setLoadingState('idle')
        toast.success('This invoice is already paid.')
        showReceipt()
        return
      }

      // Loaded on demand: the library touches `window` as soon as it is imported
      const { default: PaystackPop } = await import('@paystack/inline-js')

      onMounting?.()
      setLoadingState('open')
      new PaystackPop().resumeTransaction(result.accessCode, {
        onSuccess: () => {
          setLoadingState('idle')
          toast.success('Payment successful!')
          showReceipt()
        },
        onCancel: () => {
          setLoadingState('idle')
          onClose?.()
        },
        onError: () => {
          setLoadingState('idle')
          toast.error('Failed to load payment provider. Please try again.')
          onClose?.()
        },
      })
    } catch (err) {
      setLoadingState('idle')
      toast.error(err instanceof Error ? err.message : 'Could not start payment.')
    }
  }

  return (
    <Button
      onClick={handlePay}
      disabled={disabled || isLoading}
      className={className}
      size="lg"
    >
      {isLoading ? (
        <>
          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
          {loadingLabel}
        </>
      ) : (
        label
      )}
    </Button>
  )
}

// ── AlreadyPaid button ────────────────────────────────────────────────────────
// Drop this next to any Pay Now button. It checks Paystack for the real status
// and updates Firestore via /api/payment/status if the payment went through.

export interface AlreadyPaidProps {
  refId: string
  onConfirmed?: () => void   // called when Paystack confirms the payment as paid
  onFailed?: () => void      // called when Paystack reports the payment as failed
}

type CheckState = 'idle' | 'checking' | 'done'

export function AlreadyPaid({ refId, onConfirmed, onFailed }: AlreadyPaidProps) {
  const [state, setState] = useState<CheckState>('idle')
  const [message, setMessage] = useState('')

  const handleCheck = async () => {
    try {
      setState('checking')
      setMessage('')

      const user = auth.currentUser
      if (!user) {
        setMessage('You must be signed in.')
        setState('idle')
        return
      }

      const token = await user.getIdToken()
      const res = await fetch(`/api/payment/status?refId=${encodeURIComponent(refId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const result = await res.json()

      if (!result.success) {
        setMessage(result.error || 'Could not check payment status.')
        setState('done')
        return
      }

      // API returns `status` and `userMessage` directly on the result object
      const status      = result.status      as string
      const userMessage = result.userMessage as string | undefined

      if (status === 'paid') {
        setMessage(userMessage ?? 'Transaction completed. Refresh page.')
        onConfirmed?.()
      } else if (status === 'failed') {
        setMessage(userMessage ?? 'Payment declined or failed. Please try again.')
        onFailed?.()
      } else if (status === 'cancelled') {
        setMessage(userMessage ?? 'The transaction was not completed. Try paying again.')
      } else {
        // not_started or unknown
        setMessage(userMessage ?? 'Transaction not created. Use Pay Now to begin your payment.')
      }

      setState('done')
    } catch (err: any) {
      setMessage(err.message || 'Something went wrong.')
      setState('done')
    }
  }

  if (state === 'checking') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        Checking…
      </span>
    )
  }

  if (state === 'done' && message) {
    const isSuccess  = message.startsWith('Transaction completed')
    const isFailed   = message.includes('declined') || message.includes('failed')
    return (
      <span
        className={`block text-xs leading-snug break-words max-w-[200px] sm:max-w-xs ${
          isSuccess ? 'text-emerald-600 dark:text-emerald-400 font-medium'
          : isFailed ? 'text-destructive'
          : 'text-muted-foreground'
        }`}
      >
        {message}
      </span>
    )
  }

  return (
    <button
      onClick={handleCheck}
      className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground transition-colors"
    >
      Already paid?
    </button>
  )
}
