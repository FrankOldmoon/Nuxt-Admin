/**
 * Minimal ambient types for the `ws` package.
 *
 * `ws` ships no declarations and `@types/ws` is not a dependency; only the
 * client surface the realtime proxy uses is typed here.
 */
declare module 'ws' {
  import type { EventEmitter } from 'node:events'

  export interface ClientOptions {
    headers?: Record<string, string>
    [key: string]: unknown
  }

  export class WebSocket extends EventEmitter {
    static readonly CONNECTING: number
    static readonly OPEN: number
    static readonly CLOSING: number
    static readonly CLOSED: number
    readonly readyState: number
    constructor(address: string | URL, options?: ClientOptions)
    send(data: string | Buffer, cb?: (error?: Error) => void): void
    close(code?: number, reason?: string | Buffer): void
    on(event: 'open', listener: () => void): this
    on(event: 'message', listener: (data: Buffer | ArrayBuffer | Buffer[]) => void): this
    on(event: 'error', listener: (error: Error) => void): this
    on(event: 'close', listener: (code: number, reason: Buffer) => void): this
    on(event: string | symbol, listener: (...args: any[]) => void): this
  }
}
