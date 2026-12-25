/**
 * POST /api/doc-play/narration
 *
 * Turns article blocks into teacher-style spoken narration (explanation, not a
 * verbatim readout). Uses the configured LLM when available; on any failure it
 * returns an empty map so the reader falls back to the built-in narration.
 *
 * body: { lang: 'en' | 'zh', title?: string, blocks: Array<{ id, kind, text }> }
 * response: { narrations: Record<string, string> }
 */
import { createHash } from 'node:crypto'
import { requireUser } from '~~/server/sdk'
import { runLlmChatSync } from '~~/server/utils/llm'
import { enforceCourseAiAccess } from '~~/server/utils/courseGate'

const MAX_BLOCKS = 120
const MAX_TOTAL_CHARS = 16000
const MAX_BLOCK_CHARS = 700
const CACHE_MAX_ENTRIES = 120
const CACHE_TTL_MS = 30 * 60 * 1000
const ALLOWED_KINDS = new Set(['heading', 'prose', 'math', 'html', 'video'])

interface InputBlock {
  id: string
  kind: string
  text: string
}

interface InputPersonalization {
  style?: string
  keyPoints?: string[]
}

interface CacheEntry {
  narrations: Record<string, string>
  expires: number
}

const cache = new Map<string, CacheEntry>()

function cacheGet(key: string): Record<string, string> | null {
  const hit = cache.get(key)
  if (!hit) return null
  if (hit.expires < Date.now()) {
    cache.delete(key)
    return null
  }
  return hit.narrations
}

function cacheSet(key: string, narrations: Record<string, string>) {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest) cache.delete(oldest)
  }
  cache.set(key, { narrations, expires: Date.now() + CACHE_TTL_MS })
}

function cleanNarration(value: string, lang: 'en' | 'zh'): string {
  let text = value
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
    .replace(/\\[A-Za-z]+/g, ' ')
    .replace(/[{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return ''
  if (lang === 'en') {
    if (/[\u3400-\u9fff]/.test(text)) return ''
    if (text.length > 420) text = `${text.slice(0, 417).trim()}...`
  } else {
    if (text.length > 260) text = `${text.slice(0, 257).trim()}...`
  }
  return text
}

function parseJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim()
  try {
    const parsed = JSON.parse(trimmed)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // fall through to brace slicing
  }
  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(trimmed.slice(start, end + 1))
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      // ignore malformed output
    }
  }
  return {}
}

function sanitizePersonalization(raw: unknown): InputPersonalization {
  if (!raw || typeof raw !== 'object') return {}
  const record = raw as Record<string, unknown>
  const out: InputPersonalization = {}
  if (typeof record.style === 'string' && record.style.trim()) {
    out.style = record.style.trim().slice(0, 600)
  }
  if (Array.isArray(record.keyPoints)) {
    const points = record.keyPoints
      .filter((item): item is string => typeof item === 'string')
      .map(item => item.replace(/\s+/g, ' ').trim().slice(0, 240))
      .filter(Boolean)
      .slice(0, 10)
    if (points.length) out.keyPoints = points
  }
  return out
}

function buildPrompt(
  lang: 'en' | 'zh',
  title: string,
  blocks: InputBlock[],
  personalization: InputPersonalization
): string {
  const target = lang === 'zh' ? 'Simplified Chinese' : 'English'
  const lines = [
    `You are an experienced ${lang === 'zh' ? '国际课程' : 'IGCSE'} teacher narrating a textbook section aloud.`,
    'Rewrite each input block as a short piece of teacher narration, explaining the idea to a student instead of reading the source text.',
    `Rules:`,
    `1. Write everything in ${target} only; never mix languages.`,
    `2. Explain and rephrase the key idea in natural teacher speech. Do not copy sentences verbatim and do not read out tables, buttons, page instructions or exercise labels.`,
    `3. Keep each mathematical fact and value accurate.`,
    `4. Use at most two short sentences per block: English <= 42 words; Chinese <= 75 characters.`,
    `5. For kind "heading": give a natural teacher transition into the topic (do not just repeat the heading).`,
    `6. For kind "prose": distill the key point, why it matters and what to watch out for.`,
    `7. For kind "math": say the formula in spoken words, then state what pattern or rule it shows.`,
    `8. For kind "html": the text is the title and one-line instruction of an interactive widget. Say what the student can explore in one short sentence and invite them to try it on screen; do not read button labels or interface text verbatim.`,
    `9. For kind "video": the text is a video title. Give one short transition sentence introducing the video and what to watch for; do not call a worked-example walkthrough an "overview".`,
    `10. Do not output LaTeX commands, markdown, emojis, bullet lists or quotation marks around the whole answer.`,
    `11. Return ONLY a valid JSON object mapping every input block id to its narration string. No code fences.`
  ]
  if (personalization.style) {
    lines.push(`Section teacher persona (follow this style): ${personalization.style}`)
  }
  if (personalization.keyPoints?.length) {
    lines.push(`Section-specific points to emphasise where relevant: ${personalization.keyPoints.join(' | ')}`)
  }
  const payload = {
    title,
    blocks: blocks.map(block => ({ id: block.id, kind: block.kind, text: block.text }))
  }
  return `${lines.join('\n')}\n\nInput JSON:\n${JSON.stringify(payload)}`
}

export default defineEventHandler(async (event) => {
  // Sign-in first (the AI teacher is never available to anonymous readers), and
  // the paywall gate runs before the shared narration cache is read.
  const ctx = await requireUser(event)
  await enforceRateLimit(event, { keyPrefix: 'doc-play-narration', max: 30, windowMs: 60_000 })

  const body = await readBody<Record<string, unknown>>(event)
  const lang = body?.lang === 'zh' ? 'zh' : 'en'
  const title = typeof body?.title === 'string' ? body.title.slice(0, 200) : ''
  const personalization = sanitizePersonalization(body?.personalization)
  const rawBlocks = Array.isArray(body?.blocks) ? (body.blocks as unknown[]) : []

  const bodyDocId = Number(body?.docId)
  const bodySectionId = Number(body?.sectionId)
  await enforceCourseAiAccess({
    userId: Number(ctx.user?.id),
    pagePath: typeof body?.pagePath === 'string' ? body.pagePath : null,
    docId: Number.isSafeInteger(bodyDocId) && bodyDocId > 0 ? bodyDocId : null,
    sectionId: Number.isSafeInteger(bodySectionId) && bodySectionId > 0 ? bodySectionId : null
  })

  const blocks: InputBlock[] = []
  const seen = new Set<string>()
  let totalChars = 0
  for (const entry of rawBlocks) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    const id = typeof record.id === 'string' ? record.id : ''
    const kind = typeof record.kind === 'string' ? record.kind : ''
    const text = typeof record.text === 'string' ? record.text.replace(/\s+/g, ' ').trim() : ''
    if (!id || !ALLOWED_KINDS.has(kind) || !text || seen.has(id)) continue
    if (blocks.length >= MAX_BLOCKS) break
    const clipped = text.slice(0, MAX_BLOCK_CHARS)
    if (totalChars + clipped.length > MAX_TOTAL_CHARS) break
    totalChars += clipped.length
    seen.add(id)
    blocks.push({ id, kind, text: clipped })
  }

  if (!blocks.length) return { narrations: {} }

  const cacheKey = createHash('sha1')
    .update(JSON.stringify({ lang, title, blocks, personalization }))
    .digest('hex')
  const cached = cacheGet(cacheKey)
  if (cached) return { narrations: cached }

  try {
    const content = await runLlmChatSync({
      messages: [{ role: 'user', content: buildPrompt(lang, title, blocks, personalization) }],
      temperature: 0.3,
      maxTokens: 4096
    })
    const parsed = parseJsonObject(content)
    const narrations: Record<string, string> = {}
    for (const block of blocks) {
      const value = parsed[block.id]
      if (typeof value !== 'string') continue
      const cleaned = cleanNarration(value, lang)
      if (cleaned) narrations[block.id] = cleaned
    }
    if (Object.keys(narrations).length) cacheSet(cacheKey, narrations)
    return { narrations }
  } catch (e) {
    console.warn('[doc-play] narration LLM failed, falling back to built-in narration:', e instanceof Error ? e.message : e)
    return { narrations: {} }
  }
})
