import { describe, expect, it } from 'vitest'
import { isPublicStop, stopRoutes, type StopRoute } from '../../app/utils/stopList'

const route = (id: string): StopRoute => ({ id, name: { ja: id }, short_name: null, color: null, text_color: null, visibility: null, active: true })

describe('stopRoutes', () => {
  const a = route('a')
  const b = route('b')

  it('lists each route once per stop, in pattern order', () => {
    const map = stopRoutes([
      { route_id: 'b', pattern_stop: [{ stop_id: 's1' }, { stop_id: 's2' }, { stop_id: 's1' }] },
      { route_id: 'a', pattern_stop: [{ stop_id: 's1' }] },
      { route_id: 'b', pattern_stop: [{ stop_id: 's2' }] },
    ], [a, b])
    expect(map.get('s1')).toEqual([b, a])
    expect(map.get('s2')).toEqual([b])
    expect(map.get('s3')).toBeUndefined()
  })

  it('skips patterns of routes it was not given', () => {
    const map = stopRoutes([{ route_id: 'x', pattern_stop: [{ stop_id: 's1' }] }], [a])
    expect(map.size).toBe(0)
  })

  it('feeds isPublicStop', () => {
    const pub = { ...a, visibility: 'public' }
    const map = stopRoutes([{ route_id: 'a', pattern_stop: [{ stop_id: 's1' }] }], [pub])
    expect(isPublicStop({ routes: map.get('s1') ?? [] }, null)).toBe(true)
  })
})
