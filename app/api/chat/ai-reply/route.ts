import { NextResponse } from 'next/server'

// The AI turn now runs server-side only (lib/ai/negotiator.ts), triggered by
// /api/chat/send. This public endpoint let anyone drive the AI in any chat.
export async function POST() {
  return NextResponse.json({ success: false, error: 'Gone' }, { status: 410 })
}
