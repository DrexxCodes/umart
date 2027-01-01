// lib/payout-transfer.ts — sends a queued payout with Paystack Transfers.
import { adminDb } from './firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import { createRecipient, getTransferStatus, initiateTransfer } from './paystack'

/**
 * Returns the queue status afterwards. Money safety: once a transfer may exist,
 * the entry stays "processing" until Paystack says what happened.
 */
export async function sendPayout(refId: string): Promise<'pending' | 'processing'> {
  const queue = adminDb.collection('payQueue').doc(refId)
  const entry = (await queue.get()).data()!

  let recipientCode: string
  try {
    recipientCode = (await createRecipient({
      name: entry.accountName, accountNumber: entry.accountNumber, bankCode: entry.bankCode,
    })).recipient_code
  } catch (err) {
    console.error('[payout] recipient', refId, err)
    return 'pending' // nothing was sent; an admin can pay it by hand
  }

  const transferRef = `withdraw-${refId}-${entry.attempt}`
  // Claim it first, so an admin can't pay the same request while we send
  const claimed = await adminDb.runTransaction(async (tx) => {
    if ((await tx.get(queue)).data()?.status !== 'pending') return false
    tx.update(queue, { status: 'processing', transferRef, processingAt: FieldValue.serverTimestamp() })
    return true
  })
  if (!claimed) return 'processing'

  try {
    await initiateTransfer({ recipientCode, amount: Math.round(entry.payoutAmount * 100), reference: transferRef })
    return 'processing'
  } catch (err) {
    console.error('[payout] transfer', refId, err)
    // A timeout doesn't mean it failed: ask Paystack before handing it back
    const status = await getTransferStatus(transferRef).catch(() => 'unknown')
    if (status !== null) return 'processing'
    await queue.update({ status: 'pending', transferRef: FieldValue.delete() })
    return 'pending'
  }
}
