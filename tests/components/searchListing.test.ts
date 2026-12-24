// "Listed in search" (server#113): the operator's switch on the settings page
// and leaving one route out in the route dialog.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import RouteDialog from '~/components/RouteDialog.vue'
import SearchListingSettings from '~/components/SearchListingSettings.vue'
import type { Database } from '~/types/database.types'
import { fakeSupabase } from './fakeSupabase'

type RouteRow = Database['public']['Tables']['route']['Row']

// Vuetify overlays read window.visualViewport, which happy-dom lacks.
if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

const OP = 'd0000000-0000-4000-8000-000000000001'
let rows: Record<string, unknown> = {}
const errors: Record<string, { message: string }> = {}
const { client, calls } = fakeSupabase((table: string) => rows[table] ?? [], errors)
mockNuxtImport('useSupabaseClient', () => () => client)
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))

const operator = (visibility: 'public' | 'invited_eta' = 'invited_eta') => ({ id: OP, slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: visibility, updated_at: 'v1' })
const written = (op: string) => calls.filter(c => c.op === op).map(c => c.args[0])

let w: Awaited<ReturnType<typeof mountSuspended>>
beforeEach(() => {
  rows = {}
  for (const k of Object.keys(errors)) Reflect.deleteProperty(errors, k)
  calls.length = 0
  useState('operator-memberships').value = [{ role: 'owner', operator: operator() }]
  useState<string | null>('operator-current').value = OP
})
afterEach(() => w.unmount())

describe('the operator\'s switch', () => {
  const input = () => w.get('[data-testid="listed-in-search"] input')
  const mount = async (listed: boolean) => {
    rows.operator = { listed_in_search: listed }
    w = await mountSuspended(SearchListingSettings)
    await flushPromises()
  }

  it('shows what is saved, says what it means, and saves at once', async () => {
    await mount(false)
    expect((input().element as HTMLInputElement).checked).toBe(false)
    expect(w.text()).toContain('people who don\'t have your link can also find')
    rows.operator = { ...operator(), updated_at: 'v2' }
    await input().setValue(true)
    await flushPromises()
    expect(written('update')).toEqual([{ listed_in_search: true }])
    expect(calls.filter(c => c.op === 'eq').map(c => c.args)).toContainEqual(['updated_at', 'v1'])
    expect(useOperator().operator.value?.updated_at).toBe('v2')
  })

  it('goes back when saving fails', async () => {
    await mount(true)
    errors.operator = { message: 'no' }
    await input().setValue(false)
    await flushPromises()
    expect((input().element as HTMLInputElement).checked).toBe(true)
  })
})

describe('leaving a route out', () => {
  const find = () => document.querySelector<HTMLInputElement>('[data-testid="route-hide-from-search"] input')
  const route = (more: Partial<RouteRow>) => ({ id: 'r1', name: { ja: '本線' }, short_name: null, color: '1B6EC2', visibility: 'public', active: true, hide_from_search: false, fare_kind: null, fare_yen: null, ...more }) as RouteRow
  const mount = async (r: RouteRow | null) => {
    rows.route = { id: 'r1' }
    w = await mountSuspended(RouteDialog, { props: { route: r, modelValue: true } })
    await flushPromises()
  }
  const save = async () => {
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('.v-overlay--active .v-card-actions button')]
    buttons.at(-1)!.click()
    await flushPromises()
  }

  it('is offered for public routes only, by the operator\'s default too', async () => {
    await mount(route({ visibility: 'invited_map' }))
    expect(find()).toBeNull()
    w.unmount()
    await mount(route({ visibility: null }))
    expect(find()).toBeNull()
    w.unmount()
    useState('operator-memberships').value = [{ role: 'owner', operator: operator('public') }]
    await mount(route({ visibility: null }))
    expect(find()).not.toBeNull()
  })

  it('is saved when it changed, and not touched otherwise', async () => {
    await mount(route({ hide_from_search: true }))
    expect(find()!.checked).toBe(true)
    await save()
    expect(written('update')).toHaveLength(1)
    expect(written('update')[0]).not.toHaveProperty('hide_from_search')
    w.unmount()
    calls.length = 0
    await mount(route({}))
    find()!.click()
    await flushPromises()
    await save()
    expect(written('update')[0]).toMatchObject({ hide_from_search: true, visibility: 'public' })
  })
})
