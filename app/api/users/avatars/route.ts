// GET ?ids=a,b — uploaded photos for those users. Cached, so repeat views cost no reads.
import { NextRequest, NextResponse } from 'next/server'
import { adminDb } from '@/lib/firebase-admin'
import { cached, NS } from '@/lib/cache'
import { requireUid } from '@/lib/require-user'

export async function GET(req: NextRequest) {
  if (!(await requireUid(req))) return NextResponse.json({ success: false }, { status: 401 })

  try {
    const ids = [...new Set((req.nextUrl.searchParams.get('ids') ?? '').split(','))]
      .filter((id) => /^[\w-]{1,128}$/.test(id))
      .slice(0, 50)

    const entries = await Promise.all(
      ids.map(async (id) => {
        const url = await cached(NS.user(id), 'avatar', 3600, async () => {
          const [doc] = await adminDb.getAll(adminDb.collection('users').doc(id), { fieldMask: ['avatarUrl'] })
          return (doc.data()?.avatarUrl as string | undefined) ?? ''
        })
        return [id, url] as const
      }),
    )
    return NextResponse.json({ success: true, data: Object.fromEntries(entries) })
  } catch (error) {
    console.error('[users/avatars]', error)
    return NextResponse.json({ success: false }, { status: 500 })
  }
}
