import { createConnection } from 'node:net'
import { isDeepStrictEqual } from 'node:util'
import { readFrames, sendFrame } from '../core/chatWire'
import type { AgentAuditEvent, AgentLoopResult, AgentMessage, AgentModel, AgentToolCall, AgentToolDescriptor } from '../core/agent'

interface Turn {
  messages: AgentMessage[]
  tools: AgentToolDescriptor[]
  model: AgentModel
  execute(name: string, args: unknown): Promise<unknown>
  audit(event: AgentAuditEvent): Promise<void>
  pendingCalls?: AgentToolCall[]
  confirmations?: { approved?: ReadonlySet<string>, rejected?: ReadonlySet<string> }
}

interface Request {
  method: string
  params?: { messages?: AgentMessage[], withTools?: boolean, name?: string, args?: unknown, callId?: string }
  result?: AgentLoopResult
}

export async function runWorkerTurn(turn: Turn): Promise<AgentLoopResult> {
  const socket = createConnection(process.env.SMS_CHAT_SOCKET || '/run/sms-chat-worker.sock')
  const frames = readFrames(socket)
  const allowed = new Map(turn.tools.map(tool => [tool.name, tool]))
  // Only decisions loaded from the authenticated approval endpoint reach this function.
  const approved = turn.confirmations?.approved ?? new Set<string>()
  const rejected = turn.confirmations?.rejected ?? new Set<string>()
  const issued = new Map<string, AgentToolCall>()
  const approvedCalls = new Map((turn.pendingCalls ?? []).filter(c => approved.has(c.id)).map(c => [c.id, c]))
  if (turn.pendingCalls?.length) {
    for (const c of turn.messages.findLast(m => m.role === 'assistant')?.tool_calls ?? []) issued.set(c.id, c)
  }
  let turns = 0
  let calls = 0
  let framesSeen = 0
  const timer = setTimeout(() => socket.destroy(new Error('Chat API timeout')), 10 * 60_000)
  try {
    sendFrame(socket, { messages: turn.messages, tools: turn.tools, pendingCalls: turn.pendingCalls,
      approved: [...approved], rejected: [...rejected] })
    for await (const frame of frames) {
      const msg = frame as Request
      if (++framesSeen > 48) throw new Error('Chat request limit exceeded')
      if (msg.method === 'turn.complete' && msg.result && Array.isArray(msg.result.messages)
          && ['completed','failed','pending_confirmation'].includes(msg.result.status)) {
        if (msg.result.status === 'pending_confirmation' && !msg.result.pending.every(c =>
          allowed.has(c.function.name) && isDeepStrictEqual(c, issued.get(c.id)))) {
          throw new Error('Unrecognized approval request')
        }
        return msg.result
      }
      const params = msg.params ?? {}
      const name = params.name ?? ''
      const callId = params.callId ?? ''
      if (msg.method === 'model.turn' && Array.isArray(params.messages) && ++turns <= 9) {
        const reply = await turn.model(params.messages, params.withTools ? turn.tools : [])
        issued.clear()
        for (const c of reply.toolCalls ?? []) issued.set(c.id, c)
        sendFrame(socket, { value: reply })
        continue
      }
      const tool = allowed.get(name)
      const entry = { toolId: name, callId, moduleId: tool?.moduleId, riskLevel: tool?.riskLevel }
      if (msg.method === 'tools.denied') {
        await turn.audit({ ...entry, outcome: 'denied' })
        sendFrame(socket, { value: null })
        continue
      }
      if (msg.method !== 'tools.call' || ++calls > 24) throw new Error('Unknown or excessive Chat API request')
      const call = issued.get(callId)
      issued.delete(callId)
      const matches = (c?: AgentToolCall) => c?.function.name === name
        && isDeepStrictEqual(JSON.parse(c.function.arguments || '{}'), params.args)
      const needsApproval = tool?.operation === 'command' || tool?.requiresApproval || tool?.riskLevel !== 'low'
      if (!tool || !matches(call) || rejected.has(callId) || (needsApproval && !matches(approvedCalls.get(callId)))) {
        await turn.audit({ ...entry, outcome: 'denied', error: 'Tool call not authorized for this turn' })
        sendFrame(socket, { error: 'Tool call not authorized for this turn' })
        continue
      }
      approvedCalls.delete(callId)
      const started = Date.now()
      try {
        const value = await turn.execute(name, params.args)
        await turn.audit({ ...entry, args: params.args, outcome: 'success', durationMs: Date.now() - started, resultSize: JSON.stringify(value ?? null).length })
        sendFrame(socket, { value })
      } catch (err) {
        const error = err instanceof Error ? err.message : 'Tool failed'
        await turn.audit({ ...entry, outcome: 'failure', error, args: params.args })
        sendFrame(socket, { error })
      }
    }
    throw new Error('Chat worker disconnected')
  } catch (error) {
    console.error('[chat-worker]', error instanceof Error ? error.message : 'Worker unavailable')
    return { status: 'failed', error: 'Chat service unavailable. Please retry.', messages: turn.messages, toolCalls: calls }
  } finally {
    clearTimeout(timer)
    socket.destroy()
  }
}
