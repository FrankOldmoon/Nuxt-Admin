import type { H3Event } from 'h3'

/**
 * Host-owned reader content access extension point.
 *
 * The reader/doc module owns chapters but knows nothing about pricing: a
 * business module registers a resolver here and every public read endpoint
 * asks it which chapters must be withheld from the current caller. With no
 * resolver registered every chapter stays readable.
 */

export interface DocAccessInput {
  event: H3Event
  docId: number
  /** Signed-in user id, or null for anonymous visitors. */
  userId: number | null
  /** The caller may edit docs (course staff). */
  canEdit: boolean
}

export interface DocAccessResult {
  /** Chapters whose body must be withheld from this caller. */
  lockedSectionIds: number[]
  /** Withhold every chapter — used when a resolver itself failed (fail closed). */
  lockedAll?: boolean
  /** Free-form payload echoed to the client as `access` (price, purchase state…). */
  info?: Record<string, unknown> | null
}

export type DocAccessResolver = (input: DocAccessInput) => Promise<DocAccessResult | null>

const resolvers = new Set<DocAccessResolver>()

/** Register a chapter-gating resolver. Call it from a module's Nitro plugin. */
export function registerDocAccessResolver(resolver: DocAccessResolver): void {
  resolvers.add(resolver)
}

/** The first resolver that returns a result decides; failures lock everything. */
export async function resolveDocAccess(input: DocAccessInput): Promise<DocAccessResult | null> {
  for (const resolver of resolvers) {
    try {
      const result = await resolver(input)
      if (result) return result
    } catch (error) {
      console.error('[doc] access resolver failed — withholding every chapter:', error)
      return { lockedSectionIds: [], lockedAll: true, info: null }
    }
  }
  return null
}

export function isSectionLockedBy(access: DocAccessResult | null, sectionId: number): boolean {
  if (!access) return false
  return access.lockedAll === true || access.lockedSectionIds.includes(sectionId)
}

/** Copy an outline tree, flagging every chapter the resolver locked. */
export function markLockedSections<T extends { id: number, children?: T[] }>(
  nodes: T[],
  access: DocAccessResult | null
): Array<T & { locked?: boolean }> {
  if (!access) return nodes
  const locked = new Set(access.lockedSectionIds)
  const all = access.lockedAll === true
  return nodes.map(node => ({
    ...node,
    ...(all || locked.has(node.id) ? { locked: true } : {}),
    ...(node.children?.length ? { children: markLockedSections(node.children, access) } : {})
  }))
}
