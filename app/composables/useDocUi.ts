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
   * Optional action rendered at the end of the directory button group (left
   * outline column + mobile drawer); rendered standalone above the directory
   * when no reader actions are visible. Props: `docId`, `sectionId`.
   */
  outlineHeader?: Component
  /**
   * Optional card rendered right after the section header (e.g. a quantified
   * learning-goals panel). Props: `docId`, `sectionId`, `sectionTitle`,
   * `sectionContent`.
   */
  readerHeader?: Component
  /**
   * Optional predicate telling whether `readerHeader` has content for this
   * section. When true, page view treats it as the first (home) page instead of
   * repeating it on every page.
   */
  readerHeaderHasContent?: (sectionContent: unknown, sectionTitle: string | null | undefined, sectionMeta?: Record<string, unknown> | null) => boolean
  /**
   * Optional panel rendered above the first chapter of a course (e.g. price,
   * buy button and course meta). Props: `docId`, `sectionId`, `docTitle`,
   * `access` (the gating module's paywall payload, may be null).
   * Events: `purchased` (the caller just unlocked the course).
   */
  courseHeader?: Component
  /**
   * Optional panel replacing the body of a chapter the caller may not read
   * (the server withholds it). Props: `docId`, `sectionId`, `sectionTitle`,
   * `access`. Events: `purchased`.
   */
  lockedSection?: Component
}

const overrides: DocUiOverrides = {}

/** Register presentation overrides. Call it from a module plugin. */
export function registerDocUi(next: DocUiOverrides) {
  if (!next) return
  for (const key of Object.keys(next) as Array<keyof DocUiOverrides>) {
    if (next[key]) (overrides as Record<string, unknown>)[key] = next[key]
  }
}

/** The registered presentation overrides (empty when no module registered any). */
export function useDocUi(): DocUiOverrides {
  return overrides
}
