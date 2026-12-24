import { describe, expect, it } from 'vitest'
import { parseSharedPhoneCode, sharedPhonesMissing, sortSharedPhones } from '../../app/utils/sharedPhone'

const answer = { id: 'p1', code: 'ABCD-EFGH-JK23', expires_at: '2026-12-24T06:30:00+00:00' }

describe('shared phones', () => {
  it('reads the answer of issue_shared_phone_code', () => {
    expect(parseSharedPhoneCode(answer)).toEqual({ id: 'p1', code: 'ABCD-EFGH-JK23', expiresAt: answer.expires_at })
  })

  it('refuses any other shape', () => {
    for (const bad of [null, 'x', {}, { ...answer, id: '' }, { ...answer, id: 5 }, { ...answer, code: 'ABCDEFGHJK23' }, { ...answer, expires_at: 'soon' }]) {
      expect(parseSharedPhoneCode(bad)).toBeNull()
    }
  })

  it('tells a server without shared phones from other errors', () => {
    for (const code of ['PGRST205', 'PGRST202', '42P01', '42883']) expect(sharedPhonesMissing({ code, message: '' })).toBe(true)
    for (const other of [null, undefined, 'PGRST205', {}, { code: '42501' }, { code: '' }]) expect(sharedPhonesMissing(other)).toBe(false)
  })

  it('sorts by name with numbers in order, then by age', () => {
    const phone = (id: string, name: string, created_at = '2026-12-24T00:00:00Z') => ({ id, name, created_at, created_by: null, last_used_at: null })
    const sorted = sortSharedPhones([
      phone('c', '営業所 10番'),
      phone('b2', '営業所 2番', '2026-12-25T00:00:00Z'),
      phone('b1', '営業所 2番'),
    ], 'ja')
    expect(sorted.map(p => p.id)).toEqual(['b1', 'b2', 'c'])
  })
})
