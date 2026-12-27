import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref, type App, type Component } from 'vue'

import Home from '@/views/public/Home.vue'
import InlineAuthPanel from '../InlineAuthPanel.vue'

const authStoreMock = vi.hoisted(() => ({
  isAuthenticated: false,
  user: null,
  loading: false,
  error: '',
  isAdmin: false,
  isAuditAdmin: false,
  canAccessAdmin: false,
  login: vi.fn(),
  logout: vi.fn(),
}))

const routeMock = vi.hoisted(() => ({
  path: '/',
  query: {} as Record<string, string>,
}))

const routerPushMock = vi.hoisted(() => vi.fn())

const toastMocks = vi.hoisted(() => ({
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}))

const authApiMocks = vi.hoisted(() => ({
  getRegistrationSettings: vi.fn(),
  getAuthSettings: vi.fn(),
  sendVerificationCode: vi.fn(),
  verifyEmail: vi.fn(),
  register: vi.fn(),
  validateInviteCode: vi.fn(),
}))

const oauthApiMocks = vi.hoisted(() => ({
  getProviders: vi.fn(),
  createRegistrationAuthorization: vi.fn(),
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    RouterLink: defineComponent({
      name: 'RouterLinkStub',
      props: { to: { type: String, default: '/' } },
      setup(props, { slots }) {
        return () => h('a', { href: props.to }, slots.default?.())
      },
    }),
    useRoute: () => routeMock,
    useRouter: () => ({ push: routerPushMock }),
  }
})

vi.mock('@/stores/auth', () => ({ useAuthStore: () => authStoreMock }))
vi.mock('@/composables/useDarkMode', () => ({ useDarkMode: () => ({ isDark: ref(false) }) }))
vi.mock('@/composables/useSiteInfo', () => ({
  useSiteInfo: () => ({ siteName: ref('UpToken'), siteSubtitle: ref('') }),
}))
vi.mock('@/components/brand/HeaderLogo.vue', () => ({ default: { render: () => null } }))
vi.mock('@/components/brand/UpTokenRibbonLogo.vue', () => ({
  default: { methods: { replay() {}, finishNow() {} }, render: () => null },
}))
vi.mock('@/components/common/LanguageSwitcher.vue', () => ({ default: { render: () => null } }))
vi.mock('@/components/common/ThemeModeButton.vue', () => ({ default: { render: () => null } }))
vi.mock('@/composables/useToast', () => ({ useToast: () => toastMocks }))
vi.mock('@/api/auth', () => ({ authApi: authApiMocks }))
vi.mock('@/api/oauth', () => ({ oauthApi: oauthApiMocks }))
vi.mock('@/utils/deviceId', () => ({ getClientDeviceId: () => 'device-123' }))
vi.mock('@/utils/url', () => ({ getApiUrl: (path: string) => path }))
vi.mock('@/config/demo', () => ({
  isDemoMode: () => false,
  DEMO_ACCOUNTS: {
    admin: { email: 'admin@demo.aether.io', password: 'demo123' },
    user: { email: 'user@demo.aether.io', password: 'demo123' },
  },
}))

vi.mock('@/components/ui', async () => ({
  Dialog: (await import('@/components/ui/dialog/Dialog.vue')).default,
}))

vi.mock('@/components/ui/button.vue', () => ({
  default: defineComponent({
    name: 'ButtonStub',
    props: {
      disabled: { type: Boolean, default: false },
      type: { type: String, default: 'button' },
    },
    emits: ['click'],
    setup(props, { attrs, emit, slots }) {
      return () =>
        h(
          'button',
          {
            ...attrs,
            type: props.type,
            disabled: props.disabled,
            onClick: (event: MouseEvent) => emit('click', event),
          },
          slots.default?.(),
        )
    },
  }),
}))

const mountedApps: Array<{ app: App; root: HTMLElement }> = []

function mountComponent(component: Component, props?: Record<string, unknown>) {
  const root = document.createElement('div')
  document.body.appendChild(root)
  const app = createApp(component, props)
  app.mount(root)
  mountedApps.push({ app, root })
  return root
}

function mountPanel(onPrivacyPolicyChange = vi.fn()) {
  const root = mountComponent(InlineAuthPanel, {
    siteName: 'UpToken',
    dashboardPath: '/dashboard',
    onPrivacyPolicyChange,
  })
  return { root, onPrivacyPolicyChange }
}

async function settle() {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve()
    await nextTick()
  }
}

beforeEach(() => {
  routeMock.path = '/'
  routeMock.query = {}
  routerPushMock.mockReset()
  toastMocks.success.mockReset()
  toastMocks.warning.mockReset()
  toastMocks.error.mockReset()
  authApiMocks.sendVerificationCode.mockReset()
  authApiMocks.verifyEmail.mockReset()
  authApiMocks.register.mockReset()
  authApiMocks.validateInviteCode.mockReset().mockResolvedValue({ valid: true })
  authApiMocks.getRegistrationSettings.mockResolvedValue({
    enable_registration: true,
    require_email_verification: true,
    email_configured: true,
    password_policy_level: 'weak',
    turnstile_enabled: false,
    turnstile_site_key: null,
    privacy_policy: {
      enabled: true,
      format: 'markdown',
      content: 'UpToken Privacy Policy',
      version: '2',
    },
  })
  authApiMocks.getAuthSettings.mockResolvedValue({
    local_enabled: true,
    ldap_enabled: false,
    ldap_exclusive: false,
  })
  oauthApiMocks.getProviders.mockResolvedValue([
    { provider_type: 'custom_google', display_name: 'Google', icon_url: null },
  ])
  oauthApiMocks.createRegistrationAuthorization.mockReset()
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  for (const { app, root } of mountedApps.splice(0)) {
    app.unmount()
    root.remove()
  }
  document.body.innerHTML = ''
  localStorage.clear()
  sessionStorage.clear()
})

describe('InlineAuthPanel OAuth & two-step registration flow', () => {
  it('shows Continue with Google on login without redundant subtitle and emits privacy policy status', async () => {
    const { root, onPrivacyPolicyChange } = mountPanel()
    await settle()

    expect(root.textContent).not.toContain('登录到 UpToken')
    expect(root.querySelector('.oauth-btn')?.textContent?.trim()).toBe('使用 Google 继续')
    expect(onPrivacyPolicyChange).toHaveBeenCalledWith(true)
  })

  it('walks through Step 1 email verification, Step 2 credentials, and Privacy Policy popup confirmation', async () => {
    authApiMocks.sendVerificationCode.mockResolvedValue({
      success: true,
      verification_token: 'verify-tok-1',
      expire_minutes: 5,
    })
    authApiMocks.verifyEmail.mockResolvedValue({ success: true })
    authApiMocks.register.mockResolvedValue({ message: '注册成功' })

    const { root } = mountPanel()
    await settle()

    // Switch to Register tab (Step 1)
    const registerTab = Array.from(root.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
      .find((el) => el.textContent?.includes('注册'))
    registerTab?.click()
    await settle()

    expect(root.querySelector('.oauth-btn')?.textContent?.trim()).toBe('使用 Google 快速注册')
    expect(root.textContent).toContain('或使用邮箱注册')
    expect(root.querySelector('#home-reg-username')).toBeNull()

    // Enter email and send verification code
    const emailInput = root.querySelector<HTMLInputElement>('#home-reg-email')!
    emailInput.value = 'alice@example.com'
    emailInput.dispatchEvent(new Event('input'))
    await settle()

    root.querySelector<HTMLButtonElement>('.send-code-btn')!.click()
    await settle()
    expect(authApiMocks.sendVerificationCode).toHaveBeenCalledWith('alice@example.com', undefined)

    // Fill 6-digit code to auto-verify and advance to Step 2
    const digits = Array.from(root.querySelectorAll<HTMLInputElement>('.code-digit-input'))
    expect(digits.map((input) => input.getAttribute('aria-label'))).toEqual(
      Array.from({ length: 6 }, (_, index) => `验证码，第 ${index + 1} 位，共 6 位`),
    )
    digits.forEach((input, idx) => {
      input.value = String(idx + 1)
      input.dispatchEvent(new Event('input'))
    })
    await settle()

    expect(authApiMocks.verifyEmail).toHaveBeenCalledWith('alice@example.com', '123456', 'verify-tok-1')
    expect(root.querySelector('.verified-email-chip')?.textContent).toContain('alice@example.com')

    // Invite code starts collapsed
    expect(root.querySelector('#home-reg-invite')).toBeNull()
    expect(root.querySelector('.invite-toggle-btn')).not.toBeNull()

    // Fill username and side-by-side passwords
    const usernameInput = root.querySelector<HTMLInputElement>('#home-reg-username')!
    usernameInput.value = 'alice_dev'
    usernameInput.dispatchEvent(new Event('input'))

    const pwdInputs = Array.from(root.querySelectorAll<HTMLInputElement>('input[type="password"]'))
    expect(pwdInputs).toHaveLength(2)
    pwdInputs[0].value = 'secret123'
    pwdInputs[0].dispatchEvent(new Event('input'))
    pwdInputs[1].value = 'secret123'
    pwdInputs[1].dispatchEvent(new Event('input'))
    await settle()

    // Clicking submit triggers Privacy Policy confirmation modal first
    root.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await settle()

    expect(authApiMocks.register).not.toHaveBeenCalled()
    const modal = document.querySelector('[role="dialog"]')
    expect(modal).not.toBeNull()
    expect(modal?.textContent).toContain('同意并继续')

    // Confirm privacy policy -> submits registration with accepted=true & version='2'
    const confirmBtn = Array.from(modal!.querySelectorAll<HTMLButtonElement>('button'))
      .find((el) => el.textContent?.includes('同意并继续'))!
    confirmBtn.click()
    await settle()

    expect(authApiMocks.register).toHaveBeenCalledWith(expect.objectContaining({
      username: 'alice_dev',
      email: 'alice@example.com',
      email_verification_token: 'verify-tok-1',
      privacy_policy_accepted: true,
      privacy_policy_version: '2',
    }))
  })

  it('waits for the verification token and submits only one verification request at a time', async () => {
    const verificationToken = 'verification-fixture'
    let completeDelivery!: (result: { success: boolean; verification_token: string }) => void
    let completeVerification!: (result: { success: boolean }) => void
    authApiMocks.sendVerificationCode.mockReturnValue(new Promise((resolve) => {
      completeDelivery = resolve
    }))
    authApiMocks.verifyEmail.mockReturnValue(new Promise((resolve) => {
      completeVerification = resolve
    }))

    const { root } = mountPanel()
    await settle()
    root.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1].click()
    await settle()

    const form = root.querySelector<HTMLFormElement>('form')!
    const email = root.querySelector<HTMLInputElement>('#home-reg-email')!
    const next = form.querySelector<HTMLButtonElement>('button[type="submit"]')!
    const digits = Array.from(form.querySelectorAll<HTMLInputElement>('.code-digit-input'))
    email.value = 'alice@example.com'
    email.dispatchEvent(new Event('input'))
    await settle()
    expect(digits.every((input) => input.disabled)).toBe(true)

    form.querySelector<HTMLButtonElement>('.send-code-btn')!.click()
    await settle()
    expect(next.disabled).toBe(true)
    form.requestSubmit()
    expect(authApiMocks.verifyEmail).not.toHaveBeenCalled()

    completeDelivery({ success: true, verification_token: verificationToken })
    await settle()
    expect(document.activeElement).toBe(digits[0])
    digits.forEach((input, index) => {
      input.value = String(index + 1)
      input.dispatchEvent(new Event('input'))
    })
    form.requestSubmit()
    await settle()
    expect(next.disabled).toBe(true)
    expect(authApiMocks.verifyEmail).toHaveBeenCalledExactlyOnceWith('alice@example.com', '123456', verificationToken)

    completeVerification({ success: true })
    await settle()
    expect(root.querySelector('.verified-email-chip')?.textContent).toContain('alice@example.com')
    expect(document.activeElement).toBe(root.querySelector('#home-reg-username'))
    root.querySelector<HTMLButtonElement>('.verified-email-chip button')!.click()
    await settle()
    expect(document.activeElement).toBe(root.querySelector('#home-reg-email'))
  })

  it('sends the privacy policy version only after confirming OAuth registration', async () => {
    let rejectRequest!: (error: Error) => void
    oauthApiMocks.createRegistrationAuthorization.mockReturnValue(new Promise((_, reject) => {
      rejectRequest = reject
    }))
    const { root } = mountPanel()
    await settle()
    root.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1].click()
    await settle()
    const provider = root.querySelector<HTMLButtonElement>('.oauth-btn')!
    provider.focus()
    provider.click()
    await settle()

    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('UpToken Privacy Policy')
    expect(oauthApiMocks.createRegistrationAuthorization).not.toHaveBeenCalled()
    const confirm = Array.from(dialog.querySelectorAll('button'))
      .find((button) => button.textContent?.includes('同意并继续'))!
    confirm.click()
    await settle()
    expect(document.activeElement).toBe(provider)
    expect(provider.getAttribute('aria-disabled')).toBe('true')
    provider.click()
    expect(oauthApiMocks.createRegistrationAuthorization).toHaveBeenCalledExactlyOnceWith('custom_google', '2')
    rejectRequest(new Error('Network error'))
    await settle()
    expect(document.activeElement).toBe(provider)
    expect(provider.getAttribute('aria-disabled')).toBe('false')
  })

  it('keeps the footer inert during the intro and restores focus after reading the privacy policy', async () => {
    const root = mountComponent(Home)
    await settle()
    const footer = root.querySelector('footer')!
    const policyButton = footer.querySelector<HTMLButtonElement>('.footer-privacy-link')!
    expect(footer.hasAttribute('inert')).toBe(true)

    root.querySelector<HTMLButtonElement>('.skip-hint')!.click()
    await settle()
    expect(footer.hasAttribute('inert')).toBe(false)
    policyButton.focus()
    policyButton.click()
    await settle()

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    const reader = dialog.querySelector<HTMLElement>('[role="region"]')!
    expect(document.activeElement).toBe(reader)
    reader.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }))
    const close = dialog.querySelector<HTMLButtonElement>('button')!
    expect(document.activeElement).toBe(close)
    close.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(reader)

    close.click()
    await settle()
    expect(document.activeElement).toBe(policyButton)

    root.querySelector<HTMLButtonElement>('.replay-btn')!.click()
    await settle()
    expect(footer.hasAttribute('inert')).toBe(true)
  })
})
