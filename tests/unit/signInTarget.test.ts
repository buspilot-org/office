import { describe, expect, it } from 'vitest'
import { signInPath, signInTarget } from '../../app/utils/signInTarget'

const roundTrip = (page: string) => signInTarget(new URL(signInPath(page), 'https://x.test').searchParams.get('next'))

describe('the page asked for before signing in (office#175)', () => {
  it('comes back with its query, without its fragment', () => {
    for (const page of ['/settings', '/history?day=2026-12-23&vehicle=a%26b', '/x?q=北野坂%20&next=/y']) {
      expect(new URL(roundTrip(page), 'https://x.test').href).toBe(new URL(page, 'https://x.test').href)
    }
    expect(roundTrip('/routes/1?a=1#stops')).toBe('/routes/1?a=1')
    expect(signInPath('/#x')).toBe('/login')
  })

  it('Today needs no parameter', () => {
    expect(signInPath('/')).toBe('/login')
    expect(signInTarget(undefined)).toBe('/')
  })

  it('never leads to another site', () => {
    for (const bad of [
      'https://evil.test/', '//evil.test', '/\\evil.test', '\\\\evil.test', '/\t/evil.test', '/\n/evil.test',
      '/.//evil.test', '/x/..//evil.test', '/%2e//evil.test', 'javascript:alert(1)', ' /settings', '', null, 1, ['/settings', '//evil.test'],
    ]) expect(signInTarget(bad), String(bad)).toBe('/')
  })

  it('does not come back to the sign-in page', () => {
    expect(signInTarget('/login')).toBe('/')
    expect(signInTarget('/login?next=/login')).toBe('/')
    expect(signInTarget('/LOGIN')).toBe('/')
    expect(signInTarget('/%6Cogin')).toBe('/')
    expect(signInTarget('/%E0')).toBe('/%E0')
    expect(signInTarget('/login-help')).toBe('/login-help')
  })
})
