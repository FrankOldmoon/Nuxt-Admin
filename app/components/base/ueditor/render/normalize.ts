/**
 * Tiptap JSON normaliser for the read-only renderer.
 *
 * Some content stores `A*–C` as three adjacent text nodes (no marks):
 * `" (grades A"` + `"*"` + `"–C…"`. Rendering each text node through its own
 * component makes Vue SSR merge the adjacent DOM text nodes into one, while the
 * client expects separate ones — a hydration text mismatch. Merging adjacent
 * text siblings with identical marks keeps server and client output identical.
 *
 * Nodes whose children changed are cloned; the original object is kept on a
 * non-enumerable symbol so identity-based checks (key-term `skipNodes`) still
 * work on the cloned tree.
 */

export const ORIGINAL_NODE = Symbol('ueditor-original-node')

function isPlainObject(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object'
}

function marksEqual(a: unknown, b: unknown): boolean {
  const aEmpty = !Array.isArray(a) || a.length === 0
  const bEmpty = !Array.isArray(b) || b.length === 0
  if (aEmpty && bEmpty) return true
  if (aEmpty !== bEmpty) return false
  return JSON.stringify(a) === JSON.stringify(b)
}

function withOriginal<T extends Record<string, any>>(clone: T, original: Record<string, any>): T {
  Object.defineProperty(clone, ORIGINAL_NODE, { value: original, enumerable: false })
  return clone
}

/** Return the original (pre-normalisation) node for identity checks. */
export function originalNode(node: unknown): unknown {
  if (!isPlainObject(node)) return node
  return (node as Record<PropertyKey, unknown>)[ORIGINAL_NODE] ?? node
}

export function normalizeRenderTree<T>(node: T): T {
  if (!isPlainObject(node) || !Array.isArray(node.content)) return node

  let changed = false
  const content: any[] = []
  for (const rawChild of node.content) {
    const child = normalizeRenderTree(rawChild)
    if (child !== rawChild) changed = true
    if (isPlainObject(child) && child.type === 'text') {
      const prev = content[content.length - 1]
      if (isPlainObject(prev) && prev.type === 'text' && marksEqual(prev.marks, child.marks)) {
        content[content.length - 1] = { ...prev, text: `${prev.text ?? ''}${child.text ?? ''}` }
        changed = true
        continue
      }
    }
    content.push(child)
  }
  if (!changed) return node
  return withOriginal({ ...node, content }, node) as T
}
