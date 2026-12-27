import { NextRequest, NextResponse } from 'next/server'
import { adminDb } from '@/lib/firebase-admin'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { verifyWebhookSignature } from '@/lib/paystack'
import { confirmAttempt } from '@/lib/payments'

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
    const refId = reference.replace(/^withdraw-/, '').replace(/-\d+$/, '')

    const payQueueDoc = await adminDb.collection('payQueue').doc(refId).get()
    if (!payQueueDoc.exists) {
      console.warn(`[webhook/paystack] transfer.success — payQueue not found: ${refId}`)
      return
    }

    const { payoutAmount = 0 } = payQueueDoc.data()!
    const { year: y, month: m, day: d } = getNigerianDateParts()

    // NOTE: withdrawn=true and seller stats are now set atomically by the admin
    // PATCH /api/admin/payQueue when they mark status=completed.
    // The webhook just marks the queue entry status to reflect Paystack's response.
    // If the admin marked it completed before the webhook fires, skip.
    if (payQueueDoc.data()!.status === 'completed') {
      console.log(`[webhook/paystack] transfer.success — already completed: ${refId}`)
      return
    }

    const batch = adminDb.batch()

    batch.update(adminDb.collection('payQueue').doc(refId), {
      status:       'processing',
      processingAt: FieldValue.serverTimestamp(),
      transferCode: data.transfer_code,
      updatedAt:    FieldValue.serverTimestamp(),
    })

    await batch.commit()
    console.log(`[webhook/paystack] transfer.success (payout) — marked processing — refId: ${refId}, ₦${payoutAmount}`)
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
    const refId = reference.replace(/^withdraw-/, '').replace(/-\d+$/, '')

    const payQueueDoc = await adminDb.collection('payQueue').doc(refId).get()
    if (!payQueueDoc.exists) return

    const batch = adminDb.batch()

    batch.update(adminDb.collection('payQueue').doc(refId), {
      status:        'failed',
      failureReason,
      failedAt:      FieldValue.serverTimestamp(),
      updatedAt:     FieldValue.serverTimestamp(),
    })

    batch.update(adminDb.collection('references').doc(refId), {
      withdrawn:  false,
      updatedAt:  FieldValue.serverTimestamp(),
    })

    await batch.commit()
    console.log(`[webhook/paystack] ${eventType} (payout) — refId: ${refId}`)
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

// Nigeria is UTC+1 year-round (WAT, no DST).
function getNigerianDateParts(): { year: string; month: string; day: string } {
  const t = new Date(Date.now() + 60 * 60 * 1000)
  const year  = t.getUTCFullYear().toString()
  const month = `${year}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`
  const day   = `${month}-${String(t.getUTCDate()).padStart(2, '0')}`
  return { year, month, day }
}
