import Code from './nodes/code'
import Vue from './nodes/vue'
import DocNodes from './nodes/doc-nodes'
import { getRegisteredUeditorExtensions } from './registry'
import { Markdown } from '@tiptap/markdown'

export const baseExtensions = [
    Markdown,
    Code,
    Vue,
    ...DocNodes,
]

/** Base schema plus extensions registered by business modules. */
export function resolveUeditorExtensions() {
    return [...baseExtensions, ...getRegisteredUeditorExtensions()]
}

export default baseExtensions
