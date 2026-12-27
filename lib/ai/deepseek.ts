// lib/ai/deepseek.ts — minimal client for DeepSeek's OpenAI-compatible API.
const BASE_URL = 'https://api.deepseek.com'

export interface ChatTurn {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export async function deepseekChat(
  messages: ChatTurn[],
  opts: { json?: boolean; maxTokens?: number; temperature?: number } = {},
): Promise<string> {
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
      temperature: opts.temperature ?? 0.6,
      ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  })

  if (!res.ok) {
    throw new Error(`DeepSeek ${res.status}: ${(await res.text()).slice(0, 200)}`)
  }
  const data = await res.json()
  return data.choices?.[0]?.message?.content ?? ''
}
