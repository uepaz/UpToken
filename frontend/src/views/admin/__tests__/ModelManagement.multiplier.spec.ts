import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'

import type { GlobalModelResponse } from '@/api/global-models'
import type { ModelsDevModelItem } from '@/api/models-dev'
import { setI18nLocale } from '@/i18n'
import ModelManagement from '@/views/admin/ModelManagement.vue'

const apiMocks = vi.hoisted(() => ({
  listGlobalModels: vi.fn(),
  getGlobalModel: vi.fn(),
  updateGlobalModel: vi.fn(),
  deleteGlobalModel: vi.fn(),
  batchDeleteGlobalModels: vi.fn(),
  batchAssignToProviders: vi.fn(),
  getGlobalModelProviders: vi.fn(),
  updateModelStatusConfig: vi.fn(),
  resetGlobalModelStatus: vi.fn(),
  invalidateGlobalModelsListCache: vi.fn(),
  getModelsDevList: vi.fn(),
  getProvidersSummary: vi.fn(),
}))

const interactionMocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  confirmDanger: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/api/global-models', () => ({
  listGlobalModels: apiMocks.listGlobalModels,
  getGlobalModel: apiMocks.getGlobalModel,
  updateGlobalModel: apiMocks.updateGlobalModel,
  deleteGlobalModel: apiMocks.deleteGlobalModel,
  batchDeleteGlobalModels: apiMocks.batchDeleteGlobalModels,
  batchAssignToProviders: apiMocks.batchAssignToProviders,
  getGlobalModelProviders: apiMocks.getGlobalModelProviders,
  updateModelStatusConfig: apiMocks.updateModelStatusConfig,
  resetGlobalModelStatus: apiMocks.resetGlobalModelStatus,
  invalidateGlobalModelsListCache: apiMocks.invalidateGlobalModelsListCache,
}))

vi.mock('@/api/models-dev', () => ({
  getModelsDevList: apiMocks.getModelsDevList,
  getProviderLogoUrl: (providerId: string) => `https://models.dev/logos/${providerId}.svg`,
}))

vi.mock('@/api/endpoints/providers', () => ({
  getProvidersSummary: apiMocks.getProvidersSummary,
}))

vi.mock('@/composables/useConfirm', () => ({
  useConfirm: () => ({
    confirm: interactionMocks.confirm,
    confirmDanger: interactionMocks.confirmDanger,
  }),
}))

vi.mock('@/composables/useToast', () => ({
  useToast: () => ({
    success: interactionMocks.success,
    error: interactionMocks.error,
  }),
}))

vi.mock('@/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard: vi.fn() }),
}))

vi.mock('@/features/models/components/GlobalModelFormDialog.vue', async () => {
  const { defineComponent } = await import('vue')
  return { default: defineComponent({ name: 'ChildStub', setup: () => () => null }) }
})
vi.mock('@/features/models/components/ModelDetailDrawer.vue', async () => {
  const { defineComponent } = await import('vue')
  return { default: defineComponent({ name: 'ChildStub', setup: () => () => null }) }
})
vi.mock('@/features/models/components/ExternalModelsAccessControl.vue', async () => {
  const { defineComponent } = await import('vue')
  return { default: defineComponent({ name: 'ChildStub', setup: () => () => null }) }
})
vi.mock('@/features/models/components/ModelBatchProvidersDialog.vue', async () => {
  const { defineComponent } = await import('vue')
  return { default: defineComponent({ name: 'ChildStub', setup: () => () => null }) }
})
vi.mock('@/features/models/components/ModelBatchManageDialog.vue', async () => {
  const { defineComponent } = await import('vue')
  return { default: defineComponent({ name: 'ChildStub', setup: () => () => null }) }
})
vi.mock('@/features/providers/components/ProviderModelFormDialog.vue', async () => {
  const { defineComponent } = await import('vue')
  return { default: defineComponent({ name: 'ChildStub', setup: () => () => null }) }
})

const officialOpusPricing = {
  tiers: [
    {
      up_to: null,
      input_price_per_1m: 10,
      output_price_per_1m: 50,
      cache_creation_price_per_1m: 12.5,
      cache_read_price_per_1m: 1,
    },
  ],
}

const officialOpusOnlineModel: ModelsDevModelItem = {
  providerId: 'anthropic',
  providerName: 'Anthropic',
  modelId: 'claude-opus-5-5',
  modelName: 'Claude Opus 5.5',
  official: true,
  inputPrice: 10,
  outputPrice: 50,
  tieredPricing: officialOpusPricing,
}

let mountedApp: App | null = null
let mountedRoot: HTMLElement | null = null
let persistedModels: GlobalModelResponse[] = []

function cloneModels(models: GlobalModelResponse[]): GlobalModelResponse[] {
  return JSON.parse(JSON.stringify(models)) as GlobalModelResponse[]
}

function mountView() {
  mountedRoot = document.createElement('div')
  document.body.appendChild(mountedRoot)
  mountedApp = createApp(ModelManagement)
  mountedApp.mount(mountedRoot)
}

async function settle() {
  await Promise.resolve()
  await nextTick()
  await Promise.resolve()
  await nextTick()
}

beforeEach(() => {
  localStorage.clear()
  setI18nLocale('zh-CN')
  persistedModels = [
    {
      id: 'model-opus',
      name: 'claude-opus-5-5',
      display_name: 'Claude Opus 5.5',
      is_active: true,
      default_tiered_pricing: {
        tiers: [
          {
            up_to: null,
            input_price_per_1m: 7.2,
            output_price_per_1m: 36,
            cache_creation_price_per_1m: 9,
            cache_read_price_per_1m: 0.72,
          },
        ],
      },
      config: { streaming: true },
      created_at: '2026-12-14T00:00:00Z',
    },
    {
      id: 'model-kiro',
      name: 'claude-opus-5-5-kiro',
      display_name: 'claude-opus-5-5-kiro',
      is_active: true,
      default_tiered_pricing: {
        tiers: [
          {
            up_to: null,
            input_price_per_1m: 2.8,
            output_price_per_1m: 14,
            cache_creation_price_per_1m: 5.6,
            cache_read_price_per_1m: 0.14,
          },
        ],
      },
      config: { streaming: true },
      created_at: '2026-12-14T00:00:00Z',
    },
  ]

  for (const mock of Object.values(apiMocks)) mock.mockReset()
  for (const mock of Object.values(interactionMocks)) mock.mockReset()

  apiMocks.listGlobalModels.mockImplementation(async () => ({
    models: cloneModels(persistedModels),
    total: persistedModels.length,
  }))
  apiMocks.updateGlobalModel.mockImplementation(async (
    modelId: string,
    payload: Partial<GlobalModelResponse>,
  ) => {
    const idx = persistedModels.findIndex(item => item.id === modelId)
    if (idx >= 0) {
      persistedModels[idx] = { ...persistedModels[idx], ...payload }
      return JSON.parse(JSON.stringify(persistedModels[idx])) as GlobalModelResponse
    }
    throw new Error('Model not found')
  })
  apiMocks.getModelsDevList.mockResolvedValue([officialOpusOnlineModel])
  apiMocks.getGlobalModelProviders.mockResolvedValue({ providers: [] })
  apiMocks.getProvidersSummary.mockResolvedValue({ items: [] })
})

afterEach(() => {
  mountedApp?.unmount()
  mountedRoot?.remove()
  mountedApp = null
  mountedRoot = null
  document.body.innerHTML = ''
})

describe('ModelManagement inline price multiplier', () => {
  it('opens with the full saved precision and skips an untouched blur', async () => {
    const model = persistedModels[0]
    model.config = { pricing_multiplier: { multiplier: 0.123456, base_pricing: officialOpusPricing } }
    model.default_tiered_pricing = {
      tiers: [{
        up_to: null,
        input_price_per_1m: 1.23456,
        output_price_per_1m: 6.1728,
        cache_creation_price_per_1m: 1.5432,
        cache_read_price_per_1m: 0.123456,
      }],
    }
    mountView()
    await settle()
    document.querySelector<HTMLButtonElement>('[data-testid="model-multiplier-trigger-desktop-model-opus"]')!.click()
    await settle()
    const input = document.querySelector<HTMLInputElement>('[data-testid="model-multiplier-input-desktop-model-opus"]')!
    expect(input.value).toBe('0.123456')
    input.dispatchEvent(new FocusEvent('blur'))
    await settle()
    expect(apiMocks.updateGlobalModel).not.toHaveBeenCalled()
  })

  it('infers official multiplier and updates model pricing immediately on Enter', async () => {
    persistedModels[0].default_tiered_pricing!.processing_tiers = { fast: { price_multiplier: 5 } }
    mountView()
    await settle()

    const trigger = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="model-multiplier-trigger-desktop-model-opus"]',
    )
    expect(trigger).not.toBeNull()
    expect(trigger?.textContent?.trim()).toBe('0.72x')
    expect(trigger?.title).toContain('Claude Fast = 对应 Standard 阶梯价格 × 5')

    trigger!.click()
    await settle()

    // Clicking multiplier should not open the model detail drawer.
    expect(apiMocks.getGlobalModel).not.toHaveBeenCalled()

    const input = document.body.querySelector<HTMLInputElement>(
      '[data-testid="model-multiplier-input-desktop-model-opus"]',
    )
    expect(input).not.toBeNull()
    expect(input?.value).toBe('0.72')

    input!.value = '0.5'
    input!.dispatchEvent(new Event('input', { bubbles: true }))
    input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await settle()

    expect(apiMocks.updateGlobalModel).toHaveBeenCalledWith('model-opus', {
      default_tiered_pricing: {
        processing_tiers: { fast: { price_multiplier: 5 } },
        tiers: [
          {
            up_to: null,
            input_price_per_1m: 5,
            output_price_per_1m: 25,
            cache_creation_price_per_1m: 6.25,
            cache_read_price_per_1m: 0.5,
          },
        ],
      },
      config: expect.objectContaining({
        streaming: true,
        models_dev_pricing_source: {
          provider_id: 'anthropic',
          provider_name: 'Anthropic',
          model_id: 'claude-opus-5-5',
        },
        pricing_multiplier: expect.objectContaining({
          multiplier: 0.5,
          base_pricing: officialOpusPricing,
        }),
      }),
    })

    const updatedTrigger = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="model-multiplier-trigger-desktop-model-opus"]',
    )
    expect(updatedTrigger?.textContent?.trim()).toBe('0.5x')
    expect(updatedTrigger?.title).toContain('Claude Fast = 对应 Standard 阶梯价格 × 5')
  })

  it('recovers a missing multiplier from prices and keeps the edited boundary on the next change', async () => {
    const base = {
      tiers: [
        { up_to: 272_000, input_price_per_1m: 1.2, output_price_per_1m: 6 },
        { up_to: null, input_price_per_1m: 2.4, output_price_per_1m: 9 },
      ],
    }
    const model = persistedModels[0]
    model.config = { pricing_multiplier: { base_pricing: base } }
    model.default_tiered_pricing = {
      tiers: [
        { up_to: 128_000, input_price_per_1m: 0.6, output_price_per_1m: 3 },
        { up_to: null, input_price_per_1m: 1.2, output_price_per_1m: 4.5 },
      ],
    }
    apiMocks.getModelsDevList.mockResolvedValue([{ ...officialOpusOnlineModel, tieredPricing: base }])
    mountView()
    await settle()
    const trigger = document.querySelector<HTMLButtonElement>('[data-testid="model-multiplier-trigger-desktop-model-opus"]')!
    expect(trigger.textContent?.trim()).toBe('0.5x')
    trigger.click()
    await settle()
    const input = document.querySelector<HTMLInputElement>('[data-testid="model-multiplier-input-desktop-model-opus"]')!
    input.value = '0.8'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await settle()
    expect(persistedModels[0].default_tiered_pricing.tiers).toEqual([
      { up_to: 128_000, input_price_per_1m: 0.96, output_price_per_1m: 4.8 },
      { up_to: null, input_price_per_1m: 1.92, output_price_per_1m: 7.2 },
    ])
    expect(persistedModels[0].config?.pricing_multiplier).toMatchObject({ multiplier: 0.8, base_pricing: base })
  })

  it('does not discard an extra local tier when entering a multiplier', async () => {
    persistedModels[0].default_tiered_pricing.tiers.unshift({
      up_to: 128_000, input_price_per_1m: 1, output_price_per_1m: 5,
    })
    mountView()
    await settle()
    const trigger = document.querySelector<HTMLButtonElement>('[data-testid="model-multiplier-trigger-desktop-model-opus"]')!
    expect(trigger.textContent?.trim()).toBe('自定义')
    trigger.click()
    await settle()
    const input = document.querySelector<HTMLInputElement>('[data-testid="model-multiplier-input-desktop-model-opus"]')!
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await settle()
    expect(apiMocks.updateGlobalModel).not.toHaveBeenCalled()
    expect(interactionMocks.error).toHaveBeenCalledWith(expect.stringContaining('档位数量'), expect.any(String))
  })

  it('binds official prices and context tiers before focusing the multiplier input', async () => {
    const base = {
      tiers: [
        { ...officialOpusPricing.tiers[0], up_to: 272_000 },
        { up_to: null, input_price_per_1m: 20, output_price_per_1m: 75 },
      ],
    }
    apiMocks.getModelsDevList.mockResolvedValue([{ ...officialOpusOnlineModel, tieredPricing: base }])
    mountView()
    await settle()

    const bindButton = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="model-multiplier-bind-desktop-model-kiro"]',
    )
    expect(bindButton).not.toBeNull()
    bindButton!.click()
    await settle()

    const option = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="model-multiplier-option-anthropic-claude-opus-5-5"]',
    )
    expect(option).not.toBeNull()
    option!.click()
    await settle()

    expect(apiMocks.updateGlobalModel).toHaveBeenNthCalledWith(1, 'model-kiro', {
      default_tiered_pricing: base,
      config: expect.objectContaining({
        streaming: true,
        models_dev_pricing_source: {
          provider_id: 'anthropic',
          provider_name: 'Anthropic',
          model_id: 'claude-opus-5-5',
          model_name: 'Claude Opus 5.5',
        },
        pricing_multiplier: expect.objectContaining({
          multiplier: 1,
          base_pricing: base,
        }),
      }),
    })

    // Inline multiplier input opens immediately after binding.
    const input = document.body.querySelector<HTMLInputElement>(
      '[data-testid="model-multiplier-input-desktop-model-kiro"]',
    )
    expect(input).not.toBeNull()

    expect(input!.value).toBe('1')
    input!.dispatchEvent(new FocusEvent('blur'))
    await settle()
    expect(apiMocks.updateGlobalModel).toHaveBeenCalledTimes(1)

    const trigger = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="model-multiplier-trigger-desktop-model-kiro"]',
    )
    expect(trigger?.textContent?.trim()).toBe('1x')
    trigger!.click()
    await settle()

    const editInput = document.body.querySelector<HTMLInputElement>(
      '[data-testid="model-multiplier-input-desktop-model-kiro"]',
    )
    editInput!.value = '0.8'
    editInput!.dispatchEvent(new Event('input', { bubbles: true }))
    editInput!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await settle()

    expect(apiMocks.updateGlobalModel).toHaveBeenNthCalledWith(2, 'model-kiro', {
      default_tiered_pricing: {
        tiers: [
          {
            up_to: 272_000,
            input_price_per_1m: 8,
            output_price_per_1m: 40,
            cache_creation_price_per_1m: 10,
            cache_read_price_per_1m: 0.8,
          },
          { up_to: null, input_price_per_1m: 16, output_price_per_1m: 60 },
        ],
      },
      config: expect.objectContaining({
        models_dev_pricing_source: {
          provider_id: 'anthropic',
          provider_name: 'Anthropic',
          model_id: 'claude-opus-5-5',
          model_name: 'Claude Opus 5.5',
        },
        pricing_multiplier: expect.objectContaining({
          multiplier: 0.8,
          base_pricing: base,
        }),
      }),
    })
  })
})
