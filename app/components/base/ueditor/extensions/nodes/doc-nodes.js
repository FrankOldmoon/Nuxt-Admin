import { Node, mergeAttributes } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import DocNodeView from './doc-node-view.vue'
import HtmlBlockNodeView from './html-block-node-view.vue'
import { registerDocNodeView } from './docNodeViewRegistry'

registerDocNodeView('htmlBlock', HtmlBlockNodeView)

/**
 * Tiptap schema for the doc-module rich-text nodes that the section renderer
 * understands (`htmlBlock`, `igcseQuestion`, `mathInline`, `mathBlock`).
 * The editor must know these node types so existing sections load instead of
 * failing validation, and their attrs are preserved when saved back.
 *
 * `withNodeView` nodes render an editable preview in the editor instead of a
 * placeholder text label (the node view component itself is looked up from
 * the registry by node type).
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

export const IgcseQuestion = blockAtom('igcseQuestion', {
  code: { default: '' },
  note: { default: null },
}, '[Question]', true)

export const IgcseQuiz = blockAtom('igcseQuiz', {
  title: { default: null },
  note: { default: null },
  timeLimit: { default: 0 },
  questions: { default: () => [] },
}, '[Quiz]', true)

export const IgcseBlock = blockAtom('igcseBlock', {
  id: { default: null },
}, '[Content block]', true)

export const IgclassWidget = blockAtom('igclassWidget', {
  kind: { default: '' },
  widgetId: { default: '' },
  title: { default: null },
  subtitle: { default: null },
  gp: { default: null },
  initial: { default: null },
  presets: { default: () => [] },
}, '[Interactive widget]', true)

export const IgclassWorkedExample = blockAtom('igclassWorkedExample', {
  title: { default: '' },
  prompt: { default: '' },
  marks: { default: '' },
  steps: { default: () => [] },
  answer: { default: '' },
  cards: { default: () => [] },
  mistake: { default: null },
  tip: { default: null },
}, '[Worked example]', true)

export const IgclassSyllabus = blockAtom('igclassSyllabus', {
  title: { default: '' },
  subtitle: { default: null },
  sections: { default: () => [] },
  source: { default: null },
}, '[Syllabus]', true)

export const IgclassSummary = blockAtom('igclassSummary', {
  kind: { default: '' },
  title: { default: '' },
  subtitle: { default: null },
  headers: { default: () => [] },
  rows: { default: () => [] },
  cards: { default: () => [] },
  note: { default: null },
  mistake: { default: null },
}, '[Summary]', true)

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
  IgcseQuestion,
  IgcseQuiz,
  IgcseBlock,
  IgclassWidget,
  IgclassWorkedExample,
  IgclassSyllabus,
  IgclassSummary,
  MathInline,
  MathBlock
]
