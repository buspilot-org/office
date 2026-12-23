// The page that was asked for survives the sign-in page (office#175).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import type { RouteLocationNormalized } from 'vue-router'
import access from '~/middleware/access.global'
import Login from '~/pages/login.vue'

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }))
mockNuxtImport('navigateTo', () => navigate)
mockNuxtImport('useSupabaseClient', () => () => ({
  auth: { getSession: async () => ({ data: { session: null } }) },
  rpc: async () => ({ data: false, error: null }),
}))
const { signedIn } = vi.hoisted(() => ({ signedIn: { user: { id: 'u1' } } }))
mockNuxtImport('useSupabaseSession', () => () => ref(signedIn))

beforeEach(() => navigate.mockReset())

const open = (fullPath: string) => useNuxtApp().runWithContext(() =>
  access({ fullPath, path: fullPath.split('?')[0], meta: {} } as RouteLocationNormalized, {} as RouteLocationNormalized))

describe('the page asked for while signed out', () => {
  it('goes along to the sign-in page', async () => {
    await open('/settings?from=mail')
    expect(navigate).toHaveBeenCalledWith('/login?next=%2Fsettings%3Ffrom%3Dmail')
    await open('/')
    expect(navigate).toHaveBeenLastCalledWith('/login')
  })

  it('opens once signed in, in place of the sign-in page', async () => {
    await mountSuspended(Login, { route: '/login?next=%2Fsettings%3Ffrom%3Dmail' })
    await flushPromises()
    expect(navigate).toHaveBeenCalledWith('/settings?from=mail', { replace: true })
  })
})
