/**
 * LaTeX → SVG for the WeChat mini-program.
 *
 * Mini-programs cannot run KaTeX (it needs a DOM), so the server renders each
 * formula with MathJax's SVG output and hands the client a self-contained
 * `data:image/svg+xml` URL (font paths are inlined via `fontCache: 'local'`).
 * Results are memoised per process.
 */
import { mathjax } from 'mathjax-full/js/mathjax.js'
import { TeX } from 'mathjax-full/js/input/tex.js'
import { SVG } from 'mathjax-full/js/output/svg.js'
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js'
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js'
import { AllPackages } from 'mathjax-full/js/input/tex/AllPackages.js'

export interface MathImage {
  src: string
  width: number
  height: number
  verticalAlign: number
}

const adaptor = liteAdaptor()
RegisterHTMLHandler(adaptor)
const texInput = new TeX({ packages: AllPackages })
const svgOutput = new SVG({ fontCache: 'local' })
const texDocument = mathjax.document('', { InputJax: texInput, OutputJax: svgOutput })

const cache = new Map<string, MathImage>()
const MAX_CACHE = 800

function px(ex: string | null, unit = 8): number {
  if (!ex) return 0
  const value = Number.parseFloat(ex)
  if (Number.isNaN(value)) return 0
  return Math.round(value * unit * 100) / 100
}

function attr(text: string, name: string): string | null {
  const match = text.match(new RegExp(`${name}="([^"]*)"`))
  return match?.[1] ?? null
}

export function texToImage(latex: string, display = false): MathImage {
  const source = String(latex ?? '').trim()
  if (source === '') return { src: '', width: 0, height: 0, verticalAlign: 0 }

  const key = (display ? 'D:' : 'I:') + source
  const cached = cache.get(key)
  if (cached) return cached

  let image: MathImage = { src: '', width: 0, height: 0, verticalAlign: 0 }
  try {
    const node = texDocument.convert(source, {
      display,
      em: 16,
      ex: 8,
      containerWidth: 1200
    })
    const html = adaptor.outerHTML(node)
    const start = html.indexOf('<svg')
    const end = html.lastIndexOf('</svg>')
    if (start >= 0 && end > start) {
      let svg = html.slice(start, end + 6)
      const widthAttr = attr(svg, 'width')
      const heightAttr = attr(svg, 'height')
      const styleAttr = attr(svg, 'style') ?? ''
      const vaMatch = styleAttr.match(/vertical-align:\s*(-?[\d.]+)ex/)
      const width = px(widthAttr)
      const height = px(heightAttr)
      const verticalAlign = vaMatch ? px(vaMatch[1] ?? null) : 0
      image = {
        src: 'data:image/svg+xml,' + encodeURIComponent(svg),
        width,
        height,
        verticalAlign
      }
    }
  } catch {
    image = { src: '', width: 0, height: 0, verticalAlign: 0 }
  }

  if (image.src !== '') {
    if (cache.size >= MAX_CACHE) cache.clear()
    cache.set(key, image)
  }
  return image
}
