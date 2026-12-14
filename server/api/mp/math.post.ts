import { texToImage } from '../../utils/mathSvg'

/**
 * Render LaTeX formulas to SVG data URLs for the WeChat mini-program, which has
 * no DOM and therefore cannot run KaTeX client-side.
 *
 * Body:  { items: Array<{ latex: string, display?: boolean }> }
 * Reply: { images: Array<{ src, width, height, verticalAlign }> }
 */
export default defineEventHandler(async (event) => {
  const body = await readBody<{ items?: Array<{ latex?: string, display?: boolean }> }>(event)
  const items = Array.isArray(body?.items) ? body!.items!.slice(0, 300) : []
  const images = items.map(item => texToImage(String(item?.latex ?? ''), Boolean(item?.display)))
  return { images }
})
