import { NextRequest, NextResponse } from 'next/server'
import { adminDb } from '@/lib/firebase-admin'
import { cached, NS } from '@/lib/cache'
import { toPublicProduct } from '@/lib/public-product'

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ productId: string }> }
) {
  try {
    const { productId } = await context.params

    if (!productId) {
      return NextResponse.json(
        { error: 'Product ID is required' },
        { status: 400 }
      )
    }

    const product = await cached(NS.products, `one:${productId}`, 120, async () => {
      const doc = await adminDb.collection('products').doc(productId).get()
      const data = doc.data()
      if (!data) return null
      return {
        ...toPublicProduct(data),
        id: doc.id,
        userId: data.userId ?? null,
        createdAt: data.createdAt?.toDate?.() || data.createdAt,
      }
    })

    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 })
    }

    return NextResponse.json({ success: true, data: product })
  } catch (error: any) {
    console.error('Product fetch error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch product' },
      { status: 500 }
    )
  }
}
