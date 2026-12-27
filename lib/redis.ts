// lib/redis.ts — one shared ioredis connection (server only).
// Everything that uses it degrades gracefully when REDIS_URL is unset or Redis is down.
import Redis from 'ioredis'

const g = globalThis as typeof globalThis & { __umartRedis?: Redis | null }

export function getRedis(): Redis | null {
  if (g.__umartRedis !== undefined) return g.__umartRedis

  const url = process.env.REDIS_URL
  if (!url) return (g.__umartRedis = null)

  const client = new Redis(url, {
    maxRetriesPerRequest: 1,
    commandTimeout: 800, // never let a slow cache make a request slow
    connectTimeout: 3000,
  })

  let lastLog = 0
  client.on('error', (err) => {
    if (Date.now() - lastLog > 30_000) {
      lastLog = Date.now()
      console.warn('[redis]', err.message)
    }
  })

  return (g.__umartRedis = client)
}
