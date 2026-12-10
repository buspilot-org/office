import { describe, expect, it } from 'vitest'
import { keptUpcoming, liveIdsKey, missingIds, nothingLoaded, refreshPlan, shouldPoll, STUCK_MS, todayKey, UPCOMING_REFRESH_MS } from '../../app/utils/todayRefresh'

// office#115: the Today page polls only what changes during the day.

describe('todayKey', () => {
  it('changes with the operator, the date and who reads', () => {
    const base = todayKey('op1', '2026-12-10', false, 'u1')
    expect(todayKey('op2', '2026-12-10', false, 'u1')).not.toBe(base)
    expect(todayKey('op1', '2026-12-11', false, 'u1')).not.toBe(base)
    expect(todayKey('op1', '2026-12-10', true, 'u1')).not.toBe(base)
    expect(todayKey('op1', '2026-12-10', true, 'u1')).not.toBe(todayKey('op1', '2026-12-10', true, 'u2'))
  })
  it('does not depend on the user for staff, who all read the same', () => {
    expect(todayKey('op1', '2026-12-10', false, 'u1')).toBe(todayKey('op1', '2026-12-10', false, 'u2'))
  })
})

describe('refreshPlan', () => {
  const key = todayKey('op1', '2026-12-10', false, null)
  const t0 = Date.parse('2026-12-10T00:00:00Z')

  it('reads everything the first time', () => {
    expect(refreshPlan(nothingLoaded(), key, t0)).toEqual({ static: true, upcoming: true })
  })
  it('reads only the live parts within ten minutes', () => {
    const loaded = { staticKey: key, upcomingKey: key, upcomingAt: t0 }
    expect(refreshPlan(loaded, key, t0 + 30_000)).toEqual({ static: false, upcoming: false })
    expect(refreshPlan(loaded, key, t0 + UPCOMING_REFRESH_MS - 1)).toEqual({ static: false, upcoming: false })
  })
  it('reads upcoming live trips again after ten minutes', () => {
    const loaded = { staticKey: key, upcomingKey: key, upcomingAt: t0 }
    expect(refreshPlan(loaded, key, t0 + UPCOMING_REFRESH_MS)).toEqual({ static: false, upcoming: true })
  })
  it('reads everything on another day or for another operator', () => {
    const loaded = { staticKey: key, upcomingKey: key, upcomingAt: t0 }
    expect(refreshPlan(loaded, todayKey('op1', '2026-12-11', false, null), t0 + 30_000)).toEqual({ static: true, upcoming: true })
    expect(refreshPlan(loaded, todayKey('op2', '2026-12-10', false, null), t0 + 30_000)).toEqual({ static: true, upcoming: true })
  })
})

describe('shouldPoll', () => {
  it('polls only a visible, idle page without an open dialog', () => {
    expect(shouldPoll({ visible: true, loading: false, loadingForMs: 0, paused: false })).toBe(true)
    expect(shouldPoll({ visible: false, loading: false, loadingForMs: 0, paused: false })).toBe(false)
    expect(shouldPoll({ visible: true, loading: true, loadingForMs: 1000, paused: false })).toBe(false)
    expect(shouldPoll({ visible: true, loading: false, loadingForMs: 0, paused: true })).toBe(false)
  })
  it('polls again once a load has hung', () => {
    expect(shouldPoll({ visible: true, loading: true, loadingForMs: STUCK_MS - 1, paused: false })).toBe(false)
    expect(shouldPoll({ visible: true, loading: true, loadingForMs: STUCK_MS, paused: false })).toBe(true)
    expect(shouldPoll({ visible: false, loading: true, loadingForMs: STUCK_MS, paused: false })).toBe(false)
  })
})

describe('missingIds', () => {
  it('lists each id not read yet once, without empty values', () => {
    expect(missingIds(['p1', null, 'p2', 'p1', undefined, 'p3'], new Set(['p2']))).toEqual(['p1', 'p3'])
  })
})

describe('liveIdsKey', () => {
  it('changes when a live trip appears or goes away, not with order or scheduled trips', () => {
    const a = [{ id: 'l2', kind: 'live' }, { id: 's1', kind: 'scheduled' }, { id: 'l1', kind: 'live' }]
    expect(liveIdsKey(a)).toBe(liveIdsKey([...a].reverse()))
    expect(liveIdsKey(a)).toBe(liveIdsKey(a.filter(r => r.id !== 's1')))
    expect(liveIdsKey(a)).not.toBe(liveIdsKey(a.filter(r => r.id !== 'l1')))
  })
})

describe('keptUpcoming', () => {
  it('keeps only later trips that are not among today\'s', () => {
    const cached = [
      { id: 'a', service_date: '2026-12-11' },
      { id: 'b', service_date: '2026-12-11' }, // moved to today
      { id: 'c', service_date: '2026-12-10' }, // today now (day changed)
    ]
    expect(keptUpcoming(cached, [{ id: 'b' }], '2026-12-10').map(r => r.id)).toEqual(['a'])
  })
})
