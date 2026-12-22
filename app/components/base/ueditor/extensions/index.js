import Code from './nodes/code'
import Vue from './nodes/vue'
import DocNodes from './nodes/doc-nodes'
import { Markdown } from '@tiptap/markdown'

export default [
    Markdown,
    Code,
    Vue,
    ...DocNodes,
]
