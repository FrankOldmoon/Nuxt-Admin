import sharp from 'sharp'
import { extname } from 'node:path'

/**
 * Server-side image compression for uploaded files.
 *
 * The browser already compresses images before upload (browser-image-compression),
 * but API uploads / cropped avatars / third-party clients can still send large
 * originals. Compressing again on the server guarantees a bounded file size and
 * a modern format:
 *  - raster images (jpeg/png/webp/bmp/tiff/avif): resize to fit 2048px and encode WebP
 *  - GIF: animated WebP (keeps animation), falls back to original when not smaller
 *  - SVG / non-images: untouched (vector / different handling)
 * Any failure or non-beneficial output falls back to the original bytes.
 */
const RASTER_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.tif', '.tiff', '.avif', '.gif'])
const RASTER_MIME_RE = /^image\/(?:jpeg|jpg|png|webp|bmp|tiff|avif|gif)$/i

export const IMAGE_COMPRESS_MAX_DIMENSION = 2048
export const IMAGE_COMPRESS_WEBP_QUALITY = 82

export interface CompressedUploadImage {
  buffer: Buffer
  originalName: string
  mimeType: string | null
}

function withWebpExtension(name: string): string {
  if (/\.webp$/i.test(name)) return name
  const base = name.replace(/\.[^.]+$/, '')
  return `${base || 'image'}.webp`
}

export async function compressUploadedImage(
  input: Buffer,
  opts: { originalName: string, mimeType?: string | null }
): Promise<CompressedUploadImage> {
  const originalName = opts.originalName || 'image'
  const mimeType = (opts.mimeType || '').toLowerCase()
  const ext = extname(originalName).toLowerCase()
  const isGif = ext === '.gif' || mimeType === 'image/gif'
  const isRaster = RASTER_IMAGE_EXTS.has(ext) || RASTER_MIME_RE.test(mimeType)
  const unchanged: CompressedUploadImage = { buffer: input, originalName, mimeType: mimeType || null }

  if (!input?.length || (!isRaster && !isGif)) return unchanged

  try {
    if (isGif) {
      const webp = await sharp(input, { animated: true, failOn: 'none' })
        .webp({ quality: 85 })
        .toBuffer()
      if (webp.length >= input.length) return unchanged
      return { buffer: webp, originalName: withWebpExtension(originalName), mimeType: 'image/webp' }
    }

    const webp = await sharp(input, { failOn: 'none' })
      .rotate()
      .resize({
        width: IMAGE_COMPRESS_MAX_DIMENSION,
        height: IMAGE_COMPRESS_MAX_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true
      })
      .webp({ quality: IMAGE_COMPRESS_WEBP_QUALITY })
      .toBuffer()

    if (webp.length >= input.length) return unchanged
    return { buffer: webp, originalName: withWebpExtension(originalName), mimeType: 'image/webp' }
  } catch (error) {
    console.warn('[image-compress] server-side compression skipped, keeping original:', error)
    return unchanged
  }
}
