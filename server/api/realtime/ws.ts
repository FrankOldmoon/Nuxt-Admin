/**
 * Realtime voice proxy: browser  <->  this WebSocket  <->  Qwen-Omni-Realtime.
 *
 * URL: /api/realtime/ws
 *
 * The browser never sees the DashScope API key. It sends JSON realtime events
 * (session.update, input_audio_buffer.append, ...) and receives the upstream
 * events (session.created, response.audio.delta, transcripts, ...) verbatim.
 * A small `realtime:status` event is added for proxy connection state.
 *
 * Upstream (env overrides configs):
 *   DASHSCOPE_API_KEY / realtime.apiKey
 *   DASHSCOPE_REALTIME_URL / realtime.url
 *   DASHSCOPE_REALTIME_MODEL / realtime.model   (default qwen3.8-omni-flash-realtime)
 *   DASHSCOPE_REALTIME_VOICE / realtime.voice   (default Tina)
 */
import { WebSocket as UpstreamWebSocket } from 'ws'
import { loadRealtimeConfig } from '~~/server/utils/realtimeConfig'
import { enforceCourseAiAccess } from '~~/server/utils/courseGate'

interface RealtimePeerContext {
  userId?: number
  username?: string
  upstream?: UpstreamWebSocket | null
  closed?: boolean
}

interface ClientEvent {
  type?: unknown
}

/** Client -> upstream events allowed through the proxy. */
const ALLOWED_CLIENT_EVENTS = new Set([
  'session.update',
  'input_audio_buffer.append',
  'input_audio_buffer.commit',
  'input_audio_buffer.clear',
  'response.create',
  'response.cancel',
  'conversation.item.create',
  'conversation.item.delete',
  'conversation.item.truncate'
])

const MAX_MESSAGE_BYTES = 256 * 1024

function sendStatus(peer: { send: (data: string) => void }, data: Record<string, unknown>) {
  try {
    peer.send(JSON.stringify({ type: 'realtime:status', data }))
  } catch {
    // Peer already gone.
  }
}

export default defineWebSocketHandler({
  async upgrade(request) {
    const token = readSessionTokenFromRaw(request)
    const userId = token ? await verifySessionToken(token) : null
    if (!userId) {
      throw new Response('Unauthorized: Invalid or expired session, please log in again', { status: 401, statusText: 'Unauthorized' })
    }
    const user = await findUserById(userId)
    if (!user || !user.isActive || user.deletedAt) {
      throw new Response('Forbidden: Account is disabled or deleted', { status: 403, statusText: 'Forbidden' })
    }
    // Paywall: the digital human may only be used on chapters the learner may
    // read (`?pagePath=/doc/44/2352` tells the gate which chapter).
    let pagePath: string | null = null
    try {
      pagePath = new URL(request.url, 'http://localhost').searchParams.get('pagePath')
    } catch {
      pagePath = null
    }
    try {
      await enforceCourseAiAccess({ userId, pagePath })
    } catch (error: any) {
      const status = Number(error?.statusCode) || 403
      throw new Response(error?.message || 'Forbidden', {
        status,
        statusText: error?.statusMessage || 'Forbidden'
      })
    }
    request.context.userId = userId
    request.context.username = user.username
  },

  async open(peer) {
    const ctx = peer.context as RealtimePeerContext
    if (!ctx?.userId) {
      peer.close(4001, 'No user context')
      return
    }

    const cfg = await loadRealtimeConfig()
    if (!cfg.apiKey) {
      sendStatus(peer, {
        status: 'error',
        message: 'Realtime API key is not configured (set DASHSCOPE_API_KEY in .env or realtime.apiKey in configs)'
      })
      peer.close(1011, 'Realtime API key missing')
      return
    }

    let upstreamUrl: string
    try {
      const url = new URL(cfg.url)
      url.searchParams.set('model', cfg.model)
      upstreamUrl = url.toString()
    } catch {
      sendStatus(peer, { status: 'error', message: 'Invalid realtime endpoint URL' })
      peer.close(1011, 'Invalid realtime endpoint URL')
      return
    }

    let upstream: UpstreamWebSocket
    try {
      upstream = new UpstreamWebSocket(upstreamUrl, {
        headers: {
          'Authorization': `Bearer ${cfg.apiKey}`,
          'User-Agent': 'Nuxt-Admin-Realtime/1.0'
        }
      })
    } catch (error) {
      sendStatus(peer, { status: 'error', message: error instanceof Error ? error.message : 'Failed to open upstream WebSocket' })
      peer.close(1011, 'Upstream connection failed')
      return
    }
    ctx.upstream = upstream

    upstream.on('open', () => {
      if (ctx.closed) return
      sendStatus(peer, { status: 'connected', model: cfg.model, voice: cfg.voice })
    })

    upstream.on('message', (data) => {
      if (ctx.closed) return
      try {
        const raw = typeof data === 'string'
          ? data
          : Buffer.isBuffer(data)
            ? data.toString('utf8')
            : Buffer.from(data as ArrayBuffer).toString('utf8')
        peer.send(raw)
      } catch {
        // Browser peer closed; cleanup happens in `close`.
      }
    })

    upstream.on('error', (error) => {
      if (ctx.closed) return
      sendStatus(peer, { status: 'error', message: error?.message || 'Realtime upstream connection error' })
    })

    upstream.on('close', (code, reason) => {
      ctx.upstream = null
      if (ctx.closed) return
      sendStatus(peer, {
        status: 'closed',
        code,
        message: reason?.toString() || ''
      })
    })
  },

  async message(peer, message) {
    const ctx = peer.context as RealtimePeerContext
    const upstream = ctx?.upstream
    if (!ctx?.userId) return
    if (!upstream || upstream.readyState !== UpstreamWebSocket.OPEN) {
      sendStatus(peer, { status: 'error', message: 'Realtime upstream is not connected' })
      return
    }

    const text = message.text()
    if (Buffer.byteLength(text) > MAX_MESSAGE_BYTES) {
      sendStatus(peer, { status: 'error', message: 'Message is too large' })
      return
    }

    let event: ClientEvent
    try {
      event = JSON.parse(text) as ClientEvent
    } catch {
      sendStatus(peer, { status: 'error', message: 'Invalid JSON' })
      return
    }
    if (!event || typeof event.type !== 'string' || !ALLOWED_CLIENT_EVENTS.has(event.type)) {
      sendStatus(peer, { status: 'error', message: `Unsupported realtime event: ${String(event?.type)}` })
      return
    }

    try {
      upstream.send(text)
    } catch (error) {
      sendStatus(peer, { status: 'error', message: error instanceof Error ? error.message : 'Failed to send to upstream' })
    }
  },

  async close(peer) {
    const ctx = peer.context as RealtimePeerContext
    if (!ctx) return
    ctx.closed = true
    const upstream = ctx.upstream
    ctx.upstream = null
    if (upstream) {
      try {
        upstream.close()
      } catch {
        // ignore
      }
    }
  }
})
