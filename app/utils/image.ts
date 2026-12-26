import imageCompression from 'browser-image-compression'

/** Detect whether a file is an image by MIME type */
export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/')
}

/** GIF files compress poorly via canvas and lose animation; caller decides how to handle */
export function isGifFile(file: File): boolean {
  return file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif')
}

/** SVG is vector text — re-encoding to WebP would rasterise it, so leave it untouched */
export function isSvgFile(file: File): boolean {
  return file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')
}

/**
 * browser-image-compression runs its worker with `importScripts(libURL)`.
 * Its default libURL points at jsdelivr CDN, which hangs on intranet / offline
 * deploys — point it at our own `public/browser-image-compression.js` instead.
 */
function resolveWorkerLibUrl(): string {
  if (typeof window === 'undefined') return ''
  try {
    const base = String((import.meta as any).env?.BASE_URL || '/').replace(/\/+$/, '')
    return new URL(`${base}/browser-image-compression.js`, window.location.origin).href
  } catch {
    return ''
  }
}

/**
 * Compress an image File/Blob to WebP using browser-image-compression.
 * Non-image inputs, GIFs and SVGs are returned unchanged. Any compression
 * failure falls back to the original file so uploads are never blocked.
 */
export async function compressImageToWebp(
  file: File | Blob,
  options: { maxSizeMB?: number, maxWidthOrHeight?: number, initialQuality?: number } = {}
): Promise<File> {
  const {
    maxSizeMB = 1,
    maxWidthOrHeight = 2048,
    initialQuality = 0.8
  } = options

  // browser-image-compression requires a File (with name) for WebP conversion
  const inputFile = file instanceof File
    ? file
    : new File([file], 'image.png', { type: 'image/png' })

  if (!inputFile.type.startsWith('image/')) return inputFile
  if (isGifFile(inputFile) || isSvgFile(inputFile)) return inputFile

  const libUrl = resolveWorkerLibUrl()
  try {
    const compressed = await imageCompression(inputFile, {
      fileType: 'image/webp',
      maxSizeMB,
      maxWidthOrHeight,
      initialQuality,
      // No window (SSR / tests): skip worker; in browser use worker with same-origin script
      useWebWorker: Boolean(libUrl),
      ...(libUrl ? { libURL: libUrl } : {})
    })
    // Keep the original when compression does not help (already small / optimised)
    if (compressed.size >= inputFile.size) return inputFile
    const webpName = inputFile.name.replace(/\.(png|jpe?g|bmp|webp)$/i, '.webp')
    return new File([compressed], webpName, { type: 'image/webp' })
  } catch (error) {
    console.warn('Image compression failed, using original file:', error)
    return inputFile
  }
}

/** Convert a Blob/File to a data URL for use as cropper source */
export function readFileAsDataURL(file: File | Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}
