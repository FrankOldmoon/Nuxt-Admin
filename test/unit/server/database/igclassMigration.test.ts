import { afterAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Pool } from 'pg'

/**
 * igclass migrate.ts DDL regression guard.
 *
 * The migrate plugin runs a single idempotent DDL string on boot. This test
 * pulls that exact string out of the source, runs it twice in a throwaway
 * Postgres schema, and asserts that `igclass_items` no longer carries the
 * dropped `title_en` / `summary_en` columns — neither on a fresh schema nor
 * on a legacy one that still has them.
 */

function extractDdl(): string {
  const src = readFileSync(resolve(__dirname, '../../../../modules/igclass/server/plugins/migrate.ts'), 'utf8')
  const match = src.match(/const DDL = `([\s\S]*?)`\r?\n/)
  if (!match) throw new Error('Could not locate the DDL template in modules/igclass/server/plugins/migrate.ts')
  // The DDL references `users(id)` (host table); provide a stub in the schema.
  return match[1]
}

const ddl = extractDdl()
const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
const schema = `itest_igclass_ddl_${suffix}`
const legacySchema = `${schema}_legacy`
const baseUrl = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nuxt_ai'

/** Build a connection string whose search_path is pinned to one throwaway schema. */
function poolFor(schemaName: string): Pool {
  const u = new URL(baseUrl)
  u.searchParams.set('options', `-c search_path=${schemaName}`)
  return new Pool({ connectionString: u.toString() })
}

const pool = poolFor(schema)
const legacyPool = poolFor(legacySchema)

async function itemColumns(targetPool: Pool, schemaName: string): Promise<string[]> {
  const { rows } = await targetPool.query<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'igclass_items'`,
    [schemaName]
  )
  return rows.map(r => r.column_name)
}

afterAll(async () => {
  await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {})
  await legacyPool.query(`DROP SCHEMA IF EXISTS "${legacySchema}" CASCADE`).catch(() => {})
  await pool.end()
  await legacyPool.end()
})

describe('igclass migrate DDL', () => {
  it('creates content (not title) on a fresh schema and is idempotent on re-run', async () => {
    await pool.query(`CREATE SCHEMA "${schema}"`)
    // Host table the DDL references; a minimal stub is enough.
    await pool.query(`CREATE TABLE "${schema}".users (id serial PRIMARY KEY)`)

    await pool.query(ddl)
    const first = await itemColumns(pool, schema)
    expect(first).toContain('content')
    expect(first).toContain('summary')
    expect(first).not.toContain('title')
    expect(first).not.toContain('title_en')
    expect(first).not.toContain('summary_en')

    // Second boot must not fail (idempotent DDL).
    await expect(pool.query(ddl)).resolves.toBeDefined()
    expect(await itemColumns(pool, schema)).toEqual(first)
  })

  it('renames a legacy title column to content and drops title_en / summary_en', async () => {
    await legacyPool.query(`CREATE SCHEMA "${legacySchema}"`)
    await legacyPool.query(`CREATE TABLE "${legacySchema}".users (id serial PRIMARY KEY)`)
    await legacyPool.query(`
      CREATE TABLE "${legacySchema}".igclass_items (
        id serial PRIMARY KEY,
        code text NOT NULL UNIQUE,
        subject_id integer NOT NULL,
        category text NOT NULL,
        type text NOT NULL,
        title text NOT NULL,
        title_en text NOT NULL DEFAULT '',
        summary text NOT NULL DEFAULT '',
        summary_en text NOT NULL DEFAULT '',
        tags jsonb NOT NULL DEFAULT '[]',
        difficulty integer NOT NULL DEFAULT 1,
        payload jsonb NOT NULL DEFAULT '{}',
        sort_order integer NOT NULL DEFAULT 0
      )
    `)

    await legacyPool.query(ddl)
    const cols = await itemColumns(legacyPool, legacySchema)
    expect(cols).toContain('content')
    expect(cols).toContain('summary')
    expect(cols).not.toContain('title')
    expect(cols).not.toContain('title_en')
    expect(cols).not.toContain('summary_en')
  })
})
