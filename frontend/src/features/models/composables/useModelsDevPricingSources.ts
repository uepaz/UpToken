import { ref } from 'vue'
import type { ModelsDevModelItem } from '@/api/models-dev'

export interface ModelsDevPricingSource {
  provider_id: string
  provider_name: string
  model_id?: string
  model_name?: string
}

export const MODELS_DEV_PRICING_SOURCE_CONFIG_KEY = 'models_dev_pricing_source'

export function pricingSourceKey(providerId: string, modelId: string): string {
  return JSON.stringify([providerId.trim().toLowerCase(), modelId.trim().toLowerCase()])
}

export function onlinePricingKey(item: ModelsDevModelItem): string {
  return pricingSourceKey(item.providerId, item.modelId)
}

export function matchesPricingSource(
  item: ModelsDevModelItem,
  source: ModelsDevPricingSource,
  localModelName: string,
): boolean {
  return onlinePricingKey(item) === pricingSourceKey(source.provider_id, source.model_id || localModelName)
}

interface StoredModelsDevPricingSources {
  version: 1
  models: Record<string, ModelsDevPricingSource>
}

const STORAGE_KEY = 'aether:models-dev-pricing-sources:v1'
const LEGACY_STORAGE_KEY = 'aether:models-dev-pricing-preferences:v1'
const sources = ref<Record<string, ModelsDevPricingSource>>({})

function normalizePricingSource(value: unknown): ModelsDevPricingSource | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const source = value as Partial<ModelsDevPricingSource>
  const providerId = typeof source.provider_id === 'string' ? source.provider_id.trim() : ''
  const providerName = typeof source.provider_name === 'string' ? source.provider_name.trim() : ''
  if (!providerId) return null
  const normalized: ModelsDevPricingSource = {
    provider_id: providerId,
    provider_name: providerName || providerId,
  }
  const modelId = typeof source.model_id === 'string' ? source.model_id.trim() : ''
  if (modelId) {
    normalized.model_id = modelId
    const modelName = typeof source.model_name === 'string' ? source.model_name.trim() : ''
    if (modelName) {
      normalized.model_name = modelName
    }
  }
  return normalized
}

/**
 * Reads the shared price-source record persisted with global_models.config.
 * localStorage remains only as a migration fallback for records created by
 * older Aether builds.
 */
export function getModelsDevPricingSourceFromConfig(
  config: Record<string, unknown> | null | undefined,
): ModelsDevPricingSource | null {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return null
  return normalizePricingSource(config[MODELS_DEV_PRICING_SOURCE_CONFIG_KEY])
}

export function withModelsDevPricingSource(
  config: Record<string, unknown> | null | undefined,
  source: ModelsDevPricingSource,
): Record<string, unknown> {
  const normalizedSource = normalizePricingSource(source)
  if (!normalizedSource) return { ...(config ?? {}) }
  return {
    ...(config ?? {}),
    [MODELS_DEV_PRICING_SOURCE_CONFIG_KEY]: normalizedSource,
  }
}

export function modelsDevPricingSourcesEqual(
  left: ModelsDevPricingSource | null | undefined,
  right: ModelsDevPricingSource | null | undefined,
): boolean {
  if (!left || !right) return !left && !right
  return pricingSourceKey(left.provider_id, left.model_id ?? '') === pricingSourceKey(right.provider_id, right.model_id ?? '')
}

export function pricingSourceNeedsUpdate(
  config: Record<string, unknown> | null | undefined,
  source: ModelsDevPricingSource,
): boolean {
  const saved = getModelsDevPricingSourceFromConfig(config)
  return !modelsDevPricingSourcesEqual(saved, source) || saved?.provider_name !== source.provider_name
}

function parseStoredSources(key: string): Record<string, ModelsDevPricingSource> | null {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || 'null') as unknown
    if (!stored || typeof stored !== 'object') return null
    const document = stored as Partial<StoredModelsDevPricingSources>
    if (document.version !== 1 || !document.models || typeof document.models !== 'object') return null

    const validSources: Record<string, ModelsDevPricingSource> = {}
    for (const [modelId, value] of Object.entries(document.models)) {
      const source = normalizePricingSource(value)
      if (source) validSources[modelId] = source
    }
    return validSources
  } catch {
    return null
  }
}

function writeStoredSources(value: Record<string, ModelsDevPricingSource>): boolean {
  try {
    const document: StoredModelsDevPricingSources = {
      version: 1,
      models: value,
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(document))
    return true
  } catch {
    return false
  }
}

function readStoredSources(): Record<string, ModelsDevPricingSource> {
  if (typeof localStorage === 'undefined') return {}

  const currentSources = parseStoredSources(STORAGE_KEY)
  if (currentSources) {
    localStorage.removeItem(LEGACY_STORAGE_KEY)
    return currentSources
  }

  const legacySources = parseStoredSources(LEGACY_STORAGE_KEY)
  if (legacySources && writeStoredSources(legacySources)) {
    localStorage.removeItem(LEGACY_STORAGE_KEY)
  }
  return legacySources ?? {}
}

export function useModelsDevPricingSources() {
  sources.value = readStoredSources()

  function getLocalSource(modelId: string): ModelsDevPricingSource | null {
    return sources.value[modelId] ?? null
  }

  function getSource(
    modelId: string,
    config?: Record<string, unknown> | null,
  ): ModelsDevPricingSource | null {
    return getModelsDevPricingSourceFromConfig(config) ?? getLocalSource(modelId)
  }

  function setSource(modelId: string, source: ModelsDevPricingSource) {
    const normalizedSource = normalizePricingSource(source)
    if (!normalizedSource) return
    const nextSources = {
      ...sources.value,
      [modelId]: normalizedSource,
    }
    sources.value = nextSources
    writeStoredSources(nextSources)
  }

  return {
    getSource,
    getLocalSource,
    setSource,
  }
}
