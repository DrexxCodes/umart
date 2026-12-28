import { NextRequest, NextResponse } from 'next/server'
import { verifySession } from '@/lib/session'
import { rateLimit, getClientIp } from '@/lib/rate-limit'
import { getUserAccess } from '@/lib/user-access'

// 'signed-out' and 'unavailable' must stay apart: a database hiccup is no reason
// to throw away a good login.
async function getUserData(token: string) {
  let uid: string
  try {
    uid = (await verifySession(token)).uid
  } catch {
    return 'signed-out' as const
  }
  try {
    const access = await getUserAccess(uid)
    return access ? { uid, ...access } : ('signed-out' as const)
  } catch (error) {
    console.error('Error fetching user access:', error)
    return 'unavailable' as const
  }
}

// ── API guard rails ─────────────────────────────────────────────────────────
// Per-IP, per-minute. Deliberately generous: many Nigerian mobile users share an IP.
const MAX_BODY_BYTES = 1_000_000

function apiTier(pathname: string, method: string): [string, number] {
  const write = method !== 'GET' && method !== 'HEAD'
  if (write && (pathname === '/api/users' || pathname.startsWith('/api/referrals'))) return ['signup', 15]
  if (pathname === '/api/users/whoami') return ['lookup', 30]
  if (pathname === '/api/receipt') return ['receipt', 30]
  if (write && /^\/api\/(payment|dispute|become-seller|reports)/.test(pathname)) return ['money', 30]
  if (pathname.startsWith('/api/chat')) return ['chat', 180]
  return write ? ['write', 90] : ['read', 300]
}

async function guardApi(request: NextRequest, pathname: string) {
  // Signed by the payment providers; throttling would delay settlements
  if (pathname === '/api/payment/webhook') return NextResponse.next()

  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ success: false, error: 'Request body too large' }, { status: 413 })
  }

  const [tier, limit] = apiTier(pathname, request.method)
  const rl = await rateLimit(`api:${tier}:${getClientIp(request)}`, { limit, windowSeconds: 60 })
  if (!rl.success) {
    return NextResponse.json(
      { success: false, error: 'Too many requests. Please slow down.' },
      { status: 429, headers: { 'Retry-After': String(Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000))) } },
    )
  }
  return NextResponse.next()
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname

  if (pathname.startsWith('/api/')) return guardApi(request, pathname)

  // ── Bypass: auth pages, static files, and designated error pages
  if (
    pathname.startsWith('/auth') ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/static') ||
    pathname === '/banned' ||
    pathname === '/creator/banned' ||
    pathname === '/admin/not-admin'
  ) {
    return NextResponse.next()
  }

  const authToken = request.cookies.get('__session')?.value

  const isProtectedRoute =
    pathname.startsWith('/creator') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/chat') ||
    pathname.startsWith('/dashboard')

  // ── Sync __isCreator cookie for any page that has a session token
  // This lets the BuyerNav read isCreator without a client-side Firestore call
  if (authToken && !isProtectedRoute) {
    const userData = await getUserData(authToken)
    const response = NextResponse.next()
    if (userData !== 'unavailable') {
      response.cookies.set('__isCreator', String(userData !== 'signed-out' && userData.roles.isCreator), {
        httpOnly: false,   // must be readable by client JS
        sameSite: 'lax',
        path: '/',
      })
    }
    return response
  }

  if (isProtectedRoute) {
    // No token → redirect to login with return path
    if (!authToken) {
      const loginUrl = new URL('/auth/login', request.url)
      loginUrl.searchParams.set('redirect', pathname + request.nextUrl.search)
      return NextResponse.redirect(loginUrl)
    }

    const userData = await getUserData(authToken)

    if (userData === 'unavailable') {
      // Chat checks access again in its APIs; role-gated areas wait for the database
      if (pathname.startsWith('/chat') || pathname.startsWith('/dashboard')) return NextResponse.next()
      return new NextResponse('Temporarily unavailable. Please refresh.', { status: 503 })
    }

    if (userData === 'signed-out') {
      // Invalid/expired session — clear cookies and send to login
      const response = NextResponse.redirect(
        new URL(`/auth/login?redirect=${encodeURIComponent(pathname + request.nextUrl.search)}`, request.url)
      )
      response.cookies.delete('__session')
      response.cookies.delete('__isCreator')
      return response
    }

    // Set __isCreator cookie on every protected page response too
    const isCreatorValue = String(userData.roles.isCreator)

    // Global ban applies to every protected route — check first
    if (userData.restrictions.isBanned) {
      return NextResponse.redirect(new URL('/banned', request.url))
    }

    // ── /creator/* ──────────────────────────────────────────────────────────
    if (pathname.startsWith('/creator')) {
      if (pathname === '/creator/not-creator') {
        if (userData.roles.isCreator) {
          return NextResponse.redirect(new URL('/creator', request.url))
        }
        return NextResponse.next()
      }

      if (userData.restrictions.isCreatorBanned) {
        return NextResponse.redirect(new URL('/creator/banned', request.url))
      }

      if (!userData.roles.isCreator) {
        return NextResponse.redirect(new URL('/creator/not-creator', request.url))
      }

      const res = NextResponse.next()
      res.cookies.set('__isCreator', isCreatorValue, { httpOnly: false, sameSite: 'lax', path: '/' })
      return res
    }

    // ── /admin/* ────────────────────────────────────────────────────────────
    if (pathname.startsWith('/admin')) {
      if (!userData.roles.isAdmin) {
        return NextResponse.redirect(new URL('/admin/not-admin', request.url))
      }
      const res = NextResponse.next()
      res.cookies.set('__isCreator', isCreatorValue, { httpOnly: false, sameSite: 'lax', path: '/' })
      return res
    }

    // ── /chat/* and other protected routes ──────────────────────────────────
    const res = NextResponse.next()
    res.cookies.set('__isCreator', isCreatorValue, { httpOnly: false, sameSite: 'lax', path: '/' })
    return res
  }

  // Public route — no session, clear stale __isCreator if present
  const response = NextResponse.next()
  if (request.cookies.get('__isCreator')) {
    response.cookies.delete('__isCreator')
  }
  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\..*|public).*)',
    '/api/:path*',
  ],
}