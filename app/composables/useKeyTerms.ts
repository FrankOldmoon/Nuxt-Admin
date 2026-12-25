/**
 * Injection keys shared by the doc reader page (provider) and the rich-text
 * renderers (consumers) so glossary terms are highlighted with hover tips.
 */
import type { ComputedRef, InjectionKey } from 'vue'
import type { KeyTerm, KeyTermMatcher } from '~/utils/keyTerms'

export interface KeyTermsContext {
  terms: KeyTerm[]
  matcher: KeyTermMatcher
  /** Glossary nodes themselves (tables/lists) whose text must not be wrapped. */
  skipNodes: WeakSet<object>
}

export const KEY_TERMS_CONTEXT: InjectionKey<ComputedRef<KeyTermsContext | null>> = Symbol('doc:key-terms')
export const KEY_TERMS_SKIP: InjectionKey<ComputedRef<boolean>> = Symbol('doc:key-terms-skip')
