// "Connect a phone that stays in this bus" (vehicle-app#34, server#50): a QR
// code for Buspilot Crew's "Phone fixed in one bus" mode. Unlike the
// operator's setup code (phoneSetup.ts) it is per vehicle and holds the
// vehicle's phone ID, which is the credential for that bus's location: only
// owners and editors see it, and "replace code" makes a new ID (the old
// phone stops). No Supabase key: a bus phone only sends positions.
//
// Payload v1: { t: 'buspilot-fixed', v: 1, positionsUrl, deviceId,
// vehicleName, operatorName }. The names are for display on the phone only
// and are cut to 30 and 50 characters, so the code stays easy to scan from a
// screen (error correction H).

import { checkUrl } from './phoneSetup'

export interface BusPhoneInput {
  positionsUrl: string
  deviceId: string
  vehicleName: string
  operatorName: string
}

export type BusPhoneProblem = 'positionsMissing' | 'badUrl' | 'badId'

/** A phone ID made by public.issue_vehicle_phone_id: "bpv-" and 32 hex characters. */
export function isBusPhoneId(id: string | null | undefined): boolean {
  return !!id && /^bpv-[0-9a-f]{32}$/.test(id)
}

const cut = (value: string, max: number) => [...value.trim()].slice(0, max).join('')

/** What stops any code before an ID is made: no or no usable position URL. */
export function busPhoneConfigProblem(positionsUrl: string): Exclude<BusPhoneProblem, 'badId'> | null {
  const url = positionsUrl.trim()
  if (!url) return 'positionsMissing'
  return checkUrl(url) === 'bad' ? 'badUrl' : null
}

/**
 * The QR payload, or what stops it. `localOnly` means the position URL is
 * http on this computer: only a debug build of the app accepts the code.
 */
export function busPhonePayload(input: BusPhoneInput): { payload: string, localOnly: boolean } | { problem: BusPhoneProblem } {
  const positionsUrl = input.positionsUrl.trim()
  const problem = busPhoneConfigProblem(positionsUrl)
  if (problem) return { problem }
  const check = checkUrl(positionsUrl)
  if (!isBusPhoneId(input.deviceId)) return { problem: 'badId' }
  const payload = {
    t: 'buspilot-fixed',
    v: 1,
    positionsUrl,
    deviceId: input.deviceId,
    vehicleName: cut(input.vehicleName, 30),
    operatorName: cut(input.operatorName, 50),
  }
  return { payload: JSON.stringify(payload), localOnly: check === 'http' }
}

/** PostgREST error code of issue_vehicle_phone_id when the vehicle has another tracker. */
export const OTHER_TRACKER_CODE = '22023'
