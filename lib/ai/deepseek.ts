// lib/ai/deepseek.ts — minimal client for DeepSeek's OpenAI-compatible API.
const BASE_URL = 'https://api.deepseek.com'

export interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export type ModelMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export interface ModelTool {
  type: 'function'
  function: { name: string; description: string; parameters: Record<string, unknown> }
}

export interface Completion {
  content: string
  toolCalls: ToolCall[]
}

/** `clara_use=0` stops all DeepSeek requests. Absent or anything else means on. */
export const claraUsesModel = () => process.env.clara_use?.trim() !== '0'

export async function deepseekChat(
  messages: ModelMessage[],
  tools: ModelTool[] = [],
  opts: { maxTokens?: number; temperature?: number } = {},
): Promise<Completion> {
  if (!claraUsesModel()) throw new Error('DeepSeek is turned off (clara_use=0)')
  const apiKey = process.env.DEEPSEEK_API_KEY
  if (!apiKey) throw new Error('DEEPSEEK_API_KEY is not set')

  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: process.env.DEEPSEEK_MODEL || 'deepseek-flash',
      messages,
      stream: false,
      thinking: { type: 'disabled' }, // chat replies need speed, not long reasoning
      max_tokens: opts.maxTokens ?? 350,
      temperature: opts.temperature ?? 0.5,
      ...(tools.length ? { tools } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  })

  if (!res.ok) {
    throw new Error(`DeepSeek ${res.status}: ${(await res.text()).slice(0, 200)}`)
  }
  const message = (await res.json()).choices?.[0]?.message
  return { content: message?.content ?? '', toolCalls: message?.tool_calls ?? [] }
}
