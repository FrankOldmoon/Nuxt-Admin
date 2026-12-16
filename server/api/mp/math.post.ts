import { createError, getHeader } from 'h3'
import { texToImage } from '../../utils/mathSvg'
import { enforceRateLimit } from '../../utils/rateLimit'

/**
 * Render LaTeX formulas to SVG data URLs for the WeChat mini-program, which has
 * no DOM and therefore cannot run KaTeX client-side.
 *
 * Body:  { items: Array<{ latex: string, display?: boolean }> }
 * Reply: { images: Array<{ src, width, height, verticalAlign }> }
 *
 * Anonymous and CPU-bound (MathJax) → rate limited, body size capped, and each
 * batch / formula is length-capped.
 */
const MAX_BODY_BYTES = 64 * 1024
const MAX_ITEMS = 60
const MAX_LATEX_CHARS = 512

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, { keyPrefix: 'mp-math', max: 120, windowMs: 60_000 })

  const declaredLength = Number(getHeader(event, 'content-length') ?? 0)
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'Payload Too Large' })
  }

  const body = await readBody<{ items?: Array<{ latex?: string, display?: boolean }> }>(event)
  const requested = Array.isArray(body?.items) ? body!.items! : []
  if (requested.length > MAX_ITEMS) {
    throw createError({ statusCode: 413, statusMessage: `Too many formulas (max ${MAX_ITEMS})` })
  }

  const images = requested.map((item) => {
    const latex = String(item?.latex ?? '')
    if (latex.length > MAX_LATEX_CHARS) {
      return { src: '', width: 0, height: 0, verticalAlign: 0 }
    }
    return texToImage(latex, Boolean(item?.display))
  })
  return { images }
})
