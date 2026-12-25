import { describe, expect, it } from 'vitest'
import type { ApiKeyUsage } from '../../app/utils/apiKeys'
import { apiEventKey, apiKeyProblem, cleanKeyName, endProblem, endsSoon, endToSave, givesMore, latestEnd, newApiKey, oldKeyUntil, planHasApi, suggestedEnd, usageDays, withPermission, yearsLater } from '../../app/utils/apiKeys'
import { limitProblem } from '../../app/utils/limits'

const TZ = 'Asia/Tokyo'

describe('permissions', () => {
  it('keeps the server\'s order, and position and vehicle go with the trips', () => {
    expect(withPermission(['trips:read'], 'notices:draft', true)).toEqual(['trips:read', 'notices:draft'])
    expect(withPermission(['notices:draft', 'trips:read'], 'positions:read', true)).toEqual(['trips:read', 'positions:read', 'notices:draft'])
    expect(withPermission(['trips:read', 'positions:read', 'vehicles:read', 'notices:read'], 'trips:read', false)).toEqual(['notices:read'])
    // Never position without trips, whatever the form sends.
    expect(withPermission([], 'positions:read', true)).toEqual([])
  })
})

describe('giving a key more (then all owners get an email)', () => {
  const some = { permissions: ['trips:read'], allRoutes: false, routeIds: ['a', 'b'] }
  it('a further permission or more routes', () => {
    expect(givesMore(some, { ...some, permissions: ['trips:read', 'notices:read'] })).toBe(true)
    expect(givesMore(some, { ...some, routeIds: ['a', 'b', 'c'] })).toBe(true)
    // Another route instead of one is more too.
    expect(givesMore(some, { ...some, routeIds: ['a', 'c'] })).toBe(true)
    expect(givesMore(some, { ...some, allRoutes: true, routeIds: [] })).toBe(true)
  })
  it('not when nothing changes or something is taken away', () => {
    expect(givesMore(some, some)).toBe(false)
    expect(givesMore(some, { ...some, routeIds: ['b'] })).toBe(false)
    const all = { permissions: ['trips:read', 'notices:read'], allRoutes: true, routeIds: [] }
    expect(givesMore(all, some)).toBe(false)
  })
})

describe('the end', () => {
  it('one year is suggested, ten years are the limit', () => {
    expect(suggestedEnd('2026-12-25')).toBe('2027-12-25')
    expect(yearsLater('2028-02-29', 1)).toBe('2029-02-28')
    expect(yearsLater('2028-02-29', 4)).toBe('2032-02-29')
    expect(latestEnd('2026-12-25')).toBe('2036-12-24')
    expect(endProblem('2026-12-25', '2026-12-25')).toBeNull()
    expect(endProblem('2026-12-24', '2026-12-25')).toBe('past')
    expect(endProblem('2036-12-24', '2026-12-25')).toBeNull()
    expect(endProblem('2036-12-25', '2026-12-25')).toBe('tooFar')
    expect(endProblem('', '2026-12-25')).toBe('missing')
  })
  it('is the end of the day where the operator is; an unchanged day keeps the stored moment', () => {
    expect(endToSave('2027-12-25', null, TZ)).toBe('2027-12-25T14:59:59.000Z')
    expect(endToSave(null, '2027-12-25T14:59:59+00:00', TZ)).toBeNull()
    expect(endToSave('2027-12-25', '2027-12-25T03:00:00.123456+00:00', TZ)).toBe('2027-12-25T03:00:00.123456+00:00')
    // 20:00 UTC is already the next day in Japan.
    expect(endToSave('2027-12-25', '2027-12-25T20:00:00+00:00', TZ)).toBe('2027-12-25T14:59:59.000Z')
  })
  it('a replaced key works 7 more days, never past its own end', () => {
    const now = new Date('2026-12-25T00:00:00Z')
    expect(oldKeyUntil(null, now).toISOString()).toBe('2027-01-01T00:00:00.000Z')
    expect(oldKeyUntil('2027-12-01T00:00:00Z', now).toISOString()).toBe('2027-01-01T00:00:00.000Z')
    expect(oldKeyUntil('2026-12-27T00:00:00Z', now).toISOString()).toBe('2026-12-27T00:00:00.000Z')
  })
  it('is soon within 14 days, for keys in use', () => {
    const now = new Date('2026-12-25T00:00:00Z')
    expect(endsSoon({ state: 'active', expires_at: '2027-01-08T00:00:00Z' }, now)).toBe(true)
    expect(endsSoon({ state: 'active', expires_at: '2027-01-08T00:00:01Z' }, now)).toBe(false)
    expect(endsSoon({ state: 'active', expires_at: null }, now)).toBe(false)
    expect(endsSoon({ state: 'expired', expires_at: '2026-12-01T00:00:00Z' }, now)).toBe(false)
  })
})

describe('answers of the server', () => {
  it('takes only a real new key', () => {
    expect(newApiKey({ id: 'k', key: 'bpk_12345678_x' })).toEqual({ id: 'k', key: 'bpk_12345678_x' })
    for (const v of [null, 'bpk_1', {}, { id: 'k' }, { id: 'k', key: 'other' }]) expect(newApiKey(v)).toBeNull()
  })
  it('has a sentence for each refusal', () => {
    expect(apiKeyProblem({ code: 'BP409' }, 'change')).toBe('changedMeanwhile')
    expect(apiKeyProblem({ code: '55000' }, 'replace')).toBe('over')
    expect(apiKeyProblem({ code: 'BP429' }, 'make')).toBe('tooManyToday')
    expect(apiKeyProblem({ code: 'BP429' }, 'change')).toBe('moreTooOften')
    expect(apiKeyProblem({ code: '22023', hint: 'routes' }, 'make')).toBe('badRoutes')
    expect(apiKeyProblem({ code: '54000', hint: 'limit:api_keys_per_operator:10' }, 'make')).toBe('tooManyKeys')
    // No code: the answer was lost, so the key may exist.
    expect(apiKeyProblem({ code: '' }, 'make')).toBe('unknown')
    expect(apiKeyProblem({ code: 'XX000' }, 'make')).toBeNull()
  })
  it('a plan without the API is a plan limit', () => {
    const err = { code: '54000', hint: 'plan:public_api:false' }
    expect(apiKeyProblem(err, 'make')).toBeNull()
    expect(limitProblem(err)).toEqual({ kind: 'plan', key: 'public_api', limit: null })
    expect(planHasApi({ limited: true, entitlements: { public_api: false } })).toBe(false)
    expect(planHasApi({ limited: true, entitlements: { public_api: true } })).toBe(true)
    // While limits are not enforced everything is available; unknown: the server decides.
    expect(planHasApi({ limited: false, entitlements: { public_api: false } })).toBe(true)
    expect(planHasApi(null)).toBe(true)
  })
  it('names unknown log entries "other"', () => {
    expect(apiEventKey('notice_created')).toBe('notice_created')
    expect(apiEventKey('webhook_added')).toBe('other')
  })
})

it('cleans a name as the server does', () => {
  expect(cleanKeyName('  ロビー　の \n 画面 ')).toBe('ロビー の 画面')
})

it('lists one key\'s days, newest first, against the busiest', () => {
  const usage: ApiKeyUsage[] = [
    { key_id: 'a', day: '2026-12-23', requests: 50 },
    { key_id: 'b', day: '2026-12-25', requests: 900 },
    { key_id: 'a', day: '2026-12-25', requests: 200 },
  ]
  expect(usageDays(usage, 'a')).toEqual([{ day: '2026-12-25', requests: 200, share: 1 }, { day: '2026-12-23', requests: 50, share: 0.25 }])
  expect(usageDays(usage, 'c')).toEqual([])
})
