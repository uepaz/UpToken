import { describe, expect, it } from 'vitest'
import { filterModelsByVendorAndSearch, resolveModelVendor } from '../modelVendorFilter'

describe('model vendor resolution', () => {
  const alias = { name: 'local-alias', display_name: 'Custom Model' }

  it('matches current, legacy and public vendor metadata consistently', () => {
    const models = [
      { ...alias, config: { models_dev_pricing_source: { provider_id: ' DashScope ' }, pricing_source: { provider_id: 'google' } } },
      { ...alias, config: { pricing_source: { provider_id: 'alibaba-cn' } } },
      { ...alias, vendor_id: 'alibaba' },
    ]
    expect(filterModelsByVendorAndSearch(models, 'alibaba', 'Alibaba custom', 'admin')).toEqual(models)
    expect(filterModelsByVendorAndSearch(models, 'alibaba', 'Alibaba custom')).toEqual([models[2]])
  })

  it.each(['openrouter', 'siliconflow', 'azure'])('ignores %s and still recognizes model names', (provider) => {
    const config = { models_dev_pricing_source: { provider_id: provider }, pricing_source: { provider_id: 'google' } }
    expect(resolveModelVendor({ ...alias, config }, 'admin').id).toBe('__other__')
    expect(resolveModelVendor({ ...alias, name: 'claude-sonnet-4-5', config }, 'admin').id).toBe('anthropic')
    const legacy = { ...alias, config: { pricing_source: { provider_id: provider } } }
    expect(resolveModelVendor(legacy, 'admin').id).toBe('__other__')
  })

  it.each([
    ['gemini-2.5-flash-preview-tts', null, 'google'],
    ['qwen3-tts', 'openai', 'alibaba'],
    ['text-embedding-gemini', null, 'google'],
    ['doubao-rerank', null, 'volcengine'],
    ['custom-tts', 'google', 'google'],
    ['tts-1-hd', null, 'openai'],
    ['text-embedding-3-small', null, 'openai'],
    ['rerank-v3', null, 'cohere'],
  ])('resolves %s using family, vendor, then capability', (name, vendorId, expected) => {
    expect(resolveModelVendor({ name, display_name: null, vendor_id: vendorId }).id).toBe(expected)
  })
})
