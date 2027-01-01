import { NextRequest, NextResponse } from 'next/server'
import { adminDb } from '@/lib/firebase-admin'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { verifyWebhookSignature } from '@/lib/paystack'
import { confirmAttempt } from '@/lib/payments'
import { completePayout, failPayout } from '@/lib/payouts'

async function getRawBody(req: NextRequest): Promise<{ buf: Buffer; text: string }> {
  const chunks: Uint8Array[] = []
  const reader = req.body?.getReader()
  if (!reader) return { buf: Buffer.alloc(0), text: '' }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) chunks.push(value)
  }

  const buf = Buffer.concat(chunks)
  return { buf, text: buf.toString('utf8') }
}

export async function POST(req: NextRequest) {
  const { text } = await getRawBody(req)
  const signature = req.headers.get('x-paystack-signature') || ''

  if (!signature || !verifyWebhookSignature(text, signature)) {
    console.warn('[webhook] Invalid Paystack signature — rejected')
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  try {
    const event = JSON.parse(text)

    if (event.event === 'charge.success') {
      await handleChargeSuccess(event.data)
    } else if (event.event === 'transfer.success') {
      await handleTransferSuccess(event.data)
    } else if (event.event === 'transfer.failed' || event.event === 'transfer.reversed') {
      await handleTransferFailed(event.data, event.event)
    }

    return NextResponse.json({ received: true }, { status: 200 })
  } catch (error: unknown) {
    console.error('[webhook/paystack] Unhandled error:', error)
    // 500 so Paystack retries delivery
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// ── Paystack: charge.success ──────────────────────────────────────────────────

async function handleChargeSuccess(data: Record<string, unknown>) {
  const reference = String(data.reference ?? '')
  const refId = reference.split('.')[0]
  if (!refId || refId.includes('/')) return

  const ref = (await adminDb.collection('references').doc(refId).get()).data()
  if (!ref) return // some other charge on this Paystack account

  const state = await confirmAttempt(refId, reference, ref.grandPrice ?? 0)
  if (state !== 'paid') console.error(`[webhook/paystack] ${reference} not settled: ${state}`)
}

// ── Paystack: transfer.success ────────────────────────────────────────────────

async function handleTransferSuccess(data: Record<string, unknown>) {
  const reference = (data.reference as string) ?? ''

  if (reference.startsWith('withdraw-')) {
    const refId = await currentPayout(reference)
    if (refId) await completePayout(refId, { transferCode: data.transfer_code })
  }

  if (reference.startsWith('refund-')) {
    const disputeId = reference.replace(/^refund-/, '').replace(/-\d+$/, '')

    const disputeDoc = await adminDb.collection('disputes').doc(disputeId).get()
    if (!disputeDoc.exists) return

    const batch = adminDb.batch()

    batch.update(adminDb.collection('disputes').doc(disputeId), {
      status:       'refunded',
      refundedAt:   FieldValue.serverTimestamp(),
      transferCode: data.transfer_code,
      updatedAt:    FieldValue.serverTimestamp(),
    })

    const txnId = disputeDoc.data()?.txnId
    if (txnId) {
      batch.update(adminDb.collection('references').doc(txnId), {
        status:    'refunded',
        updatedAt: FieldValue.serverTimestamp(),
      })
    }

    await batch.commit()
    console.log(`[webhook/paystack] transfer.success (refund) — disputeId: ${disputeId}`)
  }
}

// ── Paystack: transfer.failed / transfer.reversed ─────────────────────────────

async function handleTransferFailed(data: Record<string, unknown>, eventType: string) {
  const reference     = (data.reference as string) ?? ''
  const failureReason = eventType === 'transfer.reversed'
    ? 'Transfer was reversed by Paystack'
    : ((data.gateway_response as string) ?? 'Transfer failed')

  if (reference.startsWith('withdraw-')) {
    const refId = await currentPayout(reference)
    if (refId) await failPayout(refId, failureReason)
    return
  }

  if (reference.startsWith('refund-')) {
    const disputeId = reference.replace(/^refund-/, '').replace(/-\d+$/, '')

    const disputeDoc = await adminDb.collection('disputes').doc(disputeId).get()
    if (!disputeDoc.exists) return

    await adminDb.collection('disputes').doc(disputeId).update({
      refundTransferStatus: 'failed',
      refundFailureReason:  failureReason,
      updatedAt:            FieldValue.serverTimestamp(),
    })

    console.log(`[webhook/paystack] ${eventType} (refund) — disputeId: ${disputeId}`)
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** The queue entry this transfer belongs to, ignoring events from older attempts. */
async function currentPayout(reference: string): Promise<string | null> {
  const refId = reference.replace(/^withdraw-/, '').replace(/-\d+$/, '')
  const entry = (await adminDb.collection('payQueue').doc(refId).get()).data()
  return entry?.transferRef === reference ? refId : null
}
