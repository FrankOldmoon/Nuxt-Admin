import { createError } from 'h3'

/**
 * Host — access gate for the digital-human / AI teacher features.
 *
 * Every AI endpoint (realtime voice, whiteboard, narration, TTS, course chat)
 * calls `enforceCourseAiAccess` with whatever course context the request
 * carries. Signing in is always required; a business module (igclass) registers
 * a gate that additionally refuses chapters the caller has not purchased.
 */

export interface CourseGateInput {
  userId: number
  docId: number
  /** Chapter the caller is on, when the request identifies one. */
  sectionId: number | null
}

/** Throws 403 when the caller may not use AI features on this chapter. */
export type CourseGate = (input: CourseGateInput) => Promise<void>

const gates = new Set<CourseGate>()

export function registerCourseGate(gate: CourseGate): void {
  gates.add(gate)
}

/** `/{locale}/doc/44/2352` → `{ docId: 44, sectionId: 2352 }`. */
export function parseDocPagePath(pagePath: string | null | undefined): { docId: number, sectionId: number | null } | null {
  if (!pagePath) return null
  const docMatch = /\/doc\/(\d+)/.exec(pagePath)
  if (!docMatch) return null
  const sectionMatch = /\/doc\/\d+\/(\d+)/.exec(pagePath)
  return {
    docId: Number(docMatch[1]),
    sectionId: sectionMatch ? Number(sectionMatch[1]) : null
  }
}

/**
 * Require a signed-in caller and let every registered gate judge the course
 * chapter. Requests that carry no course context (an AI feature used outside a
 * course page) only need the login.
 */
export async function enforceCourseAiAccess(input: {
  userId: number | null | undefined
  pagePath?: string | null
  docId?: number | null
  sectionId?: number | null
}): Promise<void> {
  if (!input.userId) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      message: 'Sign in to use the AI teacher'
    })
  }
  const parsed = parseDocPagePath(input.pagePath)
  const docId = input.docId ?? parsed?.docId ?? null
  if (docId == null) return
  const sectionId = input.sectionId ?? parsed?.sectionId ?? null
  for (const gate of gates) {
    await gate({ userId: input.userId, docId, sectionId })
  }
}
