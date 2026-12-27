// lib/user-access.ts — cached roles/restrictions, read on every page navigation.
import { adminDb } from './firebase-admin'
import { cached, NS } from './cache'

export function getUserAccess(uid: string) {
  return cached(NS.user(uid), 'access', 60, async () => {
    const data = (await adminDb.collection('users').doc(uid).get()).data()
    if (!data) return null
    return {
      roles: data.roles || { isCreator: false, isAdmin: false },
      restrictions: data.restrictions || { isBanned: false, isCreatorBanned: false, isPaymentBanned: false },
    }
  })
}
