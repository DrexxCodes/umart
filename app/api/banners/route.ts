// app/api/banners/route.ts — GET is public; PUT (admin) replaces the whole list.
import { NextRequest, NextResponse } from 'next/server'
import { adminAuth, adminDb } from '@/lib/firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import { cached, invalidate, NS } from '@/lib/cache'
import { MAX_BANNERS, isValidLink, type Banner } from '@/lib/banners'

const ref = () => adminDb.collection('settings').doc('banners')
const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status })

export async function GET() {
  try {
    const data = await cached(NS.banners, 'all', 900, async () => {
      const snap = await ref().get()
      return (snap.data()?.items ?? []) as Banner[]
    })
    return NextResponse.json({ success: true, data })
  } catch (error) {
    console.error('[GET /banners]', error)
    return fail('Failed to fetch banners', 500)
  }
}

export async function PUT(req: NextRequest) {
  const header = req.headers.get('authorization')
  if (!header?.startsWith('Bearer ')) return fail('Unauthorized', 401)

  let uid: string
  try {
    uid = (await adminAuth.verifyIdToken(header.substring(7))).uid
  } catch {
    return fail('Invalid or expired token', 401)
  }

  try {
    const user = await adminDb.collection('users').doc(uid).get()
    if (user.data()?.roles?.isAdmin !== true) return fail('Forbidden: admin access required', 403)

    const body = await req.json().catch(() => null)
    const items = body?.items
    if (!Array.isArray(items)) return fail('`items` must be a list', 400)
    if (items.length > MAX_BANNERS) return fail(`You can add up to ${MAX_BANNERS} banners`, 400)

    const clean: Banner[] = []
    for (const [i, b] of items.entries()) {
      if (typeof b?.imageUrl !== 'string' || !b.imageUrl.startsWith('https://res.cloudinary.com/')) {
        return fail(`Banner ${i + 1} needs an image`, 400)
      }
      if (typeof b.link !== 'string' || !isValidLink(b.linkType, b.link)) {
        return fail(`Banner ${i + 1} has a missing or invalid link`, 400)
      }
      clean.push({
        id: String(b.id),
        imageUrl: b.imageUrl,
        imagePublicId: String(b.imagePublicId ?? ''),
        linkType: b.linkType,
        link: b.link,
      })
    }

    await ref().set({ items: clean, updatedAt: FieldValue.serverTimestamp(), updatedBy: uid })
    await invalidate(NS.banners)
    return NextResponse.json({ success: true, data: clean })
  } catch (error) {
    console.error('[PUT /banners]', error)
    return fail('Failed to save banners', 500)
  }
}
