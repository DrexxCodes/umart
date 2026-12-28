import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createSessionCookie, SESSION_MAX_AGE_SECONDS } from '@/lib/session'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { token } = body

    if (!token) {
      return NextResponse.json(
        { error: 'Token is required' },
        { status: 400 }
      )
    }

    let session: string
    try {
      session = await createSessionCookie(token)
    } catch {
      return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 })
    }

    const cookieStore = await cookies()
    cookieStore.set('__session', session, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: SESSION_MAX_AGE_SECONDS,
      path: '/',
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error setting cookies:', error)
    return NextResponse.json(
      { error: 'Failed to set cookies' },
      { status: 500 }
    )
  }
}

export async function DELETE() {
  try {
    const cookieStore = await cookies()
    cookieStore.delete('__session')
    cookieStore.delete('__isCreator')
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error clearing session cookie:', error)
    return NextResponse.json({ error: 'Failed to clear cookie' }, { status: 500 })
  }
}
