import { NextRequest, NextResponse } from 'next/server'
import { adminDb, adminAuth } from '@/lib/firebase-admin'
import { Timestamp, FieldValue } from 'firebase-admin/firestore'
import { isAdminCategory } from '@/lib/categories'
import { effectiveFloor } from '@/lib/ai/negotiation'
import { after } from 'next/server'
import { invalidate, NS } from '@/lib/cache'

const subMirror = (category: string, sub: string, productId: string) =>
  adminDb
    .collection('productCategories')
    .doc(category)
    .collection('sub')
    .doc(sub)
    .collection('products')
    .doc(productId)

// GET: Fetch a specific product
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ productId: string }> }
) {
  try {
    const authHeader = req.headers.get('authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const token = authHeader.substring(7)
    let decodedToken

    try {
      decodedToken = await adminAuth.verifyIdToken(token)
    } catch (error: any) {
      return NextResponse.json(
        { success: false, error: 'Invalid or expired token' },
        { status: 401 }
      )
    }

    const userId = decodedToken.uid
    const { productId } = await params

    const productDoc = await adminDb
      .collection('users')
      .doc(userId)
      .collection('products')
      .doc(productId)
      .get()

    if (!productDoc.exists) {
      return NextResponse.json(
        { success: false, error: 'Product not found' },
        { status: 404 }
      )
    }

    return NextResponse.json(
      { success: true, data: { id: productDoc.id, ...productDoc.data() } },
      { status: 200 }
    )
  } catch (error: any) {
    console.error('Error fetching product:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to fetch product' },
      { status: 500 }
    )
  }
}

// PATCH: Update a specific product
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ productId: string }> }
) {
  try {
    const authHeader = req.headers.get('authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const token = authHeader.substring(7)
    let decodedToken

    try {
      decodedToken = await adminAuth.verifyIdToken(token)
    } catch (error: any) {
      return NextResponse.json(
        { success: false, error: 'Invalid or expired token' },
        { status: 401 }
      )
    }

    const userId = decodedToken.uid
    after(() => invalidate(NS.products, NS.categories, NS.dashboard(userId)))
    const { productId } = await params
    const body = await req.json()

    // Fetch original to get old category
    const originalDoc = await adminDb
      .collection('users')
      .doc(userId)
      .collection('products')
      .doc(productId)
      .get()

    if (!originalDoc.exists) {
      return NextResponse.json(
        { success: false, error: 'Product not found' },
        { status: 404 }
      )
    }

    const originalData = originalDoc.data() as any
    const oldCategory = originalData.category
    const newCategory = body.category || oldCategory

    if (!(Number(body.price) > 0) || Number(body.price) > 1e9 || !body.brand) {
      return NextResponse.json({ success: false, error: 'A brand and a positive price are required' }, { status: 400 })
    }
    if (!(await isAdminCategory(newCategory))) {
      return NextResponse.json({ success: false, error: 'Please select one of the available categories' }, { status: 400 })
    }

    const title = body.model ? `${body.brand} ${body.model}` : body.brand

    // Validate and sanitize Clara's config if provided and enabled
    let aiConfigValue: any
    if (body.aiConfig && typeof body.aiConfig === 'object' && body.aiConfig.enabled === true) {
      const parsedPrice = parseFloat(body.price)
      aiConfigValue = {
        enabled: true,
        tone: ['friendly', 'professional', 'playful', 'firm'].includes(body.aiConfig.tone)
          ? body.aiConfig.tone
          : 'friendly',
        priceFloor: effectiveFloor(parsedPrice, body.aiConfig.priceFloor),
        faqs: Array.isArray(body.aiConfig.faqs)
          ? body.aiConfig.faqs
              .filter(
                (f: any) =>
                  f &&
                  typeof f.question === 'string' &&
                  typeof f.answer === 'string'
              )
              .slice(0, 10)
          : [],
        customContext:
          typeof body.aiConfig.customContext === 'string'
            ? body.aiConfig.customContext.slice(0, 1000)
            : '',
      }
    } else {
      // Clara disabled or not provided — remove the field entirely
      aiConfigValue = FieldValue.delete()
    }

    const updateData: Record<string, any> = {
      title,
      category: newCategory,
      brand: body.brand,
      model: body.model || '',
      location: body.location,
      price: parseFloat(body.price),
      condition: body.condition,
      productAge: body.productAge,
      description: body.description || '',
      defects: body.defects || '',
      additionalInfo: body.additionalInfo || {},
      images: Array.isArray(body.images) ? body.images : [],
      aiConfig: aiConfigValue,
      updatedAt: Timestamp.now(),
    }

    const batch = adminDb.batch()

    // 1. Main products collection
    batch.update(adminDb.collection('products').doc(productId), updateData)

    // 2. User's products collection
    batch.update(
      adminDb.collection('users').doc(userId).collection('products').doc(productId),
      updateData
    )

    // 3. Category collection — handle category change
    if (oldCategory !== newCategory) {
      // Delete from old category
      batch.delete(
        adminDb
          .collection('productCategories')
          .doc(oldCategory)
          .collection('products')
          .doc(productId)
      )
      // Add to new category with the full document
      const { aiConfig: _previous, subCategory: _oldSub, subCategoryId: _oldSubId, ...base } = originalData
      const { aiConfig: _next, ...changes } = updateData
      batch.set(
        adminDb
          .collection('productCategories')
          .doc(newCategory)
          .collection('products')
          .doc(productId),
        {
          ...base,
          ...changes,
          ...(body.aiConfig?.enabled === true ? { aiConfig: aiConfigValue } : {}),
          subCategory: null,
          categoryId: newCategory,
        }
      )
      batch.update(adminDb.collection('products').doc(productId), { subCategory: null })
    } else {
      batch.update(
        adminDb
          .collection('productCategories')
          .doc(newCategory)
          .collection('products')
          .doc(productId),
        updateData
      )
    }

    // Keep the sub-category mirror (what sub-category pages read) in step
    if (originalData.subCategory) {
      const subRef = subMirror(oldCategory, originalData.subCategory, productId)
      if ((await subRef.get()).exists) {
        if (oldCategory !== newCategory) batch.delete(subRef)
        else batch.update(subRef, updateData)
      }
    }

    // Keep every earlier price for the graph on the product page
    const productRef = adminDb.collection('products').doc(productId)
    const current = (await productRef.get()).data()
    if (current && Number(current.price) !== updateData.price) {
      const points = [{ price: updateData.price, at: Date.now() }]
      // First change: record what it was listed at too
      if (!current.priceHistory?.length) {
        points.unshift({ price: Number(current.price), at: current.createdAt?.toMillis?.() ?? Date.now() - 1 })
      }
      batch.update(productRef, { priceHistory: FieldValue.arrayUnion(...points) })
    }

    await batch.commit()

    return NextResponse.json(
      { success: true, data: { productId, message: 'Product updated successfully' } },
      { status: 200 }
    )
  } catch (error: any) {
    console.error('Error updating product:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to update product' },
      { status: 500 }
    )
  }
}

// PUT: Update product status (active/inactive)
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ productId: string }> }
) {
  try {
    const authHeader = req.headers.get('authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const token = authHeader.substring(7)
    let decodedToken

    try {
      decodedToken = await adminAuth.verifyIdToken(token)
    } catch (error: any) {
      return NextResponse.json(
        { success: false, error: 'Invalid or expired token' },
        { status: 401 }
      )
    }

    const userId = decodedToken.uid
    after(() => invalidate(NS.products, NS.categories, NS.dashboard(userId)))
    const { productId } = await params
    const { status } = await req.json()

    if (!['active', 'inactive'].includes(status)) {
      return NextResponse.json(
        { success: false, error: 'Invalid status' },
        { status: 400 }
      )
    }

    const productDoc = await adminDb
      .collection('users')
      .doc(userId)
      .collection('products')
      .doc(productId)
      .get()

    if (!productDoc.exists) {
      return NextResponse.json(
        { success: false, error: 'Product not found' },
        { status: 404 }
      )
    }

    const category = (productDoc.data() as any).category
    const updateData = { status, updatedAt: Timestamp.now() }

    const batch = adminDb.batch()
    batch.update(adminDb.collection('products').doc(productId), updateData)
    batch.update(
      adminDb.collection('users').doc(userId).collection('products').doc(productId),
      updateData
    )
    batch.update(
      adminDb
        .collection('productCategories')
        .doc(category)
        .collection('products')
        .doc(productId),
      updateData
    )

    const { subCategory } = productDoc.data() as any
    if (subCategory) {
      const subRef = subMirror(category, subCategory, productId)
      if ((await subRef.get()).exists) batch.update(subRef, updateData)
    }

    await batch.commit()

    return NextResponse.json(
      { success: true, data: { productId, status, message: `Product marked as ${status}` } },
      { status: 200 }
    )
  } catch (error: any) {
    console.error('Error updating product status:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to update product status' },
      { status: 500 }
    )
  }
}