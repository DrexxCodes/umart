import { NextRequest, NextResponse } from 'next/server'
import { adminDb } from '@/lib/firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'
import { requireUid } from '@/lib/require-user'
import { readSettings, settingsRef } from '@/lib/payouts'

const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status })

async function adminUid(req: NextRequest) {
  const uid = await requireUid(req)
  if (!uid) return null
  return (await adminDb.collection('users').doc(uid).get()).data()?.roles?.isAdmin === true ? uid : null
}

export async function GET(req: NextRequest) {
  if (!(await adminUid(req))) return fail('Admin access required', 403)
  return NextResponse.json({ success: true, data: readSettings((await settingsRef().get()).data()) })
}

export async function PUT(req: NextRequest) {
  const uid = await adminUid(req)
  if (!uid) return fail('Admin access required', 403)

  const { enabled, holdDays, automatic } = await req.json()
  if (typeof enabled !== 'boolean' || typeof automatic !== 'boolean') return fail('Invalid settings', 400)
  if (!Number.isInteger(holdDays) || holdDays < 0 || holdDays > 90) return fail('Holding period must be 0 to 90 days', 400)

  await settingsRef().set({ enabled, holdDays, automatic, updatedBy: uid, updatedAt: FieldValue.serverTimestamp() })
  return NextResponse.json({ success: true })
}
