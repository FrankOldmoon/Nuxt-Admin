import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createError, setHeader } from 'h3'

/**
 * GET /skill
 *
 * Publicly serves the course-editing skill document (Markdown) so admins,
 * course editors and agents can fetch the API instructions from a stable URL.
 */
const SKILL_FILE = '.trae/skills/course-api-editing/SKILL.md'

export default defineEventHandler((event) => {
  let content: string
  try {
    content = readFileSync(resolve(process.cwd(), SKILL_FILE), 'utf8')
  } catch {
    throw createError({
      statusCode: 500,
      statusMessage: 'Skill file missing',
      message: `Cannot read ${SKILL_FILE} from the project root`
    })
  }

  setHeader(event, 'content-type', 'text/markdown; charset=utf-8')
  setHeader(event, 'cache-control', 'no-cache')
  return content
})
