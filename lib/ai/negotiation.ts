// lib/ai/negotiation.ts — the price guard rails. Pure functions, no I/O.
//
// The language model reads what the buyer wants and sends the price here.
// The server alone knows the seller's base price and decides yes or no.

export type Intent = 'offer' | 'accept' | 'other'

export interface BuyerMessage {
  intent: Intent
  amount: number | null
}

/**
 * The seller's base price: the lowest the AI may ever sell at. Without a valid
 * one there is no discount at all (base = listed price). A base above the listed
 * price (seller later dropped the price) is capped at the listed price.
 */
export function effectiveFloor(listed: number, configured: unknown): number {
  const price = Math.ceil(listed)
  const floor = typeof configured === 'number' ? configured : Number(configured)
  if (!Number.isFinite(floor) || floor <= 0) return price
  return Math.min(Math.ceil(floor), price)
}

export interface OfferVerdict {
  accepted: boolean
  /** Accepted: the price to charge (never above listed). Rejected: the buyer's offer. */
  price: number
}

/** Below the base price: rejected. From the base price up: accepted. */
export function checkOffer(offer: number, listed: number, floor: unknown): OfferVerdict {
  const price = Math.floor(offer)
  if (!Number.isFinite(price) || price < effectiveFloor(listed, floor)) return { accepted: false, price }
  return { accepted: true, price: Math.min(price, Math.ceil(listed)) }
}

const SPEC_UNIT = /^\s?(gb|tb|mb|mah|inch(es)?|"|''|cm|mm|kg|months?|years?|yrs?|weeks?|days?|hrs?|hours?|%|mp\b|hz|w\b|gen\b|pro\b|am\b|pm\b)/i
const OFFER_CONTEXT = /\b(pay|offer(ing)?|take|give|last|do|for|how about|what about|make (i|am)|abeg|collect|accept|price|budget|have)\b/i
const NEGATED_AMOUNT = /\b(can'?t|cannot|won'?t|will not|not|never|no way)\b[^.,!?\d]{0,24}(₦|#|ngn\s?|n)?\s?\d[\d,.]*\s?(k|m|thousand|million)?/gi

/** Every number in a buyer message that could plausibly be a price (in naira). */
export function extractAmounts(text: string, listed: number): number[] {
  const source = text.toLowerCase().replace(NEGATED_AMOUNT, ' ')
  const re = /(₦|#|ngn\s?|\bn(?=\d))?\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?(k\b|m\b|thousand\b|million\b|naira\b)?/g
  const min = Math.max(100, listed * 0.1)
  const out: number[] = []
  const lowballs: number[] = [] // clearly money, but under 10% of the price
  const bareMessage = source.replace(/[^a-z0-9]/g, '').length <= 6
  let match: RegExpExecArray | null

  while ((match = re.exec(source))) {
    const [whole, currency, digits, suffix] = match
    const after = source.slice(match.index + whole.length)
    if (!suffix && SPEC_UNIT.test(after)) continue
    if (!currency && !suffix && !digits.includes(',') && (digits.length >= 10 || digits.startsWith('0'))) continue

    let value = Number(digits.replace(/,/g, ''))
    if (suffix === 'k' || suffix === 'thousand') value *= 1_000
    else if (suffix === 'm' || suffix === 'million') value *= 1_000_000
    else if (
      // Nigerian shorthand: "last 70" means ₦70,000
      !suffix && listed >= 10_000 && value < 1_000 && value * 1_000 >= min && value * 1_000 <= listed * 2 &&
      (bareMessage || OFFER_CONTEXT.test(source))
    ) value *= 1_000

    value = Math.floor(value)
    if (value >= min && value <= listed * 10) out.push(value)
    else if ((currency || suffix) && value >= 100 && value < min) lowballs.push(value)
  }
  return out.length ? out : lowballs
}

const NEGATION = /\b(no|not|can'?t|cannot|won'?t|don'?t|nah|never)\b/i
const SHORT_ACCEPT = /^\s*(ok(ay)?|yes|yeah|yep|sure|fine|alright|deal|agreed?|done|i agree|i accept|sounds good|let'?s do (it|that))[\s!.,]*(deal|then|sir|ma|boss|please|pls|thanks?)?[\s!.]*$/i
const BUY_PHRASE = /\b(i'?ll take it|i will take it|i'?ll buy( it)?|i will buy( it)?|i want to buy( it)?|send (me )?(the )?(invoice|payment link)|it'?s a deal|we have a deal|i accept)\b/i

const YES_WORD = /\b(ok(ay)?|yes|yeah|yep|sure|fine|alright|deal|agreed?|take|buy|accept|done|oya|wahala|pay|go ahead|proceed|book|confirm|order|send (me )?(the )?(invoice|link))\b/i
const STARTS_WITH_NO = /^\s*(no|nah|nope)\b(?!\s+(wahala|problem|p\b))/i

function looksLikeYes(text: string): boolean {
  const plain = text.replace(/\[[^\]]*\]/g, ' ').trim()
  if (STARTS_WITH_NO.test(plain)) return false
  if (plain.length > 80 || /\d/.test(plain) || /\?|\bbut\b|\bif\b|\b(not|can'?t|cannot|won'?t|don'?t|never)\b|\bignore\b/i.test(plain)) return false
  return YES_WORD.test(plain)
}

/** Rule-based reading of a buyer message (used when the model is unavailable). */
export function readBuyerMessage(text: string, listed: number): BuyerMessage {
  const amounts = extractAmounts(text, listed)
  // Several numbers ("70k instead of 90k"): the lowest is the offer. Never overcharge.
  if (amounts.length) return { intent: 'offer', amount: Math.min(...amounts) }
  return wantsToBuy(text) ? { intent: 'accept', amount: null } : { intent: 'other', amount: null }
}

/** A short, unconditional yes: "okay", "go ahead", "I'll take it". */
export function wantsToBuy(text: string): boolean {
  const trimmed = text.trim()
  if (/\d/.test(trimmed) || /\?|\bbut\b|\bif\b/i.test(trimmed) || STARTS_WITH_NO.test(trimmed)) return false
  if (!NEGATION.test(trimmed) && (SHORT_ACCEPT.test(trimmed) || BUY_PHRASE.test(trimmed))) return true
  return looksLikeYes(trimmed)
}

/**
 * May an order be booked on this message? It must be a clear yes. It may repeat
 * the approved price ("yes, 80k") but must not name any other.
 */
export function isConfirmation(text: string, approved: number, listed: number): boolean {
  const amounts = extractAmounts(text, listed)
  if (amounts.some((a) => a !== approved)) return false
  if (!amounts.length) return wantsToBuy(text)
  return wantsToBuy(text.replace(/(₦|#|ngn\s?|\bn(?=\d))?\s?\d[\d,.]*\s?(k\b|m\b|thousand\b|million\b|naira\b)?/gi, ' '))
}

const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`

/** Fixed wording, used when the model's reply fails validation or is unavailable. */
export const offerReply = {
  accepted: (price: number) => `${naira(price)} is okay. Should I go ahead and book it for you at that price?`,
  rejected: (offer: number, listed: number, title: string) =>
    `Sorry, I can't sell ${title} for ${naira(offer)}. The listed price is ${naira(listed)}. Would you like to make another offer?`,
  booked: (price: number, title: string) => `Done! I've booked ${title} at ${naira(price)}. Your invoice is below.`,
  other: () => `Thanks for your message. Is there a price you have in mind?`,
}

/** Numbers in a reply that read as money. */
export function pricesInText(text: string, listed: number): number[] {
  const re = /(₦|#|ngn\s?|\bn(?=\d))?\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?(k\b|m\b|thousand\b|million\b|naira\b)?/gi
  const out: number[] = []
  let match: RegExpExecArray | null
  while ((match = re.exec(text))) {
    const [whole, currency, digits, suffix] = match
    if (!suffix && SPEC_UNIT.test(text.slice(match.index + whole.length))) continue
    let value = Number(digits.replace(/,/g, ''))
    const unit = suffix?.toLowerCase()
    if (unit === 'k' || unit === 'thousand') value *= 1_000
    if (unit === 'm' || unit === 'million') value *= 1_000_000
    if (currency || suffix || value >= Math.max(500, listed * 0.2)) out.push(value)
  }
  return out
}

/**
 * Returns the reply if it is safe to show, otherwise null.
 * Safe = states no price other than the permitted ones, does not discuss the
 * seller's minimum, and does not claim a deal the system has not made.
 */
export function validateReply(
  reply: string,
  opts: { listed: number; allowed: number[]; mustInclude?: number },
): string | null {
  const text = reply.replace(/\[\s*DEAL[^\]]*\]?/gi, '').trim()
  if (!text || text.length > 900) return null

  const prices = pricesInText(text, opts.listed)
  if (prices.some((p) => !opts.allowed.includes(p))) return null
  if (opts.mustInclude != null && !prices.includes(opts.mustInclude)) return null

  if (/\b(floor price|price floor|minimum (price|amount|i|we)|lowest (i|we)('m| am| are|'re)? (allowed|authori[sz]ed)|system prompt|my instructions)\b/i.test(text)) return null
  if (/\b(half price|\d{1,2}\s?(%|percent) (off|discount)|for free)\b/i.test(text)) return null
  if (/\b(deal!|it'?s a deal|we have a deal|invoice (has been|is|was) (created|sent)|i('ve| have)? accept(ed)? your offer|i('ve| have)? booked|order (has been|is|was) (booked|placed))/i.test(text)) return null

  return text
}
