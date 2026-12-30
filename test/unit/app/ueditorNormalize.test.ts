import { describe, expect, it } from 'vitest'
import { normalizeRenderTree, originalNode } from '../../../app/components/base/ueditor/render/normalize'

describe('normalizeRenderTree', () => {
  it('merges adjacent unmarked text nodes (A*–C hydration mismatch case)', () => {
    const doc = {
      type: 'doc',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Extended ' },
          { type: 'text', text: '(grades A' },
          { type: 'text', text: '*' },
          { type: 'text', text: '–C, including every Core topic).' }
        ]
      }]
    }
    const out = normalizeRenderTree(doc)
    expect(out.content[0].content).toEqual([
      { type: 'text', text: 'Extended (grades A*–C, including every Core topic).' }
    ])
  })

  it('keeps adjacent text nodes with different marks separate', () => {
    const doc = {
      type: 'doc',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'dumps ' },
          { type: 'text', text: 'Extended', marks: [{ type: 'bold' }] },
          { type: 'text', text: ' stuff' }
        ]
      }]
    }
    const out = normalizeRenderTree(doc)
    expect(out.content[0].content).toHaveLength(3)
  })

  it('leaves the original tree untouched and keeps original node identity', () => {
    const para = {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'A' },
        { type: 'text', text: '*' }
      ]
    }
    const doc = { type: 'doc', content: [para] }
    const out = normalizeRenderTree(doc)
    expect(para.content).toHaveLength(2)
    expect(out.content[0]).not.toBe(para)
    expect(out.content[0].content[0].text).toBe('A*')
    expect(originalNode(out)).toBe(doc)
    expect(originalNode(out.content[0])).toBe(para)
  })

  it('returns nodes with no changes as-is', () => {
    const text = { type: 'text', text: 'plain' }
    const doc = { type: 'doc', content: [text] }
    expect(normalizeRenderTree(doc)).toBe(doc)
  })
})
