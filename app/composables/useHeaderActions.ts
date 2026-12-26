import type { Component } from 'vue'

export interface HeaderAction {
  key: string
  component: Component
}

export interface HeaderSearchAction {
  key: string
  component: Component
}

const registry = new Map<string, HeaderAction>()
const searchRegistry = new Map<string, HeaderSearchAction>()

/** Register a button/component rendered in the global header (signed-in users). */
export function registerHeaderAction(action: HeaderAction) {
  if (!action?.key || !action.component) return
  registry.set(action.key, action)
}

/** Registered header actions (registration order). */
export function useHeaderActions(): HeaderAction[] {
  return [...registry.values()]
}

/** Register a search entry rendered in the global header (available to guests too). */
export function registerHeaderSearch(action: HeaderSearchAction) {
  if (!action?.key || !action.component) return
  searchRegistry.set(action.key, action)
}

/** Registered header search entries (registration order). */
export function useHeaderSearch(): HeaderSearchAction[] {
  return [...searchRegistry.values()]
}
