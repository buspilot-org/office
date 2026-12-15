import { afterEach, describe, expect, it, vi } from 'vitest'
import { cachedReference, forgetReferences, REFERENCE_MAX_AGE_MS } from '../../app/utils/referenceCache'

afterEach(() => forgetReferences())

describe('cachedReference', () => {
  it('reads once per operator and kind while fresh', async () => {
    const read = vi.fn(async () => ['bus 1'])
    expect(await cachedReference('op1', 'vehicles', read, 1000)).toEqual(['bus 1'])
    expect(await cachedReference('op1', 'vehicles', read, 1000 + REFERENCE_MAX_AGE_MS - 1)).toEqual(['bus 1'])
    expect(read).toHaveBeenCalledTimes(1)
    await cachedReference('op2', 'vehicles', read, 1000)
    await cachedReference('op1', 'routes', read, 1000)
    expect(read).toHaveBeenCalledTimes(3)
  })

  it('shares a read that is on its way', async () => {
    let resolve!: (v: string[]) => void
    const read = vi.fn(() => new Promise<string[]>((r) => { resolve = r }))
    const a = cachedReference('op1', 'schedule', read)
    const b = cachedReference('op1', 'schedule', read)
    resolve(['x'])
    expect(await a).toBe(await b)
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('reads again after the max age', async () => {
    const read = vi.fn(async () => 1)
    await cachedReference('op1', 'staff', read, 0)
    await cachedReference('op1', 'staff', read, REFERENCE_MAX_AGE_MS)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('keeps no failed read', async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('ok')
    await expect(cachedReference('op1', 'routes', read)).rejects.toThrow('offline')
    expect(await cachedReference('op1', 'routes', read)).toBe('ok')
  })

  it('forgets one operator, some kinds, or everything', async () => {
    const read = vi.fn(async () => 1)
    await cachedReference('op1', 'vehicles', read)
    await cachedReference('op1', 'routes', read)
    await cachedReference('op2', 'vehicles', read)
    forgetReferences('op1', ['routes'])
    await cachedReference('op1', 'vehicles', read)
    await cachedReference('op1', 'routes', read)
    expect(read).toHaveBeenCalledTimes(4)
    forgetReferences('op1')
    await cachedReference('op1', 'vehicles', read)
    await cachedReference('op2', 'vehicles', read)
    expect(read).toHaveBeenCalledTimes(5)
    forgetReferences()
    await cachedReference('op2', 'vehicles', read)
    expect(read).toHaveBeenCalledTimes(6)
  })

  it('forgets one kind at every operator', async () => {
    const read = vi.fn(async () => 1)
    await cachedReference('op1', 'staff', read)
    await cachedReference('op2', 'staff', read)
    await cachedReference('op1', 'vehicles', read)
    forgetReferences(null, ['staff'])
    await cachedReference('op1', 'staff', read)
    await cachedReference('op2', 'staff', read)
    await cachedReference('op1', 'vehicles', read)
    expect(read).toHaveBeenCalledTimes(5)
  })
})
