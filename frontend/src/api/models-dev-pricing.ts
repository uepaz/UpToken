import type { PricingTier, TieredPricingConfig } from './endpoints/types'

export interface ModelsDevTokenCost {
  input: number
  output: number
  reasoning?: number
  cache_read?: number
  cache_write?: number
  cache_write_1h?: number
  input_audio?: number
  output_audio?: number
}

export interface ModelsDevCostTier extends ModelsDevTokenCost {
  tier: {
    type: 'context'
    size: number
  }
}

export interface ModelsDevCost extends ModelsDevTokenCost {
  /** Legacy copy; `tiers` remains the authoritative source for exact boundaries. */
  context_over_200k?: ModelsDevTokenCost
  tiers?: ModelsDevCostTier[]
}

export type ModelsDevUnsupportedPricingField = 'reasoning' | 'input_audio' | 'output_audio'

const TOKEN_PRICE_FIELDS = [
  'input_price_per_1m',
  'output_price_per_1m',
  'cache_creation_price_per_1m',
  'cache_read_price_per_1m',
] as const
const PROCESSING_MODE_FALLBACK_KEYS = new Set(['fast', 'priority', 'ultrafast', 'flex', 'batch'])
const DEFAULT_PROCESSING_TIER_MULTIPLIER = 1

type ParsedTokenPrices = Pick<
  PricingTier,
  | 'input_price_per_1m'
  | 'output_price_per_1m'
  | 'cache_creation_price_per_1m'
  | 'cache_read_price_per_1m'
  | 'cache_ttl_pricing'
>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

const SPECIAL_PRICE_BASE_FIELDS: Array<{
  field: ModelsDevUnsupportedPricingField
  baseField: 'input' | 'output'
}> = [
  { field: 'reasoning', baseField: 'output' },
  { field: 'input_audio', baseField: 'input' },
  { field: 'output_audio', baseField: 'output' },
]

export function getModelsDevUnsupportedPricingFields(
  cost: unknown,
): ModelsDevUnsupportedPricingField[] {
  if (!isRecord(cost)) return []
  const unsupportedFields = new Set<ModelsDevUnsupportedPricingField>()
  const inspectPrices = (prices: Record<string, unknown>) => {
    for (const { field, baseField } of SPECIAL_PRICE_BASE_FIELDS) {
      const specialPrice = prices[field]
      if (specialPrice === undefined) continue
      const basePrice = prices[baseField]
      if (!isPrice(specialPrice) || !isPrice(basePrice) || specialPrice !== basePrice) {
        unsupportedFields.add(field)
      }
    }
  }

  inspectPrices(cost)
  if (Array.isArray(cost.tiers)) {
    for (const tier of cost.tiers) {
      if (isRecord(tier)) inspectPrices(tier)
    }
  }
  return [...unsupportedFields]
}

function parseTokenPrices(value: unknown): ParsedTokenPrices | null {
  if (!isRecord(value) || !isPrice(value.input) || !isPrice(value.output)) return null
  const cacheWrite = value.cache_write
  const cacheRead = value.cache_read

  const prices: ParsedTokenPrices = {
    input_price_per_1m: value.input,
    output_price_per_1m: value.output,
  }
  if (cacheWrite !== undefined) {
    if (!isPrice(cacheWrite)) return null
    prices.cache_creation_price_per_1m = cacheWrite
  }
  if (cacheRead !== undefined) {
    if (!isPrice(cacheRead)) return null
    prices.cache_read_price_per_1m = cacheRead
  }
  if (value.cache_write_1h !== undefined) {
    if (!isPrice(value.cache_write_1h)) return null
    prices.cache_ttl_pricing = [{ ttl_minutes: 60, cache_creation_price_per_1m: value.cache_write_1h }]
  }
  return prices
}

function parseContextTier(value: unknown, providerId: string): { size: number; prices: ParsedTokenPrices } | null {
  if (!isRecord(value)) return null
  const context = isRecord(value.when) && isRecord(value.when.context) ? value.when.context : null
  const tier = isRecord(value.tier) && value.tier.type === 'context' ? value.tier : null
  if (context && context.gt !== undefined && context.gte !== undefined) return null
  const boundary = context ? context.gt ?? context.gte : tier?.size
  if (typeof boundary !== 'number' || !Number.isSafeInteger(boundary) || boundary < 0) return null
  // V1 collapses gt and gte into size. The 272K OpenAI threshold is strictly greater.
  const exclusive = context ? context.gt !== undefined : providerId === 'openai' && boundary === 272_000
  const size = exclusive ? boundary + 1 : boundary
  const prices = parseTokenPrices(value)
  return prices && Number.isSafeInteger(size) ? { size, prices } : null
}

export function buildModelsDevTieredPricing(cost: unknown, providerId = 'openai'): TieredPricingConfig | null {
  if (getModelsDevUnsupportedPricingFields(cost).length > 0) return null
  const basePrices = parseTokenPrices(cost)
  if (!basePrices || !isRecord(cost)) return null

  const rawTiers = cost.tiers
  if (rawTiers !== undefined && !Array.isArray(rawTiers)) return null
  // The compatibility copy omits the exact starting boundary; importing it alone could underbill.
  if ((!Array.isArray(rawTiers) || rawTiers.length === 0) && cost.context_over_200k !== undefined) return null
  const contextTiers = (Array.isArray(rawTiers) ? rawTiers : []).map(tier => parseContextTier(tier, providerId))
  if (contextTiers.some(tier => tier === null)) return null

  const sortedTiers = contextTiers
    .filter((tier): tier is NonNullable<typeof tier> => tier !== null)
    .sort((a, b) => a.size - b.size)
  if (sortedTiers.some((tier, index) => index > 0 && tier.size === sortedTiers[index - 1].size)) {
    return null
  }

  const tiers: PricingTier[] = []
  if (sortedTiers[0]?.size !== 0) {
    tiers.push({
      ...basePrices,
      up_to: sortedTiers[0] ? sortedTiers[0].size - 1 : null,
    })
  }
  tiers.push(...sortedTiers.map((tier, index) => ({
    ...tier.prices,
    up_to: sortedTiers[index + 1] ? sortedTiers[index + 1].size - 1 : null,
  })))

  return { tiers }
}

function hourlyRate(tier: PricingTier) {
  return tier.cache_ttl_pricing?.find(rate => rate.ttl_minutes === 60)?.cache_creation_price_per_1m
}

// Preserve each field's own context premium. An omitted cache quote follows the input ratio.
function expandBaseRates(standard: PricingTier[], quote: PricingTier): PricingTier[] | null {
  const first = standard[0]
  const ratios = new Map<string, number>()
  for (const field of TOKEN_PRICE_FIELDS) {
    const base = first[field]
    const price = quote[field]
    if (price == null) continue
    if (base == null && field.startsWith('cache_')) continue
    if (base == null || base === 0) {
      if (price !== 0 || standard.some(band => (band[field] ?? 0) > 0)) return null
      continue
    }
    ratios.set(field, price / base)
  }
  const inputRatio = ratios.get('input_price_per_1m') ?? 1
  const writeRatio = ratios.get('cache_creation_price_per_1m') ?? inputRatio
  const baseHour = hourlyRate(first)
  const quotedHour = hourlyRate(quote)
  const tiers: PricingTier[] = []
  for (const band of standard) {
    const scaled = { ...band }
    for (const field of TOKEN_PRICE_FIELDS) {
      const value = band[field]
      const quoted = quote[field]
      // Cache rates without a Standard counterpart follow the input context premium.
      if (quoted != null && (first[field] == null || value == null)) {
        if (first.input_price_per_1m === 0) return null
        const price = quoted * band.input_price_per_1m / first.input_price_per_1m
        if (!isPrice(price)) return null
        scaled[field] = price
        continue
      }
      if (value == null) continue
      const price = value * (ratios.get(field) ?? inputRatio)
      if (!isPrice(price)) return null
      scaled[field] = price
    }
    const hour = hourlyRate(band)
    if (hour != null || quotedHour != null) {
      let price = (hour ?? 0) * writeRatio
      if (quotedHour != null) {
        if (hour != null && baseHour) price = hour * quotedHour / baseHour
        else if (first.input_price_per_1m > 0) price = quotedHour * band.input_price_per_1m / first.input_price_per_1m
        else return null
      }
      if (!isPrice(price)) return null
      scaled.cache_ttl_pricing = [{ ttl_minutes: 60, cache_creation_price_per_1m: price }]
    }
    tiers.push(scaled)
  }
  return tiers
}

function uniformPriceMultiplier(
  standard: TieredPricingConfig,
  processing: TieredPricingConfig,
): number | null {
  if (standard.tiers.length !== processing.tiers.length) return null

  let candidate: number | null = null
  for (const [index, standardTier] of standard.tiers.entries()) {
    const processingTier = processing.tiers[index]
    if (standardTier.up_to !== processingTier?.up_to) return null
    const pairs = TOKEN_PRICE_FIELDS.map(field => [standardTier[field], processingTier[field]])
    pairs.push([hourlyRate(standardTier), hourlyRate(processingTier)])
    for (const [standardPrice, processingPrice] of pairs) {
      if (standardPrice === undefined || processingPrice === undefined) {
        if (standardPrice !== processingPrice) return null
        continue
      }
      if (standardPrice === 0) {
        if (processingPrice !== 0) return null
        continue
      }

      const ratio = processingPrice / standardPrice
      if (!Number.isFinite(ratio) || ratio < 0) return null
      if (candidate === null) candidate = ratio
      if (Math.abs(processingPrice - standardPrice * candidate) > 1e-9) return null
    }
  }
  // A zero ratio from an imported experimental mode is a missing/default price marker,
  // not a free processing tier. Keep the tier on the Standard catalog so it remains billable.
  return candidate === 0 ? DEFAULT_PROCESSING_TIER_MULTIPLIER : candidate
}

export function resolveModelsDevTieredPricing(
  providerId: string,
  _modelId: string,
  cost: unknown,
  experimentalModes?: unknown,
): TieredPricingConfig | null {
  // Provider/model identities must never inject local prices over the fetched catalog.
  const standard = buildModelsDevTieredPricing(cost, providerId)
  if (!standard || !isRecord(experimentalModes)) return standard

  const processingTierEntries: Array<[string, NonNullable<TieredPricingConfig['processing_tiers']>[string]]> = []
  const seenProcessingTiers = new Set<string>()
  for (const [modeKey, rawMode] of Object.entries(experimentalModes)) {
    if (!isRecord(rawMode)) continue

    const provider = isRecord(rawMode.provider) ? rawMode.provider : null
    const body = provider && isRecord(provider.body) ? provider.body : null
    // Anthropic Fast is expressed with `speed=fast`. A provider body may also carry a
    // `service_tier` fact (commonly `default`/`standard`), but runtime settlement deliberately
    // gives Fast speed precedence, so catalog import must resolve the same processing-tier key.
    const mappedProcessingTier = typeof body?.speed === 'string'
      && body.speed.trim().toLowerCase() === 'fast'
      ? body.speed
      : typeof body?.service_tier === 'string'
        ? body.service_tier
        : null
    const normalizedModeKey = modeKey.trim().toLowerCase()
    const rawProcessingTier = mappedProcessingTier
      ?? (PROCESSING_MODE_FALLBACK_KEYS.has(normalizedModeKey) ? normalizedModeKey : '')
    const mode = rawProcessingTier.trim().toLowerCase()
    const processingTier = mode === 'fast' && providerId === 'openai' && body?.speed === undefined ? 'priority' : mode
    if (
      !processingTier
      || processingTier.length > 64
      || ['auto', 'default', 'standard'].includes(processingTier)
      || seenProcessingTiers.has(processingTier)
    ) {
      continue
    }

    let modePricing = buildModelsDevTieredPricing(rawMode.cost, providerId)
    if (!modePricing) continue
    if (modePricing.tiers.length === 1 && standard.tiers.length > 1 && PROCESSING_MODE_FALLBACK_KEYS.has(processingTier)) {
      const expanded = expandBaseRates(standard.tiers, modePricing.tiers[0])
      if (!expanded) return null
      modePricing = { tiers: expanded }
    }
    const multiplier = uniformPriceMultiplier(standard, modePricing)
    seenProcessingTiers.add(processingTier)
    processingTierEntries.push([processingTier, multiplier === null
      ? { tiers: modePricing.tiers }
      : { price_multiplier: multiplier }])
  }
  if (processingTierEntries.length === 0) return standard
  return {
    ...standard,
    processing_tiers: Object.fromEntries(processingTierEntries),
  }
}
