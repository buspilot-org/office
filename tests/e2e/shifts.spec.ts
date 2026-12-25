// Drivers and assistants, per-vehicle sign-in, the phone setup QR code,
// checklists with the alcohol check, and the shift log (office#19, on the
// schema from buspilot-org/server#29). Everything created here is labelled
// "e2e …" (or belongs to the test accounts) and is removed afterwards.
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import {
  api,
  asUser,
  deleteUser,
  E2E_DRIVER_EMAIL,
  E2E_EDITOR_EMAIL,
  E2E_LABEL_PREFIX,
  E2E_LIVE_DRIVER_EMAIL,
  ensureStaff,
  OPERATOR_ID,
  select,
  setStaffName,
  tokenOf,
  VEHICLE_ID,
} from './local-supabase'
import { DRIVER_STATE, E2E_EDITOR_NAME, E2E_LIVE_DRIVER_NAME, EDITOR_STATE, OWNER_STATE } from './global-setup'

test.describe.configure({ mode: 'serial' })
test.use({ storageState: OWNER_STATE })

const stamp = Date.now()
const label = (what: string) => `${E2E_LABEL_PREFIX}${what} ${stamp}`
const like = (column: string) => `${column}=like.${encodeURIComponent(`${E2E_LABEL_PREFIX}*`)}`

// Alcohol checklists that existed before the tests (kept; the ones the tests
// add are removed).
let alcoholBefore: string[] = []

async function cleanUp() {
  await api(`/rest/v1/checklist_record?${like('vehicle_name')}`, { method: 'DELETE' })
  await api(`/rest/v1/shift?${like('vehicle_name')}`, { method: 'DELETE' })
  await api(`/rest/v1/checklist?${like('name->>ja')}`, { method: 'DELETE' })
  await api(`/rest/v1/vehicle?${like('name')}`, { method: 'DELETE' })
}

test.beforeAll(async () => {
  await cleanUp()
  alcoholBefore = (await select<{ id: string }>('checklist', `operator_id=eq.${OPERATOR_ID}&template=eq.alcohol_check&select=id`)).map(r => r.id)
})

test.afterAll(async () => {
  await cleanUp()
  const after = await select<{ id: string }>('checklist', `operator_id=eq.${OPERATOR_ID}&template=eq.alcohol_check&select=id`)
  const added = after.map(r => r.id).filter(id => !alcoholBefore.includes(id))
  if (added.length > 0) await api(`/rest/v1/checklist?id=in.(${added.join(',')})`, { method: 'DELETE' })
  // The seed's value (false). A run killed mid-test must not leave true behind for good.
  await api(`/rest/v1/vehicle?id=eq.${VEHICLE_ID}`, { method: 'PATCH', body: JSON.stringify({ sign_in_required: false }) })
})

async function open(page: Page, path: string, heading: string) {
  await page.goto(path)
  await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
}

test('drivers: choose a driver\'s vehicles and remove a driver', async ({ page }) => {
  const driverId = await ensureStaff(E2E_DRIVER_EMAIL, 'driver')
  const leaverEmail = `e2e-leaver-${stamp}@demo.buspilot.test`
  const leaverId = await ensureStaff(leaverEmail, 'driver')
  try {
    await open(page, '/drivers', '運転手・添乗員')
    await expect(page.getByTestId('invite-staff')).toBeVisible()

    const row = page.locator(`[data-testid="staff-row"][data-user-id="${driverId}"]`)
    await row.getByTestId('edit-staff-vehicles').click()
    const dialog = page.getByRole('dialog')
    const bus = dialog.getByTestId('vehicle-option').filter({ hasText: 'Bus 1' }).locator('input')
    if (await bus.isChecked()) {
      await bus.uncheck()
      await dialog.getByTestId('save-vehicles').click()
      await expect(dialog).toBeHidden()
      await row.getByTestId('edit-staff-vehicles').click()
    }
    await bus.check()
    await dialog.getByTestId('save-vehicles').click()
    await expect(dialog).toBeHidden()
    await expect(row.getByTestId('staff-vehicles')).toContainText('Bus 1')
    expect(await select('driver_vehicle', `user_id=eq.${driverId}&vehicle_id=eq.${VEHICLE_ID}`)).toHaveLength(1)

    // Owners remove a driver; the role and their vehicles go.
    await api('/rest/v1/driver_vehicle', { method: 'POST', body: JSON.stringify({ operator_id: OPERATOR_ID, user_id: leaverId, vehicle_id: VEHICLE_ID }) })
    await page.reload()
    const leaver = page.locator(`[data-testid="staff-row"][data-user-id="${leaverId}"]`)
    await leaver.getByTestId('remove-staff').click()
    await page.getByRole('dialog').getByRole('button', { name: '削除' }).click()
    await expect(leaver).toBeHidden()
    expect(await select('staff_role', `user_id=eq.${leaverId}`)).toHaveLength(0)
    expect(await select('driver_vehicle', `user_id=eq.${leaverId}`)).toHaveLength(0)
  }
  finally {
    await api(`/rest/v1/driver_vehicle?user_id=eq.${driverId}&vehicle_id=eq.${VEHICLE_ID}`, { method: 'DELETE' })
    await deleteUser(leaverId)
  }
})

test.describe('as an editor', () => {
  test.use({ storageState: EDITOR_STATE })

  test('editors see sign-in but cannot switch it, and cannot remove staff', async ({ page }) => {
    await ensureStaff(E2E_EDITOR_EMAIL, 'editor')
    await open(page, '/vehicles', '車両')
    await page.getByTestId('vehicles-table').locator('tbody tr').filter({ hasText: 'Bus 1' }).getByRole('button', { name: /編集|Edit/ }).click()
    await expect(page.getByTestId('sign-in-switch').locator('input')).toBeDisabled()
    await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click()

    await open(page, '/drivers', '運転手・添乗員')
    await expect(page.getByTestId('staff-row').first()).toBeVisible()
    await expect(page.getByTestId('remove-staff')).toHaveCount(0)
  })
})

test('vehicle sign-in: owners switch it, with a warning for a tracker', async ({ page }) => {
  await api(`/rest/v1/vehicle?id=eq.${VEHICLE_ID}`, { method: 'PATCH', body: JSON.stringify({ sign_in_required: false }) })
  await open(page, '/vehicles', '車両')
  const row = page.getByTestId('vehicles-table').locator('tbody tr').filter({ hasText: 'Bus 1' })
  await expect(row.getByTestId('vehicle-sign-in')).toContainText('ログイン不要')
  await row.getByRole('button', { name: /編集|Edit/ }).click()
  const toggle = page.getByTestId('sign-in-switch').locator('input')
  await expect(toggle).toBeEnabled()
  await toggle.check()
  // The demo bus has a tracker, which sign-in makes the engine ignore.
  await expect(page.getByTestId('sign-in-tracker-warning')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: '保存' }).click()
  await expect(row.getByTestId('vehicle-sign-in')).toContainText('ログインが必要')
  const [v] = await select<{ sign_in_required: boolean }>('vehicle', `id=eq.${VEHICLE_ID}&select=sign_in_required`)
  expect(v!.sign_in_required).toBe(true)
  await api(`/rest/v1/vehicle?id=eq.${VEHICLE_ID}`, { method: 'PATCH', body: JSON.stringify({ sign_in_required: false }) })
})

test('tracker ID: plain words, only for vehicles with a tracker', async ({ page }) => {
  // Bus 1 (seed) has a tracker ID; a new vehicle needs sign-in and has none.
  const [bus] = await select<{ traccar_device_id: string | null }>('vehicle', `id=eq.${VEHICLE_ID}&select=traccar_device_id`)
  const name = label('no tracker')
  await api('/rest/v1/vehicle', { method: 'POST', body: JSON.stringify({ name, operator_id: OPERATOR_ID }) })
  await open(page, '/vehicles', '車両')
  const table = page.getByTestId('vehicles-table')
  await expect(table.locator('thead')).toContainText('位置情報端末 ID')
  await expect(page.locator('body')).not.toContainText(/traccar/i)
  expect(bus!.traccar_device_id).toBeTruthy()
  await expect(table.locator('tbody tr').filter({ hasText: 'Bus 1' }).getByTestId('vehicle-tracker')).toContainText(bus!.traccar_device_id!)
  const row = table.locator('tbody tr').filter({ hasText: name })
  await expect(row.getByTestId('vehicle-tracker')).toContainText('—')
  await expect(row.getByTestId('vehicle-tracker')).toContainText('位置情報端末なし')

  // Its dialog shows no tracker ID until sign-in is switched off.
  await row.getByRole('button', { name: /編集|Edit/ }).click()
  await expect(page.getByTestId('tracker-id')).toHaveCount(0)
  await page.getByTestId('sign-in-switch').locator('input').uncheck()
  await expect(page.getByTestId('tracker-id')).toBeVisible()
  await expect(page.getByTestId('tracker-id').locator('input')).toHaveAttribute('placeholder', '未設定')
  await expect(page.getByRole('dialog')).not.toContainText(/traccar/i)
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click()
})

test('connect a phone: the setup QR code for the operator', async ({ page }) => {
  await open(page, '/vehicles', '車両')
  await page.getByTestId('connect-phone').click()
  const dialog = page.getByTestId('phone-setup')
  await expect(dialog).toBeVisible()
  const qr = dialog.getByTestId('phone-setup-qr')
  // Built with NUXT_PUBLIC_POSITIONS_URL (playwright.config.ts); a console
  // built without it explains why there is no code.
  if (await qr.count() === 0) {
    await expect(dialog.getByTestId('phone-setup-problem')).toBeVisible()
    return
  }
  await expect(qr.locator('svg')).toBeVisible()
  const payload = JSON.parse((await qr.getAttribute('data-payload'))!)
  expect(payload).toMatchObject({ t: 'buspilot-setup', v: 1, operatorId: OPERATOR_ID, phone: 'personal' })
  expect(payload.supabaseKey).toMatch(/^sb_publishable_/)
  // The key stays traccarUrl (payload v1); the value is the engine's position URL.
  expect(payload.traccarUrl).toMatch(/\/v1\/positions$/)
  expect(Object.keys(payload).sort()).toEqual(['operatorId', 'operatorName', 'phone', 'supabaseKey', 'supabaseUrl', 't', 'traccarUrl', 'v'])
})

test('checklists: the alcohol check template and a checklist of our own', async ({ page }) => {
  await open(page, '/checklists', 'チェックリスト')

  // The built-in alcohol check (if this operator has none yet; the full
  // record is the default kind, alcohol-check.spec.ts covers the short one).
  const setting = page.getByTestId('alcohol-setting')
  await expect(setting).toBeVisible()
  // Also matches 「足りないアルコールチェックを追加」 (one moment missing).
  const add = setting.getByRole('button', { name: 'アルコールチェックを追加' })
  if (await add.isVisible()) {
    await add.click()
    await expect(add).toBeHidden()
  }
  const alcohol = page.getByTestId('checklist-row').filter({ hasText: '乗務前アルコールチェック' })
  await expect(alcohol).toContainText('アルコールチェック・1年保存')
  await alcohol.getByTestId('edit-checklist').click()
  const dialog = page.getByTestId('checklist-dialog')
  await expect(dialog.getByTestId('alcohol-info')).toBeVisible()
  // The fields the regulation asks for cannot be removed; the moment is fixed.
  const detected = dialog.getByTestId('checklist-item').filter({ has: page.locator('input[value="酒気帯びの有無"]') })
  await expect(detected.getByTestId('remove-item')).toBeDisabled()
  await expect(detected.getByTestId('blocks-start').locator('input')).toBeChecked()
  // …and "alcohol detected" keeps stopping the start.
  await expect(detected.getByTestId('blocks-start').locator('input')).toBeDisabled()
  await expect(detected.getByTestId('expect-yes-no').getByRole('button', { name: 'どの回答でも' })).toBeDisabled()
  await expect(dialog.getByRole('combobox', { name: '実施するとき' })).toBeDisabled()
  await expect(detected.getByTestId('i18n-ja').first().locator('input')).toBeDisabled()
  await dialog.getByRole('button', { name: 'キャンセル' }).click()

  // Saving the after-driving alcohol check keeps "alcohol detected" blocking
  // (someone else must confirm a positive check).
  await page.getByTestId('checklist-row').filter({ hasText: '乗務後アルコールチェック' }).getByTestId('edit-checklist').click()
  await dialog.getByTestId('save-checklist').click()
  await expect(dialog).toBeHidden()
  const [endItem] = await select<{ blocks_start: boolean }>(
    'checklist_item',
    `key=eq.alcohol_detected&checklist_id=in.(${(await select<{ id: string }>('checklist', `operator_id=eq.${OPERATOR_ID}&template=eq.alcohol_check&moment=eq.shift_end&select=id`)).map(c => c.id).join(',')})&select=blocks_start`,
  )
  expect(endItem!.blocks_start).toBe(true)

  // A checklist of our own at shift start, so items can block the start.
  const name = label('タイヤ点検')
  await page.getByTestId('new-checklist').click()
  await dialog.getByTestId('i18n-ja').first().locator('input').fill(name)
  await dialog.getByTestId('some-vehicles').locator('input').check()
  await dialog.getByTestId('checklist-vehicle').filter({ hasText: 'Bus 1' }).locator('input').check()

  await dialog.getByTestId('add-item-yes_no').click()
  const tyres = dialog.getByTestId('checklist-item').nth(0)
  await tyres.getByTestId('i18n-ja').first().locator('input').fill('タイヤに異常はないか')
  await expect(tyres.getByTestId('blocks-start').locator('input')).toBeDisabled()
  await tyres.getByTestId('expect-yes-no').getByRole('button', { name: 'はい' }).click()
  await tyres.getByTestId('blocks-start').locator('input').check()

  await dialog.getByTestId('add-item-number').click()
  const fuel = dialog.getByTestId('checklist-item').nth(1)
  await fuel.getByTestId('i18n-ja').first().locator('input').fill('燃料計')
  await fuel.getByTestId('number-min').locator('input').fill('5')
  await fuel.getByTestId('number-max').locator('input').fill('1')
  await expect(dialog.getByTestId('save-checklist')).toBeDisabled()
  await fuel.getByTestId('number-max').locator('input').fill('')
  await dialog.getByTestId('add-item-text').click()
  await dialog.getByTestId('checklist-item').nth(2).getByTestId('i18n-ja').first().locator('input').fill('メモ')
  await dialog.getByTestId('add-item-photo').click()
  await dialog.getByTestId('checklist-item').nth(3).getByTestId('i18n-ja').first().locator('input').fill('メーターの写真')
  await dialog.getByTestId('add-item-choice').click()
  const lights = dialog.getByTestId('checklist-item').nth(4)
  await lights.getByTestId('i18n-ja').nth(0).locator('input').fill('灯火')
  await lights.getByTestId('i18n-ja').nth(2).locator('input').fill('正常')
  await lights.getByTestId('i18n-ja').nth(3).locator('input').fill('要修理')
  await lights.getByRole('checkbox', { name: '合格: 正常' }).check()
  await dialog.getByTestId('save-checklist').click()
  await expect(dialog).toBeHidden()

  const row = page.getByTestId('checklist-row').filter({ hasText: name })
  await expect(row).toContainText('5 項目')
  await expect(row).toContainText('Bus 1')
  const [list] = await select<{ id: string, moment: string, checklist_item: { kind: string, expected: unknown, blocks_start: boolean, position: number }[], checklist_vehicle: { vehicle_id: string }[] }>(
    'checklist',
    `name->>ja=eq.${encodeURIComponent(name)}&select=id,moment,checklist_item(kind,expected,blocks_start,position),checklist_vehicle(vehicle_id)`,
  )
  expect(list!.moment).toBe('shift_start')
  expect(list!.checklist_vehicle).toEqual([{ vehicle_id: VEHICLE_ID }])
  const items = [...list!.checklist_item].sort((a, b) => a.position - b.position)
  expect(items.map(i => [i.kind, i.expected, i.blocks_start])).toEqual([
    ['yes_no', true, true],
    ['number', { min: 5 }, false],
    ['text', null, false],
    ['photo', null, false],
    ['choice', ['o1'], false],
  ])

  // Edit: drop the photo item, move the note up, all vehicles.
  await row.getByTestId('edit-checklist').click()
  await dialog.getByTestId('checklist-item').nth(3).getByTestId('remove-item').click()
  await dialog.getByTestId('checklist-item').nth(2).getByRole('button', { name: '上へ' }).click()
  await dialog.getByRole('radio', { name: 'すべての車両' }).check()
  await dialog.getByTestId('save-checklist').click()
  await expect(dialog).toBeHidden()
  await expect(row).toContainText('4 項目')
  const [edited] = await select<{ checklist_item: { kind: string, position: number }[], checklist_vehicle: unknown[] }>(
    'checklist',
    `id=eq.${list!.id}&select=checklist_item(kind,position),checklist_vehicle(vehicle_id)`,
  )
  expect([...edited!.checklist_item].sort((a, b) => a.position - b.position).map(i => i.kind)).toEqual(['yes_no', 'text', 'number', 'choice'])
  expect(edited!.checklist_vehicle).toEqual([])

  // Delete.
  await row.getByTestId('delete-checklist').click()
  await page.getByRole('dialog').getByRole('button', { name: '削除' }).click()
  await expect(row).toBeHidden()
  expect(await select('checklist', `id=eq.${list!.id}`)).toHaveLength(0)
})

// The shift log test's vehicle, read again by the driver's RLS test.
let shiftVehicleName = ''

/** Calls an RPC as a signed-in user (RLS and the function's own checks apply). */
async function rpc<T>(token: string, fn: string, args: object): Promise<T> {
  const res = await asUser(token, `/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) })
  const text = await res.text()
  if (!res.ok) throw new Error(`${fn}: ${res.status} ${text}`)
  return JSON.parse(text) as T
}

interface ItemForAnswer { id: string, key: string | null, kind: string, expected: unknown, options: { value: string }[] | null }

/** An answer that passes an item (alcohol check: a plausible record). */
function passing(item: ItemForAnswer): unknown {
  const named: Record<string, unknown> = { checked_by: '佐藤', detector: 'e2e 検知器', reading: 0, instructions: '安全運転で' }
  if (item.key && item.key in named) return named[item.key]
  switch (item.kind) {
    case 'yes_no': return typeof item.expected === 'boolean' ? item.expected : true
    case 'number': {
      const e = (item.expected ?? {}) as { min?: number, max?: number }
      return e.min ?? e.max ?? 0
    }
    case 'choice': return Array.isArray(item.expected) ? item.expected[0] : item.options?.[0]?.value
    case 'photo': return []
    default: return 'e2e'
  }
}

/** Runs every active shift-start checklist of the vehicle with passing answers. */
async function passStartChecks(token: string, vehicleId: string) {
  const lists = await select<{ id: string, checklist_vehicle: { vehicle_id: string }[], checklist_item: ItemForAnswer[] }>(
    'checklist',
    `operator_id=eq.${OPERATOR_ID}&moment=eq.shift_start&active=is.true&select=id,checklist_vehicle(vehicle_id),checklist_item(id,key,kind,expected,options)`,
  )
  for (const list of lists) {
    if (list.checklist_vehicle.length > 0 && !list.checklist_vehicle.some(v => v.vehicle_id === vehicleId)) continue
    const answers = Object.fromEntries(list.checklist_item.map(i => [i.id, passing(i)]))
    await rpc(token, 'submit_checklist', { p_checklist_id: list.id, p_vehicle_id: vehicleId, p_answers: answers })
  }
}

const setDisplayName = setStaffName

test('shift log: crew, handover, failed checks to confirm, CSV export', async ({ page }) => {
  const driverId = await ensureStaff(E2E_LIVE_DRIVER_EMAIL, 'driver')
  const editorId = await ensureStaff(E2E_EDITOR_EMAIL, 'editor')
  const [owner, driver, editor] = await Promise.all([tokenOf(OWNER_STATE), tokenOf(DRIVER_STATE), tokenOf(EDITOR_STATE)])
  await setDisplayName(driverId, 'e2e 田中')
  await setDisplayName(editorId, 'e2e 佐藤')
  try {
    // A vehicle of our own, so no real open shift gets in the way.
    shiftVehicleName = label('Bus')
    const [vehicle] = await api('/rest/v1/vehicle', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ operator_id: OPERATOR_ID, name: shiftVehicleName, sign_in_required: true }),
    }) as { id: string }[]
    const vehicleId = vehicle!.id
    await api('/rest/v1/driver_vehicle', { method: 'POST', body: JSON.stringify({ operator_id: OPERATOR_ID, user_id: driverId, vehicle_id: vehicleId }) })
    await rpc(owner, 'create_alcohol_check_template', { p_operator_id: OPERATOR_ID })

    // The driver passes the checks and starts a shift; the editor joins as an
    // assistant, then takes the vehicle over (the handover).
    await passStartChecks(driver, vehicleId)
    const started = await rpc<{ status: string, shift: { id: string } }>(driver, 'start_shift', { p_vehicle_id: vehicleId })
    expect(started.status).toBe('started')
    const firstId = started.shift.id
    expect((await rpc<{ status: string }>(editor, 'join_shift', { p_shift_id: firstId })).status).toBe('joined')
    await passStartChecks(editor, vehicleId)
    const conflict = await rpc<{ status: string, open_shift: { driver_name: string } }>(editor, 'start_shift', { p_vehicle_id: vehicleId })
    expect(conflict.status).toBe('conflict')
    expect(conflict.open_shift.driver_name).toBe('e2e 田中')
    const takeover = await rpc<{ status: string, shift: { id: string } }>(editor, 'start_shift', { p_vehicle_id: vehicleId, p_takeover: true })
    expect(takeover.status).toBe('started')
    const secondId = takeover.shift.id

    // Later the driver fails the alcohol check: blocked until confirmed.
    const [alcohol] = await select<{ id: string, checklist_item: ItemForAnswer[] }>(
      'checklist',
      `operator_id=eq.${OPERATOR_ID}&template=eq.alcohol_check&moment=eq.shift_start&select=id,checklist_item(id,key,kind,expected,options)`,
    )
    const failing = Object.fromEntries(alcohol!.checklist_item.map(i => [i.id, i.key === 'alcohol_detected' ? true : passing(i)]))
    const failed = await rpc<{ passed: boolean, blocking_failed: boolean }>(driver, 'submit_checklist', { p_checklist_id: alcohol!.id, p_vehicle_id: vehicleId, p_answers: failing })
    expect(failed).toMatchObject({ passed: false, blocking_failed: true })

    await open(page, '/shifts', '乗務記録')

    // Failed checks first, with a confirm button.
    const awaiting = page.getByTestId('awaiting')
    const failedRow = awaiting.getByTestId('check-record').filter({ hasText: shiftVehicleName })
    await expect(failedRow).toContainText('不合格')
    await expect(failedRow).toContainText('乗務開始不可')
    await expect(failedRow).toContainText('e2e 田中')
    await failedRow.getByTestId('toggle-answers').click()
    await expect(failedRow.getByTestId('answers')).toContainText('対面')

    const firstCard = page.locator(`[data-testid="shift-card"][data-shift-id="${firstId}"]`)
    const secondCard = page.locator(`[data-testid="shift-card"][data-shift-id="${secondId}"]`)
    await expect(firstCard.getByTestId('shift-ended')).toHaveText('引き継ぎ')
    await expect(firstCard.getByTestId('crew-member').first()).toContainText('e2e 田中')
    await expect(firstCard.getByTestId('crew-member').first()).toContainText('運転手')
    await expect(firstCard.getByTestId('crew-member').nth(1)).toContainText('e2e 佐藤')
    await expect(firstCard.getByTestId('crew-member').nth(1)).toContainText('添乗員')
    await expect(firstCard.getByTestId('shift-handover-to')).toContainText('e2e 佐藤')
    await expect(firstCard.getByTestId('check-record').first()).toContainText('合格')
    await expect(secondCard.getByTestId('shift-ended')).toHaveText('乗務中')
    await expect(secondCard.getByTestId('shift-handover-from')).toContainText('e2e 田中')

    // CSV export of the alcohol checks (for an inspection).
    await page.getByTestId('export-menu').click()
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-alcohol').click()])
    const csv = await readFile((await download.path())!, 'utf8')
    expect(csv.startsWith('﻿')).toBe(true)
    const lines = csv.slice(1).trim().split('\r\n')
    expect(lines[0]).toContain('日時 (Asia/Tokyo),チェックリスト,実施するとき,車両,運転者・スタッフ,運転者・スタッフのID,バス用画面で回答,結果')
    expect(lines[0]).toContain('確認者')
    expect(lines[0]).toContain('使用したアルコール検知器')
    const ours = lines.filter(l => l.includes(shiftVehicleName))
    expect(ours).toHaveLength(3)
    expect(ours.some(l => l.includes('e2e 田中') && l.includes('不合格') && l.includes('酒気帯びの有無') && l.includes('対面'))).toBe(true)

    // The menu closes after a choice; reopen it once it is gone.
    await expect(page.getByTestId('export-alcohol')).toBeHidden()
    await page.getByTestId('export-menu').click()
    const [shiftsDownload] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-shifts').click()])
    const shiftsCsv = await readFile((await shiftsDownload.path())!, 'utf8')
    const shiftLines = shiftsCsv.split('\r\n').filter(l => l.includes(shiftVehicleName))
    expect(shiftLines).toHaveLength(2)
    expect(shiftLines.some(l => l.includes('e2e 田中') && l.includes('e2e 佐藤') && l.includes('引き継ぎ'))).toBe(true)
    // Started in Buspilot Crew, not on a bus screen (office#134).
    expect(shiftsCsv.split('\r\n')[0]).toContain('運転手のID,バス用画面で開始,電波のない場所で開始,添乗員')
    expect(shiftLines.some(l => l.includes(`e2e 田中,${driverId},いいえ,いいえ,`))).toBe(true)

    // Confirm the failed check (the owner did not make it); the driver may start again.
    await failedRow.getByTestId('confirm-record').click()
    await expect(awaiting.getByTestId('check-record').filter({ hasText: shiftVehicleName })).toHaveCount(0)
    const [confirmed] = await select<{ confirmed_by: string | null }>('checklist_record', `vehicle_name=eq.${encodeURIComponent(shiftVehicleName)}&passed=is.false&select=confirmed_by`)
    expect(confirmed!.confirmed_by).not.toBeNull()
    await page.getByTestId('tab-checks').click()
    await expect(page.getByTestId('check-record').filter({ hasText: '不合格' }).filter({ hasText: shiftVehicleName }).getByTestId('confirmed')).toBeVisible()
  }
  finally {
    // Back to the names the browsing accounts have (global setup).
    await setDisplayName(driverId, E2E_LIVE_DRIVER_NAME)
    await setDisplayName(editorId, E2E_EDITOR_NAME)
  }
})

test('shift log: photos of a check (server#32)', async ({ page }) => {
  const driverId = await ensureStaff(E2E_LIVE_DRIVER_EMAIL, 'driver')
  const driver = await tokenOf(DRIVER_STATE)
  const name = label('写真')
  const [vehicle] = await api('/rest/v1/vehicle', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ operator_id: OPERATOR_ID, name, sign_in_required: true }),
  }) as { id: string }[]
  await api('/rest/v1/driver_vehicle', { method: 'POST', body: JSON.stringify({ operator_id: OPERATOR_ID, user_id: driverId, vehicle_id: vehicle!.id }) })
  const checklistId = crypto.randomUUID()
  const itemId = crypto.randomUUID()
  await rpc(await tokenOf(OWNER_STATE), 'save_checklist', {
    p_operator_id: OPERATOR_ID,
    p_id: checklistId,
    p_updated_at: null,
    p_name: { ja: name },
    p_moment: 'shift_start',
    p_active: true,
    p_items: [{ id: itemId, key: null, label: { ja: '車体のきず' }, help: null, kind: 'photo', required: true, expected: null, options: null, blocks_start: false }],
    p_vehicle_ids: [vehicle!.id],
  })
  // Two photos in the answer, one has arrived.
  const [here, waiting] = [crypto.randomUUID(), crypto.randomUUID()]
  await rpc(driver, 'submit_checklist', { p_checklist_id: checklistId, p_vehicle_id: vehicle!.id, p_answers: { [itemId]: [here, waiting] } })
  const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z', 'base64')
  const upload = await asUser(driver, `/storage/v1/object/checklist-photos/${here}.jpg`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: jpeg })
  expect(upload.status, await upload.text()).toBe(200)

  await open(page, '/shifts', '乗務記録')
  await page.getByTestId('tab-checks').click()
  const row = page.getByTestId('check-record').filter({ hasText: name }).first()
  await row.getByTestId('toggle-answers').click()
  await expect(row.getByTestId('answer-photo')).toHaveCount(1)
  await expect(row.getByTestId('answer-photo-note')).toContainText('まだ届いていません')
  // The picture really loads (the page's security rules let it).
  const loaded = (selector: string) => page.locator(selector).first().evaluate(el => (el as HTMLImageElement).decode().then(() => (el as HTMLImageElement).naturalWidth))
  expect(await loaded('[data-testid="answer-photo"] img')).toBe(1)
  await row.getByTestId('answer-photo').click()
  await expect(page.getByTestId('photo-dialog').locator('img')).toBeVisible()
  expect(await loaded('[data-testid="photo-dialog"] img')).toBe(1)
})

test('shift log: two drivers on one bus, one started without signal (office#189)', async ({ page }) => {
  const driverId = await ensureStaff(E2E_LIVE_DRIVER_EMAIL, 'driver')
  const editorId = await ensureStaff(E2E_EDITOR_EMAIL, 'editor')
  const [driver, editor] = await Promise.all([tokenOf(DRIVER_STATE), tokenOf(EDITOR_STATE)])
  await setDisplayName(driverId, 'e2e 田中')
  await setDisplayName(editorId, 'e2e 佐藤')
  const name = label('重なり')
  try {
    const [vehicle] = await api('/rest/v1/vehicle', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ operator_id: OPERATOR_ID, name, sign_in_required: true }),
    }) as { id: string }[]
    const vehicleId = vehicle!.id
    await api('/rest/v1/driver_vehicle', { method: 'POST', body: JSON.stringify({ operator_id: OPERATOR_ID, user_id: driverId, vehicle_id: vehicleId }) })
    // The editor's shift arrives first; the driver's, started before it
    // without signal, comes later.
    const start = (token: string, minutesAgo: number, device: string) => rpc<{ status: string, shift: { id: string } }>(token, 'start_shift', {
      p_vehicle_id: vehicleId,
      p_device_id: device,
      p_client_id: crypto.randomUUID(),
      p_started_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    })
    const first = await start(editor, 20, crypto.randomUUID())
    const second = await start(driver, 40, crypto.randomUUID())
    expect([first.status, second.status]).toEqual(['started', 'started'])
    const owner = await tokenOf(OWNER_STATE)
    const serviceDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date())
    const trip = await rpc<{ id: string }>(owner, 'save_live_trip', { p_operator_id: OPERATOR_ID, p_title: { ja: label('遠足') }, p_vehicle_id: vehicleId, p_service_date: serviceDate })
    const running = await asUser(owner, `/rest/v1/trip_instance?id=eq.${trip.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'active', started_at: new Date(Date.now() - 10 * 60_000) }) })
    expect(running.ok).toBe(true)

    await open(page, '/shifts', '乗務記録')
    const note = page.getByTestId('shift-overlap').filter({ hasText: name })
    await expect(note).toContainText('2人の乗務が同じ車両で重なっています')
    await expect(note.getByTestId('shift-overlap-line')).toHaveText(new RegExp(`${name}、e2e 田中 と e2e 佐藤、\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} から`))
    await expect(note.getByTestId('shift-overlap-riders')).toContainText('時刻表だけが表示され')
    const card = (id: string) => page.locator(`[data-testid="shift-card"][data-shift-id="${id}"]`)
    for (const [id, other] of [[first.shift.id, 'e2e 田中'], [second.shift.id, 'e2e 佐藤']] as const) {
      await expect(card(id).getByTestId('shift-overlap-mark')).toContainText(`${other} の乗務と重なっています`)
      await expect(card(id).getByTestId('shift-started-offline')).toContainText('電波のない場所で開始')
      await expect(card(id).getByTestId('shift-trips-twice')).toBeVisible()
    }

    await page.getByTestId('export-menu').click()
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-shifts').click()])
    const csv = await readFile((await download.path())!, 'utf8')
    expect(csv.split('\r\n').filter(l => l.includes(name) && l.includes(',いいえ,はい,'))).toHaveLength(2)

    // Today: not "no new position", which would send staff to the phones.
    await page.goto('/')
    const today = page.getByTestId('warning').filter({ hasText: name })
    await expect(today).toContainText('2つの乗務が重なっている')
    await expect(today).toHaveCount(1)

    // Status: both crews on the bus, and what riders see. The engine (mocked)
    // only says who may see the trip.
    await page.route(/\/v1\/staff\/operators\/[0-9a-f-]+\/status$/, route => route.fulfill({ json: {
      v: 1,
      generatedAt: new Date().toISOString(),
      service: { status: 'ok', positions: 'ok', database: 'ok', riderData: 'fresh', push: 'available' },
      vehicles: [{
        id: vehicleId,
        followed: true,
        position: { status: 'old', receivedAt: null, fixAt: null, ageS: 600, from: 'this_shift' },
        trip: { status: 'running', reason: null, forVehicle: 'own', tripInstanceId: trip.id, kind: 'live' },
        riders: { status: 'visible', reason: null, public: false, audiences: 1, members: 3, followers: 1 },
      }],
    } }))
    await open(page, '/status', '運行状況')
    const bus = page.locator(`[data-testid="status-vehicle"][data-vehicle-id="${vehicleId}"]`)
    await expect(bus.getByTestId('status-crew')).toHaveCount(2)
    await expect(bus.getByTestId('status-crew').first()).toContainText('e2e 田中')
    await expect(bus.locator('[data-problem="two_shifts"]')).toContainText('時刻表だけが表示され')
    await expect(bus.getByTestId('status-problem')).toHaveCount(1)
    await expect(bus.getByTestId('status-riders')).toHaveText('時刻表だけ見えています')

    // One driver changes to another bus: the note keeps the bus both were on,
    // now with the time, and riders see it again (server#416).
    const [other] = await api('/rest/v1/vehicle', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ operator_id: OPERATOR_ID, name: label('別の車両'), sign_in_required: true }),
    }) as { id: string }[]
    await api('/rest/v1/driver_vehicle', { method: 'POST', body: JSON.stringify({ operator_id: OPERATOR_ID, user_id: driverId, vehicle_id: other!.id }) })
    await passStartChecks(driver, other!.id)
    const moved = await rpc<{ status: string }>(owner, 'change_shift_vehicle', { p_shift_id: second.shift.id, p_vehicle_id: other!.id })
    expect(moved.status).toBe('changed')
    await open(page, '/shifts', '乗務記録')
    const line = note.getByTestId('shift-overlap-line')
    await expect(line).toHaveText(new RegExp(`${name}、.*〜`))
    await expect(note.getByTestId('shift-overlap-riders')).toHaveCount(0)
    const said = await line.textContent()

    // Then the shift ends: the note stays as it is.
    await rpc(driver, 'end_shift', { p_shift_id: second.shift.id })
    await open(page, '/shifts', '乗務記録')
    await expect(line).toHaveText(said!)

    await note.getByTestId('shift-overlap-resolve').click()
    await expect(note).toHaveCount(0)
    await expect(card(first.shift.id).getByTestId('shift-overlap-mark')).toHaveCount(0)
    await page.reload()
    await expect(card(first.shift.id)).toBeVisible()
    await expect(note).toHaveCount(0)
    // Putting the note away changes no shift.
    expect(await select('shift', `id=eq.${first.shift.id}&ended_at=is.null&select=id`)).toHaveLength(1)
  }
  finally {
    await api(`/rest/v1/trip_instance?${like('title->>ja')}`, { method: 'DELETE' })
    await setDisplayName(driverId, E2E_LIVE_DRIVER_NAME)
    await setDisplayName(editorId, E2E_EDITOR_NAME)
  }
})

test('shift log: save the route a finished trip drove (office#34)', async ({ page }) => {
  const name = label('ルート')
  const [vehicle] = await api('/rest/v1/vehicle', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ operator_id: OPERATOR_ID, name }) }) as { id: string }[]
  const start = new Date(Date.now() - 60 * 60_000)
  const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000)
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(start)
  const userId = await ensureStaff(E2E_LIVE_DRIVER_EMAIL, 'driver')
  const trips: string[] = []
  try {
    await api('/rest/v1/shift', { method: 'POST', body: JSON.stringify({ operator_id: OPERATOR_ID, vehicle_id: vehicle!.id, vehicle_name: name, started_by: userId, started_at: at(-5), ended_at: at(50), ended_how: 'by_hand', tracking_device_id: `e2e-${stamp}` }) })
    // The server keeps the route itself when a trip ends, from the positions
    // it got. One trip with positions, one without.
    const m = (minutes: number) => Math.round(at(minutes).getTime() / 1000)
    const position = (minutes: number, lng: number, lat: number) => ({ operator_id: OPERATOR_ID, vehicle_id: vehicle!.id, fix_time: new Date(m(minutes) * 1000), device_id: `e2e-${stamp}`, phase: 'on_trip', location: `SRID=4326;POINT(${lng} ${lat})` })
    await api('/rest/v1/recent_position', { method: 'POST', body: JSON.stringify([position(1, 135.1953, 34.7067), position(14, 135.1915, 34.7024)]) })
    const token = await tokenOf(OWNER_STATE)
    const owner = async (path: string, method: string, body: unknown) => {
      const res = await asUser(token, path, { method, body: JSON.stringify(body) })
      const text = await res.text()
      expect(res.ok, `${path}: ${text}`).toBe(true)
      return text ? JSON.parse(text) : null
    }
    for (const [title, from] of [['遠足', 0], ['回送', 30]] as const) {
      const { id } = await owner('/rest/v1/rpc/save_live_trip', 'POST', { p_operator_id: OPERATOR_ID, p_title: { ja: title }, p_vehicle_id: vehicle!.id, p_service_date: date })
      trips.push(id)
      await owner(`/rest/v1/trip_instance?id=eq.${id}`, 'PATCH', { status: 'active', started_at: at(from) })
      await owner(`/rest/v1/trip_instance?id=eq.${id}`, 'PATCH', { status: 'completed', ended_at: at(from + 15) })
    }

    await open(page, '/shifts', '乗務記録')
    const card = page.getByTestId('shift-card').filter({ hasText: name })
    const chip = card.getByTestId('driven-route').filter({ hasText: '遠足' })
    await chip.click()
    const [gpxFile] = await Promise.all([page.waitForEvent('download'), page.getByTestId('driven-route-gpx').click()])
    expect(gpxFile.suggestedFilename()).toMatch(new RegExp(`-${date}-\\d{4}-e2e-ルート-${stamp}\\.gpx$`))
    const gpx = await readFile((await gpxFile.path())!, 'utf8')
    expect(gpx).toContain(`<trkpt lat="34.7067" lon="135.1953"><time>${new Date(m(1) * 1000).toISOString()}</time></trkpt>`)
    await expect(page.getByTestId('driven-route-gpx')).toBeHidden()

    await chip.click()
    const [jsonFile] = await Promise.all([page.waitForEvent('download'), page.getByTestId('driven-route-geojson').click()])
    const geo = JSON.parse(await readFile((await jsonFile.path())!, 'utf8'))
    expect(geo.features[0].geometry.coordinates).toEqual([[135.1953, 34.7067], [135.1915, 34.7024]])
    expect(geo.features[0].properties.vehicle).toBe(name)
    await expect(page.getByTestId('driven-route-geojson')).toBeHidden()

    await card.getByTestId('driven-route').filter({ hasText: '回送' }).click()
    await page.getByTestId('driven-route-gpx').click()
    await expect(page.getByText('この運行には、保存できる走行ルートがありません。')).toBeVisible()
  }
  finally {
    await api(`/rest/v1/trip_track?vehicle_name=eq.${encodeURIComponent(name)}`, { method: 'DELETE' })
    if (trips.length > 0) await api(`/rest/v1/trip_instance?id=in.(${trips.join(',')})`, { method: 'DELETE' })
  }
})

test.describe('as a driver', () => {
  test.use({ storageState: DRIVER_STATE })

  test('drivers open neither the shift log nor the checklists, and read only their own records', async ({ page }) => {
    for (const path of ['/shifts', '/checklists', '/drivers']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { name: '今日の運行' })).toBeVisible()
    }
    await expect(page.getByRole('link', { name: '乗務記録' })).toHaveCount(0)

    // RLS: the driver reads their own records of the shift log test, not the editor's.
    test.skip(!shiftVehicleName, 'needs the shift log test')
    const token = await tokenOf(DRIVER_STATE)
    const res = await asUser(token, `/rest/v1/checklist_record?vehicle_name=eq.${encodeURIComponent(shiftVehicleName)}&select=user_id`)
    const rows = await res.json() as { user_id: string }[]
    const driverId = await ensureStaff(E2E_LIVE_DRIVER_EMAIL, 'driver')
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every(r => r.user_id === driverId)).toBe(true)
    // The shifts: only the driver's own (as crew), never the editor's takeover.
    const shifts = await (await asUser(token, `/rest/v1/shift?vehicle_name=eq.${encodeURIComponent(shiftVehicleName)}&select=id`)).json() as unknown[]
    expect(shifts).toHaveLength(1)
  })
})
