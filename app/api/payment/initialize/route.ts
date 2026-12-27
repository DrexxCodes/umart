import { NextRequest, NextResponse } from 'next/server'
import { FieldValue } from 'firebase-admin/firestore'
import { adminDb, adminAuth } from '@/lib/firebase-admin'
import { initializeTransaction } from '@/lib/paystack'
import { confirmPayment, newAttemptReference } from '@/lib/payments'

const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status })

// Starts a Paystack checkout for an invoice. The amount comes from the database, never the browser.
export async function POST(req: NextRequest) {
  const authHeader = req.headers.get('authorization')
  if (!authHeader?.startsWith('Bearer ')) return fail('Unauthorized', 401)

  let user
  try {
    user = await adminAuth.verifyIdToken(authHeader.substring(7))
  } catch {
    return fail('Invalid or expired token', 401)
  }

  try {
    const { refId } = await req.json().catch(() => ({}))
    if (typeof refId !== 'string' || !refId || refId.includes('/')) return fail('Missing refId', 400)

    const refDoc = adminDb.collection('references').doc(refId)
    const ref = (await refDoc.get()).data()
    if (!ref) return fail('Transaction not found', 404)
    if (ref.buyerId !== user.uid) return fail('Access denied', 403)
    if (ref.status !== 'pending' && ref.status !== 'failed') return fail('This invoice can no longer be paid', 409)

    // An earlier checkout may have gone through without us hearing about it
    if ((await confirmPayment(refId, ref)) === 'paid') {
      return NextResponse.json({ success: true, alreadyPaid: true })
    }

    const email = ref.buyerEmail || user.email
    const amount = Math.round(Number(ref.grandPrice) * 100)
    if (!email || !(amount > 0)) return fail('This invoice is missing payment details', 422)

    const reference = newAttemptReference(refId)
    // Saved first, so the attempt can always be verified later
    await refDoc.update({ paystackRefs: FieldValue.arrayUnion(reference) })

    const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '')
    const checkout = await initializeTransaction({
      email,
      amount,
      reference,
      callbackUrl: appUrl ? `${appUrl}/receipt?refId=${encodeURIComponent(refId)}` : undefined,
      metadata: { refId },
    })

    return NextResponse.json({ success: true, accessCode: checkout.access_code })
  } catch (error) {
    console.error('[payment/initialize]', error)
    return fail('Could not start payment. Please try again.', 502)
  }
}
