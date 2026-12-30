import { Node, mergeAttributes } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import DocNodeView from './doc-node-view.vue'
import HtmlBlockNodeView from './html-block-node-view.vue'
import { registerDocNodeView } from './docNodeViewRegistry'

registerDocNodeView('htmlBlock', HtmlBlockNodeView)

/**
 * Generic Tiptap schema nodes for the doc-module rich-text renderer
 * (`htmlBlock`, `mathInline`, `mathBlock`). Business nodes (embedded questions,
 * quizzes, tutorial panels) are contributed by their own module through the
 * extension registry in `../registry`.
 *
 * The editor must know these node types so existing sections load instead of
 * failing validation, and their attrs are preserved when saved back.
 */
function blockAtom(name, attributes, label, withNodeView = false) {
  return Node.create({
    name,
    group: 'block',
    atom: true,
    selectable: true,
    addAttributes() {
      return attributes
    },
    parseHTML() {
      return [{ tag: `div[data-type="${name}"]` }]
    },
    renderHTML({ HTMLAttributes }) {
      return ['div', mergeAttributes(HTMLAttributes, { 'data-type': name }), withNodeView ? '' : label]
    },
    ...(withNodeView ? { addNodeView: () => VueNodeViewRenderer(DocNodeView) } : {}),
  })
}

export const HtmlBlock = blockAtom('htmlBlock', {
  html: { default: '' },
}, '[HTML block]', true)

export const MathInline = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,
  addAttributes() {
    return { latex: { default: '' } }
  },
  parseHTML() {
    return [{ tag: 'span[data-type="mathInline"]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-type': 'mathInline' }), `$${HTMLAttributes.latex || ''}$`]
  },
})

export const MathBlock = blockAtom('mathBlock', {
  latex: { default: '' },
}, '[Math block]')

export default [
  HtmlBlock,
  MathInline,
  MathBlock
]
