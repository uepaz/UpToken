import { resolveSettlementPricingSnapshot } from './settlement-pricing'

export interface ServiceTierFacts {
  client?: string | null
  requested: string | null
  actual: string | null
  billing: string | null
}

export interface ServiceTierFactSource {
  client_processing_tier?: unknown
  billing_processing_tier?: unknown
  service_tier?: unknown
  actual_service_tier?: unknown
  settlement?: unknown
}

export function resolveServiceTierFacts(source: ServiceTierFactSource | null | undefined): ServiceTierFacts {
  const pricing = resolveSettlementPricingSnapshot(source)
  const requested = source?.service_tier === undefined
    ? normalizeServiceTierFact(pricing?.requested_processing_tier)
    : normalizeServiceTierFact(source.service_tier)
  const client = normalizeServiceTierFact(pricing?.client_processing_tier ?? source?.client_processing_tier)
  return {
    ...(client ? { client } : {}),
    requested,
    actual: normalizeServiceTierFact(source?.actual_service_tier)
      ?? normalizeServiceTierFact(pricing?.actual_processing_tier),
    billing: normalizeServiceTierFact(pricing?.billing_processing_tier ?? source?.billing_processing_tier) ?? requested,
  }
}

export function normalizeServiceTierFact(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim()
  return normalized || null
}

/**
 * Provider contracts use both `priority` (OpenAI) and `fast` (Claude) for the
 * same user-facing processing mode. Keep the raw fact in data structures and
 * normalize only at the presentation boundary.
 */
export function formatServiceTierFact(value: unknown): string | null {
  const normalized = normalizeServiceTierFact(value)
  if (normalized === null) return null

  const canonical = normalized.toLowerCase()
  if (canonical === 'ultrafast') return 'Ultrafast'
  return canonical === 'priority' || canonical === 'fast'
    ? 'Fast'
    : normalized
}

export function tierReasonKey(reason: unknown) {
  switch (reason) {
    case 'requested_price_cap': return 'ui.tierPriceCap'
    case 'ignored_default': return 'ui.tierIgnoredDefault'
    case 'upstream_downgrade': return 'ui.tierDowngrade'
    case 'missing_overlay': return 'ui.tierMissing'
    case 'input_context_tier': return 'ui.tierOutside'
    default: return null
  }
}
