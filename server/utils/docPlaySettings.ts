import { getConfig } from './configs'

/**
 * Shared settings for the doc reader's teacher narration (TOC Play mode).
 * Stored in the configs table under `doc.play.narration` (JSON) so every
 * section starts from the same voice, speed, style and playback behaviour.
 * A section can override any of these through `doc_sections.meta.narration`.
 */
export interface DocPlayGlobalSettings {
  language: 'auto' | 'en' | 'zh'
  voiceEn: string
  voiceZh: string
  rate: number
  pitch: number
  volume: number
  style: string
  autoScroll: boolean
  showCursor: boolean
}

export const DEFAULT_DOC_PLAY_SETTINGS: DocPlayGlobalSettings = {
  language: 'auto',
  voiceEn: 'en-US-EmmaMultilingualNeural',
  voiceZh: 'zh-CN-XiaoxiaoNeural',
  rate: 1,
  pitch: 1,
  volume: 1,
  style: 'Clear, warm teacher. Explain each idea in short spoken sentences, connect every rule to an exam tip or quick check, and never read page UI or lists verbatim.',
  autoScroll: true,
  showCursor: true
}

export const DOC_PLAY_SETTINGS_KEY = 'doc.play.narration'

function asNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

export function sanitizeDocPlaySettings(input: Record<string, unknown> | null | undefined): DocPlayGlobalSettings {
  const base = DEFAULT_DOC_PLAY_SETTINGS
  const raw = input && typeof input === 'object' ? input : {}
  const language = raw.language === 'en' || raw.language === 'zh' ? raw.language : 'auto'
  return {
    language,
    voiceEn: typeof raw.voiceEn === 'string' && raw.voiceEn.trim() ? raw.voiceEn.trim() : base.voiceEn,
    voiceZh: typeof raw.voiceZh === 'string' && raw.voiceZh.trim() ? raw.voiceZh.trim() : base.voiceZh,
    rate: asNumber(raw.rate, base.rate, 0.5, 2),
    pitch: asNumber(raw.pitch, base.pitch, 0, 2),
    volume: asNumber(raw.volume, base.volume, 0, 1),
    style: typeof raw.style === 'string' && raw.style.trim() ? raw.style.trim().slice(0, 1000) : base.style,
    autoScroll: raw.autoScroll !== false,
    showCursor: raw.showCursor !== false
  }
}

export async function getDocPlaySettings(): Promise<DocPlayGlobalSettings> {
  try {
    const row = await getConfig(DOC_PLAY_SETTINGS_KEY)
    if (!row?.value) return { ...DEFAULT_DOC_PLAY_SETTINGS }
    const parsed = JSON.parse(row.value) as Record<string, unknown>
    return sanitizeDocPlaySettings(parsed)
  } catch {
    return { ...DEFAULT_DOC_PLAY_SETTINGS }
  }
}
