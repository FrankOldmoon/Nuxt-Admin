import { defineComponent, computed, h, inject, unref, type Component } from 'vue'
import { renderTextWithMarks } from './helpers'
import { KEY_TERMS_CONTEXT, KEY_TERMS_SKIP } from '~/composables/useKeyTerms'

// Mapping of all node types -> render components (imports unchanged)
import Paragraph from './nodes/paragraph.vue'
import Heading from './nodes/heading.vue'
import Blockquote from './nodes/blockquote.vue'
import BulletList from './nodes/bullet-list.vue'
import OrderedList from './nodes/ordered-list.vue'
import ListItem from './nodes/list-item.vue'
import TaskList from './nodes/task-list.vue'
import TaskItem from './nodes/task-item.vue'
import HardBreak from './nodes/hard-break.vue'
import HorizontalRule from './nodes/horizontal-rule.vue'
import PageBreak from './nodes/page-break.vue'
import Table from './nodes/table.vue'
import TableRow from './nodes/table-row.vue'
import TableCell from './nodes/table-cell.vue'
import TableHeader from './nodes/table-header.vue'
import Column from './nodes/column.vue'
import ColumnContainer from './nodes/column-container.vue'
import DetailsSummary from './nodes/details-summary.vue'
import DetailsContent from './nodes/details-content.vue'
import DetailsView from './nodes/details.vue'

import ImageView from './nodes/image.vue'
import VideoView from './nodes/video.vue'
import AudioView from './nodes/audio.vue'
import FileView from './nodes/file.vue'
import IframeView from './nodes/iframe.vue'
import CodeBlockView from './nodes/code-block.vue'
import CalloutView from './nodes/callout.vue'
import TextBoxView from './nodes/text-box.vue'

import VueView from './nodes/vue.vue'

// Rich content produced by markdownToTiptap ($...$ math, raw HTML)
import MathInline from './nodes/math-inline.vue'
import MathBlock from './nodes/math-block.vue'
import HtmlInline from './nodes/html-inline.vue'
import HtmlBlock from './nodes/html-block.vue'

export const componentNodeTypes: Record<string, any> = {
  // Base nodes
  paragraph: Paragraph,
  heading: Heading,
  blockquote: Blockquote,
  bulletList: BulletList,
  orderedList: OrderedList,
  listItem: ListItem,
  taskList: TaskList,
  taskItem: TaskItem,
  hardBreak: HardBreak,
  horizontalRule: HorizontalRule,
  pageBreak: PageBreak,

  // Table
  table: Table,
  tableRow: TableRow,
  tableCell: TableCell,
  tableHeader: TableHeader,

  // Columns
  column: Column,
  columnContainer: ColumnContainer,

  // Details
  details: DetailsView,
  detailsSummary: DetailsSummary,
  detailsContent: DetailsContent,

  // Media
  image: ImageView,
  inlineImage: ImageView,
  video: VideoView,
  audio: AudioView,
  file: FileView,
  iframe: IframeView,

  // Block components
  codeBlock: CodeBlockView,
  callout: CalloutView,
  textBox: TextBoxView,

  // Rich content (KaTeX math + raw HTML)
  mathInline: MathInline,
  mathBlock: MathBlock,
  htmlInline: HtmlInline,
  htmlBlock: HtmlBlock,

  vue: VueView,
}

// Text node render component: wraps the renderTextWithMarks logic
export const TextRenderer = defineComponent({
  name: 'TextRenderer',
  props: {
    text: { type: String, default: '' },
    marks: { type: Array, default: () => [] },
  },
  setup(props) {
    const keyTermsRef = inject(KEY_TERMS_CONTEXT, null)
    const skipRef = inject(KEY_TERMS_SKIP, null)
    return () => {
      const text = props.text ?? ''
      const marks = props.marks ?? []
      const ctx = unref(keyTermsRef)
      const skip = skipRef ? unref(skipRef) : false
      if (!ctx || skip || !text) return renderTextWithMarks(text, marks)
      // Inline code / links keep their native behaviour.
      const markList = marks as Array<{ type?: string } | null | undefined>
      if (markList.some(mark => mark?.type === 'code' || mark?.type === 'link')) {
        return renderTextWithMarks(text, marks)
      }
      const segments = ctx.matcher.split(text)
      if (!segments.some(segment => segment.term)) return renderTextWithMarks(text, marks)
      return segments.map((segment, index) => {
        if (!segment.term) return renderTextWithMarks(segment.text, marks)
        return h('span', {
          'key': `key-term-${index}`,
          'class': 'key-term',
          'data-keyterm-id': segment.term.id,
          'data-keyterm-term': segment.term.term
        }, [renderTextWithMarks(segment.text, marks)])
      })
    }
  },
})

// Node renderers contributed by modules / layers at app init (see
// `registerUeditorNodeRenderer`). Keeps the host dispatcher generic: a module
// ships its own node type (e.g. an interactive past-paper question embed)
// without this file importing anything from it.
const extensionNodeTypes: Record<string, Component> = {}

/** Register an extra rich-text node renderer for `type`. Call it from a plugin. */
export function registerUeditorNodeRenderer(type: string, component: Component) {
  if (!type) return
  extensionNodeTypes[type] = component
}

export function useNodeDispatcher(props: any) {
  const currentComponent = computed(() => {
    return componentNodeTypes[props.node.type] || extensionNodeTypes[props.node.type] || null
  })

  return {
    TextRenderer,
    currentComponent,
  }
}
