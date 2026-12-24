/**
 * Dynamic response compression (gzip / brotli).
 *
 * Section payloads and SSR HTML are large JSON/HTML documents; Nitro only
 * compresses static assets by default (`compressPublicAssets`), so API and
 * rendered page responses used to be sent uncompressed. Buffering the response
 * here lets us trim ~70–85% of their transfer size for clients that send
 * `Accept-Encoding`.
 */
import { defineEventHandler, getRequestHeader } from 'h3'
import { brotliCompressSync, gzipSync, constants as zlibConstants } from 'node:zlib'

const MIN_BYTES = 1024
const COMPRESSIBLE = /^(text\/|application\/(json|javascript|xml|xhtml\+xml|wasm)|image\/svg\+xml)/i

export default defineEventHandler((event) => {
  const method = event.method
  if (method === 'HEAD' || method === 'OPTIONS') return

  const accept = String(getRequestHeader(event, 'accept-encoding') || '')
  const useBr = /\bbr\b/i.test(accept)
  const useGzip = /\bgzip\b/i.test(accept)
  if (!useBr && !useGzip) return

  const res = event.node.res
  if ((res as unknown as { __docCompress?: boolean }).__docCompress) return
  ;(res as unknown as { __docCompress?: boolean }).__docCompress = true

  const originalWriteHead = res.writeHead.bind(res)
  const originalWrite = res.write.bind(res)
  const originalEnd = res.end.bind(res)

  const chunks: Buffer[] = []
  let statusCode = res.statusCode || 200
  let statusMessage: string | undefined
  let headersCaptured = false

  res.writeHead = function (
    code: number,
    messageOrHeaders?: string | Record<string, any>,
    maybeHeaders?: Record<string, any>
  ) {
    statusCode = code
    if (typeof messageOrHeaders === 'string') statusMessage = messageOrHeaders
    const headers = typeof messageOrHeaders === 'string' ? maybeHeaders : messageOrHeaders
    if (headers && typeof headers === 'object') {
      for (const [key, value] of Object.entries(headers)) {
        if (value !== undefined) res.setHeader(key, value as any)
      }
    }
    headersCaptured = true
    return res
  } as typeof res.writeHead

  res.write = function (chunk: any, encoding?: any, callback?: any) {
    if (typeof encoding === 'function') {
      callback = encoding
      encoding = undefined
    }
    if (chunk && chunk.length) {
      chunks.push(Buffer.isBuffer(chunk)
        ? chunk
        : Buffer.from(chunk, typeof encoding === 'string' ? encoding as BufferEncoding : 'utf8'))
    }
    if (typeof callback === 'function') callback()
    return true
  } as typeof res.write

  res.end = function (chunk?: any, encoding?: any, callback?: any) {
    if (typeof chunk === 'function') {
      callback = chunk
      chunk = undefined
    } else if (typeof encoding === 'function') {
      callback = encoding
      encoding = undefined
    }
    if (chunk && chunk.length) {
      chunks.push(Buffer.isBuffer(chunk)
        ? chunk
        : Buffer.from(chunk, typeof encoding === 'string' ? encoding as BufferEncoding : 'utf8'))
    }

    const body = Buffer.concat(chunks)
    const contentType = String(res.getHeader('content-type') || '')
    const alreadyEncoded = !!res.getHeader('content-encoding')
    const compressible = !alreadyEncoded
      && COMPRESSIBLE.test(contentType)
      && body.length >= MIN_BYTES
      && statusCode !== 204
      && statusCode !== 304

    // Restore the original writers before emitting the final response.
    res.writeHead = originalWriteHead
    res.write = originalWrite
    res.end = originalEnd

    let payload = body
    if (compressible) {
      try {
        payload = useBr
          ? brotliCompressSync(body, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } })
          : gzipSync(body, { level: 5 })
        res.removeHeader('content-length')
        res.setHeader('content-encoding', useBr ? 'br' : 'gzip')
        res.setHeader('content-length', String(payload.length))
        const vary = String(res.getHeader('vary') || '')
        if (!/\baccept-encoding\b/i.test(vary)) {
          res.setHeader('vary', vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding')
        }
      } catch {
        payload = body
      }
    }

    if (headersCaptured) {
      originalWriteHead(statusCode, statusMessage as any, res.getHeaders())
    } else if (statusMessage) {
      res.statusMessage = statusMessage
    }
    if (payload.length) originalWrite(payload)
    originalEnd()
    if (typeof callback === 'function') callback()
    return res
  } as typeof res.end
})
