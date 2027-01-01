// PUT { url } — a seller sets a real profile photo; { url: null } goes back to the generated one.
import { NextRequest, NextResponse } from 'next/server'
import { adminDb } from '@/lib/firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import { invalidate, NS } from '@/lib/cache'
import { requireUid } from '@/lib/require-user'

const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status })

export async function PUT(req: NextRequest) {
  const uid = await requireUid(req)
  if (!uid) return fail('Unauthorized', 401)

  try {
    const { url } = await req.json()
    const prefix = `https://res.cloudinary.com/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME}/image/upload/`
    if (url !== null && (typeof url !== 'string' || !url.startsWith(prefix))) return fail('Invalid image', 400)

    const ref = adminDb.collection('users').doc(uid)
    if (!(await ref.get()).data()?.roles?.isCreator) return fail('Only sellers can upload a photo', 403)

    await ref.update({ avatarUrl: url ?? FieldValue.delete() })
    await invalidate(NS.user(uid))
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[users/photo]', error)
    return fail('Failed to save photo', 500)
  }
}
