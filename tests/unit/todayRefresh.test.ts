import { describe, expect, it } from 'vitest'
import { missingIds, nothingLoaded, refreshPlan, shouldPoll, todayKey, UPCOMING_REFRESH_MS } from '../../app/utils/todayRefresh'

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
    expect(shouldPoll({ visible: true, loading: false, paused: false })).toBe(true)
    expect(shouldPoll({ visible: false, loading: false, paused: false })).toBe(false)
    expect(shouldPoll({ visible: true, loading: true, paused: false })).toBe(false)
    expect(shouldPoll({ visible: true, loading: false, paused: true })).toBe(false)
  })
})

describe('missingIds', () => {
  it('lists each id not read yet once, without empty values', () => {
    expect(missingIds(['p1', null, 'p2', 'p1', undefined, 'p3'], new Set(['p2']))).toEqual(['p1', 'p3'])
  })
})
