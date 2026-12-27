import { NextResponse } from 'next/server'

// Removed: this endpoint trusted a client-supplied `x-user-id` header, so anyone
// could create records as any user. Nothing in the app calls it; invoices are
// created through /api/payment/create.
export async function POST() {
  return NextResponse.json({ success: false, error: 'Gone' }, { status: 410 })
}
