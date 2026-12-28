// lib/push-client.ts — browser side of this device's push registration.
import { getToken } from 'firebase/messaging'
import { auth, getFirebaseMessaging } from './firebase'

/** On sign-out: stop sending this account's messages to this device. */
export async function unregisterPush(): Promise<void> {
  try {
    const user = auth.currentUser
    if (!user || !('Notification' in window) || Notification.permission !== 'granted') return
    const messaging = await getFirebaseMessaging()
    if (!messaging) return
    const token = await getToken(messaging, {
      vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
      serviceWorkerRegistration: await navigator.serviceWorker.ready,
    })
    if (!token) return
    await fetch('/api/fcm/register', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify({ token }),
    })
  } catch (err) {
    console.warn('[push] unregister failed:', err)
  }
}
