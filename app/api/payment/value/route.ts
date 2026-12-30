import { NextRequest, NextResponse } from 'next/server'
import { adminAuth } from '@/lib/firebase-admin'
import { confirmValue } from '@/lib/confirmation'

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const token = authHeader.substring(7)
    let decodedToken

    try {
      decodedToken = await adminAuth.verifyIdToken(token)
    } catch (error: any) {
      return NextResponse.json(
        { success: false, error: 'Invalid or expired token' },
        { status: 401 }
      )
    }

    const buyerId = decodedToken.uid
    const { refId } = await req.json()

    if (!refId) {
      return NextResponse.json(
        { success: false, error: 'Missing reference ID' },
        { status: 400 }
      )
    }

    const result = await confirmValue(refId, buyerId)
    if (result.error) {
      return NextResponse.json({ success: false, error: result.error }, { status: result.status })
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Value received confirmed successfully',
      },
      { status: 200 }
    )
  } catch (error: any) {
    console.error('Error confirming value received:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to confirm value received',
      },
      { status: 500 }
    )
  }
}