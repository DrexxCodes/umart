// lib/ai/agent.ts — one Clara turn: the model reads intent and calls a tool,
// the server decides. Pure apart from the `complete` function passed in.
import {
  checkOffer,
  extractAmounts,
  isConfirmation,
  offerReply,
  readBuyerMessage,
  validateReply,
  wantsToBuy,
} from './negotiation'
import type { Completion, ModelMessage, ModelTool } from './deepseek'

export const TOOLS: ModelTool[] = [
  {
    type: 'function',
    function: {
      name: 'submit_offer',
      description:
        'Call whenever the buyer names a price they would pay, including as a question ("can you do 80k?", "last 70"), or wants to buy at the listed price and no price has been approved yet. The server replies accepted or rejected.',
      parameters: {
        type: 'object',
        properties: { price: { type: 'number', description: 'Price in naira, e.g. 70000 for "70k"' } },
        required: ['price'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'book_order',
      description:
        'Call only when a price was already approved, you asked the buyer whether to book it, and their latest message says yes.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'off_topic',
      description:
        'Call when the message is clearly unrelated to this product or to buying it (general knowledge, homework, code, politics, jokes). Greetings, delivery, condition and location questions are on topic.',
      parameters: { type: 'object', properties: {} },
    },
  },
]

export interface TurnInput {
  productTitle: string
  listed: number
  floor: number
  /** Everything the buyer said since Clara last answered */
  buyerText: string
  /** Price approved in an EARLIER turn and not yet booked */
  approvedPrice: number | null
  system: string
  history: ModelMessage[]
  /** Other figures a reply may quote (delivery fees from the seller's FAQs etc.) */
  extraPrices: number[]
  offTopicText: string
  /** Omit to answer from the server's rules alone, with no model call */
  complete?: (messages: ModelMessage[], tools: ModelTool[]) => Promise<Completion>
}

export type TurnResult =
  | { kind: 'reply'; text: string; approvedPrice: number | null }
  | { kind: 'book'; price: number; text: string }

type Outcome = { accepted: boolean; price: number } | null

export async function runClaraTurn(input: TurnInput): Promise<TurnResult> {
  const { productTitle, listed, floor, buyerText, system, history } = input
  const before = input.approvedPrice
  let approved = before
  let outcome: Outcome = null

  const book = (price: number): TurnResult => ({ kind: 'book', price, text: offerReply.booked(price, productTitle) })

  /** Server side of submit_offer: the only place a price gets approved. */
  const submit = (raw: unknown): Record<string, unknown> => {
    const price = Math.floor(Number(raw))
    if (outcome) return { status: 'ignored', reason: 'Only one offer per message.' }
    // The model may only pass on a price the buyer really stated
    const stated = extractAmounts(buyerText, listed)
    const genuine = stated.length ? price === Math.min(...stated) : price === listed && wantsToBuy(buyerText)
    if (!genuine) return { status: 'invalid', reason: 'The buyer did not state that price. Ask for their price in figures.' }

    outcome = checkOffer(price, listed, floor)
    if (!outcome.accepted) {
      return { status: 'rejected', offer: outcome.price, instruction: 'Tell the buyer you cannot sell at that price. Do not suggest another figure.' }
    }
    approved = outcome.price
    return { status: 'accepted', price: approved, instruction: 'Tell the buyer this price is okay and ask whether you should book the order. It is not booked yet.' }
  }

  const validate = (draft: string): string | null => {
    const allowed = [listed, ...input.extraPrices]
    if (approved != null) allowed.push(approved)
    if (outcome && !outcome.accepted) allowed.push(outcome.price)
    const safe = validateReply(draft, { listed, allowed, mustInclude: outcome?.accepted ? outcome.price : undefined })
    if (!safe) return null
    const refuses = /\b(can'?t|cannot|can not|unable|not able|won'?t|sorry|too low|not possible|no fit)\b/i.test(safe)
    // A rejection has to read as one, and nothing may sound like a yes the server never gave
    if (outcome && !outcome.accepted) return refuses ? safe : null
    if (!outcome && !refuses && /\b(that works|that'?s (ok(ay)?|fine)|i can (do|accept) that|price is (ok(ay)?|fine|accepted))\b/i.test(safe)) return null
    return safe
  }

  /** Used when the model is down or says something it shouldn't. */
  const byRules = (): TurnResult => {
    if (!outcome) {
      const message = readBuyerMessage(buyerText, listed)
      if (before != null && isConfirmation(buyerText, before, listed)) return book(before)
      if (message.intent === 'offer') submit(message.amount)
      else if (message.intent === 'accept') submit(listed)
    }
    const o = outcome as Outcome
    const text = !o
      ? offerReply.other()
      : o.accepted
        ? offerReply.accepted(o.price)
        : offerReply.rejected(o.price, listed, productTitle)
    return { kind: 'reply', text, approvedPrice: approved }
  }

  if (!input.complete) return byRules()

  const messages: ModelMessage[] = [{ role: 'system', content: system }, ...history]

  try {
    for (let step = 0; step < 3; step++) {
      const res = await input.complete(messages, TOOLS)

      if (!res.toolCalls.length) {
        const safe = validate(res.content)
        return safe ? { kind: 'reply', text: safe, approvedPrice: approved } : byRules()
      }

      messages.push({ role: 'assistant', content: res.content || '', tool_calls: res.toolCalls })
      for (const call of res.toolCalls) {
        let args: { price?: unknown } = {}
        try { args = JSON.parse(call.function.arguments || '{}') } catch {}

        let result: Record<string, unknown>
        if (call.function.name === 'submit_offer') {
          result = submit(args.price)
        } else if (call.function.name === 'book_order') {
          // Needs a price the buyer was told about in an earlier turn, plus a clear yes now
          if (before != null && !outcome && isConfirmation(buyerText, before, listed)) return book(before)
          result = { status: 'not_booked', reason: approved == null ? 'No price has been approved.' : 'Ask the buyer to confirm first.' }
        } else if (call.function.name === 'off_topic' && !outcome && !extractAmounts(buyerText, listed).length) {
          return { kind: 'reply', text: input.offTopicText, approvedPrice: approved }
        } else {
          result = { status: 'ignored' }
        }
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) })
      }
    }
  } catch (err) {
    console.error('[clara] model call failed:', (err as Error).message)
  }
  return byRules()
}
