/**
 * TTS 语音合成接口（Microsoft Edge Neural TTS）
 * POST /api/tts
 *
 * body: { text, voice?, rate?, pitch?, volume? }
 * - voice: edge-tts 语音名（如 zh-CN-XiaoxiaoNeural），不传时按文本语言自动选择
 * - rate:  语速 0.5-2（1=正常），映射为 edge-tts 百分比
 * - pitch: 音调 0-2（1=正常），映射为 edge-tts Hz 偏移
 * - volume: 音量 0-1（1=正常），映射为 edge-tts 百分比
 *
 * 成功返回 MP3 二进制（Content-Type: audio/mpeg）
 * 失败返回 JSON { message }
 */
import { EdgeTTS } from '@andresaya/edge-tts'
import { requireUser } from '~~/server/sdk'
import { enforceCourseAiAccess } from '~~/server/utils/courseGate'

const MAX_TEXT_LENGTH = 1200
const CACHE_MAX_ENTRIES = 400
const CACHE_TTL_MS = 30 * 60 * 1000

const audioCache = new Map<string, { audio: Buffer, expires: number }>()

function cacheGet(key: string): Buffer | null {
  const hit = audioCache.get(key)
  if (!hit) return null
  if (hit.expires < Date.now()) {
    audioCache.delete(key)
    return null
  }
  return hit.audio
}

function cacheSet(key: string, audio: Buffer) {
  if (audioCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = audioCache.keys().next().value
    if (oldest) audioCache.delete(oldest)
  }
  audioCache.set(key, { audio, expires: Date.now() + CACHE_TTL_MS })
}

function pickVoice(text: string, voice?: string): string {
  if (voice && /^[a-z]{2}-[A-Z]{2}-/.test(voice)) return voice
  return /[\u3400-\u9fff]/.test(text) ? 'zh-CN-XiaoxiaoNeural' : 'en-US-EmmaMultilingualNeural'
}

function mapRate(rate?: number): string {
  if (rate === undefined || rate === null || !Number.isFinite(rate) || rate === 1) return '+0%'
  const pct = Math.round((Math.max(0.5, Math.min(2, rate)) - 1) * 100)
  return `${pct >= 0 ? '+' : ''}${Math.max(-50, Math.min(100, pct))}%`
}

function mapPitch(pitch?: number): string {
  if (pitch === undefined || pitch === null || !Number.isFinite(pitch) || pitch === 1) return '+0Hz'
  const hz = Math.round((Math.max(0, Math.min(2, pitch)) - 1) * 50)
  return `${hz >= 0 ? '+' : ''}${Math.max(-50, Math.min(50, hz))}Hz`
}

function mapVolume(volume?: number): string {
  if (volume === undefined || volume === null || !Number.isFinite(volume) || volume === 1) return '+0%'
  const pct = Math.round((Math.max(0, Math.min(1, volume)) - 1) * 100)
  return `${pct >= 0 ? '+' : ''}${pct}%`
}

export default defineEventHandler(async (event) => {
  // Sign-in first (the AI teacher's voice is never available to anonymous
  // readers), and the paywall gate runs before the shared audio cache is read.
  const ctx = await requireUser(event)
  await enforceRateLimit(event, { keyPrefix: 'tts', max: 240, windowMs: 60_000 })

  const body = await readBody<Record<string, unknown>>(event)
  const rawText = typeof body?.text === 'string' ? body.text : ''
  const text = rawText.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT_LENGTH)
  if (!text) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'text is required' })
  }

  const bodyDocId = Number(body?.docId)
  const bodySectionId = Number(body?.sectionId)
  await enforceCourseAiAccess({
    userId: Number(ctx.user?.id),
    pagePath: typeof body?.pagePath === 'string' ? body.pagePath : null,
    docId: Number.isSafeInteger(bodyDocId) && bodyDocId > 0 ? bodyDocId : null,
    sectionId: Number.isSafeInteger(bodySectionId) && bodySectionId > 0 ? bodySectionId : null
  })

  const voice = pickVoice(text, typeof body?.voice === 'string' ? body.voice : undefined)
  const rate = mapRate(Number(body?.rate))
  const pitch = mapPitch(Number(body?.pitch))
  const volume = mapVolume(Number(body?.volume))

  const cacheKey = `${voice}|${rate}|${pitch}|${volume}|${text}`
  const cached = cacheGet(cacheKey)
  if (cached) {
    setResponseHeader(event, 'Content-Type', 'audio/mpeg')
    setResponseHeader(event, 'Content-Length', cached.length)
    setResponseHeader(event, 'X-TTS-Cache', 'hit')
    return cached
  }

  try {
    let audio: Buffer | null = null
    let lastError: unknown = null
    for (let attempt = 0; attempt < 3 && !audio; attempt++) {
      try {
        const tts = new EdgeTTS({ timeout: 20000 })
        const result = await tts.generate(text, voice, {
          rate,
          pitch,
          volume,
          outputFormat: 'audio-24khz-48kbitrate-mono-mp3'
        })
        audio = result.audio
      } catch (e: unknown) {
        lastError = e
        const status = (e as { status?: number } | null)?.status
        if (status !== 429 || attempt === 2) throw e
        await new Promise(resolve => setTimeout(resolve, 900 * (attempt + 1)))
      }
    }
    if (!audio) throw lastError ?? new Error('语音合成失败')
    cacheSet(cacheKey, audio)
    setResponseHeader(event, 'Content-Type', 'audio/mpeg')
    setResponseHeader(event, 'Content-Length', audio.length)
    return audio
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : '语音合成失败'
    console.error('[TTS] edge-tts 合成失败:', e)
    throw createError({ statusCode: 502, statusMessage: 'Bad Gateway', message })
  }
})
