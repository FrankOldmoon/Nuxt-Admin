import type { Socket } from 'node:net'

// The trusted SMS gateway opens one private connection per authenticated turn.
// Frames are bounded before allocating the payload; reads handle fragmented writes.
const limit = 40 * 1024 * 1024
export function sendFrame(socket: Socket, value: unknown) {
  const data = Buffer.from(JSON.stringify(value))
  if (data.length > limit) throw new Error('Chat API payload too large')
  const header = Buffer.alloc(4)
  header.writeUInt32BE(data.length)
  socket.write(header)
  socket.write(data)
}

export async function* readFrames(socket: Socket): AsyncGenerator<unknown> {
  const header = Buffer.alloc(4)
  let body: Buffer | undefined
  let offset = 0
  for await (const chunk of socket) {
    let pos = 0
    while (pos < chunk.length) {
      const target = body ?? header
      const count = Math.min(target.length - offset, chunk.length - pos)
      chunk.copy(target, offset, pos, pos + count)
      offset += count
      pos += count
      if (offset < target.length) continue
      offset = 0
      if (body) {
        const value: unknown = JSON.parse(body.toString('utf8'))
        body = undefined
        yield value
      } else {
        const size = header.readUInt32BE()
        if (!size || size > limit) throw new Error('Invalid chat API frame size')
        body = Buffer.allocUnsafe(size)
      }
    }
  }
  if (offset || body) throw new Error('Incomplete chat API frame')
}
