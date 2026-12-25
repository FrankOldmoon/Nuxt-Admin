import { createError, readBody } from 'h3'
import { pool } from '../../../database'
import { requireAdmin } from '../../../utils/auth'
import { hashPassword } from '../../../utils/password'

/**
 * POST /api/admin/users/import — batch-create accounts from the import sheet.
 *
 * body: `{ users: [{ username, name, email, password, role }] }`
 * (or `{ rows: string[][] }` without a header row). `role` accepts the aliases
 * student / teacher / editor, or any role name that exists in the `roles`
 * table; a role a deployment does not have is reported per row.
 */

interface ImportRow {
  username?: string
  name?: string
  email?: string
  password?: string
  role?: string
}

const USERNAME_RE = /^[a-zA-Z0-9_]{3,50}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DEFAULT_PASSWORD = 'abc123'
const MAX_ROWS = 500

/** Friendly role aliases → role names. Anything else is looked up as-is. */
const ROLE_ALIASES: Record<string, string> = {
  student: 'user',
  user: 'user',
  学生: 'user',
  學生: 'user',
  teacher: 'course_teacher',
  course_teacher: 'course_teacher',
  课程教师: 'course_teacher',
  課程教師: 'course_teacher',
  教师: 'course_teacher',
  教師: 'course_teacher',
  editor: 'course_editor',
  course_editor: 'course_editor',
  课程编辑者: 'course_editor',
  課程編輯者: 'course_editor',
  编辑者: 'course_editor',
  編輯者: 'course_editor'
}

function normalizeRole(raw: unknown): string | null {
  const value = String(raw ?? '').trim().toLowerCase()
  if (!value) return 'user'
  return ROLE_ALIASES[value] ?? value
}

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const body = await readBody<{ users?: ImportRow[], rows?: string[][] }>(event)

  let rows: ImportRow[] = []
  if (Array.isArray(body?.users)) {
    rows = body.users
  } else if (Array.isArray(body?.rows)) {
    // Fallback: 2D sheet rows without header (username, name, email, password, role)
    rows = body.rows.map(r => ({
      username: r[0],
      name: r[1],
      email: r[2],
      password: r[3],
      role: r[4]
    }))
  }
  if (!rows.length) throw createError({ statusCode: 400, statusMessage: 'No rows to import' })
  if (rows.length > MAX_ROWS) throw createError({ statusCode: 400, statusMessage: `Max ${MAX_ROWS} rows per import` })

  const { rows: roleRows } = await pool.query('SELECT id, name FROM roles')
  const roleIds = new Map(roleRows.map(row => [String(row.name).toLowerCase(), Number(row.id)]))
  if (!roleIds.has('user')) throw createError({ statusCode: 500, statusMessage: 'Default role not found' })

  const seenUsernames = new Set<string>()
  const seenEmails = new Set<string>()
  const errors: Array<{ row: number, username: string, error: string }> = []
  let succeeded = 0

  let rowNum = 0
  for (const row of rows) {
    rowNum++
    const username = String(row.username ?? '').trim()
    const name = String(row.name ?? '').trim() || null
    const email = String(row.email ?? '').trim().toLowerCase()
    const rawPassword = String(row.password ?? '').trim()
    const password = rawPassword || DEFAULT_PASSWORD
    const role = normalizeRole(row.role)
    try {
      if (!USERNAME_RE.test(username)) throw new Error('Username must be 3-50 chars (letters, digits, underscore)')
      if (!EMAIL_RE.test(email)) throw new Error('Invalid email')
      if (rawPassword && password.length < 8) throw new Error('Password must be at least 8 characters')
      if (!role) throw new Error('Invalid role (use student / teacher / editor)')
      if (seenUsernames.has(username.toLowerCase())) throw new Error('Duplicate username in this batch')
      if (seenEmails.has(email)) throw new Error('Duplicate email in this batch')

      const { rows: clash } = await pool.query(
        'SELECT 1 FROM users WHERE username = $1 OR email = $2 LIMIT 1',
        [username, email]
      )
      if (clash.length) throw new Error('Username or email already exists')

      const roleId = roleIds.get(role)
      if (!roleId) throw new Error(`Role "${role}" is not configured`)

      await pool.query(
        `INSERT INTO users (username, name, email, password_hash, role_id, is_active)
         VALUES ($1, $2, $3, $4, $5, true)`,
        [username, name, email, hashPassword(password), roleId]
      )
      seenUsernames.add(username.toLowerCase())
      seenEmails.add(email)
      succeeded++
    } catch (e: unknown) {
      errors.push({ row: rowNum, username, error: e instanceof Error ? e.message : String(e) })
    }
  }

  return { total: rows.length, succeeded, failed: errors.length, errors }
})
