// app/api/products/recommendations/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { adminDb as db } from '@/lib/firebase-admin'
import { cached, NS } from '@/lib/cache'

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl
    const category = searchParams.get('category')
    const exclude = searchParams.get('exclude') || ''

    if (!category) {
      return NextResponse.json({ success: false, error: 'category is required' }, { status: 400 })
    }

    const pool = await cached(NS.products, `related:${category}`, 180, async () => {
    const snapshot = await db
      .collection('productCategories')
      .doc(category)
      .collection('products')
      .where('status', '==', 'active')
      .limit(20) // fetch extra to account for excluded item
      .get()

    return snapshot.docs
      .map((doc) => {
        const data = doc.data()
        return {
          id: doc.id,
          title: data.title || '',
          image: Array.isArray(data.images) && data.images[0] ? data.images[0] : null,
          price: data.price || 0,
          location: data.location || '',
          condition: data.condition || '',
        }
      })
      })
    const products = pool.filter((p) => p.id !== exclude).slice(0, 8)

    return NextResponse.json({ success: true, data: products })
  } catch (error: any) {
    console.error('Recommendations error:', error)
    return NextResponse.json({ success: false, error: 'Failed to load recommendations' }, { status: 500 })
  }
}