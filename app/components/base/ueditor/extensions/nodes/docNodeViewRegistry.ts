import type { Component } from 'vue'

/**
 * Registry of Vue node views for doc-module rich-text nodes (e.g. `htmlBlock`,
 * `igcseQuestion`). The doc editor stays generic: a module can register its own
 * editable preview for a node type (see `modules/igclass/plugins/docReader.ts`)
 * without the doc module importing it.
 */
const registry = new Map<string, Component>()

export function registerDocNodeView(type: string, component: Component) {
  if (!type || !component) return
  registry.set(type, component)
}

export function getDocNodeView(type: string): Component | null {
  return registry.get(type) ?? null
}
