// lib/query-params.ts — bounded parsing for public search parameters.
export function intParam(value: string | null, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const n = value ? parseInt(value, 10) : NaN
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

/** Order-independent cache key built from the parameters a route actually reads. */
export function cacheKey(params: URLSearchParams, allowed: string[]) {
  return allowed
    .map((k) => `${k}=${(params.get(k) ?? '').slice(0, 80).toLowerCase()}`)
    .join('&')
}
