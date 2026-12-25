<script setup lang="ts">
import type { LlmChatMessage } from '~/composables/useLlmChat'
import type { ChatAttachment, ToolCallOutput, ToolCallRequest } from '~/composables/useChatTools'
import { buildAttachmentNote, buildChatSystemPrompt, executeToolCall, parseToolReply } from '~/composables/useChatTools'
import type { ChatUiInstance } from '~/composables/useChatUi'
import { chatUiRegistry, buildUiSystemPrompt, parseUiReply } from '~/composables/useChatUi'
import { applyChatCardSeed, chatExtensionsVersion, findChatTool, getChatCatalogProvider, getChatContext, getChatPersona, quoteChatTool } from '~/composables/useChatExtensions'
import ChatRealtimeVoice from '~/components/chat/ChatRealtimeVoice.vue'
import ChatMarkdown from '~/components/chat/ChatMarkdown.vue'
import { useRealtimeVoice } from '~/composables/useRealtimeVoice'

/**
 * Floating AI chat widget (bottom-right).
 *
 * Built with the Nuxt UI chat components (UChatMessages / UChatMessage /
 * UChatPrompt / UChatPromptSubmit) and powered by the project's existing
 * LLM backend (`useLlmChat` → WebSocket streaming with HTTP fallback).
 *
 * Client-side tool calling (plan B): the model may end a reply with a
 * ```tool JSON block "pointing at" a registered tool (see useChatTools).
 * This widget parses the block, executes the tool in the browser on the
 * attached files, renders the produced files as download cards, and feeds
 * the result back to the model for a short confirmation.
 */
interface ChatPart {
  type: 'text'
  text: string
}

interface PaperMatch {
  series: string
  title: string
  label: 'Question Paper' | 'Mark Scheme'
  file: string
}

interface PaperCourseRef {
  key: string
  title: string
  qualificationName: string
  subjectName: string
  boardName: string
  href: string
}

interface PaperSearchPayload {
  query: string
  year: string | null
  paperType: 'question' | 'mark-scheme' | 'all'
  course: PaperCourseRef | null
  matches: PaperMatch[]
  candidates: PaperCourseRef[]
  availableCourses: PaperCourseRef[]
  availableYears: string[]
}

interface ChatUiMessage {
  id: string
  role: 'user' | 'assistant'
  parts: ChatPart[]
  papers?: PaperMatch[]
  courseHref?: string
  /** Files the user attached to this message (kept in the browser only). */
  attachments?: ChatAttachment[]
  /** Files produced by tool execution, offered as download cards. */
  files?: ToolCallOutput[]
  /** Registered UI card returned by the model (see useChatUi.ts). */
  ui?: ChatUiInstance
}

type ChatStatus = 'ready' | 'submitted' | 'streaming' | 'error'

/** "download the 2024 AQA GCSE Chemistry past paper" and Chinese equivalents. */
const PAST_PAPER_INTENT = /past\s*papers?|pastpapers?|mark\s*scheme|真题|试卷|评分标准/i
/** Only auto-trigger a download when the user explicitly asks for it. */
const DOWNLOAD_INTENT = /download|下载|保存|导出|给我|发我/i

/** Client-side caps for chat attachments (decoding happens in memory). */
const MAX_ATTACH_MB = 50
const MAX_ATTACH_FILES = 5
/** Files the browsers tools can work on; anything else is rejected up front. */
const ATTACH_ACCEPT = 'image/*,application/pdf,.pdf,.csv,.xlsx,.xls,.zip'
const ATTACH_EXT = /\.(pdf|csv|xlsx|xls|zip)$/i

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { isLoggedIn } = useAuth()
const { streamLlmChat } = useLlmChat()

const open = ref(false)
const expanded = ref(false)
const voiceOpen = ref(false)
const voiceInstructions = ref('')
const realtimeVoice = useRealtimeVoice()
const { active: playActive, pauseNarration, resumeNarration } = useDocPlay()
let pausedNarrationForChat = false

const REALTIME_DEFAULT_INSTRUCTIONS = 'You are a helpful course knowledge Q&A tutor. Reply in the user\'s language. Explain concepts, formulas and problem-solving steps clearly, and help the student understand the method.'
const input = ref('')
const messages = ref<ChatUiMessage[]>([])
const status = ref<ChatStatus>('ready')
const abortController = ref<AbortController | null>(null)
const pendingFiles = ref<File[]>([])
const attachError = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const dragging = ref(false)

/** Starter prompts for the course knowledge Q&A persona. */
const suggestions = computed(() => String(locale.value).toLowerCase().startsWith('zh')
  ? ['解释一下这道数学题的解题思路', '这个物理公式什么时候适用？', '帮我梳理这个章节的考试重点', '这道真题的易错点在哪里？']
  : ['Explain the approach to this maths problem', 'When does this physics formula apply?', 'Summarise the exam focus of this chapter', 'What are the common mistakes in this question?'])

function useSuggestion(text: string) {
  input.value = text
}

const busy = computed(() => status.value === 'submitted' || status.value === 'streaming')

/** Chat may run at most three tool rounds per turn. */
const MAX_TOOL_ROUNDS = 3
/** "Don't ask before charging" preference (per browser). */
const SKIP_CONFIRM_KEY = 'chat.skipCreditConfirm'
const skipConfirm = ref(false)

/**
 * A metered run the model asked for but the teacher has not confirmed yet.
 * Nothing is deducted until `confirmProceed`; the loop resumes from `next`.
 */
interface ToolLoopContext {
  systemMsg: LlmChatMessage
  baseHistory: LlmChatMessage[]
  assistant: ChatUiMessage
  controller: AbortController
  attachments: ChatAttachment[]
}

const confirmState = ref<null | {
  cost: number
  balance: number
  call: ToolCallRequest
  next: number
  ctx: ToolLoopContext
}>(null)

onMounted(() => {
  try {
    skipConfirm.value = localStorage.getItem(SKIP_CONFIRM_KEY) === '1'
  } catch {
    skipConfirm.value = false
  }
})

function routeParams(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(route.params)) {
    if (Array.isArray(value)) out[key] = value.map(String).join('/')
    else if (value != null) out[key] = String(value)
  }
  return out
}

/** Persona (default tool assistant or module override) plus page knowledge. */
async function buildSystemPrompt(): Promise<string> {
  const persona = getChatPersona({ loggedIn: isLoggedIn.value, region: region.value })
  const base = persona
    || `${buildChatSystemPrompt()}\n\n${buildUiSystemPrompt(isLoggedIn.value, region.value, allowedToolIds.value)}`
  const pageContext = await getChatContext({ path: route.path, params: routeParams() })
  return pageContext ? `${base}\n\n${pageContext}` : base
}

async function startRealtimeVoice() {
  if (!isLoggedIn.value) return
  const base = getChatPersona({ loggedIn: isLoggedIn.value, region: region.value }) || REALTIME_DEFAULT_INSTRUCTIONS
  voiceInstructions.value = base
  voiceOpen.value = true
  const pageContext = await getChatContext({ path: route.path, params: routeParams() })
  if (!voiceOpen.value) return
  voiceInstructions.value = pageContext ? `${base}\n\n${pageContext}` : base
  realtimeVoice.start({
    instructions: voiceInstructions.value,
    pagePath: route.path,
    locale: String(locale.value)
  })
}

function closeRealtimeVoice() {
  // Keep the voice conversation in the regular chat history when leaving voice mode.
  for (const item of realtimeVoice.history.value ?? []) {
    const text = item.text.trim()
    if (!text) continue
    messages.value.push(createMessage(item.role, text))
  }
  realtimeVoice.stop()
  voiceOpen.value = false
}

// In teacher playback mode: opening the chat pauses narration, closing it resumes.
watch(open, (isOpen) => {
  if (isOpen) {
    if (playActive.value && pauseNarration()) pausedNarrationForChat = true
    return
  }
  if (voiceOpen.value) closeRealtimeVoice()
  if (pausedNarrationForChat) {
    pausedNarrationForChat = false
    resumeNarration()
  }
})

watch(playActive, (active) => {
  if (!active) {
    pausedNarrationForChat = false
    return
  }
  if (open.value && pauseNarration()) pausedNarrationForChat = true
})

watch(skipConfirm, (value) => {
  try {
    localStorage.setItem(SKIP_CONFIRM_KEY, value ? '1' : '0')
  } catch {
    // Private mode: the preference simply does not survive a reload.
  }
})

/**
 * Region / permission filtering comes from whichever module registered a
 * catalog provider (see useChatExtensions). Without one (e.g. a bare base
 * deployment) nothing is filtered and all registered cards are offered.
 */
interface ChatCatalogContext {
  region?: string
  allowedToolIds?: Set<string>
}

const { data: chatContext, refresh: refreshChatContext } = await useAsyncData<ChatCatalogContext>(
  'chat:catalog-context',
  async () => {
    const provider = getChatCatalogProvider()
    if (!provider) return {}
    const region = provider.region
      ? await provider.region().catch(() => undefined)
      : undefined
    const allowedToolIds = provider.allowedToolIds
      ? await provider.allowedToolIds().catch(() => undefined)
      : undefined
    return { region, allowedToolIds }
  },
  { default: () => ({}), server: false }
)
const region = computed(() => chatContext.value?.region)
const allowedToolIds = computed(() => chatContext.value?.allowedToolIds)

// Modules may register after this component mounted (their chat plugin is
// deferred to keep the first load small); resolve the context once they do.
watch(chatExtensionsVersion, () => {
  if (!getChatCatalogProvider()) return
  if (chatContext.value?.region || chatContext.value?.allowedToolIds) return
  void refreshChatContext()
})

let messageSeq = 0

function createMessage(role: ChatUiMessage['role'], text = '', attachments: ChatAttachment[] = []): ChatUiMessage {
  return {
    id: `chat-${Date.now()}-${++messageSeq}`,
    role,
    parts: [{ type: 'text', text }],
    attachments: attachments.length ? attachments : undefined
  }
}

/** Revoke the object URLs of tool-produced files (reset / unmount). */
function revokeOutputUrls() {
  for (const m of messages.value) {
    for (const f of m.files ?? []) URL.revokeObjectURL(f.url)
  }
}

function reset() {
  abortController.value?.abort()
  abortController.value = null
  confirmState.value = null
  revokeOutputUrls()
  messages.value = []
  input.value = ''
  pendingFiles.value = []
  attachError.value = ''
  status.value = 'ready'
}

onBeforeUnmount(() => {
  revokeOutputUrls()
  realtimeVoice.stop()
})

/**
 * One streaming LLM turn. The tool-protocol system prompt is prepended
 * client-side, so no server change is needed for the convention to work.
 */
async function streamInto(
  systemMsg: LlmChatMessage,
  history: LlmChatMessage[],
  assistant: ChatUiMessage,
  controller: AbortController
) {
  let firstChunk = true
  await streamLlmChat([systemMsg, ...history], (delta) => {
    if (firstChunk) {
      firstChunk = false
      status.value = 'streaming'
    }
    assistant.parts[0]!.text += delta
  }, controller.signal, { pagePath: route.path })
}

/** Strip the (last) ```ui block from the reply text and attach the card. */
function applyUiBlock(assistant: ChatUiMessage) {
  const parsedUi = parseUiReply(assistant.parts[0]!.text, region.value, allowedToolIds.value)
  if (parsedUi) {
    assistant.parts[0]!.text = parsedUi.cleanedText
    assistant.ui = parsedUi.ui
  }
}

async function run(prompt: string, appendUser = true, attachments: ChatAttachment[] = []) {
  if (appendUser) messages.value.push(createMessage('user', prompt, attachments))
  const assistantIndex = messages.value.push(createMessage('assistant')) - 1
  // Read through the reactive array so mutations on `parts[0].text` trigger re-render
  const assistant = messages.value[assistantIndex]!

  const baseHistory: LlmChatMessage[] = messages.value
    .filter(m => m.id !== assistant.id && m.parts[0]?.text)
    .map(m => ({ role: m.role, content: messageText(m) + buildAttachmentNote(m.attachments ?? []) }))
  // Persona (possibly module override) + page-specific course knowledge.
  const systemContent = await buildSystemPrompt()
  const systemMsg: LlmChatMessage = {
    role: 'system',
    content: systemContent
  }

  status.value = 'submitted'
  const controller = new AbortController()
  abortController.value = controller

  const ctx: ToolLoopContext = { systemMsg, baseHistory, assistant, controller, attachments }

  try {
    await streamInto(systemMsg, baseHistory, assistant, controller)
    applyUiBlock(assistant)
    await runToolLoop(ctx, 0)
  } catch (e: unknown) {
    handleRunError(e, controller, assistant)
  } finally {
    if (abortController.value === controller) abortController.value = null
  }
}

function handleRunError(e: unknown, controller: AbortController, assistant: ChatUiMessage) {
  if (controller.signal.aborted) {
    status.value = 'ready'
    return
  }
  status.value = 'error'
  assistant.parts[0]!.text = extractErrorMessage(e, t('chat.error'))
}

/**
 * Tool loop: the model may request up to three sequential runs. A metered tool
 * pauses here until the teacher confirms the price (see `confirmState`).
 */
async function runToolLoop(ctx: ToolLoopContext, start: number) {
  for (let i = start; i < MAX_TOOL_ROUNDS; i++) {
    const parsed = parseToolReply(ctx.assistant.parts[0]!.text)
    if (!parsed) break

    // Strip the block from the visible text before anything else runs
    ctx.assistant.parts[0]!.text = parsed.cleanedText

    const entry = findChatTool(parsed.call.tool)
    const quote = entry ? await quoteChatTool(entry) : null
    if (quote && quote.cost > 0 && !skipConfirm.value) {
      confirmState.value = {
        cost: quote.cost,
        balance: quote.balance,
        call: parsed.call,
        next: i + 1,
        ctx
      }
      status.value = 'ready'
      return
    }

    await executeAndContinue(ctx, parsed.call, i + 1)
    if (confirmState.value) return
  }
  if (!confirmState.value) status.value = 'ready'
}

/** Run one tool call, show its output card, then let the model summarise it. */
async function executeAndContinue(ctx: ToolLoopContext, call: ToolCallRequest, next: number) {
  status.value = 'submitted'
  const result = await executeToolCall(call, ctx.attachments)
  const outputs = result.outputs ?? []

  if (outputs.length) ctx.assistant.files = [...(ctx.assistant.files ?? []), ...outputs]
  // Always offer the matching tool card, preloaded with the same files, so
  // the user can tweak the parameters and re-run without uploading again.
  showToolCard(ctx.assistant, result.uiId, ctx.attachments, call.args)

  const produced = outputs.map(item => `"${item.name}" (${formatBytes(item.size)})`).join(', ')
  const resultText = result.ok
    ? `[tool result] ${call.tool}: success, produced ${produced || 'no files'}${result.note ? ` — ${result.note}` : ''}. Briefly confirm the outcome and mention that the tool card below is preloaded for adjustments.`
    : `[tool result] ${call.tool}: failed — ${result.error}. Briefly apologize and tell the user the tool card below is preloaded so they can adjust it there.`

  await streamInto(ctx.systemMsg, [
    ...ctx.baseHistory,
    { role: 'assistant', content: ctx.assistant.parts[0]!.text },
    { role: 'user', content: resultText }
  ], ctx.assistant, ctx.controller)
  applyUiBlock(ctx.assistant)
  status.value = 'ready'
  await runToolLoop(ctx, next)
}

/** The teacher accepted the price: charge through the normal run path. */
async function confirmProceed() {
  const state = confirmState.value
  if (!state) return
  confirmState.value = null
  try {
    await executeAndContinue(state.ctx, state.call, state.next)
  } catch (e: unknown) {
    handleRunError(e, state.ctx.controller, state.ctx.assistant)
  }
}

/** The teacher declined: nothing is charged and the turn ends. */
function confirmCancel() {
  const state = confirmState.value
  if (!state) return
  confirmState.value = null
  const current = state.ctx.assistant.parts[0]!.text
  state.ctx.assistant.parts[0]!.text = `${current}${current ? '\n\n' : ''}${t('chat.creditCancelled')}`.trim()
  status.value = 'ready'
}

function onSubmit() {
  const prompt = input.value.trim()
  if (!prompt || !isLoggedIn.value) return
  // A pending charge confirmation owns the turn: answer it first.
  if (busy.value || confirmState.value) return
  input.value = ''

  const attachments = takePendingAttachments()
  if (PAST_PAPER_INTENT.test(prompt) && !attachments.length) void runPastPaperSearch(prompt)
  else void run(prompt, true, attachments)
}

/** Move the pending files into attachments for the message being sent. */
function takePendingAttachments(): ChatAttachment[] {
  const files = pendingFiles.value
  pendingFiles.value = []
  attachError.value = ''
  return files.map(file => ({ name: file.name, size: file.size, type: file.type, file }))
}

function onPickFile() {
  fileInput.value?.click()
}

function onFileChange(e: Event) {
  const inputEl = e.target as HTMLInputElement
  const picked = [...(inputEl.files ?? [])]
  inputEl.value = ''
  if (picked.length) addFiles(picked)
}

/** Shared validation for the picker, drag-and-drop and future paste input. */
function addFiles(picked: File[]) {
  if (!picked.length) return

  const accepted: File[] = []
  for (const file of picked) {
    if (!file.type.startsWith('image/') && !ATTACH_EXT.test(file.name)) {
      attachError.value = t('chat.unsupportedFile', { name: file.name })
      return
    }
    if (file.size > MAX_ATTACH_MB * 1024 * 1024) {
      attachError.value = t('chat.fileTooLarge', { max: MAX_ATTACH_MB })
      return
    }
    accepted.push(file)
  }

  const merged = [...pendingFiles.value, ...accepted].slice(0, MAX_ATTACH_FILES)
  if (pendingFiles.value.length + accepted.length > MAX_ATTACH_FILES) {
    attachError.value = t('chat.tooManyFiles', { max: MAX_ATTACH_FILES })
  } else {
    attachError.value = ''
  }
  pendingFiles.value = merged
}

/** Drop files straight onto the panel — no need to find the paperclip. */
function onDropFiles(e: DragEvent) {
  dragging.value = false
  const picked = [...(e.dataTransfer?.files ?? [])]
  if (!picked.length) return
  addFiles(picked)
}

function removePendingFile(index: number) {
  pendingFiles.value = pendingFiles.value.filter((_, position) => position !== index)
  attachError.value = ''
}

/** Chat runs the tool, then hands the same files (and args) to the tool card. */
function showToolCard(assistant: ChatUiMessage, uiId: string | undefined, attachments: ChatAttachment[], args: Record<string, unknown>) {
  if (!uiId) return
  const descriptor = chatUiRegistry(region.value, allowedToolIds.value)[uiId]
  if (!descriptor) return
  applyChatCardSeed(descriptor.target, {
    cardId: uiId,
    toolId: descriptor.toolId,
    files: attachments.map(item => item.file),
    args
  })
  assistant.ui = { id: uiId, descriptor }
}

function messageText(message: ChatUiMessage): string {
  return message.parts.filter(part => part.type === 'text').map(part => part.text).join('')
}

/** Attachment/download icon that reflects the actual file type. */
function fileIcon(name: string): string {
  if (/\.pdf$/i.test(name)) return 'i-lucide-file-text'
  if (/\.(csv|xlsx|xls)$/i.test(name)) return 'i-lucide-file-spreadsheet'
  if (/\.zip$/i.test(name)) return 'i-lucide-folder-archive'
  if (/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(name)) return 'i-lucide-image'
  return 'i-lucide-file'
}

function paperLabel(label: PaperMatch['label']): string {
  return t(label === 'Mark Scheme' ? 'chat.papers.markScheme' : 'chat.papers.questionPaper')
}

/** Same-origin PDF: a single programmatic click is allowed while the send gesture is fresh. */
function triggerDownload(file: string) {
  const link = document.createElement('a')
  link.href = file
  link.download = ''
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

/**
 * Resolve "download the 2024 AQA GCSE Chemistry past paper" against the locally
 * downloaded papers instead of asking the LLM, so the reply contains real files.
 */
async function runPastPaperSearch(prompt: string) {
  messages.value.push(createMessage('user', prompt))
  status.value = 'submitted'

  let data: PaperSearchPayload
  try {
    data = await $fetch<PaperSearchPayload>('/api/aiexam/past-papers/search', { query: { q: prompt } })
  } catch {
    // Module disabled or endpoint unreachable — fall back to a normal LLM reply.
    await run(prompt, false)
    return
  }

  const assistant = createMessage('assistant')
  const lines: string[] = []

  if (data.matches.length) {
    lines.push(t('chat.papers.found', {
      count: data.matches.length,
      course: data.course?.title ?? prompt
    }))
    assistant.papers = data.matches
    assistant.courseHref = data.course?.href
    if (DOWNLOAD_INTENT.test(prompt)) {
      const single = data.matches.length === 1 ? data.matches[0] : undefined
      if (single) {
        triggerDownload(single.file)
        lines.push(t('chat.papers.downloading', { title: single.title }))
      } else {
        lines.push(t('chat.papers.choose'))
      }
    }
  } else if (data.course) {
    lines.push(t('chat.papers.noYear', {
      year: data.year ?? '-',
      course: data.course.title,
      years: data.availableYears.join(' / ') || '-'
    }))
  } else if (data.candidates.length) {
    lines.push(t('chat.papers.candidates'))
    lines.push(...data.candidates.map(course => `• ${course.title}`))
  } else {
    lines.push(t('chat.papers.noCourse', { query: prompt }))
    if (data.availableCourses.length) {
      lines.push('')
      lines.push(t('chat.papers.availableCourses'))
      lines.push(...data.availableCourses.map(course => `• ${course.title}`))
    }
  }

  assistant.parts[0]!.text = lines.join('\n')
  messages.value.push(assistant)
  status.value = 'ready'
}

function onStop() {
  abortController.value?.abort()
}

function onReload() {
  // Drop the failed assistant reply, then retry the last user prompt
  if (messages.value[messages.value.length - 1]?.role === 'assistant') messages.value.pop()
  const lastUser = messages.value[messages.value.length - 1]
  if (!lastUser || lastUser.role !== 'user') {
    status.value = 'ready'
    return
  }
  const prompt = lastUser.parts[0]?.text ?? ''
  messages.value.pop()
  status.value = 'ready'
  if (prompt) void run(prompt)
}
</script>

<template>
  <div class="fixed right-6 bottom-6 z-50 flex flex-col items-end gap-3 print:hidden">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="translate-y-2 scale-95 opacity-0"
      enter-to-class="translate-y-0 scale-100 opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="translate-y-0 scale-100 opacity-100"
      leave-to-class="translate-y-2 scale-95 opacity-0"
    >
      <div
        v-if="open"
        role="dialog"
        :aria-label="t('chat.title')"
        class="flex flex-col overflow-hidden border border-default bg-default shadow-xl"
        :class="expanded
          ? 'fixed inset-0 z-[60] h-dvh w-full max-w-none rounded-none border-0'
          : voiceOpen
            ? 'relative h-[min(44rem,calc(100dvh-6rem))] w-[min(24rem,calc(100vw-3rem))] rounded-2xl'
            : 'relative h-[min(32rem,calc(100dvh-8rem))] w-[min(24rem,calc(100vw-3rem))] rounded-2xl'"
        @dragover.prevent="dragging = true"
        @dragleave.prevent="dragging = false"
        @drop.prevent="onDropFiles"
      >
        <div
          v-if="dragging"
          class="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-2xl border-2 border-dashed border-primary bg-primary/10"
        >
          <p class="flex items-center gap-2 text-sm font-medium text-primary">
            <UIcon
              name="i-lucide-file-up"
              class="size-5"
            />
            {{ t('chat.dropFiles') }}
          </p>
        </div>
        <!-- Header -->
        <div class="flex items-center gap-2 border-b border-default px-4 py-3">
          <UIcon
            name="i-lucide-bot"
            class="size-5 shrink-0 text-primary"
          />
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-semibold text-highlighted">
              {{ t('chat.title') }}
            </p>
            <p class="truncate text-xs text-muted">
              {{ t('chat.subtitle') }}
            </p>
          </div>
          <UButton
            v-if="isLoggedIn && !voiceOpen"
            icon="i-lucide-audio-lines"
            color="primary"
            variant="soft"
            size="xs"
            class="shrink-0"
            :label="t('chat.realtime.button')"
            @click="startRealtimeVoice"
          />
          <UButton
            :icon="expanded ? 'i-lucide-minimize-2' : 'i-lucide-maximize-2'"
            color="neutral"
            variant="ghost"
            size="xs"
            :aria-label="expanded ? t('chat.collapse') : t('chat.expand')"
            @click="expanded = !expanded"
          />
          <UButton
            v-if="messages.length"
            icon="i-lucide-rotate-ccw"
            color="neutral"
            variant="ghost"
            size="xs"
            :aria-label="t('chat.clear')"
            @click="reset"
          />
          <UButton
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            size="xs"
            :aria-label="t('chat.close')"
            @click="open = false"
          />
        </div>

        <template v-if="!voiceOpen">
        <!-- Messages -->
        <div class="min-h-0 flex-1 overflow-y-auto px-1 py-3">
          <div
            v-if="!messages.length"
            class="flex h-full flex-col items-center justify-center gap-2 px-6 text-center"
          >
            <UIcon
              name="i-lucide-sparkles"
              class="size-8 text-primary"
            />
            <p class="text-sm font-medium text-highlighted">
              {{ t('chat.welcomeTitle') }}
            </p>
            <p class="text-xs text-muted">
              {{ t('chat.welcomeHint') }}
            </p>
            <div
              v-if="isLoggedIn"
              class="mt-2 flex flex-wrap justify-center gap-1.5"
            >
              <button
                v-for="suggestion in suggestions"
                :key="suggestion"
                type="button"
                class="rounded-full border border-default px-2.5 py-1 text-[11px] text-muted transition hover:border-primary/40 hover:text-highlighted"
                @click="useSuggestion(suggestion)"
              >
                {{ suggestion }}
              </button>
            </div>
            <p class="text-[11px] text-dimmed">
              {{ t('chat.papers.example') }}
            </p>
          </div>

          <UChatMessages
            v-else
            :messages="messages"
            :status="status"
            :assistant="{ icon: 'i-lucide-bot' }"
            class="pb-2"
          >
            <template #content="{ message }">
              <div
                v-if="message.attachments?.length"
                class="mb-2 flex flex-wrap gap-1.5"
              >
                <span
                  v-for="att in message.attachments"
                  :key="att.name"
                  class="inline-flex items-center gap-1 rounded-md border border-default bg-elevated px-2 py-0.5 text-[11px] text-muted"
                >
                  <UIcon
                    :name="fileIcon(att.name)"
                    class="size-3 shrink-0"
                  />
                  <span class="max-w-40 truncate">{{ att.name }}</span>
                </span>
              </div>
              <ChatMarkdown
                v-if="message.role === 'assistant'"
                :content="messageText(message)"
              />
              <div v-else class="whitespace-pre-wrap break-words">
                {{ messageText(message) }}
              </div>
              <ChatUiBlock
                v-if="message.ui"
                :ui="message.ui"
              />
              <div
                v-if="message.files?.length"
                class="mt-2 space-y-1.5"
              >
                <a
                  v-for="file in message.files"
                  :key="file.url"
                  :href="file.url"
                  :download="file.name"
                  class="flex items-center gap-2 rounded-lg border border-default px-2.5 py-1.5 text-xs font-medium text-primary transition-colors hover:border-primary/40 hover:bg-primary/5"
                >
                  <UIcon
                    :name="fileIcon(file.name)"
                    class="size-3.5 shrink-0"
                  />
                  <span class="min-w-0 flex-1 truncate">{{ file.name }}</span>
                  <span class="shrink-0 text-[10px] text-muted">{{ formatBytes(file.size) }}</span>
                </a>
              </div>
              <div
                v-if="message.papers?.length"
                class="mt-2 space-y-1.5"
              >
                <a
                  v-for="paper in message.papers"
                  :key="paper.file"
                  :href="paper.file"
                  download
                  class="flex items-center gap-2 rounded-lg border border-default px-2.5 py-1.5 text-xs font-medium text-primary transition-colors hover:border-primary/40 hover:bg-primary/5"
                >
                  <UIcon
                    name="i-lucide-download"
                    class="size-3.5 shrink-0"
                  />
                  <span class="min-w-0 flex-1 truncate">{{ paper.title }}</span>
                  <span class="shrink-0 text-[10px] text-muted">{{ paperLabel(paper.label) }}</span>
                </a>
                <UButton
                  v-if="message.courseHref"
                  :to="message.courseHref"
                  variant="link"
                  size="xs"
                  trailing-icon="i-lucide-arrow-right"
                  class="px-0"
                >
                  {{ t('chat.papers.openCourse') }}
                </UButton>
              </div>
            </template>
          </UChatMessages>
        </div>

        <!-- Metered run: show the price before anything is deducted -->
        <div
          v-if="confirmState"
          class="space-y-2 border-t border-default bg-warning/5 p-3"
        >
          <p class="text-xs font-semibold text-highlighted">
            {{ t('chat.creditConfirmTitle', { cost: confirmState.cost }) }}
          </p>
          <p class="text-[11px] leading-5 text-muted">
            {{ t('chat.creditConfirmDesc', { cost: confirmState.cost, balance: confirmState.balance }) }}
          </p>
          <div class="flex flex-wrap items-center gap-2">
            <UButton
              size="xs"
              color="primary"
              icon="i-lucide-coins"
              @click="confirmProceed"
            >
              {{ t('chat.creditConfirmGo', { cost: confirmState.cost }) }}
            </UButton>
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              @click="confirmCancel"
            >
              {{ t('chat.creditConfirmCancel') }}
            </UButton>
            <label class="ml-auto inline-flex items-center gap-1.5 text-[11px] text-muted">
              <input
                v-model="skipConfirm"
                type="checkbox"
                class="accent-primary"
              >
              {{ t('chat.creditSkip') }}
            </label>
          </div>
          <NuxtLink
            v-if="confirmState.balance < confirmState.cost"
            :to="localePath('/credits')"
            class="inline-block text-[11px] font-medium text-primary hover:underline"
          >
            {{ t('chat.creditInsufficient') }}
          </NuxtLink>
        </div>

        <!-- Composer -->
        <div class="border-t border-default p-2">
          <UChatPrompt
            v-if="isLoggedIn"
            v-model="input"
            :placeholder="t('chat.placeholder')"
            :rows="1"
            :maxrows="4"
            @submit="onSubmit"
          >
            <template #footer>
              <div class="flex items-center gap-1.5 px-1 py-0.5">
                <input
                  ref="fileInput"
                  type="file"
                  :accept="ATTACH_ACCEPT"
                  multiple
                  class="hidden"
                  @change="onFileChange"
                >
                <UButton
                  icon="i-lucide-paperclip"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  :disabled="busy"
                  :aria-label="t('chat.attach')"
                  @click="onPickFile"
                />
                <span
                  v-for="(file, index) in pendingFiles"
                  :key="`${file.name}-${index}`"
                  class="inline-flex items-center gap-1 rounded-md bg-elevated px-2 py-0.5 text-[11px] text-muted"
                >
                  <UIcon
                    :name="fileIcon(file.name)"
                    class="size-3 shrink-0"
                  />
                  <span class="max-w-32 truncate">{{ file.name }}</span>
                  <button
                    type="button"
                    class="rounded transition-colors hover:text-highlighted"
                    :aria-label="t('chat.removeAttachment')"
                    @click="removePendingFile(index)"
                  >
                    <UIcon
                      name="i-lucide-x"
                      class="size-3"
                    />
                  </button>
                </span>
                <span class="ml-auto text-xs text-muted">{{ t('chat.hint') }}</span>
                <UChatPromptSubmit
                  :status="status"
                  square
                  @stop="onStop"
                  @reload="onReload"
                />
              </div>
              <p
                v-if="attachError"
                class="px-1 text-xs text-error"
              >
                {{ attachError }}
              </p>
            </template>
          </UChatPrompt>

          <!-- Logged out: inline login card (credentials never pass through the LLM) -->
          <ChatLoginCard
            v-else
            class="rounded-xl border border-default"
          />
        </div>
        </template>

        <ChatRealtimeVoice
          v-else
          :instructions="voiceInstructions"
          :page-path="route.path"
          :locale="String(locale)"
          @close="closeRealtimeVoice"
        />
      </div>
    </Transition>

    <!-- Floating trigger -->
    <UButton
      :icon="open ? 'i-lucide-x' : 'i-lucide-message-circle'"
      color="primary"
      size="xl"
      square
      class="rounded-full shadow-lg"
      :aria-label="open ? t('chat.close') : t('chat.open')"
      @click="open = !open"
    />
  </div>
</template>
