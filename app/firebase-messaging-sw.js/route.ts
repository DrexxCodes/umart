// app/firebase-messaging-sw.js/route.ts
//
// Serves the Firebase Messaging service worker as a dynamic Next.js route.
// This is necessary because the SW is a static file in /public and cannot
// access process.env — but we need to inject the Firebase config into it.
//
// The route returns the SW script with NEXT_PUBLIC_ env vars baked in,
// so the SW can initialise Firebase directly without needing postMessage.
//
// URL served: /firebase-messaging-sw.js  (same path the browser expects)

import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

// Tell Next.js this route should be treated as a JS file, not an API route
export async function GET() {
  const config = {
    apiKey:            process.env.NEXT_PUBLIC_FIREBASE_API_KEY            ?? '',
    authDomain:        process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN        ?? '',
    projectId:         process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID         ?? '',
    storageBucket:     process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET     ?? '',
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '',
    appId:             process.env.NEXT_PUBLIC_FIREBASE_APP_ID             ?? '',
  }

  const swContent = `
// Registered before the Firebase SDK so the SDK cannot swallow the click.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url ?? '/chat', self.location.origin).href

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client.focus().then((c) => (c.navigate ? c.navigate(target) : clients.openWindow(target)))
        }
      }
      return clients.openWindow(target)
    })
  )
})

// Offline screen: saved at install, shown when a page can't be loaded
const OFFLINE_CACHE = 'umart-offline-v2'
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(OFFLINE_CACHE).then((c) => c.addAll(['/offline.html', '/logo.jpg'])).catch(() => {}))
  self.skipWaiting()
})
self.addEventListener('fetch', (event) => {
  if (new URL(event.request.url).pathname === '/logo.jpg') {
    return event.respondWith(caches.match('/logo.jpg').then((hit) => hit || fetch(event.request)))
  }
  if (event.request.mode !== 'navigate') return
  event.respondWith(fetch(event.request).catch(async () => (await caches.match('/offline.html')) || Response.error()))
})
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js')
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js')

firebase.initializeApp(${JSON.stringify(config)})

// Messages are data-only, so this is the single place a background notification
// is created. (Foreground messages go to onMessage() in the page instead.)
firebase.messaging().onBackgroundMessage((payload) => {
  const data = payload.data || {}
  return self.registration.showNotification(data.title || 'Umart', {
    body: data.body || '',
    icon: '/icon-192x192.png',
    badge: '/badge-72x72.png',
    tag: data.tag || 'umart',
    renotify: true,
    data: { url: data.url || '/chat' },
  })
})
`

  return new NextResponse(swContent, {
    headers: {
      'Content-Type': 'application/javascript',
      // No caching — always serve fresh so config changes take effect immediately
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      // Required for service workers: must be served from same origin
      'Service-Worker-Allowed': '/',
    },
  })
}
