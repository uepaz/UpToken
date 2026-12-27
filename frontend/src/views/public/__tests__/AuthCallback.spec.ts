import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, type App } from 'vue'

import AuthCallback from '../AuthCallback.vue'

const routerReplaceMock = vi.hoisted(() => vi.fn())
const routeMock = vi.hoisted(() => ({ query: {} as Record<string, string> }))
const authStoreMock = vi.hoisted(() => ({
  canAccessAdmin: false,
  restoreSession: vi.fn(),
  fetchCurrentUser: vi.fn(),
}))
const toastMocks = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRoute: () => routeMock,
    useRouter: () => ({ replace: routerReplaceMock }),
  }
})

vi.mock('@/stores/auth', () => ({ useAuthStore: () => authStoreMock }))
vi.mock('@/composables/useToast', () => ({ useToast: () => toastMocks }))
vi.mock('@/i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,

  }),
  setI18nLocale: vi.fn(),
}))
vi.mock('@/components/ui/card.vue', () => ({
  default: defineComponent({
    name: 'CardStub',
    setup(_props, { attrs, slots }) {
      return () => h('div', attrs, slots.default?.())
    },
  }),
}))

let app: App | null = null

async function settle() {
  for (let index = 0; index < 5; index += 1) {
    await Promise.resolve()
    await nextTick()
  }
}

describe('AuthCallback', () => {
  beforeEach(() => {
    routerReplaceMock.mockReset()
    routeMock.query = {}
    authStoreMock.restoreSession.mockReset().mockResolvedValue(true)
    authStoreMock.fetchCurrentUser.mockReset().mockResolvedValue({ id: 'user-1' })
    toastMocks.success.mockReset()
    toastMocks.error.mockReset()
    sessionStorage.clear()
    window.history.replaceState({}, '', '/auth/callback#access_token=legacy-url-token')
  })

  afterEach(() => {
    app?.unmount()
    app = null
    document.body.innerHTML = ''
  })

  it('discards a legacy fragment and restores only through the HttpOnly cookie', async () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    app = createApp(AuthCallback)
    app.mount(root)
    await settle()

    expect(window.location.hash).toBe('')
    expect(authStoreMock.restoreSession).toHaveBeenCalledWith(false, true)
    expect(authStoreMock.fetchCurrentUser).toHaveBeenCalledTimes(1)
    expect(routerReplaceMock).toHaveBeenCalledWith('/dashboard')
  })

  it('returns to registration when a new OAuth account needs to accept the current policy', async () => {
    routeMock.query = { error_code: 'privacy_policy_required' }
    sessionStorage.setItem('redirectPath', '/dashboard/settings')
    const root = document.createElement('div')
    document.body.appendChild(root)
    app = createApp(AuthCallback)
    app.mount(root)
    await settle()

    expect(toastMocks.error).toHaveBeenCalledWith('site.auth.privacyPolicyRequired')
    expect(routerReplaceMock).toHaveBeenCalledWith('/register')
    expect(authStoreMock.restoreSession).not.toHaveBeenCalled()
    expect(sessionStorage.getItem('redirectPath')).toBe('/dashboard/settings')
  })
})
