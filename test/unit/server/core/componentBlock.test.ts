import { beforeEach, describe, expect, it } from 'vitest'
import {
  buildComponentPrompt,
  buildResultComponentDirective,
  extractComponentBlock,
  resolveToolResultComponent,
  type ComponentBlockRegistry
} from '../../../../server/core/componentBlock'
import { getComponentMetrics, resetComponentMetrics } from '../../../../server/core/componentMetrics'

const registry: ComponentBlockRegistry = {
  get: id => (id === 'sms.student-table' ? { version: '1.0' } : undefined),
  validateProps: (id, props, options) => {
    if (id !== 'sms.student-table') throw new Error(`Unknown component: ${id}`)
    if (options?.version && options.version !== '1.0') throw new Error('version mismatch')
    if ('rows' in props) throw new Error('rows are not allowed')
    if (props.query !== undefined && typeof props.query !== 'string') throw new Error('invalid query')
    for (const key of ['classId', 'studentId']) {
      if (props[key] !== undefined && (typeof props[key] !== 'number' || !Number.isSafeInteger(props[key]) || props[key] <= 0)) throw new Error('invalid id')
    }
  }
}

function block(payload: unknown): string {
  return '```component\n' + JSON.stringify(payload) + '\n```'
}

describe('component block protocol', () => {
  beforeEach(() => resetComponentMetrics())

  it('leaves replies without a block untouched', () => {
    const result = extractComponentBlock('全部学生都在这里。', registry)
    expect(result).toEqual({ content: '全部学生都在这里。' })
  })

  it('extracts a registered component and strips the block from the text', () => {
    const result = extractComponentBlock(`已找到 2 名学生。\n\n${block({
      component: 'sms.student-table',
      props: { query: '张' }
    })}`, registry)
    expect(result.content).toBe('已找到 2 名学生。')
    expect(result.error).toBeUndefined()
    expect(result.directive).toEqual({
      component: 'sms.student-table',
      version: undefined,
      props: { query: '张' }
    })
  })

  it('keeps the last block and removes every block', () => {
    const result = extractComponentBlock([
      block({ component: 'sms.student-table', props: {} }),
      '中间说明',
      block({ component: 'sms.student-table', props: { query: '李' } })
    ].join('\n'), registry)
    expect(result.content).toBe('中间说明')
    expect(result.directive?.props).toEqual({ query: '李' })
  })

  it('rejects unknown components but still strips the block', () => {
    const result = extractComponentBlock(`说明\n${block({ component: 'evil.widget' })}`, registry)
    expect(result.content).toBe('说明')
    expect(result.directive).toBeUndefined()
    expect(result.error).toMatch(/Unknown component/)
  })

  it('rejects malformed JSON', () => {
    const result = extractComponentBlock('说明\n```component\n{not json}\n```', registry)
    expect(result.content).toBe('说明')
    expect(result.directive).toBeUndefined()
    expect(result.error).toMatch(/Invalid component block JSON/)
  })

  it('rejects a version mismatch', () => {
    const result = extractComponentBlock(block({
      component: 'sms.student-table',
      version: '2.0',
      props: {}
    }), registry)
    expect(result.directive).toBeUndefined()
    expect(result.error).toMatch(/version mismatch/i)
  })

  it('rejects props that fail the registration schema', () => {
    const result = extractComponentBlock(block({
      component: 'sms.student-table',
      props: { rows: [{ name: '伪造学生' }] }
    }), registry)
    expect(result.directive).toBeUndefined()
    expect(result.error).toMatch(/rows are not allowed/)
  })

  it('rejects a non-object props payload', () => {
    const result = extractComponentBlock(block({
      component: 'sms.student-table',
      props: ['nope']
    }), registry)
    expect(result.directive).toBeUndefined()
    expect(result.error).toMatch(/props must be an object/)
  })

  it('builds a prompt listing only registered components', () => {
    expect(buildComponentPrompt([])).toBe('')
    const prompt = buildComponentPrompt([{ id: 'sms.student-table', label: '学生表格' }])
    expect(prompt).toContain('sms.student-table')
    expect(prompt).toContain('学生表格')
    expect(prompt).toContain('```component')
  })

  it('counts invalid and multiple blocks for observability', () => {
    extractComponentBlock('a\n```component\n{bad}\n```', registry)
    extractComponentBlock(`${block({ component: 'sms.student-table' })}\n${block({ component: 'sms.student-table' })}`, registry)

    const metrics = getComponentMetrics()
    expect(metrics.block_invalid_json).toBe(1)
    expect(metrics.block_multiple).toBe(1)
  })

  it('attaches a read capability default component from the input query', () => {
    const directive = buildResultComponentDirective(
      { resultView: { kind: 'table', columns: [{ key: 'name', label: '姓名' }], component: { id: 'sms.student-table' } } },
      { query: '张', limit: 10 },
      registry
    )
    expect(directive).toEqual({
      component: 'sms.student-table',
      version: '1.0',
      props: { query: '张', limit: 10 }
    })
    expect(getComponentMetrics().default_component_attached).toBe(1)
  })

  it('falls back to the `q` input and skips invalid default props', () => {
    const view = { resultView: { kind: 'table' as const, columns: [{ key: 'name', label: '姓名' }], component: { id: 'sms.student-table' } } }
    expect(buildResultComponentDirective(view, { q: '李' }, registry)?.props).toEqual({ query: '李' })

    // Validation rejects rows, so the default component is not attached.
    const rejecting: ComponentBlockRegistry = {
      get: () => ({ version: '1.0' }),
      validateProps: () => { throw new Error('invalid props') }
    }
    expect(buildResultComponentDirective(view, { query: '王' }, rejecting)).toBeUndefined()
    expect(getComponentMetrics().block_invalid_props).toBe(1)
  })

  it('does not attach an unregistered default component', () => {
    const directive = buildResultComponentDirective(
      { resultView: { kind: 'table', columns: [], component: { id: 'sms.missing' } } },
      {},
      registry
    )
    expect(directive).toBeUndefined()
    expect(getComponentMetrics().block_unknown_component).toBe(1)
  })

  const scopedCapability = {
    resultView: {
      kind: 'table' as const,
      columns: [],
      component: { id: 'sms.student-table', inputProps: ['query', 'classId', 'studentId'], resultProps: ['classId', 'date', 'session'] }
    }
  }
  const lookup = (name: string) => name === 'students' ? scopedCapability : undefined

  it('keeps only declared input filters and fills omitted defaults from the actual result', () => {
    const directive = buildResultComponentDirective(scopedCapability, {
      classId: 8, studentId: 42, query: '陈', rows: [{ name: '伪造学生' }], tenantId: 99
    }, registry, [{ classId: 7, date: '2026-11-25', session: 'morning', secret: 'hidden' }])
    expect(directive?.props).toEqual({ classId: 8, studentId: 42, query: '陈', date: '2026-11-25', session: 'morning' })
    expect(buildResultComponentDirective(scopedCapability, { classId: -1 }, registry)).toBeUndefined()
  })

  it('preserves resolved defaults even when a result has no rows', () => {
    expect(buildResultComponentDirective(scopedCapability, {}, registry, {
      classId: 8, date: '2026-11-25', session: 'morning', rows: []
    })?.props).toEqual({ classId: 8, date: '2026-11-25', session: 'morning' })
  })

  it.each([{}, { classId: 7 }, { classId: 8, studentId: 999 }])('repairs historical model props %j from successful tool arguments without mutation', (props) => {
    const preferred = { component: 'sms.student-table', props }
    const calls = [{ id: 'correct-scope', name: 'students', status: 'success', arguments: { classId: 8, studentId: 42 } }]
    const before = structuredClone({ preferred, calls })
    expect(resolveToolResultComponent(calls, lookup, registry, preferred)).toEqual({
      component: 'sms.student-table', version: '1.0', props: { classId: 8, studentId: 42 }, sourceToolCallId: 'correct-scope'
    })
    expect({ preferred, calls }).toEqual(before)
  })

  it('uses a validated saved snapshot to retain resolved defaults across later reads', () => {
    const snapshot = buildResultComponentDirective(scopedCapability, {}, registry, { classId: 8, date: '2026-11-25', session: 'morning' })!
    expect(resolveToolResultComponent([
      { id: 'snapshot', name: 'students', status: 'success', arguments: {}, component: snapshot }
    ], lookup, registry)?.props).toEqual({ classId: 8, date: '2026-11-25', session: 'morning' })
  })

  it('recovers invalid saved snapshots and ignores denied or failed calls', () => {
    expect(resolveToolResultComponent([
      { id: 'ok', name: 'students', status: 'success', arguments: { classId: 8 }, component: { component: 'sms.student-table', version: 'broken', props: {} } },
      { id: 'denied', name: 'students', status: 'denied', arguments: { classId: 7 } },
      { id: 'failed', name: 'students', status: 'failure', arguments: { classId: 6 } }
    ], lookup, registry)).toMatchObject({ props: { classId: 8 }, sourceToolCallId: 'ok' })
  })

  it('retains a validated model-only directive without claiming a tool source', () => {
    const preferred = { component: 'sms.student-table', props: { query: '陈' }, sourceToolCallId: 'stale' }
    expect(resolveToolResultComponent([], lookup, registry, preferred)).toEqual({ component: preferred.component, version: undefined, props: preferred.props })
    expect(resolveToolResultComponent([], lookup, registry, { component: preferred.component, props: { rows: [] } })).toBeUndefined()
    expect(resolveToolResultComponent([], lookup, registry, { component: 'unknown', props: {} })).toBeUndefined()
  })

  it('associates a dynamic table only with its latest successful source call', () => {
    expect(resolveToolResultComponent([
      { id: 'earlier', name: 'students', status: 'success', arguments: { classId: 7 } },
      { id: 'latest', name: 'students', status: 'success', arguments: { classId: 8 } }
    ], lookup, registry)).toMatchObject({ props: { classId: 8 }, sourceToolCallId: 'latest' })
  })
})
