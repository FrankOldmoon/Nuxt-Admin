import { getConfigValue } from './configs'

/**
 * Shared config for the Qwen-Omni-Realtime voice proxy.
 *
 * Env takes precedence over the `configs` table (same pattern as `llm.*`):
 *   DASHSCOPE_API_KEY / DASHSCOPE_REALTIME_API_KEY  -> realtime.apiKey
 *   DASHSCOPE_REALTIME_URL                          -> realtime.url
 *   DASHSCOPE_REALTIME_MODEL                        -> realtime.model
 *   DASHSCOPE_REALTIME_VOICE                        -> realtime.voice
 */

function readEnv(name: string): string | undefined {
  const value = process.env[name]?.trim()
  return value || undefined
}

export const DEFAULT_REALTIME_URL = 'wss://llm-ah9nj9rrxgvw01kj.cn-beijing.maas.aliyuncs.com/api-ws/v1/realtime'
export const DEFAULT_REALTIME_MODEL = 'qwen3.8-omni-flash-realtime'
export const DEFAULT_REALTIME_VOICE = 'Tina'

export interface RealtimeConfig {
  apiKey: string
  url: string
  model: string
  voice: string
}

export async function loadRealtimeConfig(): Promise<RealtimeConfig> {
  const [dbApiKey, dbUrl, dbModel, dbVoice] = await Promise.all([
    getConfigValue<string>('realtime.apiKey', ''),
    getConfigValue<string>('realtime.url', DEFAULT_REALTIME_URL),
    getConfigValue<string>('realtime.model', DEFAULT_REALTIME_MODEL),
    getConfigValue<string>('realtime.voice', DEFAULT_REALTIME_VOICE)
  ])
  return {
    apiKey: readEnv('DASHSCOPE_REALTIME_API_KEY') ?? readEnv('DASHSCOPE_API_KEY') ?? dbApiKey,
    url: readEnv('DASHSCOPE_REALTIME_URL') ?? dbUrl ?? DEFAULT_REALTIME_URL,
    model: readEnv('DASHSCOPE_REALTIME_MODEL') ?? dbModel ?? DEFAULT_REALTIME_MODEL,
    voice: readEnv('DASHSCOPE_REALTIME_VOICE') ?? dbVoice ?? DEFAULT_REALTIME_VOICE
  }
}
