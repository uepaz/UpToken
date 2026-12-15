import type {
  CacheTTLPricing,
  GlobalModelResponse,
  PricingTier,
  ProcessingTierPricingConfig,
  TieredPricingConfig,
} from '@/api/endpoints/types'
import type { ModelsDevModelItem } from '@/api/models-dev'
import { cloneTieredPricingConfig, withCurrentFastMultipliers } from '../components/global-model-form-helpers'
import {
  getModelsDevPricingSourceFromConfig,
  matchesPricingSource,
  withModelsDevPricingSource,
  type ModelsDevPricingSource,
} from '../composables/useModelsDevPricingSources'
import { roundTierPrice } from './tiered-pricing-multipliers'

export const PRICING_MULTIPLIER_CONFIG_KEY = 'pricing_multiplier'

export interface ModelPricingMultiplierConfig {
  multiplier?: number
  base_pricing: TieredPricingConfig
  updated_at?: string
}

export type ResolvedModelMultiplierStatus = 'matched' | 'custom' | 'unbound'

export interface ResolvedOfficialPricingContext {
  status: ResolvedModelMultiplierStatus
  multiplier: number | null
  basePricing: TieredPricingConfig | null
  source: ModelsDevPricingSource | null
  matchedOnlineModel: ModelsDevModelItem | null
}

const PROVIDER_PRIORITY_KEYWORDS = [
  ['anthropic', 'claude'],
  ['openai'],
  ['google', 'gemini'],
]

const TOKEN_PRICE_FIELDS = [
  'input_price_per_1m',
  'output_price_per_1m',
  'cache_creation_price_per_1m',
  'cache_read_price_per_1m',
] as const

const IMAGE_PRICING_FIELDS = [
  'image_output_prices',
  'image_output_price_default',
  'image_output_price_ranges',
] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isNonNegativeFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function normalizeId(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase()
}

function hasUsableTiers(pricing: unknown): pricing is TieredPricingConfig {
  if (!isRecord(pricing) || !Array.isArray(pricing.tiers) || pricing.tiers.length === 0) {
    return false
  }
  return pricing.tiers.every(tier => (
    isRecord(tier)
    && (tier.up_to === null || (typeof tier.up_to === 'number' && Number.isFinite(tier.up_to)))
    && isNonNegativeFiniteNumber(tier.input_price_per_1m)
    && isNonNegativeFiniteNumber(tier.output_price_per_1m)
  ))
}

export function isEligibleOfficialPricingModel(item: ModelsDevModelItem): boolean {
  return !item.deprecated && !item.pricingUnsupportedFields?.length && hasUsableTiers(item.tieredPricing)
}

export function getPricingMultiplierConfig(
  config: Record<string, unknown> | null | undefined,
): ModelPricingMultiplierConfig | null {
  if (!isRecord(config)) return null
  const raw = config[PRICING_MULTIPLIER_CONFIG_KEY]
  if (!isRecord(raw) || !hasUsableTiers(raw.base_pricing)) return null

  const result: ModelPricingMultiplierConfig = {
    base_pricing: cloneTieredPricingConfig(raw.base_pricing),
  }
  if (isNonNegativeFiniteNumber(raw.multiplier)) {
    result.multiplier = raw.multiplier
  }
  if (typeof raw.updated_at === 'string' && raw.updated_at.trim()) {
    result.updated_at = raw.updated_at.trim()
  }
  return result
}

export function withPricingMultiplierConfig(
  config: Record<string, unknown> | null | undefined,
  multiplierConfig: ModelPricingMultiplierConfig | null,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...(config ?? {}) }
  if (!multiplierConfig || !hasUsableTiers(multiplierConfig.base_pricing)) {
    delete next[PRICING_MULTIPLIER_CONFIG_KEY]
    return next
  }

  const stored: ModelPricingMultiplierConfig = {
    base_pricing: cloneTieredPricingConfig(multiplierConfig.base_pricing),
  }
  if (isNonNegativeFiniteNumber(multiplierConfig.multiplier)) {
    stored.multiplier = normalizeMultiplierPrecision(multiplierConfig.multiplier)
  }
  if (multiplierConfig.updated_at) {
    stored.updated_at = multiplierConfig.updated_at
  }
  next[PRICING_MULTIPLIER_CONFIG_KEY] = stored
  return next
}

export function normalizeMultiplierPrecision(multiplier: number): number {
  if (!Number.isFinite(multiplier) || multiplier < 0) return 0
  return Number.parseFloat(multiplier.toFixed(6))
}

export function formatPriceMultiplierNumber(multiplier: number): string {
  if (!Number.isFinite(multiplier) || multiplier < 0) return ''
  return String(Number.parseFloat(multiplier.toFixed(4)))
}

export function formatPriceMultiplier(multiplier: number | null | undefined): string {
  if (multiplier == null || !Number.isFinite(multiplier) || multiplier < 0) return '-'
  return `${formatPriceMultiplierNumber(multiplier)}x`
}

export function parsePriceMultiplierInput(raw: string | number): number | null {
  const text = String(raw ?? '').trim().replace(/[xX×]$/, '').trim()
  if (!text) return null
  const value = Number(text)
  if (!Number.isFinite(value) || value < 0) return null
  return normalizeMultiplierPrecision(value)
}

function scaleCacheTtlPricing(
  entries: CacheTTLPricing[] | undefined,
  multiplier: number,
): CacheTTLPricing[] | undefined {
  if (!Array.isArray(entries)) return undefined
  return entries.map(entry => {
    const scaled: CacheTTLPricing = {
      ...entry,
      cache_creation_price_per_1m: roundTierPrice(entry.cache_creation_price_per_1m * multiplier),
    }
    if (isNonNegativeFiniteNumber(entry.cache_read_price_per_1m)) {
      scaled.cache_read_price_per_1m = roundTierPrice(entry.cache_read_price_per_1m * multiplier)
    }
    return scaled
  })
}

function scalePricingTiers(tiers: PricingTier[], multiplier: number): PricingTier[] {
  return tiers.map(tier => {
    const scaled: PricingTier = {
      ...tier,
      input_price_per_1m: roundTierPrice(tier.input_price_per_1m * multiplier),
      output_price_per_1m: roundTierPrice(tier.output_price_per_1m * multiplier),
    }
    if (isNonNegativeFiniteNumber(tier.cache_creation_price_per_1m)) {
      scaled.cache_creation_price_per_1m = roundTierPrice(tier.cache_creation_price_per_1m * multiplier)
    }
    if (isNonNegativeFiniteNumber(tier.cache_read_price_per_1m)) {
      scaled.cache_read_price_per_1m = roundTierPrice(tier.cache_read_price_per_1m * multiplier)
    }
    if (Array.isArray(tier.cache_ttl_pricing)) {
      scaled.cache_ttl_pricing = scaleCacheTtlPricing(tier.cache_ttl_pricing, multiplier)
    }
    return scaled
  })
}

function scaleProcessingTierConfig(
  tierConfig: ProcessingTierPricingConfig,
  multiplier: number,
): ProcessingTierPricingConfig {
  const next: ProcessingTierPricingConfig = { ...tierConfig }
  // Relative price_multiplier stays unchanged because Standard tiers are already scaled.
  if (Array.isArray(tierConfig.tiers) && tierConfig.tiers.length > 0) {
    next.tiers = scalePricingTiers(tierConfig.tiers, multiplier)
  }
  return next
}

/**
 * Scales an official TieredPricingConfig by the given multiplier while keeping
 * tier upper bounds (`up_to`), relative `processing_tiers.*.price_multiplier`,
 * and any existing image-output pricing fields intact.
 */
export function scaleTieredPricingByMultiplier(
  basePricing: TieredPricingConfig,
  multiplier: number,
  currentPricing?: TieredPricingConfig | null,
  previousPricing?: TieredPricingConfig | null,
): TieredPricingConfig {
  const normalizedMultiplier = normalizeMultiplierPrecision(multiplier)
  const cloned = cloneTieredPricingConfig(basePricing)
  const scaled: TieredPricingConfig = {
    ...cloned,
    tiers: scalePricingTiers(cloned.tiers, normalizedMultiplier),
  }

  if (cloned.processing_tiers && isRecord(cloned.processing_tiers)) {
    const nextProcessingTiers: Record<string, ProcessingTierPricingConfig> = {}
    for (const [key, config] of Object.entries(cloned.processing_tiers)) {
      if (!isRecord(config)) continue
      nextProcessingTiers[key] = scaleProcessingTierConfig(config, normalizedMultiplier)
    }
    scaled.processing_tiers = nextProcessingTiers
  }

  // Preserve image pricing configured on the current model if the official token catalog omits it.
  if (currentPricing) {
    for (const field of IMAGE_PRICING_FIELDS) {
      if (scaled[field] === undefined && currentPricing[field] !== undefined) {
        scaled[field] = JSON.parse(JSON.stringify(currentPricing[field]))
      }
    }
  }

  return withCurrentFastMultipliers(scaled, currentPricing, previousPricing ?? basePricing)
}

export function previousOfficialPricing(model: GlobalModelResponse): TieredPricingConfig | null {
  const stored = getPricingMultiplierConfig(model.config)
  if (!stored) return null
  return scaleTieredPricingByMultiplier(stored.base_pricing, stored.multiplier ?? 1)
}

function priceMatchesWithinTolerance(expected: number, actual: number): boolean {
  const tolerance = Math.max(1e-5, Math.abs(expected) * 1e-4)
  return Math.abs(actual - expected) <= tolerance
}

function collectTierPricePairs(
  baseTiers: PricingTier[],
  currentTiers: PricingTier[],
): Array<[number, number]> | null {
  if (baseTiers.length !== currentTiers.length || baseTiers.length === 0) return null
  const pairs: Array<[number, number]> = []

  for (let index = 0; index < baseTiers.length; index += 1) {
    const baseTier = baseTiers[index]
    const currentTier = currentTiers[index]
    if ((baseTier.up_to ?? null) !== (currentTier.up_to ?? null)) return null

    for (const field of TOKEN_PRICE_FIELDS) {
      const baseValue = baseTier[field]
      const currentValue = currentTier[field]
      if (baseValue === undefined && currentValue === undefined) continue
      if (!isNonNegativeFiniteNumber(baseValue) || !isNonNegativeFiniteNumber(currentValue)) {
        return null
      }
      pairs.push([baseValue, currentValue])
    }

    const baseTtl = baseTier.cache_ttl_pricing ?? []
    const currentTtl = currentTier.cache_ttl_pricing ?? []
    if (baseTtl.length !== currentTtl.length) return null
    for (const baseEntry of baseTtl) {
      const currentEntry = currentTtl.find(item => item.ttl_minutes === baseEntry.ttl_minutes)
      if (!currentEntry) return null
      pairs.push([baseEntry.cache_creation_price_per_1m, currentEntry.cache_creation_price_per_1m])
      if (baseEntry.cache_read_price_per_1m !== undefined || currentEntry.cache_read_price_per_1m !== undefined) {
        if (
          !isNonNegativeFiniteNumber(baseEntry.cache_read_price_per_1m)
          || !isNonNegativeFiniteNumber(currentEntry.cache_read_price_per_1m)
        ) {
          return null
        }
        pairs.push([baseEntry.cache_read_price_per_1m, currentEntry.cache_read_price_per_1m])
      }
    }
  }

  return pairs
}

function collectAllPricePairs(
  basePricing: TieredPricingConfig,
  currentPricing: TieredPricingConfig,
): Array<[number, number]> | null {
  const pairs = collectTierPricePairs(basePricing.tiers, currentPricing.tiers)
  if (!pairs) return null

  const baseProc = basePricing.processing_tiers ?? {}
  const currentProc = currentPricing.processing_tiers ?? {}
  for (const [key, baseConfig] of Object.entries(baseProc)) {
    const currentConfig = currentProc[key]
    if (!currentConfig || key === 'priority' || key === 'fast' || key === 'ultrafast') continue
    if (Array.isArray(baseConfig.tiers) && baseConfig.tiers.length > 0) {
      if (!Array.isArray(currentConfig.tiers)) return null
      const procPairs = collectTierPricePairs(baseConfig.tiers, currentConfig.tiers)
      if (!procPairs) return null
      pairs.push(...procPairs)
    }
  }

  return pairs
}

/**
 * Infers a single uniform multiplier if `currentPricing` equals `basePricing * k`
 * across all token tiers within floating-point tolerance; returns `null` otherwise.
 */
export function inferUniformTieredPricingMultiplier(
  basePricing: TieredPricingConfig | null | undefined,
  currentPricing: TieredPricingConfig | null | undefined,
): number | null {
  if (!hasUsableTiers(basePricing) || !hasUsableTiers(currentPricing)) return null
  const pairs = collectAllPricePairs(basePricing, currentPricing)
  if (!pairs) return null

  let candidate: number | null = null
  for (const [baseValue, currentValue] of pairs) {
    if (baseValue === 0) {
      if (!priceMatchesWithinTolerance(0, currentValue)) return null
      continue
    }
    const ratio = currentValue / baseValue
    if (!Number.isFinite(ratio) || ratio < 0) return null
    if (candidate === null) {
      candidate = ratio
    } else if (!priceMatchesWithinTolerance(baseValue * candidate, currentValue)) {
      return null
    }
  }

  if (candidate === null) return null

  // Prefer cleaner 4-decimal representation when it reproduces all prices within tolerance.
  const rounded4 = Number.parseFloat(candidate.toFixed(4))
  const matchesRounded4 = pairs.every(([baseValue, currentValue]) => (
    priceMatchesWithinTolerance(roundTierPrice(baseValue * rounded4), currentValue)
  ))
  return matchesRounded4 ? rounded4 : normalizeMultiplierPrecision(candidate)
}

function getProviderPriorityScore(item: ModelsDevModelItem): number {
  const text = `${item.providerId} ${item.providerName}`.toLowerCase()
  const idx = PROVIDER_PRIORITY_KEYWORDS.findIndex(keywords => (
    keywords.some(keyword => text.includes(keyword))
  ))
  return idx === -1 ? PROVIDER_PRIORITY_KEYWORDS.length : idx
}

export function findMatchingOfficialOnlineModel(
  model: Pick<GlobalModelResponse, 'id' | 'name' | 'config'>,
  onlineModels: ModelsDevModelItem[],
  storedSource?: ModelsDevPricingSource | null,
): ModelsDevModelItem | null {
  const eligible = onlineModels.filter(isEligibleOfficialPricingModel)
  if (eligible.length === 0) return null

  const effectiveSource = storedSource ?? getModelsDevPricingSourceFromConfig(model.config)
  if (effectiveSource?.provider_id) {
    // A missing binding must fall back to its saved base, even if the local name matches another model.
    return eligible.find(item => matchesPricingSource(item, effectiveSource, model.name)) ?? null
  }

  const normalizedModelName = normalizeId(model.name)
  const exactOfficialMatches = eligible
    .filter(item => item.official !== false && normalizeId(item.modelId) === normalizedModelName)
    .sort((left, right) => (
      getProviderPriorityScore(left) - getProviderPriorityScore(right)
      || left.providerName.localeCompare(right.providerName)
    ))

  return exactOfficialMatches[0] ?? null
}

export function buildMultiplierPricingSource(
  onlineModel: ModelsDevModelItem,
  localModelName: string,
): ModelsDevPricingSource {
  const source: ModelsDevPricingSource = {
    provider_id: onlineModel.providerId,
    provider_name: onlineModel.providerName,
    model_id: onlineModel.modelId,
  }
  if (normalizeId(onlineModel.modelId) !== normalizeId(localModelName)) {
    source.model_name = onlineModel.modelName
  }
  return source
}

export function withSyncedPricingSource(
  config: Record<string, unknown> | null | undefined,
  source: ModelsDevPricingSource,
  pricing: TieredPricingConfig,
): Record<string, unknown> {
  return withPricingMultiplierConfig(withModelsDevPricingSource(config, source), {
    multiplier: 1,
    base_pricing: pricing,
    updated_at: new Date().toISOString(),
  })
}

export function resolveOfficialPricingContext(
  model: GlobalModelResponse,
  onlineModels: ModelsDevModelItem[],
  storedSource?: ModelsDevPricingSource | null,
): ResolvedOfficialPricingContext {
  const effectiveSource = storedSource ?? getModelsDevPricingSourceFromConfig(model.config)
  const storedMultiplierConfig = getPricingMultiplierConfig(model.config)
  const matchedOnlineModel = findMatchingOfficialOnlineModel(model, onlineModels, effectiveSource)

  const basePricing = matchedOnlineModel?.tieredPricing
    ?? storedMultiplierConfig?.base_pricing
    ?? null

  if (!basePricing) {
    return {
      status: 'unbound',
      multiplier: null,
      basePricing: null,
      source: effectiveSource,
      matchedOnlineModel: null,
    }
  }

  const resolvedSource: ModelsDevPricingSource | null = matchedOnlineModel
    ? buildMultiplierPricingSource(matchedOnlineModel, model.name)
    : effectiveSource

  // Verify stored multiplier still reproduces the actual prices; otherwise infer truthfully.
  if (
    storedMultiplierConfig?.multiplier !== undefined
    && hasUsableTiers(model.default_tiered_pricing)
  ) {
    const expected = scaleTieredPricingByMultiplier(
      basePricing,
      storedMultiplierConfig.multiplier,
      model.default_tiered_pricing,
    )
    const pairs = collectAllPricePairs(expected, model.default_tiered_pricing)
    if (pairs && pairs.every(([expectedVal, actualVal]) => priceMatchesWithinTolerance(expectedVal, actualVal))) {
      return {
        status: 'matched',
        multiplier: storedMultiplierConfig.multiplier,
        basePricing,
        source: resolvedSource,
        matchedOnlineModel,
      }
    }
  }

  const inferred = inferUniformTieredPricingMultiplier(basePricing, model.default_tiered_pricing)
  if (inferred !== null) {
    return {
      status: 'matched',
      multiplier: inferred,
      basePricing,
      source: resolvedSource,
      matchedOnlineModel,
    }
  }

  return {
    status: 'custom',
    multiplier: null,
    basePricing,
    source: resolvedSource,
    matchedOnlineModel,
  }
}

/**
 * Reconciles `config.pricing_multiplier` after manual edits to `default_tiered_pricing`
 * so a stale multiplier value is never retained when prices diverge from the official base.
 */
export function reconcilePricingMultiplierConfig(
  config: Record<string, unknown> | null | undefined,
  currentPricing: TieredPricingConfig | null | undefined,
): Record<string, unknown> | undefined {
  if (!config) return undefined
  const stored = getPricingMultiplierConfig(config)
  if (!stored) return config

  const inferred = inferUniformTieredPricingMultiplier(stored.base_pricing, currentPricing)
  return withPricingMultiplierConfig(config, {
    base_pricing: stored.base_pricing,
    ...(inferred !== null ? { multiplier: inferred } : {}),
    updated_at: new Date().toISOString(),
  })
}

function tokenizeModelName(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(token => token.length > 0)
}

function similarityScore(localModelName: string, candidate: ModelsDevModelItem): number {
  const localNorm = normalizeId(localModelName)
  const candidateId = normalizeId(candidate.modelId)
  if (!localNorm || !candidateId) return 0
  if (localNorm === candidateId) return 100
  if (localNorm.startsWith(candidateId) || candidateId.startsWith(localNorm)) return 80
  if (localNorm.includes(candidateId) || candidateId.includes(localNorm)) return 65

  const localTokens = new Set(tokenizeModelName(localNorm))
  const candidateTokens = tokenizeModelName(candidateId)
  if (localTokens.size === 0 || candidateTokens.length === 0) return 0

  let overlap = 0
  for (const token of candidateTokens) {
    if (localTokens.has(token)) overlap += 1
  }
  return overlap > 0 ? Math.round((overlap / Math.max(localTokens.size, candidateTokens.length)) * 50) : 0
}

/**
 * Filters and ranks eligible official `models.dev` models for binding to a local model.
 * Closest matches to `localModelName` float to the top so alias models like
 * `claude-opus-5-5-kiro` immediately suggest `claude-opus-5-5`.
 */
export function rankOfficialModelsForBinding(
  onlineModels: ModelsDevModelItem[],
  localModelName: string,
  searchQuery: string,
  limit = 60,
): ModelsDevModelItem[] {
  const keywords = searchQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)

  // Only list official models (`official !== false`) to strictly honor official pricing.
  let candidates = onlineModels.filter(item => (
    isEligibleOfficialPricingModel(item)
    && item.official !== false
  ))

  if (keywords.length > 0) {
    candidates = candidates.filter(item => {
      const searchable = `${item.providerId} ${item.providerName} ${item.modelId} ${item.modelName} ${item.family ?? ''}`.toLowerCase()
      return keywords.every(keyword => searchable.includes(keyword))
    })
  }

  return [...candidates]
    .sort((left, right) => {
      const scoreDiff = similarityScore(localModelName, right) - similarityScore(localModelName, left)
      if (scoreDiff !== 0) return scoreDiff

      const priorityDiff = getProviderPriorityScore(left) - getProviderPriorityScore(right)
      if (priorityDiff !== 0) return priorityDiff

      const leftDate = left.releaseDate ? new Date(left.releaseDate).getTime() : 0
      const rightDate = right.releaseDate ? new Date(right.releaseDate).getTime() : 0
      if (leftDate !== rightDate) return rightDate - leftDate

      return left.modelId.localeCompare(right.modelId)
    })
    .slice(0, limit)
}
