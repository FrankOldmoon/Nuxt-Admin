import { db, pool } from '../../server/database'
import { seed } from '../../server/database/seed'

const url = new URL(process.env.DATABASE_URL ?? '')
if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.pathname !== '/nuxt_ai_ci') {
  throw new Error('CI fixtures require the local nuxt_ai_ci test database')
}

try {
  await seed(db)
  if (process.env.SEED_SMS_DEMO_USERS === 'true') {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const tenant = await client.query("INSERT INTO tenants (slug, name) VALUES ('ci', 'CI tenant') RETURNING id")
      const tenantId = tenant.rows[0].id
      const org = await client.query("INSERT INTO organizations (slug, name, tenant_id) VALUES ('ci', 'CI school', $1) RETURNING id", [tenantId])
      const orgId = org.rows[0].id
      await client.query(`INSERT INTO organization_memberships (organization_id, user_id, role_id)
        SELECT $1, id, role_id FROM users WHERE email = 'admin@example.com'`, [orgId])
      await client.query(`INSERT INTO sms_students (organization_id, tenant_id, name, student_no)
        VALUES ($1, $2, 'Alice Chen', 'CI-001')`, [orgId, tenantId])
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
    const { ensureSmsRoles } = await import('../../modules/sms/server/roles')
    const { ensureSmsDemoUsers } = await import('../../modules/sms/server/demoUsers')
    await ensureSmsRoles()
    const { skipped } = await ensureSmsDemoUsers()
    if (skipped.length) throw new Error('Failed to seed SMS demo roles')
  }
} finally {
  await pool.end()
}
