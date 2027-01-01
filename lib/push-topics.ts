// lib/push-topics.ts — broadcasts go to FCM topics, so sending reads no user documents.
import { adminMessaging } from './firebase-admin'

export const TOPICS = { buyers: 'umart-buyers', sellers: 'umart-sellers' } as const

/** A device is in exactly one group: sellers, or buyers (everyone else). Max 1000 tokens. */
export async function joinTopic(tokens: string[], seller: boolean) {
  await Promise.all([
    adminMessaging.subscribeToTopic(tokens, seller ? TOPICS.sellers : TOPICS.buyers),
    adminMessaging.unsubscribeFromTopic(tokens, seller ? TOPICS.buyers : TOPICS.sellers),
  ])
}

export async function leaveTopics(tokens: string[]) {
  await Promise.all(Object.values(TOPICS).map((t) => adminMessaging.unsubscribeFromTopic(tokens, t)))
}
