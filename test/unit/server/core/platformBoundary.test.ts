import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Platform / learning-platform boundary guard (Phase 1).
 *
 * Rules (see docs/architecture/PLATFORM_BOUNDARY_CLEANUP.md):
 *  1. Base server code must not reference concrete business modules.
 *  2. Business modules must reach host services through `~~/server/sdk`, not
 *     host `server/utils|core|database` internals.
 *  3. `modules/doc` and `modules/igclass` must not import each other directly.
 *  4. Base `app/**` code must not reference igclass/doc business nodes, APIs
 *     or naming.
 *  5. Host `nuxt.config.ts` must not contain concrete business module checks.
 *
 * LEGACY_ALLOWLIST is a ratchet baseline for existing violations tracked in
 * PLATFORM_BOUNDARY_CLEANUP.md. It must only shrink:
 *  - a new violating file or a higher hit count fails the test;
 *  - cleaning a legacy file fails until its allowance is lowered/removed.
 */

const ROOT = process.cwd()

type CountMap = Record<string, number>

const LEGACY_ALLOWLIST: {
  baseServerImportsBusiness: CountMap
  businessModuleImportsHostInternals: CountMap
  crossBusinessModuleImports: CountMap
  baseFrontendReferencesBusiness: CountMap
  hostConfigBusinessSpecifics: CountMap
} = {
  // Rule 1 currently clean. Keep empty.
  baseServerImportsBusiness: {},

  // B-05 cleaned: modules now reach host services via `~~/server/sdk`.
  businessModuleImportsHostInternals: {},

  // B-03 / B-04 cleaned: igclass uses host extension points instead of doc
  // internals.
  crossBusinessModuleImports: {},

  // C-01 / C-02 / C-03 cleaned in Phase 2: base app reaches business behavior
  // through host-owned extension points only.
  baseFrontendReferencesBusiness: {},

  // B-02 cleaned: business-specific config lives in each module.
  hostConfigBusinessSpecifics: {}
}

function walkFiles(dir: string, exts: RegExp): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = resolve(dir, entry.name)
    if (entry.isDirectory()) return walkFiles(full, exts)
    return exts.test(entry.name) ? [full.replace(/\\/g, '/')] : []
  })
}

/** Strip block and line comments (keeps line count so diagnostics stay usable). */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, match => match.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
}

function countMatches(file: string, pattern: RegExp): number {
  const source = stripComments(readFileSync(resolve(ROOT, file), 'utf8'))
  const matches = source.match(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`))
  return matches ? matches.length : 0
}

function sortedMap(input: CountMap): CountMap {
  return Object.fromEntries(Object.entries(input).sort(([a], [b]) => a.localeCompare(b)))
}

function expectSameAsBaseline(rule: string, actual: CountMap, allowed: CountMap): void {
  const actualSorted = sortedMap(actual)
  const allowedSorted = sortedMap(allowed)

  const added: string[] = []
  for (const [file, count] of Object.entries(actualSorted)) {
    const cap = allowedSorted[file]
    if (cap === undefined) added.push(`${file}: ${count}`)
    else if (count > cap) added.push(`${file}: ${count} > baseline ${cap}`)
  }
  expect(added, `[${rule}] new boundary violation(s) — fix the code or get tech-lead approval and update PLATFORM_BOUNDARY_CLEANUP.md`).toEqual([])

  const stale = Object.keys(allowedSorted).filter(file => !(file in actualSorted))
  expect(stale, `[${rule}] stale baseline entries — remove cleaned files from LEGACY_ALLOWLIST`).toEqual([])

  // Counts that dropped (partial cleanup) are fine but should be reflected in
  // the baseline on the next cleanup pass; fail so the ratchet stays truthful.
  const lowered = Object.entries(actualSorted)
    .filter(([file, count]) => allowedSorted[file] !== undefined && count < allowedSorted[file]!)
    .map(([file, count]) => `${file}: ${count} < baseline ${allowedSorted[file]}`)
  expect(lowered, `[${rule}] baseline can be lowered`).toEqual([])
}

describe('platform boundary guard (Phase 1)', () => {
  it('rule 1: base server dirs never reference concrete business modules', () => {
    const files = ['server/core', 'server/sdk', 'server/database', 'server/utils']
      .flatMap(dir => walkFiles(resolve(ROOT, dir), /\.(ts|js|mjs)$/))
      .map(file => file.slice(ROOT.length + 1).replace(/\\/g, '/'))
    const actual: CountMap = {}
    for (const file of files) {
      const count = countMatches(file, /modules\/(doc|igclass|igclass-mp)/)
      if (count) actual[file] = count
    }
    expectSameAsBaseline('baseServerImportsBusiness', actual, LEGACY_ALLOWLIST.baseServerImportsBusiness)
  })

  it('rule 2: business modules reach host services via server/sdk only', () => {
    const files = ['modules/doc', 'modules/igclass']
      .flatMap(dir => walkFiles(resolve(ROOT, dir), /\.(ts|vue|js)$/))
      .map(file => file.slice(ROOT.length + 1).replace(/\\/g, '/'))
      .filter(file => !file.includes('/test/') && !file.includes('/scripts/'))

    const hostInternal = /^(~~\/|(\.\.\/)+)server\/(utils|core|database)(\/|$)/
    const specifier = /(?:from\s+|import\s*\()\s*['"]([^'"]+)['"]/g
    const actual: CountMap = {}
    for (const file of files) {
      const source = stripComments(readFileSync(resolve(ROOT, file), 'utf8'))
      let count = 0
      for (const match of source.matchAll(specifier)) {
        const target = match[1]!
        if (target.startsWith('~~/')) {
          if (hostInternal.test(target)) count++
          continue
        }
        if (!target.startsWith('.')) continue
        // Relative imports are resolved against the importing file: a module's
        // own `server/utils` is fine, reaching the host `server/*` is not.
        const resolved = resolve(ROOT, file, '..', target).replace(/\\/g, '/')
        const hostRelative = resolved.startsWith(`${ROOT}/`) ? resolved.slice(ROOT.length + 1) : resolved
        if (/^server\/(utils|core|database)(\/|$)/.test(hostRelative)) count++
      }
      if (count) actual[file] = count
    }
    expectSameAsBaseline('businessModuleImportsHostInternals', actual, LEGACY_ALLOWLIST.businessModuleImportsHostInternals)
  })

  it('rule 3: doc and igclass modules never import each other', () => {
    const pairs: Array<[string, string]> = [['modules/doc', 'igclass'], ['modules/igclass', 'doc']]
    const specifier = /(?:from\s+|import\s*\()\s*['"]([^'"]+)['"]/g
    const actual: CountMap = {}
    for (const [dir, other] of pairs) {
      const files = walkFiles(resolve(ROOT, dir), /\.(ts|vue|js)$/)
        .map(file => file.slice(ROOT.length + 1).replace(/\\/g, '/'))
        .filter(file => !file.includes('/test/') && !file.includes('/scripts/'))
      for (const file of files) {
        const source = stripComments(readFileSync(resolve(ROOT, file), 'utf8'))
        let count = 0
        for (const match of source.matchAll(specifier)) {
          const target = match[1]!
          const crossModule = new RegExp(`(^|/)${other}/`).test(target) || target.includes(`modules/${other}`)
          if (crossModule) count++
        }
        if (count) actual[file] = count
      }
    }
    expectSameAsBaseline('crossBusinessModuleImports', actual, LEGACY_ALLOWLIST.crossBusinessModuleImports)
  })

  it('rule 4: base app paths never reference igclass/doc business details', () => {
    const roots = [
      'app/pages',
      'app/components/app',
      'app/components/auth',
      'app/components/dashboard',
      'app/components/base',
      'app/components/chat',
      'app/composables',
      'app/layouts',
      'app/middleware',
      'app/plugins',
      'app/utils'
    ]
    const files = roots
      .flatMap(root => walkFiles(resolve(ROOT, root), /\.(ts|vue|js)$/))
      .map(file => file.slice(ROOT.length + 1).replace(/\\/g, '/'))
      .concat(['app/app.vue', 'app/types/whiteboard.ts'].filter(file => existsSync(resolve(ROOT, file))))

    const businessTokens = /igclass|igcseQuestion|igcseQuiz|modules\/(doc|igclass)/gi
    const actual: CountMap = {}
    for (const file of files) {
      const count = countMatches(file, businessTokens)
      if (count) actual[file] = count
    }
    expectSameAsBaseline('baseFrontendReferencesBusiness', actual, LEGACY_ALLOWLIST.baseFrontendReferencesBusiness)
  })

  it('rule 5: host nuxt.config has no concrete business module specifics', () => {
    const count = countMatches('nuxt.config.ts', /sms|igclass/gi)
    const actual: CountMap = count ? { 'nuxt.config.ts': count } : {}
    expectSameAsBaseline('hostConfigBusinessSpecifics', actual, LEGACY_ALLOWLIST.hostConfigBusinessSpecifics)
  })
})
