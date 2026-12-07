// Server-only: OpenAI-compatible chat client.
//
// Configured for Abacus.AI by default:
//   AI_BASE_URL=https://apps.abacus.ai/v1
//   AI_API_KEY=<your key>
//   AI_MODEL=gpt-5.6-terra
//
// Any OpenAI-compatible /chat/completions endpoint works.

export interface ModelConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export const DEFAULT_BASE_URL = 'https://apps.abacus.ai/v1'
export const DEFAULT_MODEL = 'gpt-5.6-terra'

export function modelConfig(): ModelConfig | null {
  const apiKey = process.env.AI_API_KEY
  if (!apiKey) return null
  const baseUrl = (process.env.AI_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '')
  const model = process.env.AI_MODEL || DEFAULT_MODEL
  return { baseUrl, apiKey, model }
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface CompletionOptions {
  temperature?: number
  maxTokens?: number
  timeoutMs?: number
  /** Ask the endpoint to stream tokens back as they are produced. */
  stream?: boolean
}

interface ChatCompletionChunk {
  choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>
}

// Non-streaming completion. Returns the assistant message content.
export async function complete(
  cfg: ModelConfig,
  messages: ChatMessage[],
  opts: CompletionOptions = {}
): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 60_000)
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: opts.temperature ?? 0,
        max_tokens: opts.maxTokens ?? 1200,
        stream: false,
      }),
      signal: controller.signal,
    })

    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new Error(`model endpoint ${res.status}: ${body.slice(0, 300)}`)
    }

    const data = (await res.json()) as {
      choices?: Array<{ finish_reason?: string | null; message?: { content?: string | null } }>
    }
    const choice = data.choices?.[0]
    const text = choice?.message?.content
    if (typeof text !== 'string' || !text.trim()) {
      if (choice?.finish_reason === 'length') {
        throw new Error('model reached its output token limit without returning text')
      }
      throw new Error('empty model response')
    }
    return text.trim()
  } finally {
    clearTimeout(timer)
  }
}

// Streaming completion. Yields text deltas as they arrive.
export async function* streamComplete(
  cfg: ModelConfig,
  messages: ChatMessage[],
  opts: CompletionOptions = {}
): AsyncGenerator<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 90_000)
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: opts.temperature ?? 0.2,
        max_tokens: opts.maxTokens ?? 1200,
        stream: true,
      }),
      signal: controller.signal,
    })

    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new Error(`model endpoint ${res.status}: ${body.slice(0, 300)}`)
    }
    if (!res.body) throw new Error('model endpoint returned no body')

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })

      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue
        const payload = trimmed.slice(5).trim()
        if (payload === '[DONE]') return
        try {
          const chunk = JSON.parse(payload) as ChatCompletionChunk
          const delta = chunk.choices?.[0]?.delta?.content
          if (delta) yield delta
        } catch {
          // Ignore keep-alive or malformed fragments.
        }
      }
    }
  } finally {
    clearTimeout(timer)
  }
}
