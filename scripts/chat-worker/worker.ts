import { Socket } from 'node:net'
import { runAgentLoop, type AgentLoopOptions, type AgentModelTurn } from '../../server/core/agent.ts'
import { readFrames, sendFrame } from '../../server/core/chatWire.ts'

// fd 0 is a single connection accepted by systemd. No listener, DB driver,
// gateway credentials, browser session, or routable backend URL in this process.
const socket = new Socket({ fd: 0, readable: true, writable: true })
const frames = readFrames(socket)
async function receive() {
  const next = await frames.next()
  if (next.done) throw new Error('SMS API disconnected')
  return next.value
}
async function invoke(method: string, params: unknown) {
  sendFrame(socket, { method, params })
  const reply = await receive() as { error?: string, value?: unknown }
  if (reply.error) throw new Error(reply.error)
  return reply.value
}
try {
  const job = await receive() as Pick<AgentLoopOptions, 'messages' | 'tools' | 'pendingCalls'> & { approved: string[], rejected: string[] }
  const result = await runAgentLoop({
    ...job, context: null, maxRounds: 8, maxToolCalls: 24,
    confirmations: { approved: new Set(job.approved), rejected: new Set(job.rejected) },
    model: async (messages, tools) => await invoke('model.turn', { messages, withTools: tools.length > 0 }) as AgentModelTurn,
    registry: { run: (name, args, _context, callId) => invoke('tools.call', { name, args, callId }) },
    audit: async event => { if (event.outcome === 'denied') await invoke('tools.denied', { name: event.toolId, callId: event.callId }) }
  })
  sendFrame(socket, { method: 'turn.complete', result })
  socket.end()
} catch {
  socket.destroy()
  process.exitCode = 1
}
