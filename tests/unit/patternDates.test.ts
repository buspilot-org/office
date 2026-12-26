import { describe, expect, it } from 'vitest'
import { byUse, inUse, lastDay, patternUse, widenedDays } from '../../app/utils/patternDates'
import { formatDay } from '../../app/utils/time'

// The new timetable starts on 1 April; the old one's last trips are on 31 March.
const old = { id: 'old', valid_from: null, valid_until: '2027-04-01' }
const next = { id: 'next', valid_from: '2027-04-01', valid_until: null }
const always = { id: 'always' }

describe('patternUse', () => {
  it('changes over on the first day of the new timetable', () => {
    expect([old, next, always].map(p => patternUse(p, '2027-03-31'))).toEqual(['now', 'later', 'now'])
    expect([old, next, always].map(p => patternUse(p, '2027-04-01'))).toEqual(['over', 'now', 'now'])
    expect(patternUse({ ...next, archived_at: '2027-01-01T00:00:00Z' }, '2027-03-31')).toBe('archived')
    expect(inUse(next, '2027-03-31')).toBe(true)
    expect(inUse(old, '2027-04-01')).toBe(false)
    expect(lastDay(old)).toBe('2027-03-31')
    expect(lastDay(next)).toBeNull()
  })

  it('lists today\'s first, then upcoming, ended and archived ones', () => {
    const list = [
      { id: 'archived', archived_at: '2027-01-01T00:00:00Z' }, { id: 'summer', valid_from: '2027-07-01' }, { id: 'older', valid_until: '2026-04-01' },
      { id: 'winter', valid_until: '2027-03-01' }, next, old, always,
    ]
    expect(byUse(list, '2027-03-31').map(p => p.id)).toEqual(['old', 'always', 'next', 'summer', 'winter', 'older', 'archived'])
    expect(byUse(list, '2027-04-01').map(p => p.id)).toEqual(['next', 'always', 'summer', 'old', 'winter', 'older', 'archived'])
  })
})

describe('widenedDays', () => {
  const calendar = { start_date: '2026-04-01', end_date: '2027-03-31' }
  it('says nothing when the pattern has the calendar\'s days already', () => {
    expect(widenedDays(old, calendar)).toBeNull()
    expect(widenedDays(always, { start_date: '2020-01-01', end_date: '2030-01-01' })).toBeNull()
  })
  it('gives the new first or last day, with extra days, not with days off', () => {
    expect(widenedDays(old, { ...calendar, end_date: '2027-12-31' })).toEqual({ first: null, last: '2027-12-31' })
    expect(widenedDays(next, calendar)).toEqual({ first: '2026-04-01', last: null })
    const extra = (type: string) => ({ ...calendar, calendar_exception: [{ type, start_date: '2027-04-03', end_date: '2027-04-04' }] })
    expect(widenedDays(old, extra('added'))).toEqual({ first: null, last: '2027-04-04' })
    expect(widenedDays(old, extra('removed'))).toBeNull()
  })
})

it('formatDay names the year only when it is another one', () => {
  expect(formatDay('2027-04-01', 'ja', '2027-01-10')).toBe('4月1日')
  expect(formatDay('2027-04-01', 'ja', '2026-12-26')).toBe('2027年4月1日')
  expect(formatDay('2027-04-01', 'en', '2027-01-10')).toBe('1 Apr')
})
