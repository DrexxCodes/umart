// lib/fcm.ts — FCM push notification helpers (server-side)
//
// Handles sending push notifications via Firebase Admin Messaging.
// Tokens are stored per-user as an array in users/{uid}.fcmTokens
// to support multi-device scenarios.

import admin, { adminMessaging, adminDb } from './firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'

// ── Types ──────────────────────────────────────────────────────────────────────

export interface PushPayload {
  title: string
  body: string
  url?: string   // click action — where to navigate when notification is tapped
  tag?: string   // notification tag for collapsing (same tag = replace existing)
  data?: Record<string, string>
}

// ── Send to a single user ──────────────────────────────────────────────────────
// Looks up the user's FCM tokens and fans out to all of them.
// Automatically prunes stale/invalid tokens.

export async function sendPushToUser(uid: string, payload: PushPayload): Promise<void> {
  const userDoc = await adminDb.collection('users').doc(uid).get()
  const tokens: string[] = userDoc.data()?.fcmTokens ?? []

  if (tokens.length === 0) return

  const message = buildMulticastMessage(tokens, payload)
  const response = await adminMessaging.sendEachForMulticast(message)

  // Prune tokens that are no longer valid
  const staleTokens: string[] = []
  response.responses.forEach((res, i) => {
    if (!res.success) {
      const code = res.error?.code
      if (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token'
      ) {
        staleTokens.push(tokens[i])
      }
    }
  })

  if (staleTokens.length > 0) {
    await adminDb.collection('users').doc(uid).update({
      fcmTokens: FieldValue.arrayRemove(...staleTokens),
    })
  }
}

// ── Send to multiple users ─────────────────────────────────────────────────────

export async function sendPushToUsers(uids: string[], payload: PushPayload): Promise<void> {
  await Promise.allSettled(uids.map((uid) => sendPushToUser(uid, payload)))
}

// ── Build multicast message ────────────────────────────────────────────────────
// Data-only on purpose: our service worker renders the notification, so it is
// shown exactly once. `Urgency: high` asks the push service to deliver now
// instead of waiting for the device to wake up.

function buildMulticastMessage(
  tokens: string[],
  payload: PushPayload
): admin.messaging.MulticastMessage {
  return {
    tokens,
    data: {
      ...payload.data,
      title: payload.title,
      body: payload.body,
      url: payload.url ?? '/',
      tag: payload.tag ?? 'umart',
    },
    webpush: {
      headers: { Urgency: 'high', TTL: '86400' },
    },
    android: { priority: 'high' },
  }
}
