import { describe, expect, it } from 'vitest'
import { retentionDays } from '../../app/utils/retention'

describe('retentionDays', () => {
  it('takes whole days from 30 to 1830', () => {
    expect(retentionDays('30')).toBe(30)
    expect(retentionDays(' 365 ')).toBe(365)
    expect(retentionDays(1830)).toBe(1830)
  })
  it('refuses anything else', () => {
    for (const v of ['29', '1831', '', '  ', '90.5', '-60', '1e3', 'abc', null, undefined]) expect(retentionDays(v)).toBeNull()
  })
})
