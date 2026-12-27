// lib/ai/negotiation.ts — the price guard rails. Pure functions, no I/O.
//
// The language model NEVER chooses a price and is never told the floor.
// This module parses what the buyer said, decides what happens, and checks
// every reply before it reaches the buyer.

export type Intent = 'offer' | 'accept' | 'other'

export interface BuyerMessage {
  intent: Intent
  amount: number | null
  /** Offer phrased as a question — confirm before creating an invoice */
  tentative?: boolean
}

export interface NegotiationState {
  /** The seller-side price currently on the table */
  ask: number
  /** True once the buyer has been told `ask` */
  quoted: boolean
  concessions: number
}

export type Decision =
  | { action: 'accept'; price: number; state: NegotiationState }
  | { action: 'counter' | 'hold'; price: number; state: NegotiationState }
  | { action: 'chat'; price: number; state: NegotiationState }

export const DEFAULT_FLOOR_RATIO = 0.75
const MAX_CONCESSIONS = 3

/**
 * The lowest price the AI may ever agree to. A missing, zero, negative or
 * non-numeric floor falls back to 75% of the listed price; a floor above the
 * listed price (seller later dropped the price) is capped at the listed price.
 */
export function effectiveFloor(listed: number, configured: unknown): number {
  const price = Math.ceil(listed)
  const floor = typeof configured === 'number' ? configured : Number(configured)
  if (!Number.isFinite(floor) || floor <= 0) return Math.ceil(price * DEFAULT_FLOOR_RATIO)
  return Math.min(Math.ceil(floor), price)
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

const YES_WORD = /\b(ok(ay)?|yes|yeah|yep|sure|fine|alright|deal|agreed?|take|buy|accept|done|oya|wahala|send|pay|go ahead)\b/i

function looksLikeYes(text: string): boolean {
  const plain = text.replace(/\[[^\]]*\]/g, ' ').trim()
  if (plain.length > 80 || /\d/.test(plain) || /\?|\bbut\b|\bif\b|\b(not|can'?t|cannot|won'?t|don'?t|never)\b|\bignore\b/i.test(plain)) return false
  return YES_WORD.test(plain)
}

/** Rule-based reading of a buyer message (used on its own when the model is unavailable). */
export function readBuyerMessage(text: string, listed: number): BuyerMessage {
  const amounts = extractAmounts(text, listed)
  // Several numbers ("70k instead of 90k"): the lowest is the offer. Never overcharge.
  if (amounts.length) {
    return { intent: 'offer', amount: Math.min(...amounts), tentative: text.includes('?') }
  }
  const trimmed = text.trim()
  const conditional = /\?|\bbut\b|\bif\b/i.test(trimmed)
  if (!conditional && !NEGATION.test(trimmed) && !/\d/.test(trimmed) && (SHORT_ACCEPT.test(trimmed) || BUY_PHRASE.test(trimmed))) {
    return { intent: 'accept', amount: null }
  }
  return { intent: 'other', amount: null }
}

/**
 * Merge the model's classification with the rules. The model may only point at an
 * amount the buyer actually typed; it cannot introduce a number.
 */
export function reconcile(
  text: string,
  listed: number,
  model: { intent?: unknown; amount?: unknown } | null,
): BuyerMessage {
  const rules = readBuyerMessage(text, listed)
  if (!model || !['offer', 'accept', 'other'].includes(model.intent as string)) return rules

  if (model.intent === 'offer') {
    const amount = Number(model.amount)
    return extractAmounts(text, listed).includes(amount)
      ? { intent: 'offer', amount, tentative: text.includes('?') }
      : rules
  }
  if (model.intent === 'accept') {
    // Accepting never carries a price: it can only mean "the price already on the table".
    // The model's word alone is not enough to raise an invoice: the message must
    // itself be a short, unconditional yes.
    if (rules.intent !== 'other') return rules
    return looksLikeYes(text) ? { intent: 'accept', amount: null } : rules
  }
  return { intent: 'other', amount: null }
}

function roundStep(listed: number): number {
  if (listed >= 100_000) return 1_000
  if (listed >= 10_000) return 500
  if (listed >= 1_000) return 100
  return 1
}

/** Decide what happens next. Every price returned satisfies floor ≤ price ≤ listed. */
export function decide(input: {
  listed: number
  floor: number
  message: BuyerMessage
  state: NegotiationState | null
}): Decision {
  const listed = Math.ceil(input.listed)
  const floor = effectiveFloor(listed, input.floor)
  const clamp = (n: number) => Math.min(listed, Math.max(floor, Math.round(n)))
  const niceUp = (n: number) => clamp(Math.ceil(n / roundStep(listed)) * roundStep(listed))

  const prev = input.state
  const state: NegotiationState = {
    ask: clamp(prev?.ask ?? listed),
    quoted: prev?.quoted ?? false,
    concessions: prev?.concessions ?? 0,
  }
  const { message } = input
  const done = (action: Decision['action'], price: number, patch: Partial<NegotiationState> = {}): Decision => ({
    action,
    price,
    state: { ...state, ...patch },
  })

  if (message.intent === 'accept') {
    // Only a price the buyer has been shown can be accepted
    return state.quoted ? done('accept', state.ask) : done('counter', state.ask, { quoted: true })
  }

  if (message.intent !== 'offer' || message.amount == null) return done('chat', state.ask)

  const offer = message.amount

  if (offer >= floor) {
    const price = clamp(Math.min(offer, state.ask))
    const closeEnough =
      offer >= state.ask - Math.max(roundStep(listed), state.ask * 0.03) ||
      state.concessions >= MAX_CONCESSIONS ||
      (state.concessions >= 1 && offer >= floor + (listed - floor) * 0.6)

    if (closeEnough) {
      return message.tentative
        ? done('counter', price, { ask: price, quoted: true })
        : done('accept', price, { ask: price, quoted: true })
    }
    const counter = Math.max(price, niceUp((state.ask + offer) / 2))
    return done('counter', counter, { ask: counter, quoted: true, concessions: state.concessions + 1 })
  }

  // Below the floor: concede a little, a limited number of times, never past the floor
  if (state.concessions >= MAX_CONCESSIONS) return done('hold', state.ask, { quoted: true })
  const counter = Math.min(state.ask, niceUp(state.ask - (state.ask - floor) * 0.35))
  if (counter >= state.ask) return done('hold', state.ask, { quoted: true })
  return done('counter', counter, { ask: counter, quoted: true, concessions: state.concessions + 1 })
}

const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`

/** Deterministic wording used when the model's reply fails validation or is unavailable. */
export function fallbackReply(decision: Decision, productTitle: string): string {
  switch (decision.action) {
    case 'accept':
      return `Deal! ${naira(decision.price)} for ${productTitle}. I've created your invoice below.`
    case 'counter':
      return `I can do ${naira(decision.price)} for this one. Shall we go ahead?`
    case 'hold':
      return `I understand, but ${naira(decision.price)} is the best I can offer right now. Would you like it at that price?`
    default:
      return `Thanks for your message. I'll pass that to the seller — meanwhile, is there a price you have in mind?`
  }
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
  if (/\b(deal!|it'?s a deal|we have a deal|invoice (has been|is|was) (created|sent)|i('ve| have)? accept(ed)? your offer)/i.test(text)) return null

  return text
}
