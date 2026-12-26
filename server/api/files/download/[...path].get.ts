import { createError } from 'h3'
import { sendStoredFile } from '~~/server/utils/files/sendStoredFile'

export default defineEventHandler(async (event) => {
  const rawPath = getRouterParam(event, 'path')
  if (!rawPath) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'File path is required' })
  }

  const file = await authorizeFileRequest(event, rawPath)

  setResponseHeader(event, 'Content-Type', file.mimeType || 'application/octet-stream')
  setResponseHeader(event, 'Content-Disposition', formatContentDisposition('attachment', file.originalName))
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff')

  return sendStoredFile(event, file)
})
