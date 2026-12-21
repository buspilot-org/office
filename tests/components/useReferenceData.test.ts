import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { forgetReferences } from '../../app/utils/referenceCache'

const OP = 'd0000000-0000-4000-8000-000000000001'
const bus = (id: string, active = true) => ({ id, name: id, active })

// Each vehicle read answers with the next list.
let answers: (unknown[] | Error)[] = []
const reads = vi.fn()
mockNuxtImport('useSupabaseClient', () => () => ({
  from: () => {
    const chain: Record<string, unknown> = {}
    for (const op of ['select', 'eq', 'order']) chain[op] = () => chain
    chain.then = (resolve: (v: unknown) => unknown) => {
      reads()
      const next = answers.shift()
      return Promise.resolve(next === undefined ? { data: [], error: null } : next instanceof Error ? { data: null, error: next } : { data: next, error: null }).then(resolve)
    }
    return chain
  },
}))

const scopes: ReturnType<typeof effectScope>[] = []
function reference() {
  const scope = effectScope()
  scopes.push(scope)
  return scope.run(() => useReferenceData())!
}
beforeEach(() => {
  forgetReferences()
  reads.mockReset()
})
afterEach(() => {
  scopes.splice(0).forEach(s => s.stop())
  answers = []
})

describe('useReferenceData.vehiclesIncluding (Status, office#143)', () => {
  it('takes the cached list while every bus on a shift is in it', async () => {
    answers = [[bus('a'), bus('b')]]
    const r = reference()
    await r.vehicles(OP)
    const list = await r.vehiclesIncluding(OP, ['a'])
    expect(list.map(v => v.id)).toEqual(['a', 'b'])
    expect(reads).toHaveBeenCalledTimes(1)
  })

  it('reads fresh once for a bus missing or paused in the cached list', async () => {
    answers = [[bus('a'), bus('b', false)], [bus('a'), bus('b'), bus('c')]]
    const r = reference()
    const list = await r.vehiclesIncluding(OP, ['b', 'c'])
    expect(list.map(v => v.id)).toEqual(['a', 'b', 'c'])
    expect(reads).toHaveBeenCalledTimes(2)
  })

  it('does not read again for a bus still missing after the fresh read', async () => {
    answers = [[bus('a')], [bus('a')]]
    const r = reference()
    await r.vehiclesIncluding(OP, ['gone'])
    expect(reads).toHaveBeenCalledTimes(2)
    await r.vehiclesIncluding(OP, ['gone'])
    expect(reads).toHaveBeenCalledTimes(2)
  })

  it('starts over for another operator', async () => {
    const OTHER = 'd0000000-0000-4000-8000-000000000002'
    answers = [[bus('a')], [bus('a')], [bus('x')], [bus('x')]]
    const r = reference()
    await r.vehiclesIncluding(OP, ['gone'])
    await r.vehiclesIncluding(OTHER, ['gone'])
    expect(reads).toHaveBeenCalledTimes(4)
  })

  it('reads fresh again after a fresh read failed', async () => {
    answers = [[bus('a')], new Error('down'), [bus('a'), bus('c')]]
    const r = reference()
    await expect(r.vehiclesIncluding(OP, ['c'])).rejects.toThrow()
    expect(reads).toHaveBeenCalledTimes(2)
    const list = await r.vehiclesIncluding(OP, ['c'])
    expect(list.map(v => v.id)).toEqual(['a', 'c'])
    expect(reads).toHaveBeenCalledTimes(3)
  })

  it('leaves the buses untried when the run was superseded', async () => {
    answers = [[bus('a')], [bus('a')], [bus('a')], [bus('a')]]
    const r = reference()
    await r.vehiclesIncluding(OP, ['gone'], () => true)
    expect(reads).toHaveBeenCalledTimes(2)
    await r.vehiclesIncluding(OP, ['gone'])
    expect(reads).toHaveBeenCalledTimes(3)
  })
})
