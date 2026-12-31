// lib/cache.ts — read-through cache with namespace versioning.
//
//   cached('products', 'listings', 120, loader)  → read through
//   invalidate('products')                       → every key in the namespace is stale
//
// Invalidation bumps a version counter, so no SCAN/DEL over keys is needed;
// old entries simply expire.
import { createHash } from 'crypto'
import { getRedis } from './redis'

const inFlight = new Map<string, Promise<unknown>>()
const VERSION_TTL = 60 * 60 * 24 // must exceed the longest data TTL

export async function cached<T>(
  namespace: string,
  key: string,
  ttlSeconds: number,
  load: () => Promise<T>,
): Promise<T> {
  const redis = getRedis()
  if (!redis) return load()

  let fullKey: string
  try {
    const version = (await redis.get(`um:v:${namespace}`)) ?? '0'
    const safeKey = key.length > 80 ? createHash('sha1').update(key).digest('hex') : key
    fullKey = `um:c:${namespace}:${version}:${safeKey}`
    const hit = await redis.get(fullKey)
    if (hit !== null) return JSON.parse(hit) as T
  } catch {
    return load()
  }

  // Single-flight: concurrent misses share one database read
  const running = inFlight.get(fullKey)
  if (running) return running as Promise<T>

  const promise = (async () => {
    const value = await load()
    if (value !== undefined && value !== null) {
      redis.set(fullKey, JSON.stringify(value), 'EX', ttlSeconds).catch(() => {})
    }
    return value
  })().finally(() => inFlight.delete(fullKey))

  inFlight.set(fullKey, promise)
  return promise
}

export async function invalidate(...namespaces: string[]): Promise<void> {
  const redis = getRedis()
  if (!redis) return
  try {
    const multi = redis.multi()
    for (const ns of namespaces) {
      multi.incr(`um:v:${ns}`)
      multi.expire(`um:v:${ns}`, VERSION_TTL)
    }
    await multi.exec()
  } catch (err) {
    console.warn('[cache] invalidate failed:', (err as Error).message)
  }
}

export const NS = {
  products: 'products',
  categories: 'categories',
  banners: 'banners',
  dashboard: (uid: string) => `dash:${uid}`,
  user: (uid: string) => `user:${uid}`,
}
