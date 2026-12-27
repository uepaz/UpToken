import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, type App } from 'vue'

import type { PublicGlobalModel } from '@/api/public-models'
import { translate } from '@/i18n'
import ModelCatalog from '../ModelCatalog.vue'

const meApiMocks = vi.hoisted(() => ({
  getAvailableModels: vi.fn(),
}))

vi.mock('@/api/me', () => ({ meApi: meApiMocks }))
vi.mock('@/composables/useToast', () => ({
  useToast: () => ({ error: vi.fn(), success: vi.fn(), warning: vi.fn() }),
}))
vi.mock('@/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard: vi.fn() }),
}))
vi.mock('@/features/models/components/UserModelDetailDrawer.vue', () => ({
  default: defineComponent({
    name: 'UserModelDetailDrawerStub',
    setup: () => () => null,
  }),
}))
vi.mock('@/features/models/components/ModelStatusMiniBar.vue', () => ({
  default: defineComponent({
    name: 'ModelStatusMiniBarStub',
    setup: () => () => h('div', { 'data-testid': 'status-mini-bar' }),
  }),
}))

const mountedApps: Array<{ app: App; root: HTMLElement }> = []

function mountCatalog() {
  const root = document.createElement('div')
  document.body.appendChild(root)
  const app = createApp(ModelCatalog)
  app.mount(root)
  mountedApps.push({ app, root })
  return root
}

async function settle() {
  await Promise.resolve()
  await nextTick()
}

function model(name: string, vendorId: string | null = null): PublicGlobalModel {
  return {
    id: name,
    name,
    display_name: null,
    vendor_id: vendorId,
    is_active: true,
    default_tiered_pricing: null,
    default_price_per_request: null,
    supported_capabilities: null,
    config: null,
    usage_count: 0,
  }
}

function mockCatalog(models: PublicGlobalModel[]) {
  meApiMocks.getAvailableModels.mockResolvedValue({ models, total: models.length })
}

async function search(root: HTMLElement, query: string) {
  const input = root.querySelector<HTMLInputElement>('#model-search')!
  input.value = query
  input.dispatchEvent(new Event('input'))
  await nextTick()
}

beforeEach(() => {
  meApiMocks.getAvailableModels.mockReset()
  mockCatalog([model('claude-sonnet-4-5'), model('gpt-5'), model('gemini-2.5-pro')])
  localStorage.clear()
})

afterEach(() => {
  for (const { app, root } of mountedApps.splice(0)) {
    app.unmount()
    root.remove()
  }
  document.body.innerHTML = ''
  localStorage.clear()
})

describe('User ModelCatalog vendor filter bar', () => {
  it('ignores private pricing metadata when an admin opens the user catalog', async () => {
    const config = { pricing_source: { provider_id: 'internal-channel', provider_name: 'Corporate AI' } }
    mockCatalog([{ ...model('private-alias'), config }])
    const root = mountCatalog()
    await settle()
    expect(root.querySelector('[data-testid="model-vendor-tab-__other__"]')).not.toBeNull()
    expect(root.querySelector('[data-testid="model-vendor-filter-bar"] img')).toBeNull()
    expect(root.textContent).not.toContain('Corporate AI')
    await search(root, 'corporate')
    expect(root.querySelector('tbody')?.textContent).not.toContain('private-alias')
  })

  it('finds Gemini TTS under Google in both tabs and keyword search', async () => {
    const gemini = model('gemini-2.5-flash-preview-tts', 'google')
    mockCatalog([gemini, model('tts-1')])
    const root = mountCatalog()
    await settle()
    root.querySelector<HTMLButtonElement>('[data-testid="model-vendor-tab-google"]')!.click()
    await search(root, 'google tts')
    expect(root.querySelector('tbody')?.textContent).toContain(gemini.name)
    expect(root.querySelector('tbody')?.textContent).not.toContain('tts-1')
  })

  it('renders vendor filter tabs matching admin ModelManagement and filters models by vendor and vendor name search', async () => {
    const root = mountCatalog()
    await settle()

    expect(root.querySelector('[data-testid="model-vendor-filter-bar"]')).not.toBeNull()
    expect(root.querySelector('[data-testid="model-vendor-tab-__all__"]')?.textContent).toContain('3')
    expect(root.querySelector('[data-testid="model-vendor-tab-anthropic"]')).not.toBeNull()
    expect(root.querySelector('[data-testid="model-vendor-tab-openai"]')).not.toBeNull()
    expect(root.querySelector('[data-testid="model-vendor-tab-google"]')).not.toBeNull()

    // Click Anthropic vendor tab -> only Claude shown
    root.querySelector<HTMLButtonElement>('[data-testid="model-vendor-tab-anthropic"]')!.click()
    await settle()

    const desktopBodyText = root.querySelector('tbody')?.textContent || ''
    expect(desktopBodyText).toContain('claude-sonnet-4-5')
    expect(desktopBodyText).not.toContain('gpt-5')
    expect(desktopBodyText).not.toContain('gemini-2.5-pro')

    // Click Anthropic tab again -> toggles back to All
    root.querySelector<HTMLButtonElement>('[data-testid="model-vendor-tab-anthropic"]')!.click()
    await settle()
    expect(root.querySelector('tbody')?.textContent).toContain('gpt-5')

    // Search by vendor name ("openai") -> matches GPT-5
    await search(root, 'openai')

    const searchedBody = root.querySelector('tbody')?.textContent || ''
    expect(searchedBody).toContain('gpt-5')
    expect(searchedBody).not.toContain('claude-sonnet-4-5')
  })

  it('combines a public vendor hint with keywords and shows empty results on both layouts', async () => {
    mockCatalog([model('internal-alias', 'openai'), model('gpt-5'), model('claude-4', 'openai')])
    const root = mountCatalog()
    await settle()
    expect(root.querySelector('[data-testid="model-vendor-tab-openai"]')?.textContent).toContain('2')
    await search(root, '  OPENAI   alias ')
    expect(root.querySelector('tbody')?.textContent).toContain('internal-alias')
    expect(root.querySelector('tbody')?.textContent).not.toContain('gpt-5')
    root.querySelector<HTMLButtonElement>('[data-testid="model-vendor-tab-anthropic"]')!.click()
    await nextTick()
    const message = translate('ui.noMatchingModelsFound')
    expect(root.querySelector('tbody')?.textContent).toContain(message)
    expect(root.querySelector('[role="status"]')?.textContent).toContain(message)
    await search(root, '')
    expect(root.querySelector('[role="status"]')).toBeNull()
    expect(root.querySelector('tbody')?.textContent).toContain('claude-4')
  })

  it.each(['其他', 'Other'])('matches the Other group by its label %s', async (label) => {
    mockCatalog([model('unknown-alias'), model('gpt-5')])
    const root = mountCatalog()
    await settle()
    await search(root, label)
    expect(root.querySelector('tbody')?.textContent).toContain('unknown-alias')
    expect(root.querySelector('tbody')?.textContent).not.toContain('gpt-5')
  })

  it('resets pagination on selection and clears a missing vendor after refresh', async () => {
    mockCatalog([...Array.from({ length: 22 }, (_, i) => model(`gpt-model-${i}`)), model('claude-4')])
    const root = mountCatalog()
    await settle()
    const pageTwo = Array.from(root.querySelectorAll('button')).find(button => button.textContent?.trim() === '2')
    pageTwo!.click()
    await nextTick()
    expect(root.querySelector('tbody')?.textContent).toContain('gpt-model-21')
    root.querySelector<HTMLButtonElement>('[data-testid="model-vendor-tab-openai"]')!.click()
    await nextTick()
    expect(root.querySelector('[aria-current="page"]')?.textContent).toBe('1')
    expect(root.querySelector('tbody')?.textContent).toContain('gpt-model-0')
    mockCatalog([model('claude-4')])
    root.querySelector<HTMLButtonElement>(`button[title="${translate('ui.refresh')}"]`)!.click()
    await settle()
    expect(root.querySelector('[data-testid="model-vendor-tab-__all__"]')?.getAttribute('aria-selected')).toBe('true')
    expect(root.querySelector('tbody')?.textContent).toContain('claude-4')
  })
})
