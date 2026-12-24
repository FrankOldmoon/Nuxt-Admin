import type { Component } from 'vue'

/**
 * Host-owned extension point for the document module's presentation.
 *
 * The doc module keeps its data and logic and renders whatever a module
 * registered here for the three visual slots it owns (home page, directory row,
 * table of contents). A module contributes its own components from a plugin
 * without importing the doc module, and the doc module never imports it — the
 * two only agree on the props / events described below.
 */

/** One course card of the doc home page. */
export interface DocHomeDoc {
  id: number
  title: string
  slug: string
  excerpt: string | null
  icon: string | null
  sectionCount: number
  firstSectionId: number | null
  publishedAt: string | null
}

export interface DocHomeGroup {
  id: number
  name: string
  slug: string
  description: string | null
  icon: string | null
  docs: DocHomeDoc[]
}

export interface DocUiOverrides {
  /**
   * Replaces the home page content.
   * Props: `groups`, `loading`, `canEdit`. Events: `edit`, `open` (a doc).
   */
  home?: Component
  /**
   * Replaces one row of the left directory.
   * Props: `node` ({ id, title }), `depth`, `current`, `passed`.
   * Events: `open` (the section id).
   */
  outlineItem?: Component
  /**
   * Replaces the right-hand table of contents. Same props as the default
   * (`container`, `json`, `title`); must expose `rescan()`.
   */
  toc?: Component
  /**
   * Optional card rendered right after the section header (e.g. a quantified
   * learning-goals panel). Props: `docId`, `sectionId`, `sectionTitle`,
   * `sectionContent`.
   */
  readerHeader?: Component
}

const overrides: DocUiOverrides = {}

/** Register presentation overrides. Call it from a module plugin. */
export function registerDocUi(next: DocUiOverrides) {
  if (!next) return
  for (const key of Object.keys(next) as Array<keyof DocUiOverrides>) {
    if (next[key]) overrides[key] = next[key]
  }
}

/** The registered presentation overrides (empty when no module registered any). */
export function useDocUi(): DocUiOverrides {
  return overrides
}
