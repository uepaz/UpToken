import type { GlobalModelCreate, GlobalModelResponse, GlobalModelUpdate } from '@/api/global-models'
import type { PricingTier, TieredPricingConfig } from '@/api/endpoints/types'
import type { ModelsDevModelItem } from '@/api/models-dev'
import {
  getModelsDevPricingSourceFromConfig,
  matchesPricingSource,
  onlinePricingKey,
  pricingSourceKey,
  type ModelsDevPricingSource,
} from '../composables/useModelsDevPricingSources'
import { processingTierHasExplicitPricingData } from '../utils/tiered-pricing-editor'

export const FAST_PRICING_KEYS = ['fast', 'priority', 'ultrafast'] as const

export function fastPriceMultiplier(
  pricing: TieredPricingConfig | null | undefined,
  key: typeof FAST_PRICING_KEYS[number],
): number | undefined {
  const tier = pricing?.processing_tiers?.[key]
  const multiplier = tier?.price_multiplier
  if (!tier || processingTierHasExplicitPricingData(tier)) return undefined
  return typeof multiplier === 'number' && Number.isFinite(multiplier) && multiplier >= 0
    ? multiplier
    : undefined
}

// Keep manual Fast prices. Matching the prior official snapshot permits a normal refresh.
export function withCurrentFastMultipliers(
  pricing: TieredPricingConfig,
  current: TieredPricingConfig | null | undefined,
  previousOfficial?: TieredPricingConfig | null,
): TieredPricingConfig {
  let result = pricing
  for (const key of FAST_PRICING_KEYS) {
    const existing = current?.processing_tiers?.[key]
    if (!existing) continue
    const prior = previousOfficial?.processing_tiers?.[key]
    if (prior && JSON.stringify(normalizeJsonValue(existing)) === JSON.stringify(normalizeJsonValue(prior))) continue
    if (!processingTierHasExplicitPricingData(existing) && fastPriceMultiplier(current, key) === undefined) continue
    result = {
      ...result,
      processing_tiers: {
        ...result.processing_tiers,
        [key]: JSON.parse(JSON.stringify(existing)),
      },
    }
  }
  return result
}

export const EMBEDDING_API_FORMATS = [
  'openai:embedding',
  'gemini:embedding',
  'jina:embedding',
  'doubao:embedding',
  'aliyun:multimodal_embedding',
] as const

export const RERANK_API_FORMATS = [
  'openai:rerank',
  'jina:rerank',
] as const

export interface GlobalModelFormPayloadState {
  name: string
  display_name: string
  default_price_per_request?: number
  supported_capabilities?: string[]
  config?: Record<string, unknown>
  is_active?: boolean
}

export function cloneTieredPricingConfig(
  pricing: TieredPricingConfig,
): TieredPricingConfig {
  // Presets live inside a Vue ref and can therefore be reactive proxies, which
  // structuredClone cannot clone directly. Pricing configs are JSON payloads.
  return JSON.parse(JSON.stringify(pricing)) as TieredPricingConfig
}

// Match tiers by position. Different counts have no one-to-one mapping.
function copyBounds(target: PricingTier[] | undefined, current: PricingTier[] | undefined) {
  if (!target || !current || target.length !== current.length) return
  target.forEach((tier, index) => { tier.up_to = current[index].up_to })
}

export function clonePricingWithCurrentBounds(
  pricing: TieredPricingConfig,
  current?: TieredPricingConfig | null,
): TieredPricingConfig {
  const next = cloneTieredPricingConfig(pricing)
  if (!current) return next
  copyBounds(next.tiers, current.tiers)
  for (const [key, overlay] of Object.entries(next.processing_tiers ?? {})) {
    copyBounds(overlay?.tiers, current.processing_tiers?.[key]?.tiers)
  }
  return next
}

export function pricingForSourceSync(
  model: GlobalModelResponse,
  onlineModel: ModelsDevModelItem,
  previousOfficial?: TieredPricingConfig | null,
  current: TieredPricingConfig | null = model.default_tiered_pricing,
) {
  const officialPricing = onlineModel.tieredPricing
  if (!officialPricing?.tiers?.length) return null
  const source = getModelsDevPricingSourceFromConfig(model.config)
  const sameSource = source && matchesPricingSource(onlineModel, source, model.name)
  const next = clonePricingWithCurrentBounds(officialPricing, sameSource ? current : null)
  return { officialPricing, pricing: withCurrentFastMultipliers(next, current, previousOfficial) }
}

export function findGlobalModelByName<T extends { name: string }>(
  models: T[],
  modelName: string,
): T | undefined {
  const normalizedName = modelName.trim().toLowerCase()
  return models.find(model => model.name.trim().toLowerCase() === normalizedName)
}

function normalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeJsonValue)
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, entryValue]) => entryValue !== undefined)
        .sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey))
        .map(([key, entryValue]) => [key, normalizeJsonValue(entryValue)]),
    )
  }
  return value
}

export function tieredPricingConfigsEqual(
  currentPricing: TieredPricingConfig | null | undefined,
  onlinePricing: TieredPricingConfig | null | undefined,
): boolean {
  return JSON.stringify(normalizeJsonValue(currentPricing ?? null))
    === JSON.stringify(normalizeJsonValue(onlinePricing ?? null))
}

export interface GlobalModelPriceSyncEntry {
  model: GlobalModelResponse
  onlineModel: ModelsDevModelItem
}

export interface GlobalModelPriceSyncPlan {
  syncable: GlobalModelPriceSyncEntry[]
  unchanged: GlobalModelPriceSyncEntry[]
  unsupported: GlobalModelPriceSyncEntry[]
  unavailable: GlobalModelResponse[]
}

export function buildGlobalModelPriceSyncPlan(
  models: GlobalModelResponse[],
  onlineModels: ModelsDevModelItem[],
  pricingSources?: ReadonlyMap<string, ModelsDevPricingSource>,
  previousPricing?: (model: GlobalModelResponse) => TieredPricingConfig | null,
): GlobalModelPriceSyncPlan {
  const onlineModelsByName = new Map<string, ModelsDevModelItem>()
  const onlineModelsBySource = new Map<string, ModelsDevModelItem>()
  for (const onlineModel of onlineModels) {
    const normalizedName = onlineModel.modelId.trim().toLowerCase()
    if (!onlineModelsByName.has(normalizedName)) {
      onlineModelsByName.set(normalizedName, onlineModel)
    }
    onlineModelsBySource.set(onlinePricingKey(onlineModel), onlineModel)
  }

  const plan: GlobalModelPriceSyncPlan = {
    syncable: [],
    unchanged: [],
    unsupported: [],
    unavailable: [],
  }
  for (const model of models) {
    const source = pricingSources?.get(model.id)
    const onlineModel = pricingSources
      ? source
        ? onlineModelsBySource.get(pricingSourceKey(source.provider_id, source.model_id || model.name))
        : undefined
      : onlineModelsByName.get(model.name.trim().toLowerCase())
    if (onlineModel?.pricingUnsupportedFields?.length) {
      plan.unsupported.push({ model, onlineModel })
    } else if (!onlineModel?.tieredPricing?.tiers.length || onlineModel.deprecated) {
      plan.unavailable.push(model)
    } else if (tieredPricingConfigsEqual(
      model.default_tiered_pricing,
      pricingForSourceSync(model, onlineModel, previousPricing?.(model))?.pricing,
    )) {
      plan.unchanged.push({ model, onlineModel })
    } else {
      plan.syncable.push({ model, onlineModel })
    }
  }
  return plan
}

function cleanGlobalModelConfig(form: GlobalModelFormPayloadState): Record<string, unknown> | undefined {
  return form.config && Object.keys(form.config).length > 0 ? form.config : undefined
}

export function buildGlobalModelCreatePayload(
  form: GlobalModelFormPayloadState,
  defaultTieredPricing: TieredPricingConfig,
): GlobalModelCreate {
  return {
    name: form.name ?? '',
    display_name: form.display_name ?? '',
    config: cleanGlobalModelConfig(form),
    default_price_per_request: form.default_price_per_request ?? undefined,
    default_tiered_pricing: defaultTieredPricing,
    supported_capabilities: form.supported_capabilities?.length ? form.supported_capabilities : undefined,
    is_active: form.is_active,
  }
}

export function buildGlobalModelUpdatePayload(
  form: GlobalModelFormPayloadState,
  defaultTieredPricing: TieredPricingConfig,
): GlobalModelUpdate {
  return {
    display_name: form.display_name,
    config: cleanGlobalModelConfig(form) || null,
    default_price_per_request: form.default_price_per_request ?? null,
    default_tiered_pricing: defaultTieredPricing,
    supported_capabilities: form.supported_capabilities?.length ? form.supported_capabilities : null,
    is_active: form.is_active,
  }
}
