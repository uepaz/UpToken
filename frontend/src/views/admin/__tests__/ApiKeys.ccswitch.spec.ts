import { Buffer } from 'node:buffer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, ref, type App } from 'vue'

import { buildCcSwitchProviderImportUrl } from '@/features/api-keys/utils/ccswitchImport'
import AdminApiKeys from '../ApiKeys.vue'

vi.mock('@/features/api-keys/utils/ccswitchImport', { spy: true })

const toastMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
}))

const adminApiMock = vi.hoisted(() => ({
  getAllApiKeys: vi.fn(),
  createStandaloneApiKey: vi.fn(),
  updateApiKey: vi.fn(),
  toggleApiKey: vi.fn(),
  deleteApiKey: vi.fn(),
  getFullApiKey: vi.fn(),
  createApiKeyInstallSession: vi.fn(),
}))

const meApiMock = vi.hoisted(() => ({
  getClientConfig: vi.fn(),
  getAvailableModels: vi.fn(),
}))

vi.mock('@/api/admin', () => ({
  adminApi: adminApiMock,
}))

vi.mock('@/api/me', () => ({
  meApi: meApiMock,
}))

vi.mock('@/composables/useToast', () => ({
  useToast: () => toastMock,
}))

vi.mock('@/composables/useConfirm', () => ({
  useConfirm: () => ({ confirmDanger: vi.fn().mockResolvedValue(true) }),
}))

vi.mock('@/composables/useSiteInfo', () => ({
  useSiteInfo: () => ({ siteName: ref('UpToken') }),
}))

vi.mock('@/features/wallet/components/WalletOpsDrawer.vue', async () => {
  const { defineComponent } = await import('vue')
  return { default: defineComponent({ setup: () => () => null }) }
})

vi.mock('@/features/api-keys/components/StandaloneKeyFormDialog.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: { open: Boolean },
      emits: ['submit', 'update:open'],
      setup(props, { emit, expose }) {
        expose({ setSaving: vi.fn() })
        return () => (props.open
          ? h('button', {
              'data-testid': 'mock-submit-standalone',
              onClick: () => emit('submit', {
                name: 'new standalone',
                initial_balance_usd: 10,
                unlimited_balance: false,
                rate_limit: 0,
                concurrent_limit: 0,
                expires_at: null,
                auto_delete_on_expiry: false,
                allowed_providers: [],
                allowed_api_formats: [],
                allowed_models: [],
                ip_rules: null,
                feature_settings: null,
              }),
            }, 'submit')
          : null)
      },
    }),
  }
})

vi.mock('@/components/common', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    LoadingState: defineComponent({
      props: { message: String },
      setup: props => () => h('div', props.message || 'loading'),
    }),
    EmptyState: defineComponent({
      props: { title: String, description: String },
      setup: props => () => h('div', [props.title || '', props.description || '']),
    }),
  }
})

vi.mock('@/utils/logger', () => ({
  log: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}))

const mountedApps: Array<{ app: App, root: HTMLElement }> = []

function standaloneKey(overrides: Record<string, unknown> = {}) {
  return {
    id: 'standalone-key-1',
    name: 'team standalone',
    key_display: 'sk-std...live',
    is_standalone: true,
    is_active: true,
    created_at: '2026-05-29T00:00:00+00:00',
    total_requests: 0,
    total_tokens: 0,
    total_cost_usd: 0,
    balance_usd: 25,
    rate_limit: 0,
    concurrent_limit: 0,
    expires_at: null,
    auto_delete_on_expiry: false,
    ...overrides,
  }
}

async function flushPromises() {
  await nextTick()
  await new Promise(resolve => setTimeout(resolve, 0))
  await nextTick()
}

async function mountAdminApiKeys() {
  const root = document.createElement('div')
  document.body.appendChild(root)
  const app = createApp(AdminApiKeys)
  app.mount(root)
  mountedApps.push({ app, root })
  await flushPromises()
  return root
}

beforeEach(() => {
  vi.clearAllMocks()
  adminApiMock.getAllApiKeys.mockResolvedValue({
    api_keys: [standaloneKey()],
    total: 1,
  })
  meApiMock.getClientConfig.mockResolvedValue({
    base_url: 'https://aether.example.com',
    site_name: ' UpToken ',
  })
  meApiMock.getAvailableModels.mockResolvedValue({
    models: [
      { id: 'gm-1', name: 'claude-sonnet-4', display_name: 'Claude Sonnet 4', is_active: true },
      { id: 'gm-2', name: 'gpt-5', display_name: 'GPT 5', is_active: true },
    ],
    total: 2,
  })
})

afterEach(() => {
  for (const { app, root } of mountedApps.splice(0)) {
    app.unmount()
    root.remove()
  }
  document.body.innerHTML = ''
})

describe('Admin ApiKeys CC Switch import', () => {
  it('limits recommendations to the selected key', async () => {
    adminApiMock.getAllApiKeys.mockResolvedValue({
      api_keys: [standaloneKey({ allowed_models: ['GPT-5'] })],
      total: 1,
    })
    await mountAdminApiKeys()
    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-open-standalone-key-1"]')!.click()
    await flushPromises()
    expect(meApiMock.getAvailableModels).toHaveBeenCalledWith({
      limit: 1000,
      standalone_key_id: 'standalone-key-1',
    })
    expect(document.querySelector('#ccswitch-model-sonnet')?.textContent).toContain('gpt-5')
  })

  it('names the dialog, wraps keyboard focus and restores the opener', async () => {
    await mountAdminApiKeys()
    const opener = document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-open-standalone-key-1"]')!
    opener.focus()
    opener.click()
    await flushPromises()

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    expect(dialog.getAttribute('aria-label')).toBe('导入到 CC Switch')
    const first = dialog.querySelector<HTMLButtonElement>('[data-testid="ccswitch-target-claude"]')!
    expect(document.activeElement).toBe(first)
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
    expect(document.activeElement).toBe(dialog.querySelector('[data-testid="ccswitch-confirm"]'))
    dialog.querySelector<HTMLButtonElement>('button[data-testid="ccswitch-close"]')!.click()
    await flushPromises()
    expect(document.activeElement).toBe(opener)
  })

  it('keeps standalone keys with an empty allowlist unrestricted', async () => {
    adminApiMock.getAllApiKeys.mockResolvedValue({
      api_keys: [standaloneKey({ allowed_models: [] })],
      total: 1,
    })
    await mountAdminApiKeys()
    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-open-standalone-key-1"]')!.click()
    await flushPromises()
    expect(document.querySelector('#ccswitch-model-sonnet')?.textContent).toContain('claude-sonnet-4')
    expect(document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-confirm"]')!.disabled).toBe(false)
  })

  it('disables import when no catalog models match the allowed models', async () => {
    adminApiMock.getAllApiKeys.mockResolvedValue({
      api_keys: [standaloneKey({ allowed_models: ['unavailable-model'] })],
      total: 1,
    })
    await mountAdminApiKeys()
    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-open-standalone-key-1"]')!.click()
    await flushPromises()
    expect(document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-confirm"]')!.disabled).toBe(true)
    expect(adminApiMock.getFullApiKey).not.toHaveBeenCalled()
  })

  it('ignores a delayed key response after closing and opening a different key', async () => {
    adminApiMock.getAllApiKeys.mockResolvedValue({
      api_keys: [standaloneKey(), standaloneKey({ id: 'key-2', name: 'another key' })],
      total: 2,
    })
    let finishFirst!: (value: { key: string }) => void
    adminApiMock.getFullApiKey.mockReturnValueOnce(new Promise(resolve => { finishFirst = resolve }))
    await mountAdminApiKeys()
    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-open-standalone-key-1"]')!.click()
    await flushPromises()
    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-confirm"]')!.click()
    await flushPromises()
    expect(adminApiMock.getFullApiKey).toHaveBeenCalledWith('standalone-key-1')
    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-close"]')!.click()
    await flushPromises()
    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-open-key-2"]')!.click()
    await flushPromises()
    finishFirst({ key: 'sk-test-first' })
    await flushPromises()
    expect(buildCcSwitchProviderImportUrl).not.toHaveBeenCalled()
    expect(document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-confirm"]')?.disabled).toBe(false)
  })

  it('does not launch an import after navigating away while the key is loading', async () => {
    let finish!: (value: { key: string }) => void
    adminApiMock.getFullApiKey.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    await mountAdminApiKeys()
    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-open-standalone-key-1"]')!.click()
    await flushPromises()
    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-confirm"]')!.click()
    await flushPromises()
    expect(adminApiMock.getFullApiKey).toHaveBeenCalledOnce()
    const { app, root } = mountedApps.pop()!
    app.unmount()
    root.remove()
    finish({ key: 'sk-test-delayed' })
    await flushPromises()
    expect(buildCcSwitchProviderImportUrl).not.toHaveBeenCalled()
    expect(toastMock.error).not.toHaveBeenCalled()
  })

  it('imports an existing standalone key into CC Switch with Codex native image_gen toggle', async () => {
    adminApiMock.getFullApiKey.mockResolvedValue({ key: 'sk-standalone-secret' })

    await mountAdminApiKeys()
    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-open-standalone-key-1"]')?.click()
    await flushPromises()

    expect(adminApiMock.getFullApiKey).not.toHaveBeenCalled()
    const codexButton = document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-target-codex"]')
    expect(codexButton?.textContent?.trim()).toBe('Codex')
    codexButton?.click()
    await flushPromises()

    const toggle = document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-codex-native-imagegen-switch"]')
    expect(toggle?.getAttribute('aria-checked')).toBe('true')

    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-confirm"]')?.click()
    await flushPromises()

    expect(adminApiMock.getFullApiKey).toHaveBeenCalledWith('standalone-key-1')
    const buildImportUrl = vi.mocked(buildCcSwitchProviderImportUrl)
    expect(buildImportUrl).toHaveBeenCalledOnce()
    const params = new URL(buildImportUrl.mock.results[0].value).searchParams
    const { config } = JSON.parse(Buffer.from(params.get('config')!, 'base64url').toString('utf8'))
    expect(config).toContain('requires_openai_auth = false')
    expect(config).toContain('experimental_bearer_token = "sk-standalone-secret"')
    expect(config).toContain('x-openai-actor-authorization = "local-relay-imagegen-opt-in-not-an-openai-credential"')
    expect(config).toContain('direct_only_tool_namespaces = ["image_gen"]')
  })

  it('opens CC Switch import directly from the newly created standalone key dialog without refetching', async () => {
    const created = standaloneKey({ id: 'standalone-created-1', name: 'new standalone', key: 'sk-created-standalone' })
    adminApiMock.createStandaloneApiKey.mockResolvedValue(created)
    adminApiMock.getAllApiKeys
      .mockResolvedValueOnce({ api_keys: [], total: 0 })
      .mockResolvedValue({ api_keys: [created], total: 1 })

    await mountAdminApiKeys()
    Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.title.includes('创建'))
      ?.click()
    await flushPromises()

    document.querySelector<HTMLButtonElement>('[data-testid="mock-submit-standalone"]')?.click()
    await flushPromises()

    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-open-created-key"]')?.click()
    await flushPromises()

    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-confirm"]')?.click()
    await flushPromises()

    expect(adminApiMock.getFullApiKey).not.toHaveBeenCalled()
    const buildImportUrl = vi.mocked(buildCcSwitchProviderImportUrl)
    expect(buildImportUrl).toHaveBeenCalledWith(expect.objectContaining({
      apiKey: 'sk-created-standalone',
    }))
  })

  it('shows the same missing-full-key error message as the user view', async () => {
    adminApiMock.getFullApiKey.mockRejectedValue({
      response: { data: { detail: '该密钥没有存储完整密钥信息' } },
    })

    await mountAdminApiKeys()
    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-open-standalone-key-1"]')?.click()
    await flushPromises()
    document.querySelector<HTMLButtonElement>('[data-testid="ccswitch-confirm"]')?.click()
    await flushPromises()

    expect(toastMock.error).toHaveBeenCalledWith('该密钥缺少完整密钥信息，请重新创建 API Key')
  })
})
