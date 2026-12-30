// lib/confirmation.ts — one meaning of "the buyer got their item".
// Older records carry only one of the two flags, so always read both.
import { Timestamp } from 'firebase-admin/firestore'
import { adminDb } from './firebase-admin'

export const isConfirmed = (ref: { valueReceived?: boolean; confirmedValue?: boolean }) =>
  ref.valueReceived === true || ref.confirmedValue === true

/** The buyer's confirmation. In a transaction, so it can't race a new dispute. */
export async function confirmValue(refId: string, buyerId: string): Promise<{ status: number; error?: string }> {
  const refDoc = adminDb.collection('references').doc(refId)

  return adminDb.runTransaction(async (tx) => {
    const ref = (await tx.get(refDoc)).data()
    if (!ref) return { status: 404, error: 'Transaction not found' }
    if (ref.buyerId !== buyerId) return { status: 403, error: 'Unauthorized: You are not the buyer' }
    if (ref.status !== 'paid') return { status: 400, error: 'Cannot confirm value: Transaction status must be paid' }
    if (isConfirmed(ref)) return { status: 400, error: 'Value has already been confirmed' }

    tx.update(refDoc, { valueReceived: true, confirmedValue: true, updatedAt: Timestamp.now() })
    return { status: 200 }
  })
}
