import { describe, expect, it } from 'vitest'
import { daysUsedUp, historyDaysCovered, historyFirstDay, parsePlanUsage, vehicleLimitReached } from '../../app/utils/plan'
import type { PlanUsage } from '../../app/utils/plan'

const usage = (extra: Partial<PlanUsage> = {}, ent: Partial<PlanUsage['entitlements']> = {}): PlanUsage => ({
  plan: 'small',
  limited: true,
  today: '2026-12-05',
  vehicles_counted_today: 3,
  days_used_this_month: 4,
  entitlements: {
    max_vehicles: 3, scheduled_routes: true, active_days_per_month: null,
    fleet_features: false, gtfs_publishing: false, compliance: false, public_api: false, ...ent,
  },
  ...extra,
})

describe('plan usage', () => {
  it('reads the RPC value and refuses anything else', () => {
    expect(parsePlanUsage(usage())).toEqual(usage())
    expect(parsePlanUsage(null)).toBeNull()
    expect(parsePlanUsage({ plan: 'small', limited: true, entitlements: {} })).toBeNull()
    expect(parsePlanUsage('x')).toBeNull()
  })

  it('knows when the vehicle limit is reached', () => {
    expect(vehicleLimitReached(usage())).toBe(true)
    expect(vehicleLimitReached(usage({ vehicles_counted_today: 2 }))).toBe(false)
    expect(vehicleLimitReached(usage({}, { max_vehicles: null }))).toBe(false)
    expect(vehicleLimitReached(usage({ limited: false }))).toBe(false)
    expect(vehicleLimitReached(null)).toBe(false)
  })

  it('knows when the days are used up', () => {
    expect(daysUsedUp(usage({}, { active_days_per_month: 4 }))).toBe(true)
    expect(daysUsedUp(usage({}, { active_days_per_month: 8 }))).toBe(false)
    expect(daysUsedUp(usage())).toBe(false)
    expect(daysUsedUp(usage({ limited: false }, { active_days_per_month: 0 }))).toBe(false)
  })

  it('knows the first day of the trip history, today included', () => {
    expect(historyFirstDay(usage({}, { history_days: 7 }))).toBe('2026-11-29')
    expect(historyDaysCovered(usage({}, { history_days: 7 }))).toBe(7)
    // Today is always covered, as on the server.
    expect(historyFirstDay(usage({}, { history_days: 1 }))).toBe('2026-12-05')
    expect(historyFirstDay(usage({}, { history_days: 0 }))).toBe('2026-12-05')
  })

  it('has no first day without a limit, or when an older server does not know it', () => {
    expect(historyFirstDay(usage({}, { history_days: null }))).toBeNull()
    expect(historyFirstDay(usage())).toBeNull()
    expect(historyFirstDay(usage({ limited: false }, { history_days: 7 }))).toBeNull()
    expect(historyFirstDay(null)).toBeNull()
  })
})
