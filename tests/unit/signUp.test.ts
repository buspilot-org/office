// Self-service sign-up helpers (office#126): answers and form checks.
import { describe, expect, it } from 'vitest'
import {
  accountOutcome,
  cleanOperatorName,
  DEFAULT_TIME_ZONE,
  operatorNameProblem,
  operatorOutcome,
  referralCodeValid,
  timeZones,
} from '../../app/utils/signUp'

describe('accountOutcome', () => {
  it('maps every answer of sign-up-account', () => {
    expect(accountOutcome({ status: 'ok' })).toBe('ok')
    expect(accountOutcome({ error: 'invalid_request', field: 'email' })).toBe('invalidEmail')
    expect(accountOutcome({ error: 'captcha_failed' })).toBe('captchaFailed')
    expect(accountOutcome({ error: 'sign_up_closed' })).toBe('closed')
    expect(accountOutcome({ error: 'rate_limited' })).toBe('rateLimited')
    expect(accountOutcome({ error: 'captcha_not_configured' })).toBe('notSetUp')
    expect(accountOutcome({ error: 'failed' })).toBe('failed')
    expect(accountOutcome(null)).toBe('failed')
  })
})

describe('operatorOutcome', () => {
  it('created, with the id', () => {
    expect(operatorOutcome({ operator_id: 'op-1', slug: 'op-0123456789' })).toEqual({ kind: 'created', operatorId: 'op-1' })
  })
  it('names the field of an invalid request, and only known fields', () => {
    expect(operatorOutcome({ error: 'invalid_request', field: 'timezone' })).toEqual({ kind: 'invalid', field: 'timezone' })
    expect(operatorOutcome({ error: 'invalid_request', field: 'body' })).toEqual({ kind: 'failed' })
  })
  it('maps the other answers', () => {
    expect(operatorOutcome({ error: 'already_has_operator' }).kind).toBe('alreadyHasOperator')
    expect(operatorOutcome({ error: 'not_allowed' }).kind).toBe('notAllowed')
    expect(operatorOutcome({ error: 'captcha_failed' }).kind).toBe('captchaFailed')
    expect(operatorOutcome({ error: 'sign_up_closed' }).kind).toBe('closed')
    expect(operatorOutcome({ error: 'rate_limited' }).kind).toBe('rateLimited')
    expect(operatorOutcome({ error: 'captcha_not_configured' }).kind).toBe('notSetUp')
    expect(operatorOutcome({ error: 'not_signed_in' }).kind).toBe('signedOut')
    expect(operatorOutcome(undefined).kind).toBe('failed')
  })
})

describe('form checks', () => {
  it('cleans and checks the name as the server does', () => {
    expect(cleanOperatorName('  北野   バス ')).toBe('北野 バス')
    expect(cleanOperatorName('北野　バス')).toBe('北野　バス')
    expect(operatorNameProblem('   ')).toBe('required')
    expect(operatorNameProblem('a\u0007b')).toBe('required')
    expect(operatorNameProblem('バ'.repeat(100))).toBeNull()
    expect(operatorNameProblem('バ'.repeat(101))).toBe('tooLong')
  })
  it('referral codes are optional, 1-32 letters, digits or hyphens', () => {
    expect(referralCodeValid('')).toBe(true)
    expect(referralCodeValid(' REF-1 ')).toBe(true)
    expect(referralCodeValid('ref 1')).toBe(false)
    expect(referralCodeValid('x'.repeat(33))).toBe(false)
  })
  it('time zones: Japan first, once', () => {
    const zones = timeZones()
    expect(zones[0]).toBe(DEFAULT_TIME_ZONE)
    expect(zones.filter(z => z === DEFAULT_TIME_ZONE)).toHaveLength(1)
  })
})
