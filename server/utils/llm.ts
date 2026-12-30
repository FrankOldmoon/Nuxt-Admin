import type { AgentMessage, AgentModelTurn } from '../core/agent'
import { ModelGateway, createOpenAiCompatibleProvider } from '../core/modelGateway'
import { getConfigValue } from './configs'

/**
 * Shared LLM call logic: config reading and SSE parsing kept consistent with server/api/llm/ws.ts.
 * - loadLlmConfig: read all LLM-related configs table fields in one pass
 * - parseSseLine: parse a single SSE `data: ...` line into a JSON chunk (or null for [DONE])
 * - extractDelta: extract the incremental content text from an OpenAI-style chunk
 * - runLlmChatSync: non-streaming call, returns the full content (for the /api/llm/chat HTTP fallback)
 *
 * All entry points must perform user authentication before using the functions exported
 * from this file; this module does not authenticate.
 */

interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string | Array<{ type: 'text', text: string } | { type: 'image_url', image_url: { url: string } }>
}

interface ChatRequest {
  messages: ChatMessage[]
  model?: string
  temperature?: number
  maxTokens?: number
  /** Extra top-level fields merged into the upstream request body (e.g. vendor thinking flags). */
  extraBody?: Record<string, unknown>
  signal?: AbortSignal
}

interface TurnRequest {
  messages: AgentMessage[]
  tools?: unknown[]
  model?: string
  temperature?: number
  maxTokens?: number
}

/**
 * Read a non-empty env var. Env values take precedence over the database so
 * deployments can inject credentials (e.g. LLM_API_KEY) without storing them
 * in the configs table.
 */
function readEnv(name: string): string | undefined {
  const value = process.env[name]?.trim()
  return value || undefined
}

/**
 * Some OpenAI-compatible gateways (e.g. Tencent MaaS) intermittently reject a
 * valid tool-calling request with `400001 internal MaaS component`. The same
 * request succeeds on retry, so transient upstream/tool errors are retried
 * while genuine validation errors (401/403/404/regular 400) are not.
 */
function isRetryableModelError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  if (/timed out|ECONNRESET|ETIMEDOUT|socket hang up|fetch failed/i.test(message)) return true
  if (/internal MaaS component|400001/i.test(message)) return true
  const status = Number(/Upstream API error \((\d+)\)/.exec(message)?.[1])
  return [408, 409, 425, 429, 500, 502, 503, 504].includes(status)
}

function modelRetries(): number {
  const configured = Number(process.env.LLM_RETRIES)
  return Number.isFinite(configured) && configured >= 0 ? Math.floor(configured) : 7
}

/** Load all LLM configs in one pass and return a typed bag (env overrides DB). */
export async function loadLlmConfig() {
  const [dbApiKey, dbBaseUrl, dbModel, temperature, maxTokens, systemPrompt] = await Promise.all([
    getConfigValue<string>('llm.apiKey', ''),
    getConfigValue<string>('llm.baseUrl', 'https://api.openai.com/v1'),
    getConfigValue<string>('llm.model', 'gpt-4o-mini'),
    getConfigValue<number>('llm.temperature', 0.7),
    getConfigValue<number>('llm.maxTokens', 2048),
    getConfigValue<string>('llm.systemPrompt', 'You are a helpful assistant.')
  ])
  const apiKey = readEnv('LLM_API_KEY') ?? dbApiKey
  const baseUrl = readEnv('LLM_BASE_URL') ?? dbBaseUrl
  const model = readEnv('LLM_MODEL') ?? dbModel
  return { apiKey, baseUrl, model, temperature, maxTokens, systemPrompt }
}

/** Parse a single SSE `data:` line into an OpenAI-style chunk object. */
export function parseSseLine(line: string): Record<string, unknown> | null {
  const trimmed = line.trim()
  if (!trimmed.startsWith('data:')) return null
  const payload = trimmed.slice(5).trim()
  if (payload === '[DONE]') return null
  try {
    return JSON.parse(payload) as Record<string, unknown>
  } catch {
    return null
  }
}

/** Extract the delta content text from an OpenAI-compatible chunk. */
export function extractDelta(chunk: Record<string, unknown>): string {
  const choices = chunk.choices
  if (!Array.isArray(choices) || choices.length === 0) return ''
  const first = choices[0] as Record<string, unknown>
  const delta = first.delta as Record<string, unknown> | undefined
  if (typeof delta?.content === 'string') return delta.content
  const message = first.message as Record<string, unknown> | undefined
  if (typeof message?.content === 'string') return message.content
  return ''
}

/**
 * Complete non-streaming (and WebSocket-free) LLM call.
 * Behavior: still requests stream:true upstream, receives SSE and concatenates all deltas
 * into the final text; this works even if the upstream disables the non-streaming endpoint,
 * and for the caller it's still a one-shot Promise<string>.
 */
export async function runLlmChatSync(req: ChatRequest): Promise<string> {
  const cfg = await loadLlmConfig()
  if (!cfg.apiKey) {
    throw new Error('LLM API key is not configured (set LLM_API_KEY in .env or llm.apiKey in configs)')
  }
  const messages: ChatMessage[] = [...req.messages]
  const hasSystem = messages.some(m => m.role === 'system')
  if (!hasSystem && cfg.systemPrompt) {
    messages.unshift({ role: 'system', content: cfg.systemPrompt })
  }
  const body = {
    ...(req.extraBody ?? {}),
    model: req.model || cfg.model,
    messages,
    temperature: req.temperature ?? cfg.temperature,
    max_tokens: req.maxTokens ?? cfg.maxTokens,
    stream: true
  }
  const url = `${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`
  const upstream = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${cfg.apiKey}`
    },
    body: JSON.stringify(body),
    signal: req.signal
  })
  if (!upstream.ok) {
    const errText = await upstream.text()
    throw new Error(`Upstream API error (${upstream.status}): ${errText}`)
  }
  if (!upstream.body) {
    throw new Error('Upstream returned no body')
  }
  const reader = upstream.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let fullContent = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      const chunk = parseSseLine(line)
      if (chunk === null) {
        if (line.trim().startsWith('data: [DONE]')) return fullContent
        continue
      }
      const delta = extractDelta(chunk)
      if (delta) fullContent += delta
    }
  }
  if (buffer.trim()) {
    const chunk = parseSseLine(buffer)
    if (chunk) {
      const delta = extractDelta(chunk)
      if (delta) fullContent += delta
    }
  }
  return fullContent
}

/**
 * One non-streaming assistant turn for tool calling, executed through the
 * provider-independent Model Gateway (timeout, retry, usage accounting).
 */
export async function runLlmChatTurn(req: TurnRequest): Promise<AgentModelTurn> {
  const cfg = await loadLlmConfig()
  if (!cfg.apiKey) {
    throw new Error('LLM API key is not configured (set LLM_API_KEY in .env or llm.apiKey in configs)')
  }
  const messages: AgentMessage[] = [...req.messages]
  const hasSystem = messages.some(message => message.role === 'system')
  if (!hasSystem && cfg.systemPrompt) {
    messages.unshift({ role: 'system', content: cfg.systemPrompt })
  }

  const model = req.model || cfg.model
  const gateway = new ModelGateway({
    providers: [createOpenAiCompatibleProvider({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey })],
    retries: modelRetries(),
    retryOn: isRetryableModelError,
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS ?? 60_000),
    pricing: {
      [model]: {
        promptPer1kUsd: Number(process.env.LLM_PRICE_PROMPT_PER_1K ?? 0),
        completionPer1kUsd: Number(process.env.LLM_PRICE_COMPLETION_PER_1K ?? 0)
      }
    }
  })

  const completion = await gateway.complete({
    messages,
    tools: req.tools,
    model,
    temperature: req.temperature ?? cfg.temperature,
    maxTokens: req.maxTokens ?? cfg.maxTokens
  })

  return {
    content: completion.content,
    toolCalls: completion.toolCalls ?? [],
    usage: completion.usage,
    costUsd: completion.costUsd,
    model: completion.model,
    provider: completion.provider
  }
}

/**
 * Connectivity check: call the /models endpoint with the configured apiKey/baseUrl to
 * verify the upstream is reachable and authentication works. If the gateway does not
 * expose /models, fall back to a one-token chat call.
 */
export async function testLlmConnection(): Promise<{ ok: boolean, message: string, modelCount?: number }> {
  const cfg = await loadLlmConfig()
  if (!cfg.apiKey) {
    return { ok: false, message: 'LLM API key is not configured (set LLM_API_KEY in .env or llm.apiKey in configs)' }
  }
  const baseUrl = cfg.baseUrl.replace(/\/$/, '')
  try {
    const upstream = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${cfg.apiKey}` }
    })
    if (upstream.ok) {
      let modelCount: number | undefined
      try {
        const json = await upstream.json() as { data?: unknown[] }
        modelCount = Array.isArray(json.data) ? json.data.length : undefined
      } catch { /* body not JSON — still reachable */ }
      return {
        ok: true,
        message: `Connection OK (${baseUrl})${modelCount !== undefined ? ` · ${modelCount} models` : ''}`
      }
    }

    const errText = (await upstream.text()).slice(0, 500)
    // Some OpenAI-compatible gateways (e.g. Tencent TokenHub) do not expose
    // /models; fall back to a minimal chat call so the test still works.
    if (upstream.status !== 404 && upstream.status !== 405) {
      return { ok: false, message: `Upstream returned HTTP ${upstream.status}: ${errText}` }
    }

    const chat = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${cfg.apiKey}`
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: 1,
        stream: false
      })
    })
    if (chat.ok) {
      return { ok: true, message: `Connection OK (${baseUrl} · chat endpoint)` }
    }
    const chatErr = (await chat.text()).slice(0, 500)
    return { ok: false, message: `Upstream returned HTTP ${chat.status}: ${chatErr}` }
  } catch (e: unknown) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) }
  }
}
