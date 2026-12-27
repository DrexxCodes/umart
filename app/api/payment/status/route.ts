import { NextRequest, NextResponse } from 'next/server'
import { adminDb, adminAuth } from '@/lib/firebase-admin'
import { confirmPayment, type PaymentState } from '@/lib/payments'

const MESSAGES: Record<PaymentState, { status: 'paid' | 'cancelled' | 'not_started'; userMessage: string }> = {
  paid:        { status: 'paid',        userMessage: 'Transaction completed. Refresh page.' },
  // Never reported as final: the invoice stays payable
  failed:      { status: 'cancelled',   userMessage: 'Payment was declined or failed. Please try again.' },
  incomplete:  { status: 'cancelled',   userMessage: 'The transaction was not completed. Try paying again.' },
  underpaid:   { status: 'cancelled',   userMessage: 'We could not confirm the full amount for this payment. Please contact support.' },
  not_started: { status: 'not_started', userMessage: 'Transaction not created. Use Pay Now to begin your payment.' },
}

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    let uid: string
    try {
      const decoded = await adminAuth.verifyIdToken(authHeader.substring(7))
      uid = decoded.uid
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid or expired token' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const refId = searchParams.get('refId')

    if (!refId) {
      return NextResponse.json({ success: false, error: 'Missing refId' }, { status: 400 })
    }

    const refDoc = await adminDb.collection('references').doc(refId).get()
    if (!refDoc.exists) {
      return NextResponse.json({ success: false, error: 'Transaction not found' }, { status: 404 })
    }

    const refData = refDoc.data()!
    if (refData.buyerId !== uid && refData.sellerId !== uid) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // Already settled — no need to ask Paystack
    if (refData.status === 'paid') {
      return NextResponse.json({ success: true, ...MESSAGES.paid })
    }

    let state: PaymentState
    try {
      state = await confirmPayment(refId, refData)
    } catch (err) {
      console.error('[payment/status] Paystack error:', err)
      return NextResponse.json({ success: false, error: 'Payment provider unavailable. Try again.' }, { status: 502 })
    }

    return NextResponse.json({ success: true, ...MESSAGES[state] })
  } catch (error: unknown) {
    console.error('[payment/status] Unhandled error:', error)
    return NextResponse.json({ success: false, error: 'Could not check this payment' }, { status: 500 })
  }
}
