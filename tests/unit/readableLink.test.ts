import { describe, expect, it } from 'vitest'
import { cleanLinkWord, isLinkName, isLinkSlug, readableAddress, readableUrl, workingName } from '../../app/utils/readableLink'

describe('readable links (office#212)', () => {
  it('checks a name the way the server does', () => {
    for (const ok of ['hotel-sakura', 'abc', 'a1-2', 'x'.repeat(40)]) expect(isLinkName(ok)).toBe(true)
    for (const no of ['', 'ab', '123', 'a--b', '-abc', 'abc-', 'ホテル', 'Hotel', 'a_b_c', 'x'.repeat(41)]) expect(isLinkName(no)).toBe(false)
    expect(cleanLinkWord('　Ｈｏｔｅｌ－Sakura ')).toBe('hotel-sakura')
  })

  it('checks the last part', () => {
    for (const ok of ['a', '1', 'stop-3f9a1c', 'x'.repeat(63)]) expect(isLinkSlug(ok)).toBe(true)
    for (const no of ['', 'a/b', '..', 'a b', 'x'.repeat(64)]) expect(isLinkSlug(no)).toBe(false)
  })

  it('shows the current name if it works, else the newest that does', () => {
    const n = (name: string, state: string, day: number) => ({ name, state, created_at: `2026-12-0${day}T00:00:00Z` })
    const names = [n('first', 'approved', 1), n('second', 'approved', 2), n('kobe', 'waiting', 3)]
    expect(workingName('first', names)).toBe('first')
    expect(workingName('kobe', names)).toBe('second')
    expect(workingName('kobe', [n('kobe', 'waiting', 3), n('gone', 'refused', 1)])).toBeNull()
    expect(workingName(null, [])).toBeNull()
  })

  it('writes the address without and with https', () => {
    expect(readableAddress('https://buspilot.org', 'stop', 'hotel-sakura', 'lobby')).toBe('buspilot.org/s/hotel-sakura/lobby')
    expect(readableUrl('https://buspilot.org/', 'route', 'hotel-sakura', 'airport')).toBe('https://buspilot.org/r/hotel-sakura/airport')
  })
})
