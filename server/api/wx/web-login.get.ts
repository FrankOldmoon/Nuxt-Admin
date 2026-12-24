import { createHash } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { sendRedirect } from 'h3'
import { db } from '~~/server/utils/db'
import { tokens } from '~~/server/database/schema'
import { findUserById } from '~~/server/utils/users'
import { startSession } from '~~/server/utils/auth'

function safeRedirect(value: unknown): string {
  const raw = typeof value === 'string' ? value : ''
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/'
  return raw
}

/**
 * GET /api/wx/web-login?ticket=...&redirect=/doc/44/2354
 *
 * Mini-program web-view auto-login bridge: consume a short-lived one-time
 * ticket, create the normal web session cookie for that learner, then redirect
 * to the requested page so the user is not asked to sign in again.
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const ticket = typeof query.ticket === 'string' ? query.ticket.trim() : ''
  const redirect = safeRedirect(query.redirect)

  if (ticket !== '') {
    const tokenHash = createHash('sha256').update(ticket).digest('hex')
    const [row] = await db.select({
      id: tokens.id,
      userId: tokens.userId,
      expiresAt: tokens.expiresAt
    }).from(tokens)
      .where(and(eq(tokens.tokenHash, tokenHash), eq(tokens.type, 'wx_web_login')))
      .limit(1)

    if (row) {
      await db.delete(tokens).where(eq(tokens.id, row.id))
      if (row.expiresAt.getTime() > Date.now()) {
        const user = await findUserById(row.userId)
        if (user && user.isActive && !user.deletedAt) {
          await startSession(event, user.id)
          return sendRedirect(event, redirect, 302)
        }
      }
    }
  }

  return sendRedirect(event, '/login?redirect=' + encodeURIComponent(redirect), 302)
})
