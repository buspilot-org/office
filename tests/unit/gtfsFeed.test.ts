import { describe, expect, it } from 'vitest'
import { feedFindings, feedProblems, feedsBase, feedStale, feedState, feedUrl, hasFile, STALE_MS, type FeedRow } from '../../app/utils/gtfsFeed'

const row = (extra: Partial<FeedRow> = {}): FeedRow => ({ status: 'ok', checked_at: '2026-12-24T04:00:00Z', problems: [], findings: [], version: '20261224_130000', published_at: '2026-12-24T04:00:00Z', ends_on: '2027-03-24', ...extra })

describe('the address', () => {
  it('takes a web address, with or without a slash at the end, and nothing else', () => {
    expect(feedsBase(' https://feeds.example.org/ ')).toBe('https://feeds.example.org')
    expect(feedsBase('https://example.org/feeds//')).toBe('https://example.org/feeds')
    for (const bad of ['', 'feeds.example.org', 'javascript:alert(1)', 'https://example.org/?a=1']) expect(feedsBase(bad)).toBe('')
    expect(feedUrl('https://feeds.example.org', 'abcd234')).toBe('https://feeds.example.org/abcd234/gtfs.zip')
  })
})

describe('feedState', () => {
  const none = { version: null, published_at: null }
  it.each([
    [false, null, 'off'],
    [false, row(), 'removing'],
    [true, null, 'preparing'],
    [true, row({ status: 'pending', ...none }), 'preparing'],
    [true, row({ status: 'pending' }), 'updating'],
    [true, row(), 'online'],
    [true, row({ status: 'blocked' }), 'blocked'],
    [true, row({ status: 'blocked', ...none }), 'blocked'],
    [true, row({ status: 'error' }), 'error'],
  ] as const)('on %s: %#', (on, feed, state) => {
    expect(feedState(on, feed)).toBe(state)
  })
  it('a file is there only with a version', () => {
    expect([hasFile(null), hasFile(row(none)), hasFile(row({ status: 'blocked' }))]).toEqual([false, false, true])
  })
})

describe('feedStale', () => {
  const at = Date.parse('2026-12-24T04:00:00Z')
  it('after 26 hours without a check, or without a first one', () => {
    expect(feedStale(true, row(), null, at + STALE_MS)).toBe(false)
    expect(feedStale(true, row(), null, at + STALE_MS + 1)).toBe(true)
    expect(feedStale(true, null, '2026-12-24T04:00:00Z', at + STALE_MS + 1)).toBe(true)
    expect(feedStale(true, null, null, at)).toBe(false)
    expect(feedStale(false, row(), null, at + 2 * STALE_MS)).toBe(false)
  })
})

describe('feedProblems', () => {
  it('names what the page lists by itself once, and tells errors from hints', () => {
    expect(feedProblems(row({ problems: [
      { code: 'stop-no-reading', severity: 'error', id: 's1', name: '駅前' },
      { code: 'route-no-fare', severity: 'error', id: 'r1', name: 'A' },
      { code: 'stop-no-english-name', severity: 'warning', id: 's1', name: '駅前' },
      { code: 'pattern-time-backwards', severity: 'error', id: 'p1', name: '朝' },
      { code: 'trip-no-japanese-destination', severity: 'warning', id: 't1', name: 'School', trips: 3 },
      { code: 'new-code', severity: 'error' },
    ] }))).toEqual({
      errors: [
        { kind: 'missing', name: '', trips: 0, id: null },
        { kind: 'pattern-time-backwards', name: '朝', trips: 1, id: 'p1' },
        { kind: 'other', name: '', trips: 1, id: null },
      ],
      hints: [{ kind: 'trip-no-japanese-destination', name: 'School', trips: 3, id: 't1' }],
    })
  })
  it('takes anything else as nothing', () => {
    expect(feedProblems(null)).toEqual({ errors: [], hints: [] })
    expect(feedProblems(row({ problems: { a: 1 } }))).toEqual({ errors: [], hints: [] })
    expect(feedProblems(row({ problems: ['x', null, 3] as never }))).toEqual({ errors: [], hints: [] })
  })
})

describe('feedFindings', () => {
  it('one line each', () => {
    expect(feedFindings(row({ findings: [
      { tool: 'gtfs-jp-kit', code: 'reading-missing', severity: 'warning', count: 2, file: 'agency.txt', sample: 'no reading' },
      { tool: 'mobilitydata', code: 'x', severity: 'error', count: 1 },
    ] }))).toEqual([{ error: false, text: 'agency.txt · reading-missing (2): no reading' }, { error: true, text: 'x' }])
  })
})
