import { describe, expect, it } from 'vitest'

import type { GlobalModelResponse, TieredPricingConfig } from '@/api/endpoints/types'
import type { ModelsDevModelItem } from '@/api/models-dev'
import {
  buildMultiplierPricingSource,
  formatPriceMultiplier,
  inferUniformTieredPricingMultiplier,
  parsePriceMultiplierInput,
  rankOfficialModelsForBinding,
  reconcilePricingMultiplierConfig,
  resolveOfficialPricingContext,
  scaleTieredPricingByMultiplier,
  withPricingMultiplierConfig,
} from '../modelPriceMultiplier'

const officialOpusPricing: TieredPricingConfig = {
  tiers: [
    {
      up_to: 200_000,
      input_price_per_1m: 10,
      output_price_per_1m: 50,
      cache_creation_price_per_1m: 12.5,
      cache_read_price_per_1m: 1,
      cache_ttl_pricing: [
        { ttl_minutes: 60, cache_creation_price_per_1m: 20 },
      ],
    },
    {
      up_to: null,
      input_price_per_1m: 20,
      output_price_per_1m: 75,
      cache_creation_price_per_1m: 25,
      cache_read_price_per_1m: 2,
    },
  ],
  processing_tiers: {
    fast: { price_multiplier: 2 },
    batch: {
      tiers: [
        { up_to: null, input_price_per_1m: 5, output_price_per_1m: 25 },
      ],
    },
  },
}

const onlineCatalog: ModelsDevModelItem[] = [
  {
    providerId: 'anthropic',
    providerName: 'Anthropic',
    modelId: 'claude-opus-5-5',
    modelName: 'Claude Opus 5.5',
    official: true,
    tieredPricing: officialOpusPricing,
  },
  {
    providerId: 'openrouter',
    providerName: 'OpenRouter',
    modelId: 'claude-opus-5-5',
    modelName: 'Claude Opus 5.5 (OpenRouter)',
    official: false,
    tieredPricing: {
      tiers: [{ up_to: null, input_price_per_1m: 12, output_price_per_1m: 60 }],
    },
  },
  {
    providerId: 'openai',
    providerName: 'OpenAI',
    modelId: 'gpt-6-luna',
    modelName: 'GPT-6 Luna',
    official: true,
    tieredPricing: {
      tiers: [{ up_to: null, input_price_per_1m: 1, output_price_per_1m: 5 }],
    },
  },
]

function makeModel(overrides: Partial<GlobalModelResponse> = {}): GlobalModelResponse {
  return {
    id: 'model-1',
    name: 'claude-opus-5-5',
    display_name: 'Claude Opus 5.5',
    is_active: true,
    default_tiered_pricing: scaleTieredPricingByMultiplier(officialOpusPricing, 0.72),
    config: { streaming: true },
    created_at: '2026-12-14T00:00:00Z',
    ...overrides,
  }
}

describe('modelPriceMultiplier utilities', () => {
  it('scales multi-tier prices while preserving up_to, relative processing multipliers, and image prices', () => {
    const currentWithImage: TieredPricingConfig = {
      tiers: [{ up_to: null, input_price_per_1m: 1, output_price_per_1m: 2 }],
      image_output_price_default: 0.04,
      image_output_prices: { '1024x1024': { high: 0.08 } },
    }

    const scaled = scaleTieredPricingByMultiplier(officialOpusPricing, 0.5, currentWithImage)

    expect(scaled.tiers[0]).toMatchObject({
      up_to: 200_000,
      input_price_per_1m: 5,
      output_price_per_1m: 25,
      cache_creation_price_per_1m: 6.25,
      cache_read_price_per_1m: 0.5,
      cache_ttl_pricing: [{ ttl_minutes: 60, cache_creation_price_per_1m: 10 }],
    })
    expect(scaled.tiers[1]).toMatchObject({
      up_to: null,
      input_price_per_1m: 10,
      output_price_per_1m: 37.5,
      cache_creation_price_per_1m: 12.5,
      cache_read_price_per_1m: 1,
    })
    expect(scaled.processing_tiers?.fast?.price_multiplier).toBe(2)
    expect(scaled.processing_tiers?.batch?.tiers?.[0]).toMatchObject({
      input_price_per_1m: 2.5,
      output_price_per_1m: 12.5,
    })
    expect(scaled.image_output_price_default).toBe(0.04)
    expect(scaled.image_output_prices).toEqual({ '1024x1024': { high: 0.08 } })
  })

  it('keeps Fast ratios relative to the new Standard prices across repeated changes', () => {
    const current = scaleTieredPricingByMultiplier(officialOpusPricing, 0.72)
    current.processing_tiers!.fast = { price_multiplier: 5 }
    current.processing_tiers!.priority = { price_multiplier: 2.5 }
    const half = scaleTieredPricingByMultiplier(officialOpusPricing, 0.5, current)
    expect(half.tiers[0].input_price_per_1m).toBe(5)
    expect(half.processing_tiers?.fast).toEqual({ price_multiplier: 5 })
    expect(half.processing_tiers?.priority).toEqual({ price_multiplier: 2.5 })
    expect(inferUniformTieredPricingMultiplier(officialOpusPricing, half)).toBe(0.5)
    const next = scaleTieredPricingByMultiplier(officialOpusPricing, 0.8, half)
    expect(next.tiers[0].input_price_per_1m).toBe(8)
    expect(next.processing_tiers?.fast).toEqual({ price_multiplier: 5 })
    expect(officialOpusPricing.processing_tiers?.fast).toEqual({ price_multiplier: 2 })
  })

  it('uses a configured Fast multiplier even if the catalog has explicit Fast prices', () => {
    const base = {
      tiers: officialOpusPricing.tiers,
      processing_tiers: { priority: { tiers: officialOpusPricing.tiers } },
    }
    const current = {
      tiers: officialOpusPricing.tiers,
      processing_tiers: { priority: { price_multiplier: 0 } },
    }
    const scaled = scaleTieredPricingByMultiplier(base, 0.5, current)
    expect(scaled.processing_tiers?.priority).toEqual({ price_multiplier: 0 })
    expect(inferUniformTieredPricingMultiplier(base, scaled)).toBe(0.5)
  })

  it('keeps the bound multiplier when only a context boundary changes', () => {
    const pricing = scaleTieredPricingByMultiplier(officialOpusPricing, 0.72)
    pricing.tiers[0].up_to = 128_000
    const config = reconcilePricingMultiplierConfig({
      pricing_multiplier: { multiplier: 0.72, base_pricing: officialOpusPricing },
    }, pricing)
    expect(config?.pricing_multiplier).toMatchObject({ multiplier: 0.72 })
    expect(resolveOfficialPricingContext(makeModel({
      config, default_tiered_pricing: pricing,
    }), onlineCatalog).multiplier).toBe(0.72)
    expect(inferUniformTieredPricingMultiplier(officialOpusPricing, pricing)).toBe(0.72)

    const scaled = scaleTieredPricingByMultiplier(officialOpusPricing, 0.5, pricing)
    expect(scaled.tiers[0]).toMatchObject({ up_to: 128_000, input_price_per_1m: 5 })
    expect(scaled.tiers[1]).toMatchObject({ up_to: null, input_price_per_1m: 10 })
    expect(officialOpusPricing.tiers[0].up_to).toBe(200_000)
    expect(inferUniformTieredPricingMultiplier(officialOpusPricing, { tiers: [scaled.tiers[1]] })).toBeNull()
  })

  it('retains the full saved ratio and independent processing tier limits', () => {
    const base = {
      tiers: officialOpusPricing.tiers,
      processing_tiers: { batch: { tiers: officialOpusPricing.tiers } },
    }
    const pricing = scaleTieredPricingByMultiplier(base, 0.720001)
    pricing.tiers[0].up_to = 128_000
    pricing.processing_tiers!.batch.tiers![0].up_to = 64_000
    const config = reconcilePricingMultiplierConfig({
      pricing_multiplier: { multiplier: 0.720001, base_pricing: base },
    }, pricing)
    expect(config?.pricing_multiplier).toMatchObject({ multiplier: 0.720001 })
    const scaled = scaleTieredPricingByMultiplier(base, 0.8, pricing)
    expect(scaled.processing_tiers?.batch.tiers?.[0]).toMatchObject({ up_to: 64_000, input_price_per_1m: 8 })
    expect(inferUniformTieredPricingMultiplier(base, scaled)).toBe(0.8)
  })

  it('infers a uniform multiplier and rejects non-uniform custom pricing', () => {
    const uniform = scaleTieredPricingByMultiplier(officialOpusPricing, 0.72)
    expect(inferUniformTieredPricingMultiplier(officialOpusPricing, uniform)).toBe(0.72)

    const custom = scaleTieredPricingByMultiplier(officialOpusPricing, 0.72)
    custom.tiers[0].cache_creation_price_per_1m = 14.4
    expect(inferUniformTieredPricingMultiplier(officialOpusPricing, custom)).toBeNull()
  })

  it('auto-matches official providers over non-official resellers and resolves alias bindings', () => {
    const autoMatched = resolveOfficialPricingContext(makeModel(), onlineCatalog)
    expect(autoMatched.status).toBe('matched')
    expect(autoMatched.multiplier).toBe(0.72)
    expect(autoMatched.source).toEqual({
      provider_id: 'anthropic',
      provider_name: 'Anthropic',
      model_id: 'claude-opus-5-5',
    })

    const aliasUnbound = resolveOfficialPricingContext(
      makeModel({ id: 'model-2', name: 'claude-opus-5-5-kiro' }),
      onlineCatalog,
    )
    expect(aliasUnbound.status).toBe('unbound')

    const aliasSource = buildMultiplierPricingSource(onlineCatalog[0], 'claude-opus-5-5-kiro')
    expect(aliasSource).toEqual({
      provider_id: 'anthropic',
      provider_name: 'Anthropic',
      model_id: 'claude-opus-5-5',
      model_name: 'Claude Opus 5.5',
    })

    const aliasBound = resolveOfficialPricingContext(
      makeModel({
        id: 'model-2',
        name: 'claude-opus-5-5-kiro',
        default_tiered_pricing: scaleTieredPricingByMultiplier(officialOpusPricing, 0.28),
        config: {
          models_dev_pricing_source: aliasSource,
        },
      }),
      onlineCatalog,
    )
    expect(aliasBound.status).toBe('matched')
    expect(aliasBound.multiplier).toBe(0.28)
    expect(aliasBound.matchedOnlineModel?.modelId).toBe('claude-opus-5-5')
  })

  it('retains the last bound price when only a different same-name model is available', () => {
    const source = buildMultiplierPricingSource(onlineCatalog[0], 'gpt-6-luna')
    const model = makeModel({
      name: 'gpt-6-luna',
      config: {
        models_dev_pricing_source: source,
        pricing_multiplier: { multiplier: 0.72, base_pricing: officialOpusPricing },
      },
    })
    const result = resolveOfficialPricingContext(model, onlineCatalog.slice(1))
    expect(result.matchedOnlineModel).toBeNull()
    expect(result.source).toEqual(source)
    expect(result.basePricing).toEqual(officialOpusPricing)
    expect(result.multiplier).toBe(0.72)
    model.config = { models_dev_pricing_source: source }
    expect(resolveOfficialPricingContext(model, onlineCatalog.slice(1)).basePricing).toBeNull()
  })

  it('ranks closest official models at the top and excludes non-official resellers', () => {
    const ranked = rankOfficialModelsForBinding(onlineCatalog, 'claude-opus-5-5-kiro', '')
    expect(ranked.map(item => `${item.providerId}:${item.modelId}`)).toEqual([
      'anthropic:claude-opus-5-5',
      'openai:gpt-6-luna',
    ])
  })

  it('parses and formats multiplier input cleanly', () => {
    expect(parsePriceMultiplierInput('0.8')).toBe(0.8)
    expect(parsePriceMultiplierInput(' 1.25x ')).toBe(1.25)
    expect(parsePriceMultiplierInput('0')).toBe(0)
    expect(parsePriceMultiplierInput('-0.5')).toBeNull()
    expect(parsePriceMultiplierInput('abc')).toBeNull()
    expect(parsePriceMultiplierInput('')).toBeNull()

    expect(formatPriceMultiplier(1)).toBe('1x')
    expect(formatPriceMultiplier(0.72)).toBe('0.72x')
    expect(formatPriceMultiplier(null)).toBe('-')
  })

  it('reconciles stored multiplier config when manual price edits diverge or align', () => {
    const configWithMultiplier = withPricingMultiplierConfig(
      { streaming: true },
      { multiplier: 0.72, base_pricing: officialOpusPricing },
    )

    const divergedPricing = scaleTieredPricingByMultiplier(officialOpusPricing, 0.72)
    divergedPricing.tiers[0].output_price_per_1m = 99
    const reconciledCustom = reconcilePricingMultiplierConfig(configWithMultiplier, divergedPricing)
    expect(reconciledCustom).toMatchObject({
      streaming: true,
      pricing_multiplier: {
        base_pricing: officialOpusPricing,
      },
    })
    expect((reconciledCustom?.pricing_multiplier as Record<string, unknown>)?.multiplier).toBeUndefined()

    const alignedPricing = scaleTieredPricingByMultiplier(officialOpusPricing, 1.5)
    const reconciledAligned = reconcilePricingMultiplierConfig(reconciledCustom, alignedPricing)
    expect((reconciledAligned?.pricing_multiplier as Record<string, unknown>)?.multiplier).toBe(1.5)
  })
})
