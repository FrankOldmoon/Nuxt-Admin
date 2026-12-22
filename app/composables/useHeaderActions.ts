import type { Component } from 'vue'

export interface HeaderAction {
  key: string
  component: Component
}

const registry = new Map<string, HeaderAction>()

/** Register a button/component rendered in the global header (signed-in users). */
export function registerHeaderAction(action: HeaderAction) {
  if (!action?.key || !action.component) return
  registry.set(action.key, action)
}

/** Registered header actions (registration order). */
export function useHeaderActions(): HeaderAction[] {
  return [...registry.values()]
}
