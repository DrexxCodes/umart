// app/api/fcm/register/route.ts
// Saves or removes an FCM token for the authenticated user.
// POST  { token } — registers a token
// DELETE { token } — removes a token (e.g. when user logs out)

import { NextRequest, NextResponse } from 'next/server'
import { adminAuth, adminDb } from '@/lib/firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import { joinTopic, leaveTopics } from '@/lib/push-topics'

async function getUid(req: NextRequest): Promise<string | null> {
  const h = req.headers.get('authorization')
  if (!h?.startsWith('Bearer ')) return null
  try {
    return (await adminAuth.verifyIdToken(h.substring(7))).uid
  } catch {
    return null
  }
}

export async function POST(req: NextRequest) {
  const uid = await getUid(req)
  if (!uid) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  const { token } = await req.json()
  if (!token || typeof token !== 'string' || token.length > 4096) {
    return NextResponse.json({ success: false, error: 'Missing token' }, { status: 400 })
  }

  // A browser has one token. If another account used this device, detach it there
  // so that person's notifications stop arriving here.
  const holders = await adminDb.collection('users').where('fcmTokens', 'array-contains', token).get()
  await Promise.all(
    holders.docs
      .filter((d) => d.id !== uid)
      .map((d) => d.ref.update({ fcmTokens: FieldValue.arrayRemove(token) })),
  )

  await adminDb.collection('users').doc(uid).update({
    fcmTokens: FieldValue.arrayUnion(token),
  })

  // Put the device in the right broadcast group. The query above usually has the role already.
  try {
    const me = holders.docs.find((d) => d.id === uid) ?? (await adminDb.collection('users').doc(uid).get())
    await joinTopic([token], me.data()?.roles?.isCreator === true)
  } catch (err) {
    console.error('[fcm/register] topic', err)
  }

  return NextResponse.json({ success: true })
}

export async function DELETE(req: NextRequest) {
  const uid = await getUid(req)
  if (!uid) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  const { token } = await req.json()
  if (!token) return NextResponse.json({ success: false, error: 'Missing token' }, { status: 400 })

  await adminDb.collection('users').doc(uid).update({
    fcmTokens: FieldValue.arrayRemove(token),
  })
  await leaveTopics([token]).catch((err) => console.error('[fcm/register] topic', err))

  return NextResponse.json({ success: true })
}
