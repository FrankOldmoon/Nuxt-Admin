/**
 * Browser side of the Qwen-Omni-Realtime voice conversation.
 *
 * Flow:
 *   1. open /api/realtime/ws (authenticated session cookie)
 *   2. wait for upstream `session.created`, send `session.update`
 *      (persona instructions + PCM16 16 kHz input + PCM16 24 kHz output + server VAD)
 *   3. stream microphone PCM as `input_audio_buffer.append`
 *   4. play `response.audio.delta` PCM chunks and show live transcripts
 *
 * All audio encoding/decoding happens in the browser; the server only proxies
 * the WebSocket and keeps the DashScope API key server-side.
 */

export type RealtimeVoiceStatus = 'idle' | 'connecting' | 'listening' | 'speaking' | 'error'

export interface RealtimeVoiceOptions {
  instructions?: string
  voice?: string
  /** Page the widget runs on; course pages are paywall-checked by the server. */
  pagePath?: string
}

interface RealtimeVoiceState {
  active: ReturnType<typeof useState<boolean>>
  status: ReturnType<typeof useState<RealtimeVoiceStatus>>
  error: ReturnType<typeof useState<string>>
  userText: ReturnType<typeof useState<string>>
  assistantText: ReturnType<typeof useState<string>>
  muted: ReturnType<typeof useState<boolean>>
}

const INPUT_SAMPLE_RATE = 16000
const OUTPUT_SAMPLE_RATE = 24000
/** 100 ms of mono PCM16 at 16 kHz = 1600 samples = 3200 bytes. */
const INPUT_CHUNK_SAMPLES = 1600
const DEFAULT_VOICE = 'Tina'

function arrayBufferToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function base64ToInt16(base64: string): Int16Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytesToInt16(bytes)
}

function bytesToInt16(bytes: Uint8Array): Int16Array {
  const count = Math.floor(bytes.length / 2)
  const out = new Int16Array(count)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let i = 0; i < count; i++) out[i] = view.getInt16(i * 2, true)
  return out
}

function floatToInt16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length)
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i] ?? 0))
    out[i] = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767)
  }
  return out
}

function int16ToBytes(samples: Int16Array): Uint8Array {
  const bytes = new Uint8Array(samples.length * 2)
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < samples.length; i++) view.setInt16(i * 2, samples[i]!, true)
  return bytes
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null
  const w = window as typeof window & { webkitAudioContext?: typeof AudioContext }
  return w.AudioContext || w.webkitAudioContext || null
}

class RealtimeVoiceEngine {
  private state: RealtimeVoiceState
  private runId = 0
  private ws: WebSocket | null = null
  private micStream: MediaStream | null = null
  private inputCtx: AudioContext | null = null
  private outputCtx: AudioContext | null = null
  private sourceNode: MediaStreamAudioSourceNode | null = null
  private processor: ScriptProcessorNode | null = null
  private silentGain: GainNode | null = null
  private playbackSources: AudioBufferSourceNode[] = []
  private nextPlayTime = 0
  private instructions = ''
  private voice = ''
  private micStarted = false
  private responseDone = true
  private connectTimer = 0
  private sessionTimer = 0

  // Streaming 48k/etc -> 16k box-filter resampler state.
  private rsAcc = 0
  private rsCount = 0
  private rsPos = 0
  private pcmQueue: number[] = []

  constructor(state: RealtimeVoiceState) {
    this.state = state
  }

  start(options: RealtimeVoiceOptions = {}) {
    if (this.state.active.value) this.stop()
    const session = ++this.runId
    this.instructions = (options.instructions ?? '').trim()
    this.voice = (options.voice ?? '').trim()
    this.state.active.value = true
    this.state.status.value = 'connecting'
    this.state.error.value = ''
    this.state.userText.value = ''
    this.state.assistantText.value = ''
    this.state.muted.value = false
    this.micStarted = false
    this.responseDone = true
    this.resetAudioState()

    // Create/resume the output AudioContext inside the click gesture so later
    // playback of streamed PCM is allowed by the browser autoplay policy.
    const AudioCtor = getAudioContextCtor()
    if (!AudioCtor) {
      this.fail('当前浏览器不支持 Web Audio API')
      return
    }
    try {
      this.outputCtx = new AudioCtor({ latencyHint: 'interactive' })
      void this.outputCtx.resume().catch(() => {})
    } catch (error) {
      this.fail(error instanceof Error ? error.message : '音频播放初始化失败')
      return
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const pagePath = (options.pagePath ?? '').trim()
    const wsUrl = pagePath
      ? `${protocol}//${window.location.host}/api/realtime/ws?pagePath=${encodeURIComponent(pagePath)}`
      : `${protocol}//${window.location.host}/api/realtime/ws`
    const ws = new WebSocket(wsUrl)
    this.ws = ws

    this.connectTimer = window.setTimeout(() => {
      if (session === this.runId && this.state.status.value === 'connecting') {
        this.fail('实时语音连接超时，请检查网络或 DASHSCOPE_API_KEY 配置')
      }
    }, 15000)

    ws.onmessage = (event) => {
      if (session !== this.runId) return
      if (typeof event.data !== 'string') return
      let parsed: Record<string, unknown>
      try {
        parsed = JSON.parse(event.data) as Record<string, unknown>
      } catch {
        return
      }
      this.handleEvent(parsed, session)
    }
    ws.onerror = () => {
      // The close event carries the useful state; do not double-report here.
    }
    ws.onclose = () => {
      if (session !== this.runId || !this.state.active.value) return
      if (this.state.status.value !== 'error') {
        this.state.active.value = false
        this.state.status.value = 'error'
        this.state.error.value = this.state.error.value || '实时语音连接已断开'
      }
      this.cleanupAudio()
    }
  }

  stop() {
    this.runId++
    this.cleanupAudio()
    this.state.active.value = false
    this.state.status.value = 'idle'
    this.state.userText.value = ''
    this.state.assistantText.value = ''
    this.state.muted.value = false
  }

  setMuted(muted: boolean) {
    this.state.muted.value = muted
  }

  toggleMuted() {
    this.state.muted.value = !this.state.muted.value
  }

  private resetAudioState() {
    this.rsAcc = 0
    this.rsCount = 0
    this.rsPos = 0
    this.pcmQueue = []
    this.responseDone = true
    this.nextPlayTime = 0
  }

  private clearPlayback() {
    for (const src of this.playbackSources) {
      try {
        src.stop()
      } catch {
        // already ended
      }
    }
    this.playbackSources = []
    this.nextPlayTime = 0
  }

  private cleanupAudio() {
    if (this.connectTimer) {
      clearTimeout(this.connectTimer)
      this.connectTimer = 0
    }
    if (this.sessionTimer) {
      clearTimeout(this.sessionTimer)
      this.sessionTimer = 0
    }
    this.clearPlayback()
    try {
      this.processor?.disconnect()
      this.sourceNode?.disconnect()
      this.silentGain?.disconnect()
    } catch {
      // ignore
    }
    this.processor = null
    this.sourceNode = null
    this.silentGain = null
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) track.stop()
      this.micStream = null
    }
    if (this.inputCtx) {
      void this.inputCtx.close().catch(() => {})
      this.inputCtx = null
    }
    if (this.outputCtx) {
      void this.outputCtx.close().catch(() => {})
      this.outputCtx = null
    }
    const ws = this.ws
    this.ws = null
    if (ws) {
      try {
        ws.close()
      } catch {
        // ignore
      }
    }
    this.micStarted = false
  }

  private fail(message: string) {
    this.state.active.value = false
    this.state.status.value = 'error'
    this.state.error.value = message
    this.runId++
    this.cleanupAudio()
  }

  private send(payload: Record<string, unknown>): boolean {
    const ws = this.ws
    if (!ws || ws.readyState !== WebSocket.OPEN) return false
    try {
      ws.send(JSON.stringify(payload))
      return true
    } catch {
      return false
    }
  }

  private handleEvent(event: Record<string, unknown>, session: number) {
    const type = String(event.type ?? '')
    switch (type) {
      case 'realtime:status': {
        const data = (event.data ?? {}) as Record<string, unknown>
        const status = String(data.status ?? '')
        if (status === 'error') {
          this.fail(String(data.message || '实时语音连接失败'))
        } else if (status === 'closed' && this.state.active.value && this.state.status.value !== 'error') {
          this.fail('实时语音连接已关闭')
        } else if (status === 'connected' && typeof data.voice === 'string' && data.voice) {
          // Keep the server-configured voice when the caller did not override it.
          if (!this.voice) this.voice = data.voice
        }
        return
      }
      case 'session.created': {
        if (this.connectTimer) {
          clearTimeout(this.connectTimer)
          this.connectTimer = 0
        }
        this.sendSessionUpdate()
        return
      }
      case 'session.updated': {
        if (this.sessionTimer) {
          clearTimeout(this.sessionTimer)
          this.sessionTimer = 0
        }
        if (!this.micStarted) void this.startMicrophone(session)
        return
      }
      case 'input_audio_buffer.speech_started': {
        // User barged in: stop queued model audio immediately.
        this.clearPlayback()
        this.responseDone = true
        this.state.status.value = 'listening'
        return
      }
      case 'response.created': {
        this.responseDone = false
        this.state.assistantText.value = ''
        return
      }
      case 'response.audio.delta': {
        const delta = typeof event.delta === 'string' ? event.delta : ''
        if (delta) {
          this.playAudioDelta(delta)
          this.state.status.value = 'speaking'
        }
        return
      }
      case 'response.audio_transcript.delta': {
        const delta = typeof event.delta === 'string' ? event.delta : ''
        if (delta) this.state.assistantText.value += delta
        return
      }
      case 'response.audio_transcript.done': {
        if (typeof event.transcript === 'string' && event.transcript) {
          this.state.assistantText.value = event.transcript
        }
        return
      }
      case 'response.audio.done':
      case 'response.done': {
        this.responseDone = true
        this.maybeFinishSpeaking()
        return
      }
      case 'conversation.item.input_audio_transcription.delta': {
        const text = typeof event.text === 'string' ? event.text : ''
        const stash = typeof event.stash === 'string' ? event.stash : ''
        const delta = typeof event.delta === 'string' ? event.delta : ''
        this.state.userText.value = `${text}${stash || delta}`
        return
      }
      case 'conversation.item.input_audio_transcription.completed': {
        this.state.userText.value = typeof event.transcript === 'string' ? event.transcript : this.state.userText.value
        return
      }
      case 'error': {
        const err = event.error as { message?: unknown } | string | undefined
        const message = typeof err === 'string'
          ? err
          : (typeof err?.message === 'string' ? err.message : (typeof event.message === 'string' ? event.message : '实时语音服务返回错误'))
        this.fail(message)
        return
      }
      default:
        return
    }
  }

  private sendSessionUpdate() {
    const voice = this.voice || DEFAULT_VOICE
    this.voice = voice
    const sent = this.send({
      type: 'session.update',
      session: {
        modalities: ['text', 'audio'],
        instructions: this.instructions,
        voice,
        input_audio_transcription: { model: 'qwen3-asr-flash-realtime' },
        audio: {
          input: {
            format: {
              type: 'pcm',
              sample_rate: INPUT_SAMPLE_RATE,
              sample_format: 's16le',
              channels: 1,
              packing: 'interleaved',
              channel_layout: 'mono'
            }
          },
          output: {
            format: { type: 'pcm', sample_rate: OUTPUT_SAMPLE_RATE },
            voice
          }
        },
        turn_detection: {
          type: 'server_vad',
          threshold: 0.5,
          silence_duration_ms: 800
        }
      }
    })
    if (!sent) {
      this.fail('实时语音连接尚未就绪')
      return
    }
    this.sessionTimer = window.setTimeout(() => {
      if (this.state.active.value && this.state.status.value === 'connecting') {
        this.fail('实时语音会话配置超时')
      }
    }, 15000)
  }

  private async startMicrophone(session: number) {
    if (this.micStarted) return
    this.micStarted = true
    if (!navigator.mediaDevices?.getUserMedia) {
      this.fail('当前浏览器不支持麦克风采集（需要 HTTPS 或 localhost）')
      return
    }
    const AudioCtor = getAudioContextCtor()
    if (!AudioCtor) {
      this.fail('当前浏览器不支持 Web Audio API')
      return
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      })
    } catch (error) {
      const name = (error as { name?: string } | null)?.name
      this.fail(name === 'NotAllowedError' || name === 'SecurityError'
        ? '麦克风权限被拒绝，请允许浏览器使用麦克风后重试'
        : '无法打开麦克风，请检查设备是否可用')
      return
    }
    if (session !== this.runId || !this.state.active.value) {
      for (const track of stream.getTracks()) track.stop()
      return
    }
    this.micStream = stream
    try {
      const ctx = new AudioCtor()
      this.inputCtx = ctx
      await ctx.resume().catch(() => {})
      const source = ctx.createMediaStreamSource(stream)
      const processor = ctx.createScriptProcessor(4096, 1, 1)
      const silentGain = ctx.createGain()
      silentGain.gain.value = 0
      source.connect(processor)
      processor.connect(silentGain)
      silentGain.connect(ctx.destination)
      this.sourceNode = source
      this.processor = processor
      this.silentGain = silentGain
      processor.onaudioprocess = (audioEvent) => {
        if (session !== this.runId || !this.state.active.value || this.state.muted.value) return
        const input = audioEvent.inputBuffer.getChannelData(0)
        this.pushMicSamples(input, ctx.sampleRate)
      }
      this.state.status.value = 'listening'
    } catch (error) {
      this.fail(error instanceof Error ? error.message : '麦克风音频初始化失败')
    }
  }

  private pushMicSamples(input: Float32Array, sampleRate: number) {
    let pcm: Int16Array
    if (sampleRate === INPUT_SAMPLE_RATE) {
      pcm = floatToInt16(input)
    } else {
      const ratio = sampleRate / INPUT_SAMPLE_RATE
      const out: number[] = []
      for (let i = 0; i < input.length; i++) {
        this.rsAcc += input[i] ?? 0
        this.rsCount++
        this.rsPos++
        if (this.rsPos >= ratio) {
          const avg = this.rsAcc / Math.max(1, this.rsCount)
          const v = Math.max(-1, Math.min(1, avg))
          out.push(v < 0 ? Math.round(v * 32768) : Math.round(v * 32767))
          this.rsAcc = 0
          this.rsCount = 0
          this.rsPos -= ratio
        }
      }
      pcm = Int16Array.from(out)
    }
    for (let i = 0; i < pcm.length; i++) this.pcmQueue.push(pcm[i]!)

    while (this.pcmQueue.length >= INPUT_CHUNK_SAMPLES) {
      const chunk = this.pcmQueue.splice(0, INPUT_CHUNK_SAMPLES)
      const bytes = int16ToBytes(Int16Array.from(chunk))
      const ok = this.send({
        type: 'input_audio_buffer.append',
        audio: arrayBufferToBase64(bytes)
      })
      if (!ok) break
    }
  }

  private playAudioDelta(base64: string) {
    const ctx = this.outputCtx
    if (!ctx) return
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    let pcm: Int16Array
    try {
      pcm = base64ToInt16(base64)
    } catch {
      return
    }
    if (!pcm.length) return
    const buffer = ctx.createBuffer(1, pcm.length, OUTPUT_SAMPLE_RATE)
    const channel = buffer.getChannelData(0)
    for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i]! / 32768

    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.connect(ctx.destination)
    const startAt = Math.max(ctx.currentTime + 0.03, this.nextPlayTime || 0)
    src.start(startAt)
    this.nextPlayTime = startAt + buffer.duration
    this.playbackSources.push(src)
    src.onended = () => {
      const index = this.playbackSources.indexOf(src)
      if (index >= 0) this.playbackSources.splice(index, 1)
      this.maybeFinishSpeaking()
    }
  }

  private maybeFinishSpeaking() {
    if (!this.state.active.value) return
    if (this.responseDone && this.playbackSources.length === 0) {
      this.state.status.value = 'listening'
    }
  }
}

let engine: RealtimeVoiceEngine | null = null

export function useRealtimeVoice() {
  const state: RealtimeVoiceState = {
    active: useState<boolean>('chat:realtime:active', () => false),
    status: useState<RealtimeVoiceStatus>('chat:realtime:status', () => 'idle'),
    error: useState<string>('chat:realtime:error', () => ''),
    userText: useState<string>('chat:realtime:userText', () => ''),
    assistantText: useState<string>('chat:realtime:assistantText', () => ''),
    muted: useState<boolean>('chat:realtime:muted', () => false)
  }

  const getEngine = () => {
    if (!import.meta.client) return null
    if (!engine) engine = new RealtimeVoiceEngine(state)
    return engine
  }

  return {
    ...state,
    start: (options?: RealtimeVoiceOptions) => getEngine()?.start(options),
    stop: () => getEngine()?.stop(),
    setMuted: (muted: boolean) => getEngine()?.setMuted(muted),
    toggleMuted: () => getEngine()?.toggleMuted()
  }
}
