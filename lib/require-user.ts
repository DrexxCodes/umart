// lib/require-user.ts — the signed-in user's id from the Bearer token, or null.
import type { NextRequest } from 'next/server'
import { adminAuth } from './firebase-admin'

export async function requireUid(req: NextRequest): Promise<string | null> {
  const header = req.headers.get('authorization')
  if (!header?.startsWith('Bearer ')) return null
  try {
    return (await adminAuth.verifyIdToken(header.substring(7))).uid
  } catch {
    return null
  }
}
