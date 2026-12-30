// lib/receipt-privacy.ts — the receipt link needs no login, so buyer details are
// masked on the server unless the viewer is the buyer or seller of that order.
import { cookies } from 'next/headers'
import { verifySession } from './session'

interface BuyerDetails {
  buyerName: string | null
  buyerEmail: string | null
  buyerPhone: string | null
}

// Fixed-length dots, so the mask doesn't give away how long the value is
const DOTS = '••••'

const maskName = (name: string) =>
  name.trim().split(/\s+/).map((part) => `${part[0]}${DOTS}`).join(' ')

const maskEmail = (email: string) => {
  const [local, domain] = email.split('@')
  return domain ? `${local[0] ?? ''}${DOTS}@${domain}` : DOTS
}

const maskPhone = (phone: string) => `${DOTS}${DOTS}${String(phone).slice(-2)}`

/** The signed-in user, from the session cookie. Null when signed out or expired. */
async function viewerId(): Promise<string | null> {
  const session = (await cookies()).get('__session')?.value
  if (!session) return null
  try {
    return (await verifySession(session)).uid
  } catch {
    return null
  }
}

export async function protectBuyer<T extends BuyerDetails>(
  data: T,
  owner: { buyerId?: string; sellerId?: string },
): Promise<T & { masked: boolean }> {
  const uid = await viewerId()
  if (uid && (uid === owner.buyerId || uid === owner.sellerId)) return { ...data, masked: false }

  return {
    ...data,
    buyerName: data.buyerName ? maskName(data.buyerName) : null,
    buyerEmail: data.buyerEmail ? maskEmail(data.buyerEmail) : null,
    buyerPhone: data.buyerPhone ? maskPhone(data.buyerPhone) : null,
    masked: true,
  }
}
