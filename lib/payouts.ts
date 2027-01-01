// lib/payouts.ts — the rules for seller withdrawals, used by every route that moves a payout.
import { adminDb } from './firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import { isConfirmed } from './confirmation'

export interface PayoutSettings {
  enabled: boolean
  /** Days that must pass after the buyer pays */
  holdDays: number
  /** Send through Paystack Transfers; otherwise requests wait in the pay queue */
  automatic: boolean
}

export const settingsRef = () => adminDb.collection('settings').doc('payouts')
export const readSettings = (data?: Record<string, any>): PayoutSettings => ({
  enabled: data?.enabled !== false,
  holdDays: Number(data?.holdDays) || 0,
  automatic: data?.automatic === true,
})

/** Why this seller can't be paid at all, or null. */
export function sellerBlock(seller: Record<string, any> | undefined, settings: PayoutSettings): string | null {
  if (!settings.enabled) return 'Withdrawals are paused for now'
  const r = seller?.restrictions
  if (r?.isFlagged) return 'Your account is under review. Contact support'
  if (r?.isPayoutDisabled) return 'Withdrawals are disabled on your account'
  if (r?.isBanned) return 'Your account is suspended'
  return null
}

/** Why this sale can't be withdrawn yet, or null if it can. */
export function saleBlock(sale: Record<string, any>, settings: PayoutSettings): string | null {
  if (sale.flagged) return 'This transaction has been flagged and cannot be processed'
  if (sale.status !== 'paid') return 'Payment has not been completed for this transaction'
  if (!isConfirmed(sale)) return 'The buyer has not confirmed receiving the item yet'
  if (sale.withdrawn) return 'Funds have already been withdrawn for this transaction'
  if (!settings.holdDays) return null

  const paid = sale.paidAt?.toMillis?.() ?? Date.parse(sale.paidAt ?? '')
  if (!paid) return 'The payment date is missing. Contact support'
  const opens = paid + settings.holdDays * 86_400_000
  if (Date.now() >= opens) return null
  const date = new Date(opens).toLocaleString('en-NG', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' })
  return `You can withdraw this from ${date}`
}

// Nigeria is UTC+1 all year
function periods() {
  const day = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10)
  return [['daily', day], ['monthly', day.slice(0, 7)], ['yearly', day.slice(0, 4)]] as const
}

function count(tx: FirebaseFirestore.Transaction, sellerId: string, amount: number, sign: 1 | -1) {
  tx.set(adminDb.collection('users').doc(sellerId), {
    totalWithdrawn: FieldValue.increment(sign * amount),
    totalWithdrawnCount: FieldValue.increment(sign),
  }, { merge: true })
  for (const [period, id] of periods()) {
    tx.set(adminDb.collection('admin').doc('analytics').collection(period).doc(id),
      { totalWithdrawn: FieldValue.increment(sign * amount), updatedAt: FieldValue.serverTimestamp() }, { merge: true })
  }
}

/** Safe to call twice (webhook and admin): the money is only counted once. */
export function completePayout(refId: string, extra: Record<string, unknown> = {}) {
  const queue = adminDb.collection('payQueue').doc(refId)
  return adminDb.runTransaction(async (tx) => {
    const entry = (await tx.get(queue)).data()
    if (!entry || entry.status === 'completed') return
    tx.update(queue, { ...extra, status: 'completed', completedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
    tx.update(adminDb.collection('references').doc(refId), { withdrawn: true, updatedAt: FieldValue.serverTimestamp() })
    count(tx, entry.sellerId, entry.payoutAmount, 1)
  })
}

/** The money did not go (or came back): the seller can request it again. */
export function failPayout(refId: string, reason: string, extra: Record<string, unknown> = {}) {
  const queue = adminDb.collection('payQueue').doc(refId)
  return adminDb.runTransaction(async (tx) => {
    const entry = (await tx.get(queue)).data()
    if (!entry || entry.status === 'failed') return
    if (entry.status === 'completed') count(tx, entry.sellerId, entry.payoutAmount, -1)
    tx.update(queue, { ...extra, status: 'failed', failureReason: reason, failedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
    tx.update(adminDb.collection('references').doc(refId), { withdrawn: false, updatedAt: FieldValue.serverTimestamp() })
  })
}
