import { mkdir, writeFile } from 'node:fs/promises'
import type { FullConfig } from '@playwright/test'
import { AUTH_STORAGE_KEY, E2E_DRIVER_EMAIL, E2E_EDITOR_EMAIL, E2E_EMAIL, E2E_LIVE_DRIVER_EMAIL, E2E_LOGIN_EMAIL, ensureStaff, OPERATOR_ID, sessionFor, setStaffName } from './local-supabase'

export const OWNER_STATE = 'playwright/.auth/owner.json'
export const DRIVER_STATE = 'playwright/.auth/driver.json'
export const EDITOR_STATE = 'playwright/.auth/editor.json'
export const E2E_OWNER_NAME = 'e2e オーナー'
export const E2E_EDITOR_NAME = 'e2e 編集者'
export const E2E_LIVE_DRIVER_NAME = 'e2e 運転手'
export const E2E_LOGIN_NAME = 'e2e ログイン'

async function saveState(origin: string, email: string, path: string) {
  const session = await sessionFor(email)
  await writeFile(path, JSON.stringify({
    cookies: [],
    origins: [{
      origin,
      localStorage: [
        { name: AUTH_STORAGE_KEY, value: JSON.stringify(session) },
        { name: 'buspilot_operator', value: OPERATOR_ID },
      ],
    }],
  }))
}

export default async function globalSetup(config: FullConfig) {
  await ensureStaff(E2E_EMAIL, 'owner')
  await ensureStaff(E2E_DRIVER_EMAIL, 'driver')
  await ensureStaff(E2E_LOGIN_EMAIL, 'owner')
  await ensureStaff(E2E_LIVE_DRIVER_EMAIL, 'driver')
  // Office asks people without a name for one (server#202); the accounts
  // that browse get names, so the question doesn't cover other tests. Tests
  // that clear a name put these back. (E2E_DRIVER_EMAIL only reads pages and
  // stays without a name: tests look for its ID label.)
  await setStaffName(await ensureStaff(E2E_EMAIL, 'owner'), E2E_OWNER_NAME)
  await setStaffName(await ensureStaff(E2E_EDITOR_EMAIL, 'editor'), E2E_EDITOR_NAME)
  await setStaffName(await ensureStaff(E2E_LIVE_DRIVER_EMAIL, 'driver'), E2E_LIVE_DRIVER_NAME)
  await setStaffName(await ensureStaff(E2E_LOGIN_EMAIL, 'owner'), E2E_LOGIN_NAME)

  // Signed-in sessions for the tests that do not test signing in
  // (console.spec.ts signs in through the login page with other accounts).
  const origin = new URL(config.projects[0]!.use.baseURL!).origin
  await mkdir('playwright/.auth', { recursive: true })
  await saveState(origin, E2E_EMAIL, OWNER_STATE)
  await saveState(origin, E2E_LIVE_DRIVER_EMAIL, DRIVER_STATE)
  await saveState(origin, E2E_EDITOR_EMAIL, EDITOR_STATE)
}
