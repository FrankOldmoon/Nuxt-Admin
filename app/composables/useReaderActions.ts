import type { Component } from 'vue'

/**
 * Host-owned extension point for the document reader's left-column actions.
 *
 * The reader (doc module) renders whatever actions are registered here, without
 * importing any contributing module; a module contributes an action from a
 * plugin without importing the reader. This keeps e.g. the doc and igclass
 * modules decoupled: neither references the other, they only agree on this
 * generic contract.
 */

/** A chapter of the open document and the question codes its body embeds. */
export interface ReaderChapter {
  sectionId: number
  title: string
  /** Opaque question codes embedded in this chapter's body (may be empty). */
  codes: string[]
  /** Nested child chapters, mirroring the document outline. */
  children?: ReaderChapter[]
}

/** Context handed to every registered action / panel component. */
export interface ReaderContext {
  docId: number
  sectionId: number
  /** Only populated when the consumer declared `requiresChapters`. */
  chapters: ReaderChapter[]
}

export interface ReaderAction {
  /** Stable id (registration is idempotent per key). */
  key: string
  /** i18n key used for both the trigger button and the host modal title. */
  label: string
  icon?: string
  /** Trigger button colour (any Nuxt UI colour, e.g. `warning`). */
  color?: string
  order?: number
  /** Modal body max-width utility class. */
  size?: string
  /** Load the document's chapter → question-code map before opening. */
  requiresChapters?: boolean
  /** Only rendered for admin users. */
  adminOnly?: boolean
  /** Rendered inside the host modal body, receiving `ReaderContext`. */
  component: Component
}

/** A panel shown inline in the reader's right column (e.g. user stats). */
export interface ReaderPanel {
  /** Stable id (registration is idempotent per key). */
  key: string
  order?: number
  /** Rendered above the "On this page" TOC, receiving `ReaderContext`. */
  component: Component
}

const registry = new Map<string, ReaderAction>()

/** Register a reader action. Call it from a module plugin. */
export function registerReaderAction(action: ReaderAction) {
  if (!action?.key || !action.component) return
  registry.set(action.key, action)
}

/** All registered actions, ordered by `order` (then registration order). */
export function useReaderActions(): ReaderAction[] {
  return [...registry.values()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
}

const panelRegistry = new Map<string, ReaderPanel>()

/** Register an inline reader panel. Call it from a module plugin. */
export function registerReaderPanel(panel: ReaderPanel) {
  if (!panel?.key || !panel.component) return
  panelRegistry.set(panel.key, panel)
}

/** All registered panels, ordered by `order` (then registration order). */
export function useReaderPanels(): ReaderPanel[] {
  return [...panelRegistry.values()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
}
