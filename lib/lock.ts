// lib/lock.ts — short-lived mutex (Redis when available, per-instance otherwise).
import { randomUUID } from 'crypto'
import { getRedis } from './redis'

const local = new Map<string, Promise<unknown>>()

const RELEASE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end return 0`

export async function withLock<T>(key: string, fn: () => Promise<T>, ttlMs = 30_000): Promise<T | null> {
  const redis = getRedis()

  if (redis) {
    const token = randomUUID()
    const deadline = Date.now() + ttlMs
    let acquired = false
    try {
      while (!acquired && Date.now() < deadline) {
        acquired = (await redis.set(`um:lock:${key}`, token, 'PX', ttlMs, 'NX')) === 'OK'
        if (!acquired) await new Promise((r) => setTimeout(r, 250))
      }
    } catch {
      return runLocal(key, fn) // Redis unreachable
    }
    if (!acquired) return null
    try {
      return await fn()
    } finally {
      redis.eval(RELEASE, 1, `um:lock:${key}`, token).catch(() => {})
    }
  }

  return runLocal(key, fn)
}

function runLocal<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = local.get(key) ?? Promise.resolve()
  const next = previous.catch(() => {}).then(fn)
  local.set(key, next)
  next.finally(() => {
    if (local.get(key) === next) local.delete(key)
  }).catch(() => {})
  return next
}
