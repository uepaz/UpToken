import { describe, expect, it } from 'vitest'

import {
  formatServiceTierFact,
  normalizeServiceTierFact,
  resolveServiceTierFacts,
} from '../service-tier'

describe('service tier facts', () => {
  it('keeps the request, actual tier and settlement price separate', () => {
    const source: Record<string, unknown> = {
      service_tier: 'priority',
      actual_service_tier: 'default',
      settlement: {
        settlement_snapshot: {
          pricing_snapshot: {
            client_processing_tier: 'ultrafast',
            requested_processing_tier: 'ignored-requested-snapshot',
            actual_processing_tier: 'ignored-actual-snapshot',
            billing_processing_tier: 'standard',
          },
        },
      },
    }
    const facts = resolveServiceTierFacts(source)

    expect(facts).toEqual({ client: 'ultrafast', requested: 'priority', actual: 'default', billing: 'standard' })
  })

  it('displays provider and billing tiers without inventing a request tier', () => {
    const source: Record<string, unknown> = {
      actual_service_tier: 'flex',
      settlement: {
        settlement_snapshot: {
          pricing_snapshot: {
            billing_processing_tier: 'priority',
          },
        },
      },
    }

    const facts = resolveServiceTierFacts(source)
    expect(facts).toEqual({ requested: null, actual: 'flex', billing: 'priority' })
  })

  it('normalizes only non-empty string facts', () => {
    expect(normalizeServiceTierFact('  Batch  ')).toBe('Batch')
    expect(normalizeServiceTierFact('  ')).toBeNull()
    expect(normalizeServiceTierFact(0)).toBeNull()
  })

  it.each(['priority', 'fast', ' Priority ', 'FAST'])(
    'displays the raw %s tier as Fast',
    (tier) => {
      expect(formatServiceTierFact(tier)).toBe('Fast')
    },
  )

  it('keeps non-fast tier labels unchanged', () => {
    expect(formatServiceTierFact('  Batch  ')).toBe('Batch')
    expect(formatServiceTierFact('  ')).toBeNull()
  })
})
