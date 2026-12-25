/**
 * POST /api/whiteboard/decide
 *
 * Lightweight routing step for realtime voice: predict whether a student's
 * question needs course-material search + a whiteboard explanation, or can be
 * answered directly by voice. Keeps simple questions fast and avoids opening a
 * whiteboard for every turn.
 */
import { createError, readBody } from 'h3'
import type { PublicUser } from '~/types/auth'
import { enforceRateLimit, requireUser } from '~~/server/sdk'
import { runLlmChatSync } from '~~/server/utils/llm'
import { enforceCourseAiAccess } from '~~/server/utils/courseGate'

export type WhiteboardDecideAction = 'voice' | 'whiteboard'

interface DecideRequest {
  question?: string
  pagePath?: string
  locale?: string
  history?: Array<{ role?: string, text?: string }>
  hasWhiteboard?: boolean
}

interface DecideResponse {
  action: WhiteboardDecideAction
  reason?: string
  fallback?: boolean
}

const SMALL_TALK_RE = /^(?:你好|您好|嗨|哈喽|嗨喽|早上好|上午好|下午好|晚上好|谢谢|多谢|好的|好|嗯|嗯嗯|哦|ok|okay|hi|hello|hey|thanks|thank you|bye|goodbye|再见|拜拜|你是谁|你叫什么|你能听到吗|在吗|听得见吗|明白了吗|你明白吗)[\s!！。.?,，~～]*$/i

const DECIDE_SYSTEM_PROMPT = `你是课堂数字人助手的“讲解方式预判器”。学生用语音提问后，你需要判断用哪种方式回答：

- "whiteboard"：需要先检索课程资料，再用白板做分步/图文/公式/示意图讲解。例如概念解释、公式推导、多步计算、对比辨析、画图看例子、例题讲解、需要展示板书的知识点。
- "voice"：直接用一两句口语语音回答即可，不需要白板。例如问候寒暄、感谢、确认或复述、简单事实或一句话能回答的问题、询问刚才讲了什么/再说一遍/当前进度、闲聊。

判断原则：
1. 不确定或问题很短时优先选 "voice"，避免频繁弹出白板。
2. 只有确实需要“展示内容/分步讲解/看图或公式”时才选 "whiteboard"。
3. 只输出一个合法的 JSON 对象，不要输出 Markdown 代码围栏或额外文字：
{"action":"voice","reason":"不超过20字的简短理由"}`

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>
  } catch {
    return null
  }
}

export default defineEventHandler(async (event): Promise<DecideResponse> => {
  const ctx = await requireUser(event)
  const user = ctx.user as unknown as PublicUser
  if (!user.isActive || (user as { deletedAt?: Date | null }).deletedAt) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Account is disabled or deleted' })
  }
  await enforceRateLimit(event, { keyPrefix: 'whiteboard-decide', max: 90, windowMs: 60_000 })

  let body: DecideRequest
  try {
    body = await readBody(event) as DecideRequest
  } catch {
    throw createError({ statusCode: 400, message: 'Invalid JSON body' })
  }
  const pagePath = typeof body.pagePath === 'string' ? body.pagePath.slice(0, 300) : ''
  const locale = typeof body.locale === 'string' ? body.locale.slice(0, 20) : ''

  // Paywall: the AI teacher may only be used on chapters the learner may read.
  // Checked before anything else in the body is validated or sent to the LLM.
  await enforceCourseAiAccess({ userId: Number(user.id), pagePath })

  const question = typeof body.question === 'string' ? body.question.trim().slice(0, 600) : ''
  if (!question) {
    throw createError({ statusCode: 400, message: 'question is required' })
  }

  if (SMALL_TALK_RE.test(question)) {
    return { action: 'voice', reason: 'smalltalk' }
  }

  const recentHistory = Array.isArray(body.history)
    ? body.history
        .filter(item => item && typeof item.text === 'string' && item.text.trim())
        .slice(-4)
        .map(item => `${item.role === 'assistant' ? '老师' : '学生'}：${item.text!.trim().slice(0, 200)}`)
        .join('\n')
    : ''

  const userPrompt = [
    `学生问题：${question}`,
    pagePath ? `当前页面：${pagePath}` : '',
    body.hasWhiteboard ? '当前已有一块白板：是' : '',
    recentHistory ? `最近对话：\n${recentHistory}` : '',
    locale ? `界面语言：${locale}` : '',
    '请输出 JSON。'
  ].filter(Boolean).join('\n\n')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const raw = await runLlmChatSync({
      messages: [
        { role: 'system', content: DECIDE_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0,
      maxTokens: 120,
      extraBody: { thinking: { type: 'disabled' } },
      signal: controller.signal
    })
    const parsed = extractJsonObject(raw)
    const action = String(parsed?.action ?? '').trim().toLowerCase()
    const reason = typeof parsed?.reason === 'string' ? parsed.reason.trim().slice(0, 60) : ''
    if (action === 'whiteboard' || action === 'voice') {
      return { action, ...(reason ? { reason } : {}) }
    }
    return { action: 'voice', reason: 'uncertain', fallback: true }
  } catch (error) {
    console.warn('[whiteboard] decide failed:', error instanceof Error ? error.message : error)
    return { action: 'voice', reason: 'fallback', fallback: true }
  } finally {
    clearTimeout(timer)
  }
})
