// app/api/receipt/route.ts
//
// No login required. Buyer contact details are masked unless the session cookie
// belongs to the buyer or seller of the order. Seller payout is never returned.

import { NextRequest, NextResponse } from 'next/server'
import { adminDb } from '@/lib/firebase-admin'
import { confirmPayment } from '@/lib/payments'
import { protectBuyer } from '@/lib/receipt-privacy'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const refId = searchParams.get('refId')?.trim()

  if (!refId || refId.length < 6) {
    return NextResponse.json({ success: false, error: 'Invalid reference' }, { status: 400 })
  }

  try {
    // ── 1. Load our internal reference doc ─────────────────────────────────
    const refDoc = await adminDb.collection('references').doc(refId).get()

    if (!refDoc.exists) {
      return NextResponse.json({ success: false, error: 'Reference not found' }, { status: 404 })
    }

    const ref = refDoc.data()!

    // ── 2. If still pending, confirm with Paystack ─────────────────────────
    //      This handles the race where the buyer lands here before the webhook.
    let current = ref
    if (ref.status === 'pending' || ref.status === 'failed') {
      try {
        if ((await confirmPayment(refId, ref)) === 'paid') {
          current = (await refDoc.ref.get()).data() ?? ref
        }
      } catch {
        // Paystack unavailable — fall back to our stored status
      }
    }
    const paymentStatus: string = current.status
    const paidAt = current.paidAt ?? null

    // ── 3. Load seller display name ─────────────────────────────────────────
    let sellerName: string | null = null
    if (ref.sellerId) {
      try {
        const sellerDoc = await adminDb.collection('users').doc(ref.sellerId).get()
        const sd = sellerDoc.data()
        sellerName = sd?.storeName ?? sd?.fullname ?? sd?.displayName ?? null
      } catch {
        // non-fatal
      }
    }

    // ── 4. Serialise timestamps ─────────────────────────────────────────────
    function toIso(val: any): string | null {
      if (!val) return null
      if (typeof val === 'string') return val
      const secs = val._seconds ?? val.seconds
      if (secs) return new Date(secs * 1000).toISOString()
      return null
    }

    const data = await protectBuyer({
      refId,
      status:      paymentStatus,
      buyerName:   ref.buyerName   ?? null,
      buyerEmail:  ref.buyerEmail  ?? null,
      buyerPhone:  ref.buyerPhone  ?? null,
      sellerName,
      items:       ref.items        ?? [],
      itemsTotal:  ref.itemsTotal   ?? 0,
      shippingFee: ref.shippingFee  ?? 0,
      platformFee: ref.platformFee  ?? 0,
      grandPrice:  ref.grandPrice   ?? 0,
      paidVia:     current.paidVia  ?? null,
      channel:     current.channel  ?? null,
      cardType:    current.cardType ?? null,
      createdAt:   toIso(ref.createdAt),
      paidAt:      paidAt ? (typeof paidAt === 'string' ? paidAt : toIso(paidAt)) : null,
      updatedAt:   toIso(ref.updatedAt),
    }, ref)

    return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error: any) {
    console.error('[receipt API]', error)
    return NextResponse.json(
      { success: false, error: 'Failed to load receipt' },
      { status: 500 }
    )
  }
}
