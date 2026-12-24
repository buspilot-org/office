import { describe, expect, it } from 'vitest'
import { backoff, changedParts, MAX_BACKOFF_MS, parseSse, readDelay, SOON_MS, staffCounters } from '../../app/utils/staffStream'

// buspilot-org/server#286: the staff topic's events and when a page reads.

describe('parseSse', () => {
  it('reads complete events, skips pings and retry lines, and keeps the rest', () => {
    const { events, rest } = parseSse(': ping\n\nretry: 5000\n\nevent: staff\ndata: {"topic":"staff:op1","v":1,"trips":1,"positions":2,"shifts":0}\n\nevent: staff\ndata: {"v"')
    expect(events).toEqual([{ name: 'staff', data: { topic: 'staff:op1', v: 1, trips: 1, positions: 2, shifts: 0 } }])
    expect(rest).toBe('event: staff\ndata: {"v"')
  })
  it('joins events split over chunks, also between CR and LF', () => {
    const a = parseSse('event: staff\r\ndata: {"v":1,"trips":1,')
    expect(a.events).toEqual([])
    const b = parseSse(`${a.rest}"positions":0,"shifts":0}\r`)
    expect(b.events).toEqual([])
    expect(parseSse(`${b.rest}\n\r\n`).events).toEqual([{ name: 'staff', data: { v: 1, trips: 1, positions: 0, shifts: 0 } }])
  })
  it('takes CRLF line ends and data that is not JSON', () => {
    expect(parseSse('event: end\r\ndata: oops\r\n\r\n').events).toEqual([{ name: 'end', data: null }])
  })
})

describe('staffCounters', () => {
  it('reads format 1 only', () => {
    expect(staffCounters({ name: 'staff', data: { v: 1, trips: 1, positions: 2, shifts: 3 } })).toEqual({ trips: 1, positions: 2, shifts: 3, feed: 0, messages: 0 })
    expect(staffCounters({ name: 'staff', data: { v: 1, trips: 1, positions: 2, shifts: 3, feed: 4, messages: 5 } })).toEqual({ trips: 1, positions: 2, shifts: 3, feed: 4, messages: 5 })
    expect(staffCounters({ name: 'staff', data: { v: 2, trips: 1, positions: 2, shifts: 3 } })).toBe(null)
    expect(staffCounters({ name: 'staff', data: { v: 1, trips: 1 } })).toBe(null)
    expect(staffCounters({ name: 'me', data: { v: 1, trips: 1, positions: 2, shifts: 3 } })).toBe(null)
  })
})

describe('changedParts', () => {
  it('names what moved, and everything at first', () => {
    expect(changedParts(null, { trips: 0, positions: 0, shifts: 0, feed: 0, messages: 0 })).toEqual(['trips', 'positions', 'shifts', 'feed', 'messages'])
    expect(changedParts({ trips: 1, positions: 1, shifts: 1, feed: 1, messages: 1 }, { trips: 1, positions: 2, shifts: 1, feed: 1, messages: 1 })).toEqual(['positions'])
  })
})

describe('readDelay', () => {
  it('reads soon for what the page shows at once but not more than every 10 s, positions no sooner than a poll after the last read', () => {
    expect(readDelay(['trips'], ['trips'], 60_000, 30_000)).toBe(SOON_MS)
    // Changes keep coming: no read sooner than 10 s after the last.
    expect(readDelay(['trips'], ['trips'], 3_000, 30_000)).toBe(7_000)
    expect(readDelay(['positions'], ['trips'], 10_000, 30_000)).toBe(20_000)
    expect(readDelay(['positions'], ['trips'], 60_000, 30_000)).toBe(SOON_MS)
    expect(readDelay(['shifts'], ['trips'], 0, 30_000)).toBe(null)
    expect(readDelay(['feed'], ['trips'], 0, 30_000)).toBe(null)
    expect(readDelay(['shifts'], ['trips', 'shifts'], 0, 30_000)).toBe(10_000)
  })
})

describe('backoff', () => {
  it('doubles up to 3 minutes, with ±20 % jitter', () => {
    expect(backoff(5_000, 0)).toEqual({ wait: 4_000, next: 10_000 })
    expect(backoff(5_000, 1)).toEqual({ wait: 6_000, next: 10_000 })
    expect(backoff(MAX_BACKOFF_MS, 0.5).next).toBe(MAX_BACKOFF_MS)
  })
})
