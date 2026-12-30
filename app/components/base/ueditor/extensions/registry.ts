import type { Extensions } from '@tiptap/core'

type UeditorExtension = Extensions[number]

/**
 * Host-owned registry for extra Tiptap extensions.
 *
 * Base ueditor ships only generic nodes (HTML block, math, …). Business modules
 * contribute their own rich-text node schemas from a Nuxt plugin so the editor
 * schema stays decoupled from module-specific node names.
 */
const registered: UeditorExtension[] = []

export function registerUeditorExtensions(extensions: UeditorExtension | UeditorExtension[]): void {
  const list = Array.isArray(extensions) ? extensions : [extensions]
  for (const extension of list) {
    if (extension && !registered.includes(extension)) registered.push(extension)
  }
}

export function getRegisteredUeditorExtensions(): Extensions {
  return [...registered]
}
