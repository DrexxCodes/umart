// lib/categories.ts — only categories an admin created (and left active) are valid.
import { adminDb } from './firebase-admin'

export async function isAdminCategory(id: unknown): Promise<boolean> {
  if (typeof id !== 'string' || !id || id.includes('/')) return false
  const snap = await adminDb.collection('productCategories').doc(id).get()
  return snap.exists && snap.data()?.isActive !== false
}
