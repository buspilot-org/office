// Plain messages for failed passkey requests (office#12).
import { describe, expect, it } from 'vitest'
import { passkeyProblem } from '../../app/utils/passkey'

describe('passkeyProblem', () => {
  it.each([
    ['closed or timed out', { code: 'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY', cause: { name: 'NotAllowedError' } }, 'cancelled'],
    ['closed, plain browser error', { name: 'NotAllowedError' }, 'cancelled'],
    ['aborted', { code: 'ERROR_CEREMONY_ABORTED' }, 'cancelled'],
    ['already on this device', { code: 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' }, 'already'],
    ['too many', { code: 'too_many_passkeys', status: 422 }, 'tooMany'],
    ['removed in Office, still on the device', { code: 'webauthn_verification_failed', status: 400 }, 'unknown'],
    ['another address', { code: 'ERROR_INVALID_RP_ID', cause: { name: 'SecurityError' } }, 'wrongAddress'],
    ['too many requests', { code: 'over_request_rate_limit', status: 429 }, 'rateLimited'],
    ['captcha', { code: 'captcha_failed', status: 400 }, 'captcha'],
    ['anything else', new Error('boom'), 'failed'],
    ['nothing', null, 'failed'],
  ])('%s', (_name, err, expected) => {
    expect(passkeyProblem(err)).toBe(expected)
  })
})
