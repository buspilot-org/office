import { describe, expect, it, vi } from 'vitest'
import { canReissueInvite, inviteJoinUrl, inviteStatus, reissueInviteCode, revokeInviteCode } from '../../app/utils/invite'
import { isValidLinkUrl, postStatus, postTemplate, riderDate } from '../../app/utils/post'
import { NAV_ITEMS, navFor } from '../../app/utils/navigation'

describe('invite codes', () => {
  it('puts the code into the join link', () => {
    expect(inviteJoinUrl('https://buspilot.org/join#code={code}', 'ABCDE-FGHJK')).toBe('https://buspilot.org/join#code=ABCDE-FGHJK')
    expect(inviteJoinUrl('https://x.test/j?c=', 'A B')).toBe('https://x.test/j?c=A%20B')
  })

  it('derives the status', () => {
    const now = new Date('2026-11-23T00:00:00Z')
    const code = { revoked_at: null, expires_at: null, max_uses: null, uses: 3 }
    expect(inviteStatus(code, now)).toBe('active')
    expect(inviteStatus({ ...code, revoked_at: '2026-11-01T00:00:00Z' }, now)).toBe('revoked')
    expect(inviteStatus({ ...code, expires_at: '2026-11-22T00:00:00Z' }, now)).toBe('expired')
    expect(inviteStatus({ ...code, max_uses: 3 }, now)).toBe('used_up')
  })
})

describe('revoking invite codes', () => {
  it('calls revoke_invite_code once and returns the memberships revoked', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 3, error: null })
    await expect(revokeInviteCode({ rpc }, 'code-1', true)).resolves.toBe(3)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('revoke_invite_code', { p_invite_code_id: 'code-1', p_revoke_memberships: true })
  })

  it('throws the server error', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'invite code not found or not allowed' } })
    await expect(revokeInviteCode({ rpc }, 'code-1', false)).rejects.toEqual({ message: 'invite code not found or not allowed' })
  })
})

describe('reissuing invite codes', () => {
  it('offers reissue for active and used-up codes only', () => {
    const now = new Date('2026-11-23T00:00:00Z')
    const code = { revoked_at: null, expires_at: null, max_uses: 3, uses: 1 }
    expect(canReissueInvite(code, now)).toBe(true)
    expect(canReissueInvite({ ...code, uses: 3 }, now)).toBe(true)
    expect(canReissueInvite({ ...code, revoked_at: '2026-11-01T00:00:00Z' }, now)).toBe(false)
    expect(canReissueInvite({ ...code, expires_at: '2026-11-22T00:00:00Z' }, now)).toBe(false)
  })

  it('calls reissue_invite_code once and returns the new code', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ invite_code_id: 'code-2', code: 'ABCDE-FGHJK' }], error: null })
    await expect(reissueInviteCode({ rpc }, 'code-1')).resolves.toEqual({ inviteCodeId: 'code-2', code: 'ABCDE-FGHJK' })
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('reissue_invite_code', { p_invite_code_id: 'code-1' })
  })

  it('throws the server error, or when no code comes back', async () => {
    const err = { code: '22023', message: 'invite code is already revoked: create a new code instead' }
    await expect(reissueInviteCode({ rpc: vi.fn().mockResolvedValue({ data: null, error: err }) }, 'code-1')).rejects.toEqual(err)
    await expect(reissueInviteCode({ rpc: vi.fn().mockResolvedValue({ data: [], error: null }) }, 'code-1')).rejects.toThrow('no code')
  })
})

describe('post templates', () => {
  it('writes "no bus today" in the operator languages as a cancellation', () => {
    const draft = postTemplate({ kind: 'no_bus_today', date: '2026-11-26' }, ['ja', 'en', 'ko'])
    expect(draft.category).toBe('cancellation')
    expect(draft.title).toEqual({ ja: '本日の運行はありません', en: 'No bus today', ko: '' })
    expect(draft.body.ja).toBe('11月26日(木)はバスの運行がありません。ご不便をおかけしますが、よろしくお願いいたします。')
    expect(draft.body.en).toContain('Thursday, November 26')
    expect(draft.body.ko).toBe('')
  })

  it('writes the delay with the minutes as a delay', () => {
    const draft = postTemplate({ kind: 'delay', minutes: 15 }, ['ja', 'en'])
    expect(draft.category).toBe('delay')
    expect(draft.body.ja).toContain('約15分')
    expect(draft.body.en).toContain('about 15 minutes')
  })

  it('formats dates for riders without time zone shifts', () => {
    expect(riderDate('2027-01-01', 'en')).toBe('Friday, January 1')
  })
})

describe('posts and links', () => {
  const now = new Date('2026-11-23T00:00:00Z')
  it('derives the post status', () => {
    expect(postStatus({ published_at: null, expires_at: null }, now)).toBe('draft')
    expect(postStatus({ published_at: '2026-11-24T00:00:00Z', expires_at: null }, now)).toBe('scheduled')
    expect(postStatus({ published_at: '2026-11-22T00:00:00Z', expires_at: null }, now)).toBe('published')
    expect(postStatus({ published_at: '2026-11-20T00:00:00Z', expires_at: '2026-11-22T00:00:00Z' }, now)).toBe('expired')
  })

  it('accepts only https, mailto and tel links (schema check)', () => {
    expect(isValidLinkUrl('https://example.org/contact')).toBe(true)
    expect(isValidLinkUrl('mailto:office@example.org')).toBe(true)
    expect(isValidLinkUrl('tel:+81-78-000-0000')).toBe(true)
    expect(isValidLinkUrl('http://example.org')).toBe(false)
    expect(isValidLinkUrl('javascript:alert(1)')).toBe(false)
    expect(isValidLinkUrl('https://')).toBe(false)
  })
})

describe('navigation by role', () => {
  it('shows drivers today and the vehicle bookings only', () => {
    expect(navFor('driver').map(i => i.to)).toEqual(['/', '/bookings'])
  })

  it('shows editors everything but operator settings and support', () => {
    expect(navFor('editor').map(i => i.to)).not.toContain('/settings')
    expect(navFor('editor').map(i => i.to)).not.toContain('/support')
    expect(navFor('editor').map(i => i.to)).not.toContain('/gtfs')
    expect(navFor('editor').map(i => i.to)).not.toContain('/api-keys')
    expect(navFor('editor')).toHaveLength(NAV_ITEMS.length - 4)
  })

  it('hides the staff list from Buspilot support (office#96)', () => {
    expect(navFor('editor', true).map(i => i.to)).not.toContain('/drivers')
    expect(navFor('editor', true).map(i => i.to)).not.toContain('/dispatch')
    expect(navFor('editor', true).map(i => i.to)).not.toContain('/notices')
    expect(navFor('editor', true)).toHaveLength(NAV_ITEMS.length - 7)
  })

  it('shows owners everything, nobody without a role anything', () => {
    expect(navFor('owner')).toHaveLength(NAV_ITEMS.length)
    expect(navFor(null)).toEqual([])
  })

  it('adds a layer\'s entries after the plan, filtered the same way (office#125)', () => {
    const extra = [
      { to: '/billing', icon: 'mdi-credit-card-outline', label: 'nav.billing', roles: ['owner' as const], notForSupport: true },
      { to: '/usage', icon: 'mdi-chart-bar', label: 'nav.usage', roles: ['owner' as const, 'editor' as const] },
    ]
    const owner = navFor('owner', false, extra).map(i => i.to)
    expect(owner.slice(owner.indexOf('/plan'), owner.indexOf('/plan') + 3)).toEqual(['/plan', '/billing', '/usage'])
    expect(navFor('editor', false, extra).map(i => i.to)).not.toContain('/billing')
    expect(navFor('editor', false, extra).map(i => i.to)).toContain('/usage')
    expect(navFor('owner', true, extra).map(i => i.to)).not.toContain('/billing')
    expect(navFor('driver', false, extra).map(i => i.to)).toEqual(['/', '/bookings'])
    expect(navFor(null, false, extra)).toEqual([])
  })
})
