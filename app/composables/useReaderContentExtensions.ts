/**
 * Host-owned reader content extension point.
 *
 * The reader's heading-completion logic works on Tiptap JSON without knowing
 * which rich-text nodes belong to a business module. Modules register their
 * wrapper / question node types here (from a Nuxt plugin) so the reader can
 * flatten reusable blocks and treat embedded questions as answer-gated items.
 */
export interface ReaderContentNodeDefinition {
  /** Wrapper nodes are flattened: their children join the surrounding flow. */
  wrapper?: boolean
  /** Question codes carried by the node; empty means a regular content block. */
  codes?: (node: any) => string[]
}

const definitions = new Map<string, ReaderContentNodeDefinition>()

export function registerReaderContentNode(type: string, definition: ReaderContentNodeDefinition): void {
  if (!type) return
  definitions.set(type, definition)
}

export function getReaderContentNode(type: unknown): ReaderContentNodeDefinition | undefined {
  return typeof type === 'string' && type ? definitions.get(type) : undefined
}
