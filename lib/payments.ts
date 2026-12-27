// lib/payments.ts — the only place a transaction is marked paid.
// The Paystack webhook, status check and receipt page all go through here.
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { adminDb } from './firebase-admin'
import { analyticsRefs } from './analytics'
import { verifyTransaction, type PaystackTransaction } from './paystack'
import { invalidate, NS } from './cache'

export type PaymentState = 'paid' | 'underpaid' | 'failed' | 'incomplete' | 'not_started'

/** Every checkout attempt gets its own Paystack reference: "<refId>.<timestamp>". */
export const newAttemptReference = (refId: string) => `${refId}.${Date.now()}`

/**
 * Ask Paystack about one attempt and settle the invoice only if it was really
 * paid in full. Callers (webhook, status check, receipt) are never trusted.
 */
export async function confirmAttempt(refId: string, reference: string, grandPrice: number): Promise<PaymentState> {
  if (!reference.startsWith(`${refId}.`)) return 'not_started'
  const txn = await verifyTransaction(reference)
  if (!txn) return 'not_started'
  if (txn.status === 'failed') return 'failed'
  if (txn.status !== 'success') return 'incomplete'
  // one naira of tolerance for rounding
  if (txn.currency !== 'NGN' || !(txn.amount >= Math.round(grandPrice * 100) - 100)) return 'underpaid'
  await settleReference(refId, txn)
  return 'paid'
}

/** Checks the invoice's recent attempts, newest first. */
export async function confirmPayment(refId: string, ref: { paystackRefs?: string[]; grandPrice?: number }): Promise<PaymentState> {
  let latest: PaymentState | null = null
  for (const reference of [...(ref.paystackRefs ?? [])].reverse().slice(0, 10)) {
    const state = await confirmAttempt(refId, reference, ref.grandPrice ?? 0)
    if (state === 'paid' || state === 'underpaid') return state
    latest ??= state
  }
  return latest ?? 'not_started'
}

/** Idempotent: safe when the webhook and a manual check race each other. */
async function settleReference(refId: string, txn: PaystackTransaction): Promise<'settled' | 'already' | 'missing'> {
  const refDoc = adminDb.collection('references').doc(refId)
  let sellerId = ''

  const outcome = await adminDb.runTransaction(async (tx) => {
    const ref = (await tx.get(refDoc)).data()
    if (!ref) return 'missing' as const
    if (ref.status !== 'pending' && ref.status !== 'failed') {
      if (ref.paymentRef && ref.paymentRef !== txn.reference) {
        // Paid twice from two open checkouts: record it so it can be refunded
        console.error(`[payments] duplicate payment on ${refId}: ${txn.reference}`)
        tx.update(refDoc, { duplicatePayments: FieldValue.arrayUnion(txn.reference) })
      }
      return 'already' as const
    }

    sellerId = ref.sellerId
    const grandPrice: number = ref.grandPrice ?? 0
    const itemsTotal: number = ref.itemsTotal ?? 0
    const sellerPayout: number = ref.sellerPayout ?? grandPrice
    const platformFee: number = ref.platformFee ?? 0
    const now = Timestamp.now()

    tx.update(refDoc, {
      status: 'paid',
      paidVia: 'paystack',
      paymentRef: txn.reference,
      paystackId: txn.id,
      channel: txn.channel ?? null,
      cardType: txn.authorization?.card_type ?? null,
      paidAt: txn.paid_at ?? now.toDate().toISOString(),
      updatedAt: now,
    })
    tx.set(
      adminDb.collection('users').doc(sellerId),
      {
        totalEscrowPaid: FieldValue.increment(sellerPayout),
        totalEscrowPaidCount: FieldValue.increment(1),
        // `pending` was increased by sellerPayout when the invoice was created
        pending: FieldValue.increment(-sellerPayout),
        pendingPayments: FieldValue.increment(-1),
      },
      { merge: true },
    )
    tx.set(adminDb.collection('admin').doc('escrow').collection('transactions').doc(refId), {
      refId,
      sellerId,
      buyerId: ref.buyerId,
      itemAmount: itemsTotal,
      platformFee,
      grandPrice,
      sellerPayout,
      paidAt: now,
      paidVia: 'paystack',
    })
    tx.set(
      adminDb.collection('admin').doc('global'),
      {
        totalEscrow: FieldValue.increment(grandPrice),
        totalPlatformFee: FieldValue.increment(platformFee),
        totalTransactions: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    )
    const bucket = {
      totalPaid: FieldValue.increment(grandPrice),
      totalPlatformFee: FieldValue.increment(platformFee),
      totalPaidCount: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    }
    for (const r of analyticsRefs()) tx.set(r, bucket, { merge: true })
    return 'settled' as const
  })

  if (outcome === 'settled') await invalidate(NS.dashboard(sellerId))
  return outcome
}
