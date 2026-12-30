/**
 * Host-neutral content migration hook registry.
 *
 * Business modules that own content stores register their idempotent content
 * migrations here; an orchestrating module can run all registered hooks without
 * importing another module's internals.
 */
export type ContentMigrationHook = () => Promise<void> | void

export interface ContentMigrationHookResult {
  name: string
  ok: boolean
  error?: unknown
}

const hooks = new Map<string, ContentMigrationHook>()

export function registerContentMigrationHook(name: string, hook: ContentMigrationHook): void {
  if (!name || typeof hook !== 'function') return
  hooks.set(name, hook)
}

export async function runContentMigrationHooks(): Promise<ContentMigrationHookResult[]> {
  const results: ContentMigrationHookResult[] = []
  for (const [name, hook] of hooks) {
    try {
      await hook()
      results.push({ name, ok: true })
    } catch (error) {
      console.warn(`[content-migration] hook "${name}" failed:`, error)
      results.push({ name, ok: false, error })
    }
  }
  return results
}
