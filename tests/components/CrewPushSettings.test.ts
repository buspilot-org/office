// When the crew's phones tell them about their planned shifts (office#211).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import CrewPushSettings from '~/components/CrewPushSettings.vue'
import type { Call } from './fakeSupabase'
import { fakeSupabase } from './fakeSupabase'

const OP = 'd0000000-0000-4000-8000-000000000001'
const OTHER = 'd0000000-0000-4000-8000-000000000002'
const operator = (id: string) => ({ id, slug: id, name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: 'v1' })

let row: object | null
let saved: object | null
const errors: Record<string, { message: string }> = {}
const { client, calls } = fakeSupabase((_table: string, ops: Call[]) => ops.some(o => o.op === 'update') ? saved : row, errors)
mockNuxtImport('useSupabaseClient', () => () => client)
mockNuxtImport('useSupabaseUser', () => () => ref(null))

let w: Awaited<ReturnType<typeof mountSuspended>>
const mount = async () => {
  w = await mountSuspended(CrewPushSettings)
  await flushPromises()
}
const button = () => w.get('[data-testid="crew-push-save"]')
const save = async () => {
  await button().trigger('click')
  await flushPromises()
}
const reminder = async (value: number) => {
  w.getComponent({ name: 'VSelect' }).vm.$emit('update:modelValue', value)
  await flushPromises()
}
const quiet = () => w.get('[data-testid="crew-push-quiet"] input')
const time = (name: string) => w.find(`input[name="crew-quiet-${name}"]`)
const updates = () => calls.filter(c => c.op === 'update').map(c => c.args[0])

beforeEach(() => {
  row = { crew_reminder_minutes: 60, crew_quiet_from: '21:00:00', crew_quiet_to: '06:00:00' }
  saved = { ...operator(OP), updated_at: 'v2' }
  calls.length = 0
  for (const k of Object.keys(errors)) Reflect.deleteProperty(errors, k)
  useState('notices').value = []
  useState('operator-memberships').value = [OP, OTHER].map(id => ({ role: 'owner', operator: operator(id) }))
  useState<string | null>('operator-current').value = OP
})
afterEach(() => w.unmount())

describe('CrewPushSettings', () => {
  it('shows what is set; nothing to save until it changes', async () => {
    await mount()
    expect(w.getComponent({ name: 'VSelect' }).props('modelValue')).toBe(60)
    expect((time('from').element as HTMLInputElement).value).toBe('21:00')
    expect((time('to').element as HTMLInputElement).value).toBe('06:00')
    expect(button().attributes('disabled')).toBeDefined()
  })

  it('saves only if nobody changed the operator meanwhile, and keeps its version current', async () => {
    await mount()
    await reminder(90)
    await time('from').setValue('22:30')
    await save()
    expect(updates()).toEqual([{ crew_reminder_minutes: 90, crew_quiet_from: '22:30', crew_quiet_to: '06:00' }])
    expect(calls.filter(c => c.op === 'eq').map(c => c.args)).toContainEqual(['updated_at', 'v1'])
    expect(useOperator().operator.value?.updated_at).toBe('v2')
    expect(button().attributes('disabled')).toBeDefined()
  })

  it('switches both off', async () => {
    await mount()
    await reminder(0)
    await quiet().setValue(false)
    expect(time('from').exists()).toBe(false)
    await save()
    expect(updates()).toEqual([{ crew_reminder_minutes: null, crew_quiet_from: null, crew_quiet_to: null }])
  })

  it('shows them off, and offers 21:00 to 6:00 when quiet hours are switched on', async () => {
    row = { crew_reminder_minutes: null, crew_quiet_from: null, crew_quiet_to: null }
    await mount()
    expect(w.getComponent({ name: 'VSelect' }).props('modelValue')).toBe(0)
    await quiet().setValue(true)
    await save()
    expect(updates()).toEqual([{ crew_reminder_minutes: null, crew_quiet_from: '21:00', crew_quiet_to: '06:00' }])
  })

  it('needs two different times', async () => {
    await mount()
    for (const wrong of ['06:00', '']) {
      await time('from').setValue(wrong)
      expect(w.find('[data-testid="crew-push-invalid"]').exists()).toBe(true)
      expect(button().attributes('disabled')).toBeDefined()
    }
  })

  it('changed elsewhere: nothing overwritten, the page reloads', async () => {
    await mount()
    saved = null
    row = { crew_reminder_minutes: 30, crew_quiet_from: null, crew_quiet_to: null }
    await reminder(120)
    await save()
    expect(w.emitted('reloaded')).toHaveLength(1)
    expect(useState<unknown[]>('notices').value).toHaveLength(1)
    expect(w.getComponent({ name: 'VSelect' }).props('modelValue')).toBe(30)
  })

  it('somebody else\'s values, found out by another card: shown, never saved over', async () => {
    await mount()
    await reminder(120)
    // Another card saved: the same values, the choice stays.
    useOperator().updateOperator({ ...operator(OP), updated_at: 'v2' } as never)
    await flushPromises()
    expect(w.getComponent({ name: 'VSelect' }).props('modelValue')).toBe(120)
    // Another card had a conflict and loaded the operator again.
    row = { crew_reminder_minutes: 60, crew_quiet_from: null, crew_quiet_to: null }
    useOperator().updateOperator({ ...operator(OP), updated_at: 'v3' } as never)
    await flushPromises()
    expect(w.getComponent({ name: 'VSelect' }).props('modelValue')).toBe(60)
    expect((quiet().element as HTMLInputElement).checked).toBe(false)
    expect(button().attributes('disabled')).toBeDefined()
    expect(updates()).toEqual([])
  })

  it('another operator chosen during a save: its version is kept, the other card is not touched', async () => {
    await mount()
    await reminder(90)
    row = { crew_reminder_minutes: 30, crew_quiet_from: null, crew_quiet_to: null }
    const click = button().trigger('click')
    useState<string | null>('operator-current').value = OTHER
    await click
    await flushPromises()
    expect(calls.filter(c => c.op === 'eq').map(c => c.args)).toContainEqual(['id', OP])
    expect(w.getComponent({ name: 'VSelect' }).props('modelValue')).toBe(30)
    expect(button().attributes('disabled')).toBeDefined()
    const m = useState<Array<{ operator: { updated_at: string } }>>('operator-memberships').value
    expect(m.map(x => x.operator.updated_at)).toEqual(['v2', 'v1'])
    expect(useState<unknown[]>('notices').value).toEqual([])
  })

  it('a failed save keeps the choice to try again; a failed read says so', async () => {
    await mount()
    await reminder(120)
    errors.operator = { message: 'no' }
    await save()
    expect(button().attributes('disabled')).toBeUndefined()
    expect(useState<unknown[]>('notices').value).toHaveLength(1)
    useState<string | null>('operator-current').value = OTHER
    await flushPromises()
    expect(w.find('[data-testid="crew-push-failed"]').exists()).toBe(true)
    expect(button().attributes('disabled')).toBeDefined()
  })
})
