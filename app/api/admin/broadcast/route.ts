// POST: send a push to buyers, sellers or both. PUT: one-off enrolment of devices registered earlier.
import { NextRequest, NextResponse } from 'next/server'
import { adminDb, adminMessaging } from '@/lib/firebase-admin'
import { requireUid } from '@/lib/require-user'
import { TOPICS, joinTopic } from '@/lib/push-topics'

const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status })

async function isAdmin(req: NextRequest) {
  const uid = await requireUid(req)
  return !!uid && (await adminDb.collection('users').doc(uid).get()).data()?.roles?.isAdmin === true
}

export async function POST(req: NextRequest) {
  try {
    if (!(await isAdmin(req))) return fail('Admin access required', 403)

    const { title, body, url = '/', buyers, sellers } = await req.json()
    if (typeof title !== 'string' || !title.trim() || title.length > 80) return fail('Add a title (up to 80 characters)', 400)
    if (typeof body !== 'string' || !body.trim() || body.length > 240) return fail('Add a message (up to 240 characters)', 400)
    if (typeof url !== 'string' || !/^\/(?![/\\])/.test(url)) return fail('The link must be a page in the app, e.g. /categories', 400)
    if (!buyers && !sellers) return fail('Choose who should receive it', 400)

    // One message whatever the audience size; a condition avoids double delivery
    const target = buyers && sellers
      ? { condition: `'${TOPICS.buyers}' in topics || '${TOPICS.sellers}' in topics` }
      : { topic: buyers ? TOPICS.buyers : TOPICS.sellers }

    await adminMessaging.send({
      ...target,
      data: { title: title.trim(), body: body.trim(), url, tag: `broadcast_${Date.now()}` },
      webpush: { headers: { Urgency: 'high', TTL: '86400' } },
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[broadcast]', error)
    return fail('Failed to send', 500)
  }
}

export async function PUT(req: NextRequest) {
  try {
    if (!(await isAdmin(req))) return fail('Admin access required', 403)

    // Reads only the users who have a device registered
    const users = await adminDb.collection('users').where('fcmTokens', '!=', []).select('fcmTokens', 'roles').get()
    const groups = { buyers: [] as string[], sellers: [] as string[] }
    for (const doc of users.docs) {
      const { fcmTokens = [], roles } = doc.data()
      groups[roles?.isCreator ? 'sellers' : 'buyers'].push(...fcmTokens)
    }
    for (const [name, tokens] of Object.entries(groups)) {
      for (let i = 0; i < tokens.length; i += 1000) await joinTopic(tokens.slice(i, i + 1000), name === 'sellers')
    }
    return NextResponse.json({ success: true, devices: groups.buyers.length + groups.sellers.length })
  } catch (error) {
    console.error('[broadcast/enrol]', error)
    return fail('Failed to add devices', 500)
  }
}
