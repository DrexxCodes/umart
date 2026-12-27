// lib/rate-limit.ts — fixed-window rate limiter.
// Shared across instances through Redis; falls back to in-memory when unavailable.
import { getRedis } from './redis'

interface RateLimitEntry {
  count: number
  resetAt: number
}

const store = new Map<string, RateLimitEntry>()

setInterval(() => {
  const now = Date.now()
  for (const [key, entry] of store.entries()) {
    if (entry.resetAt < now) store.delete(key)
  }
}, 5 * 60 * 1000).unref?.()

export interface RateLimitOptions {
  /** Max requests in the window */
  limit: number
  /** Window duration in seconds */
  windowSeconds: number
}

export interface RateLimitResult {
  success: boolean
  limit: number
  remaining: number
  resetAt: number
}

// INCR + set expiry atomically; returns [count, ttlMs]
const SCRIPT = `
local c = redis.call('incr', KEYS[1])
local t = redis.call('pttl', KEYS[1])
if t < 0 then redis.call('pexpire', KEYS[1], ARGV[1]) t = tonumber(ARGV[1]) end
return {c, t}
`

export async function rateLimit(
  identifier: string,
  { limit, windowSeconds }: RateLimitOptions,
): Promise<RateLimitResult> {
  const windowMs = windowSeconds * 1000
  const redis = getRedis()

  if (redis) {
    try {
      const [count, ttl] = (await redis.eval(SCRIPT, 1, `um:rl:${identifier}`, windowMs)) as [number, number]
      return { success: count <= limit, limit, remaining: Math.max(0, limit - count), resetAt: Date.now() + ttl }
    } catch {
      // fall through to memory
    }
  }

  const now = Date.now()
  let entry = store.get(identifier)
  if (!entry || entry.resetAt < now) {
    entry = { count: 0, resetAt: now + windowMs }
    store.set(identifier, entry)
  }
  entry.count++
  return { success: entry.count <= limit, limit, remaining: Math.max(0, limit - entry.count), resetAt: entry.resetAt }
}

/** Client IP as reported by the hosting proxy (Vercel / nginx set these). */
export function getClientIp(req: Request): string {
  return (
    req.headers.get('x-real-ip')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  )
}
