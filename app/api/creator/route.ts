import { NextRequest, NextResponse } from 'next/server'
import { adminAuth, adminDb } from '@/lib/firebase-admin'
import { cached, NS } from '@/lib/cache'

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.substring(7)
    let decodedToken

    try {
      decodedToken = await adminAuth.verifyIdToken(token)
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid or expired token' }, { status: 401 })
    }

    const uid = decodedToken.uid

    const payload = await cached(NS.dashboard(uid), 'summary', 60, async () => {
    const userDoc = await adminDb.collection('users').doc(uid).get()
    if (!userDoc.exists) return null

    const user = userDoc.data()!

    const productsSnap = await adminDb
      .collection('users')
      .doc(uid)
      .collection('products')
      .orderBy('createdAt', 'desc')
      .limit(5)
      .get()

    const recentProducts = productsSnap.docs.map((doc) => {
      const d = doc.data()
      return {
        id: doc.id,
        title: d.title,
        price: d.price,
        status: d.status,
        category: d.category,
        images: d.images?.slice(0, 1) ?? [],
        createdAt: d.createdAt?.toDate?.()?.toISOString() ?? null,
      }
    })

    const txRefs: { refId: string; type: string }[] = user.transactionRefs ?? []
    // Latest 60 sales, newest first — one batched read feeds the table and both charts
    const saleIds = txRefs.filter((t) => t.type === 'sale').slice(-60).reverse().map((t) => t.refId)
    const saleDocs = saleIds.length
      ? await adminDb.getAll(...saleIds.map((id) => adminDb.collection('references').doc(id)))
      : []

    const sales = saleDocs
      .filter((d) => d.exists)
      .map((d) => {
        const tx = d.data()!
        return {
          refId: d.id,
          grandPrice: tx.grandPrice,
          sellerPayout: tx.sellerPayout,
          status: tx.status as string,
          buyerName: tx.buyerName ?? null,
          createdAt: (tx.createdAt?.toDate?.()?.toISOString() ?? null) as string | null,
        }
      })
    const recentTransactions = sales.slice(0, 5)

    // Payouts per day (Nigeria time) over the last 14 days
    const dayKey = (ms: number) => new Date(ms + 3_600_000).toISOString().slice(0, 10)
    const totals = new Map<string, number>()
    for (let i = 13; i >= 0; i--) totals.set(dayKey(Date.now() - i * 86_400_000), 0)
    const counts = new Map<string, number>()
    for (const sale of sales) {
      counts.set(sale.status, (counts.get(sale.status) ?? 0) + 1)
      if (sale.status !== 'paid' || !sale.createdAt) continue
      const key = dayKey(Date.parse(sale.createdAt))
      if (totals.has(key)) totals.set(key, totals.get(key)! + (sale.sellerPayout ?? 0))
    }

    const payload = {
      displayName:          user.displayName          ?? null,
      username:             user.username             ?? null,  // ← added
      email:                user.email                ?? null,
      photoURL:             user.photoURL             ?? null,
      productsUploaded:     user.productsUploaded     ?? 0,
      pending:              user.pending              ?? 0,
      pendingPayments:      user.pendingPayments      ?? 0,
      totalEscrowPaid:      user.totalEscrowPaid      ?? 0,
      totalEscrowPaidCount: user.totalEscrowPaidCount ?? 0,
      recentProducts,
      recentTransactions,
      salesSeries: [...totals].map(([date, total]) => ({ date, total })),
      statusBreakdown: [...counts].map(([status, count]) => ({ status, count })),
    }
    return payload
    })

    if (!payload) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }

    return NextResponse.json({ success: true, data: payload }, { status: 200 })
  } catch (error: any) {
    console.error('[api/creator] Error fetching seller data:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to fetch creator data' },
      { status: 500 }
    )
  }
}