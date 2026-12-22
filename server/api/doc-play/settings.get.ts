// GET /api/doc-play/settings — shared teacher-narration settings for the doc reader.
import { getDocPlaySettings } from '~~/server/utils/docPlaySettings'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return await getDocPlaySettings()
})
