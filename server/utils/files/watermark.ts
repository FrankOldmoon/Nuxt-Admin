import sharp from 'sharp'
import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { resolve } from 'node:path'

export const WATERMARK_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.tif', '.tiff', '.gif', '.svg'])

/** Logo opacity (0.32 ≈ subtle but readable on both light/dark images) */
export const WATERMARK_OPACITY = 0.32

/** Watermark bounding box: width & height each ≤ 10% of the image. */
export const MAX_SIZE_RATIO = 0.1
/** Margin from the edges: 3% of the short side, at least 8px. */
const MARGIN_RATIO = 0.03
const MARGIN_MIN = 8
/** Skip huge images to bound decode memory (~40MP). */
const MAX_PIXELS = 40_000_000
const CACHE_MAX_BYTES = 96 * 1024 * 1024
const CACHE_MAX_ENTRIES = 200
const MAX_CONCURRENCY = 2

type Pipeline = ReturnType<typeof sharp>

export function isWatermarkableImage(ext: string): boolean {
  return WATERMARK_EXTS.has(String(ext || '').toLowerCase())
}

export function resolveLogoPath(): string | null {
  const candidates = [
    resolve(process.cwd(), 'public/logo-watermark.png'),
    resolve(process.cwd(), '.output/public/logo-watermark.png'),
    resolve(process.cwd(), '../public/logo-watermark.png')
  ]
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return null
}

interface LogoInfo {
  buf: Buffer
  width: number
  height: number
}

let logoPromise: Promise<LogoInfo | null> | null = null
let logoWarned = false

async function loadLogo(): Promise<LogoInfo | null> {
  if (!logoPromise) {
    logoPromise = (async () => {
      const path = resolveLogoPath()
      if (!path) {
        if (!logoWarned) {
          console.warn('[watermark] public/logo-watermark.png not found — image watermark skipped')
          logoWarned = true
        }
        return null
      }
      try {
        const buf = await readFile(path)
        const meta = await sharp(buf).metadata()
        if (!meta.width || !meta.height) return null
        return { buf, width: meta.width, height: meta.height }
      } catch (e) {
        if (!logoWarned) {
          console.warn('[watermark] failed to read logo — image watermark skipped', e)
          logoWarned = true
        }
        return null
      }
    })()
  }
  return logoPromise
}

/** Rendered watermark buffers, bucketed by integer width. */
const markCache = new Map<number, { buf: Buffer, width: number, height: number }>()

async function renderMark(logo: Buffer, targetWidth: number) {
  const width = Math.max(1, Math.round(targetWidth))
  const cached = markCache.get(width)
  if (cached) return cached

  const { data, info } = await sharp(logo)
    .resize({ width, fit: 'inside', withoutEnlargement: false })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  // Scale alpha directly so logos with existing transparency fade proportionally.
  for (let i = 3; i < data.length; i += 4) {
    data[i] = Math.round(data[i]! * WATERMARK_OPACITY)
  }

  const buf = await sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 }
  }).png().toBuffer()

  const mark = { buf, width: info.width, height: info.height }
  if (markCache.size < 64) markCache.set(width, mark)
  return mark
}

/** Compute logo width so neither width nor height exceeds MAX_SIZE_RATIO. */
function markWidthFor(logo: LogoInfo, width: number, height: number): number {
  const aspect = logo.width / logo.height
  const byWidth = width * MAX_SIZE_RATIO
  const byHeight = height * MAX_SIZE_RATIO * aspect
  return Math.floor(Math.min(byWidth, byHeight))
}

function encode(pipeline: Pipeline, ext: string): Pipeline {
  switch (ext) {
    case '.jpg':
    case '.jpeg':
      return pipeline.jpeg({ quality: 86, mozjpeg: true })
    case '.gif':
      return pipeline.gif()
    case '.webp':
      return pipeline.webp({ quality: 88 })
    case '.avif':
      return pipeline.avif({ quality: 55 })
    case '.tif':
    case '.tiff':
      return pipeline.tiff({ quality: 86 })
    default:
      return pipeline.png()
  }
}

// Preserve vector figures and their non-zero viewBox origins. Embed the logo
// so the downloaded SVG has no dependency on the site's asset URLs.
async function watermarkSvg(path: string, logo: LogoInfo, key: string) {
  const svg = await readFile(path, 'utf8')
  const root = svg.match(/<svg\b[^>]*>/i)?.[0]
  const end = svg.lastIndexOf('</svg>')
  if (!root || end < 0) return null
  const box = root.match(/\bviewBox=["']([^"']+)["']/i)?.[1]
  const [x = 0, y = 0, width = 0, height = 0] = box
    ? box.trim().split(/[\s,]+/).map(Number)
    : [0, 0, Number(root.match(/\bwidth=["']([\d.]+)(?:px)?["']/)?.[1]),
        Number(root.match(/\bheight=["']([\d.]+)(?:px)?["']/)?.[1])]
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null
  const w = MAX_SIZE_RATIO * Math.min(width, height * logo.width / logo.height)
  const h = w * logo.height / logo.width
  const margin = MARGIN_RATIO * Math.min(width, height)
  const mark = `<image x="${x + width - w - margin}" y="${y + height - h - margin}" width="${w}" height="${h}" opacity="${WATERMARK_OPACITY}" href="data:image/png;base64,${logo.buf.toString('base64')}"/>`
  const out = Buffer.from(svg.slice(0, end) + mark + svg.slice(end))
  cacheSet(key, out)
  return out
}

// LRU cache: key = absolute path + mtime + size
const cache = new Map<string, Buffer>()
let cacheBytes = 0

function cacheGet(key: string): Buffer | undefined {
  const hit = cache.get(key)
  if (!hit) return undefined
  cache.delete(key)
  cache.set(key, hit)
  return hit
}

function cacheSet(key: string, buf: Buffer) {
  if (buf.length > CACHE_MAX_BYTES / 4) return
  cache.set(key, buf)
  cacheBytes += buf.length
  while ((cacheBytes > CACHE_MAX_BYTES || cache.size > CACHE_MAX_ENTRIES) && cache.size > 1) {
    const oldest = cache.keys().next().value as string | undefined
    if (oldest === undefined) break
    const evicted = cache.get(oldest)
    cache.delete(oldest)
    if (evicted) cacheBytes -= evicted.length
  }
}

export function clearWatermarkCache() {
  cache.clear()
  markCache.clear()
  cacheBytes = 0
  logoPromise = null
  logoWarned = false
}

// ---- concurrency gate ----
let active = 0
const waiters: Array<() => void> = []

async function acquire() {
  if (active < MAX_CONCURRENCY) {
    active++
    return
  }
  await new Promise<void>(r => waiters.push(r))
}

function release() {
  const next = waiters.shift()
  if (next) {
    next()
    return
  }
  active--
}

const inflight = new Map<string, Promise<Buffer | null>>()

/**
 * Generate a watermarked image buffer for `absolutePath`.
 * Returns null when the format is unsupported, the logo is missing, the image
 * is too large, or decoding fails — the caller should stream the
 * original file in that case.
 */
export async function applyWatermark(absolutePath: string, ext: string): Promise<Buffer | null> {
  const e = String(ext || '').toLowerCase()
  if (!isWatermarkableImage(e)) return null

  let st
  try {
    st = await stat(absolutePath)
  } catch {
    return null
  }
  if (!st.isFile() || st.size === 0) return null

  const key = `${e}\u0000${absolutePath}\u0000${st.mtimeMs}\u0000${st.size}`
  const hit = cacheGet(key)
  if (hit) return hit

  const pending = inflight.get(key)
  if (pending) return pending

  const task = (async (): Promise<Buffer | null> => {
    const logo = await loadLogo()
    if (!logo) return null

    await acquire()
    try {
      if (e === '.svg') return await watermarkSvg(absolutePath, logo, key)
      const meta = await sharp(absolutePath).metadata()
      const pages = meta.pages || 1
      if (pages > 1 && e !== '.gif' && e !== '.webp') return null

      let width = meta.width || 0
      let height = meta.pageHeight || meta.height || 0
      if (meta.orientation && meta.orientation >= 5) [width, height] = [height, width]
      if (!width || !height) return null
      if (width * height * pages > MAX_PIXELS) return null

      const targetW = markWidthFor(logo, width, height)
      if (targetW < 1) return null

      const mark = await renderMark(logo.buf, targetW)
      if (!mark.width || !mark.height || mark.width > width || mark.height > height) return null
      if (
        mark.width > Math.ceil(width * MAX_SIZE_RATIO)
        || mark.height > Math.ceil(height * MAX_SIZE_RATIO)
      ) return null

      const margin = Math.max(MARGIN_MIN, Math.round(Math.min(width, height) * MARGIN_RATIO))
      const left = Math.max(0, width - mark.width - margin)
      const top = Math.max(0, height - mark.height - margin)

      // Sharp decodes animation frames as one vertical strip.
      const overlays = Array.from({ length: pages }, (_, frame) => ({
        input: mark.buf, left, top: top + frame * height
      }))
      const source = sharp(absolutePath, { animated: pages > 1, limitInputPixels: MAX_PIXELS })
      if (pages === 1) source.rotate()
      const out = await encode(source.composite(overlays), e).toBuffer()
      cacheSet(key, out)
      return out
    } catch (err) {
      console.warn('[watermark] failed, falling back to original image', absolutePath, err)
      return null
    } finally {
      release()
    }
  })()

  inflight.set(key, task)
  try {
    return await task
  } finally {
    inflight.delete(key)
  }
}
