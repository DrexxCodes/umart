// lib/analytics.ts — admin time-series buckets (Nigeria is UTC+1, no DST)
import { FieldValue } from 'firebase-admin/firestore'
import { adminDb } from './firebase-admin'

export function nigerianDateParts() {
  const t = new Date(Date.now() + 60 * 60 * 1000)
  const year = t.getUTCFullYear().toString()
  const month = `${year}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`
  const day = `${month}-${String(t.getUTCDate()).padStart(2, '0')}`
  return { year, month, day }
}

export function analyticsRefs() {
  const { year, month, day } = nigerianDateParts()
  const root = adminDb.collection('admin').doc('analytics')
  return [root.collection('daily').doc(day), root.collection('monthly').doc(month), root.collection('yearly').doc(year)]
}

export async function recordInvoiceCreated(grandPrice: number) {
  try {
    const batch = adminDb.batch()
    const payload = {
      totalEscrow: FieldValue.increment(grandPrice),
      totalEscrowPayments: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    }
    for (const ref of analyticsRefs()) batch.set(ref, payload, { merge: true })
    await batch.commit()
  } catch (err) {
    console.error('Invoice analytics failed:', err)
  }
}
