import { sendStream, setResponseHeader, type H3Event } from 'h3'
import { extname } from 'node:path'
import type { FileRow } from '../files'
import { createStorageStream, getAbsolutePath, getFileSize } from '../fileStorage'
import { applyWatermark, isWatermarkableImage } from './watermark'

/** Both routes authorize the file and choose their own disposition before sending. */
export async function sendStoredFile(event: H3Event, file: Pick<FileRow, 'path' | 'originalName'>) {
  const ext = extname(file.path)
  if (isWatermarkableImage(ext) && !/^avatar\./i.test(file.originalName)) {
    const marked = await applyWatermark(getAbsolutePath(file.path), ext)
    if (marked) {
      setResponseHeader(event, 'Content-Length', marked.length)
      return marked
    }
  }

  setResponseHeader(event, 'Content-Length', await getFileSize(file.path))
  return sendStream(event, createStorageStream(file.path))
}
