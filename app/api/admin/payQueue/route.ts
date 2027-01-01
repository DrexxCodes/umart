// app/api/admin/payQueue/route.ts

import { verifySession } from '@/lib/session'
import { completePayout, failPayout, readSettings, sellerBlock, settingsRef } from '@/lib/payouts'
import { getTransferStatus } from '@/lib/paystack'
import { NextRequest, NextResponse } from 'next/server'
import { adminDb } from '@/lib/firebase-admin'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'

const PAGE_SIZE = 10

// ── Auth helper ────────────────────────────────────────────────────────────────
async function verifyAdmin(request: NextRequest): Promise<{ uid: string; name: string } | null> {
  const token = request.cookies.get('__session')?.value
  if (!token) return null
  try {
    const decoded = await verifySession(token, true)
    const userDoc = await adminDb.collection('users').doc(decoded.uid).get()
    if (!userDoc.exists) return null
    const data = userDoc.data()!
    if (!data.roles?.isAdmin) return null
    return {
      uid:  decoded.uid,
      name: data.fullname ?? data.displayName ?? data.email ?? decoded.uid,
    }
  } catch {
    return null
  }
}

// Serialise Firestore Timestamps to ISO strings
function serialise(val: unknown): unknown {
  if (val instanceof Timestamp)       return val.toDate().toISOString()
  if (Array.isArray(val))             return val.map(serialise)
  if (val && typeof val === 'object') {
    return Object.fromEntries(
      Object.entries(val as Record<string, unknown>).map(([k, v]) => [k, serialise(v)])
    )
  }
  return val
}

// ── GET — paginated list + total page count ────────────────────────────────────
// Query params:
//   ?status=pending|processing|completed  (omit for all)
//   ?page=1                               (1-indexed, default 1)
//   ?search=<refId prefix>                (exact doc lookup by refId)
export async function GET(request: NextRequest) {
  const admin = await verifyAdmin(request)
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status')   // pending | processing | completed
    const page   = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10))
    const search = searchParams.get('search')?.trim() ?? ''

    // ── Quick exact lookup by refId ───────────────────────────────────────────
    if (search) {
      const doc = await adminDb.collection('payQueue').doc(search).get()
      if (!doc.exists) {
        return NextResponse.json({ success: true, data: [], totalPages: 0, totalCount: 0 })
      }
      const d = doc.data()!
      return NextResponse.json({
        success: true,
        data: [serialise({
          id:            doc.id,
          refId:         d.refId,
          sellerId:      d.sellerId,
          sellerName:    d.sellerName   ?? null,
          sellerEmail:   d.sellerEmail  ?? null,
          payoutAmount:  d.payoutAmount,
          bankCode:      d.bankCode,
          bankName:      d.bankName,
          accountNumber: d.accountNumber,
          accountName:   d.accountName,
          status:        d.status,
          pendingAt:     d.pendingAt,
          completedAt:   d.completedAt  ?? null,
          failedAt:      d.failedAt     ?? null,
          failureReason: d.failureReason ?? null,
          resolvedByUid: d.resolvedByUid ?? null,
        })],
        totalPages: 1,
        totalCount: 1,
      })
    }

    // ── Build base query ──────────────────────────────────────────────────────
    let baseQuery = adminDb.collection('payQueue') as FirebaseFirestore.Query
    if (status && ['pending', 'processing', 'completed'].includes(status)) {
      baseQuery = baseQuery.where('status', '==', status)
    }

    // ── Count for pagination (Firestore count()) ───────────────────────────────
    const countSnap   = await baseQuery.count().get()
    const totalCount  = countSnap.data().count
    const totalPages  = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
    const safePage    = Math.min(page, totalPages)

    // ── Fetch page ────────────────────────────────────────────────────────────
    // Order by pendingAt desc (most recent first), paginate with offset
    const offset = (safePage - 1) * PAGE_SIZE
    const snap = await baseQuery
      .orderBy('pendingAt', 'desc')
      .limit(PAGE_SIZE)
      .offset(offset)
      .get()

    const items = snap.docs.map((doc) => {
      const d = doc.data()
      return serialise({
        id:            doc.id,
        refId:         d.refId,
        sellerId:      d.sellerId,
        sellerName:    d.sellerName   ?? null,
        sellerEmail:   d.sellerEmail  ?? null,
        payoutAmount:  d.payoutAmount,
        bankCode:      d.bankCode,
        bankName:      d.bankName,
        accountNumber: d.accountNumber,
        accountName:   d.accountName,
        status:        d.status,
        pendingAt:     d.pendingAt,
        completedAt:   d.completedAt  ?? null,
        failedAt:      d.failedAt     ?? null,
        failureReason: d.failureReason ?? null,
        resolvedByUid: d.resolvedByUid ?? null,
      })
    })

    return NextResponse.json({ success: true, data: items, totalPages, totalCount })
  } catch (error: any) {
    console.error('[payqueue GET]', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// ── PATCH — advance status: pending → processing → completed (or → failed) ───
// Body: { refId, action: 'processing' | 'completed' | 'failed', failureReason?: string }
export async function PATCH(request: NextRequest) {
  const admin = await verifyAdmin(request)
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  let body: Record<string, unknown>
  try { body = await request.json() } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const { refId, action, failureReason } = body

  if (!refId || typeof refId !== 'string') {
    return NextResponse.json({ error: 'refId is required' }, { status: 400 })
  }
  if (!['processing', 'completed', 'failed'].includes(action as string)) {
    return NextResponse.json({ error: 'action must be "processing", "completed", or "failed"' }, { status: 400 })
  }
  if (action === 'failed' && !failureReason?.toString().trim()) {
    return NextResponse.json({ error: 'failureReason is required when action is "failed"' }, { status: 400 })
  }

  const payQueueRef = adminDb.collection('payQueue').doc(refId)
  const snap        = await payQueueRef.get()
  if (!snap.exists) return NextResponse.json({ error: 'Pay queue entry not found' }, { status: 404 })

  const current = snap.data()!

  // Enforce linear transitions: pending→processing→completed, any→failed
  const validTransitions: Record<string, string[]> = {
    pending:    ['processing', 'failed'],
    processing: ['completed', 'failed'],
    completed:  [],
    failed:     [],
  }
  const allowed = validTransitions[current.status as string] ?? []
  if (!allowed.includes(action as string)) {
    return NextResponse.json(
      { error: `Cannot move from "${current.status}" to "${action}"` },
      { status: 409 }
    )
  }

  // If Paystack may be holding a transfer, only its answer can close the request by hand
  if (current.transferRef && action !== 'processing') {
    let transfer: string | null
    try { transfer = await getTransferStatus(current.transferRef) } catch {
      return NextResponse.json({ error: 'Could not check Paystack. Try again' }, { status: 502 })
    }
    const ok = action === 'completed' ? transfer === 'success' : transfer === null || transfer === 'failed' || transfer === 'reversed'
    if (!ok) return NextResponse.json({ error: `Paystack transfer is "${transfer ?? 'not found'}", so this can't be marked ${action}` }, { status: 409 })
  }

  if (action === 'processing') {
    const [seller, config] = await adminDb.getAll(adminDb.collection('users').doc(current.sellerId), settingsRef())
    const blocked = sellerBlock(seller.data(), readSettings(config.data()))
    if (blocked) return NextResponse.json({ error: `Payout blocked: ${blocked}` }, { status: 409 })
  }

  // ── processing ────────────────────────────────────────────────────────────
  if (action === 'processing') {
    await payQueueRef.update({
      status:         'processing',
      processingAt:   FieldValue.serverTimestamp(),
      resolvedByUid:  admin.uid,
      resolvedByName: admin.name,
      updatedAt:      FieldValue.serverTimestamp(),
    })
    return NextResponse.json({ success: true, action })
  }

  // ── failed ────────────────────────────────────────────────────────────────
  const by = { resolvedByUid: admin.uid, resolvedByName: admin.name }
  if (action === 'failed') await failPayout(refId, failureReason!.toString().trim(), by)
  else await completePayout(refId, by)
  return NextResponse.json({ success: true, action })
}
