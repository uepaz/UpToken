import type { PublicGlobalModel } from '@/api/public-models'
import { supportedLocales, translateMessage } from '@/i18n/messages'
import { getModelsDevPricingSourceFromConfig } from '../composables/useModelsDevPricingSources'

export const ALL_MODEL_VENDOR_ID = '__all__'
export const OTHER_MODEL_VENDOR_ID = '__other__'
const otherVendorLabels = supportedLocales.map(locale => translateMessage('models.vendorFilter.other', locale)).join(' ')

export interface ModelVendorDescriptor {
  id: string
  name: string
  logoId: string | null
  priority: number
}

export interface ModelVendorGroup extends ModelVendorDescriptor {
  count: number
}

interface CanonicalVendorRule extends ModelVendorDescriptor {
  pattern: RegExp
  fallbackPattern?: RegExp
  providerIds?: string[]
}

const CANONICAL_VENDOR_RULES: CanonicalVendorRule[] = [
  {
    id: 'anthropic',
    name: 'Anthropic',
    logoId: 'anthropic',
    priority: 0,
    pattern: /(?:^|[\s/_.-])claude(?:$|[\s/_.-]|\d)/i,
    providerIds: ['anthropic'],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    logoId: 'openai',
    priority: 1,
    pattern: /(?:^|[\s/_.-])(gpt|chatgpt|codex|dall-e|sora|whisper|omni-moderation|o[134])(?:$|[\s/_.-]|\d)/i,
    fallbackPattern: /(?:^|[\s/_.-])(tts|text-embedding)(?:$|[\s/_.-]|\d)/i,
    providerIds: ['openai'],
  },
  {
    id: 'google',
    name: 'Google',
    logoId: 'google',
    priority: 2,
    pattern: /(?:^|[\s/_.-])(gemini|gemma|imagen|veo|palm)(?:$|[\s/_.-]|\d)/i,
    providerIds: ['google'],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    logoId: 'deepseek',
    priority: 3,
    pattern: /deepseek/i,
    providerIds: ['deepseek'],
  },
  {
    id: 'xai',
    name: 'xAI',
    logoId: 'xai',
    priority: 4,
    pattern: /(?:^|[\s/_.-])grok(?:$|[\s/_.-]|\d)/i,
    providerIds: ['xai'],
  },
  {
    id: 'alibaba',
    name: 'Alibaba',
    logoId: 'alibaba',
    priority: 5,
    pattern: /(?:^|[\s/_.-])(qwen|qwq|qvq|wanx|wan2)(?:$|[\s/_.-]|\d)/i,
    providerIds: ['alibaba', 'alibaba-cn', 'dashscope'],
  },
  {
    id: 'zhipuai',
    name: 'Zhipu',
    logoId: 'zhipuai',
    priority: 6,
    pattern: /(?:^|[\s/_.-])(glm|chatglm|cogview|cogvideo)(?:$|[\s/_.-]|\d)/i,
    providerIds: ['zhipuai', 'zhipu'],
  },
  {
    id: 'moonshotai',
    name: 'Moonshot',
    logoId: 'moonshotai',
    priority: 7,
    pattern: /kimi|moonshot/i,
    providerIds: ['moonshotai', 'moonshotai-cn'],
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    logoId: 'minimax',
    priority: 8,
    pattern: /minimax|abab/i,
    providerIds: ['minimax', 'minimax-cn'],
  },
  {
    id: 'mistral',
    name: 'Mistral',
    logoId: 'mistral',
    priority: 9,
    pattern: /mistral|mixtral|codestral|pixtral|ministral|devstral|magistral/i,
    providerIds: ['mistral'],
  },
  {
    id: 'llama',
    name: 'Meta',
    logoId: 'llama',
    priority: 10,
    pattern: /(?:^|[\s/_.-])llama(?:$|[\s/_.-]|\d)/i,
    providerIds: ['llama', 'meta'],
  },
  {
    id: 'cohere',
    name: 'Cohere',
    logoId: 'cohere',
    priority: 11,
    pattern: /(?:^|[\s/_.-])(command|cohere)(?:$|[\s/_.-]|\d)/i,
    fallbackPattern: /(?:^|[\s/_.-])rerank(?:$|[\s/_.-]|\d)/i,
    providerIds: ['cohere'],
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    logoId: 'perplexity',
    priority: 12,
    pattern: /(?:^|[\s/_.-])(sonar|pplx|perplexity)(?:$|[\s/_.-]|\d)/i,
    providerIds: ['perplexity'],
  },
  {
    id: 'stepfun',
    name: 'StepFun',
    logoId: 'stepfun',
    priority: 13,
    pattern: /(?:^|[\s/_.-])step(?:[-_.]?\d)/i,
    providerIds: ['stepfun'],
  },
  {
    id: 'volcengine',
    name: 'Doubao',
    logoId: 'volcengine',
    priority: 14,
    pattern: /doubao|seedance|seedream|skylark/i,
    providerIds: ['volcengine', 'bytedance'],
  },
]

const AGGREGATOR_PROVIDER_IDS = new Set([
  'openrouter',
  'siliconflow',
  'togetherai',
  'fireworks-ai',
  'amazon-bedrock',
  'bedrock',
  'google-vertex',
  'google-vertex-anthropic',
  'azure',
  'cloudflare-workers-ai',
  'github-models',
  'vercel',
  'groq',
  'cerebras',
  'deepinfra',
  'novita-ai',
  'nebius',
  'chutes',
])

type ModelVendorInput = Pick<PublicGlobalModel, 'name' | 'display_name' | 'vendor_id'>
  & Partial<Pick<PublicGlobalModel, 'config'>>

type VendorView = 'catalog' | 'admin'

function vendorDescriptor({ id, name, logoId, priority }: CanonicalVendorRule): ModelVendorDescriptor {
  return { id, name, logoId, priority }
}

export function resolveModelVendor(model: ModelVendorInput, view: VendorView = 'catalog'): ModelVendorDescriptor {
  const searchable = `${model.name || ''} ${model.display_name || ''}`.trim()
  const family = CANONICAL_VENDOR_RULES.find(rule => rule.pattern.test(searchable))
  if (family) return vendorDescriptor(family)

  // Admins can also open the user catalog with a full config in the response.
  const config = view === 'admin' ? model.config : undefined
  const legacySource = config?.pricing_source as {
    provider_id?: string | null
    provider_name?: string | null
  } | undefined
  const vendorId = model.vendor_id ?? getModelsDevPricingSourceFromConfig(config)?.provider_id
  const providerId = vendorId ?? legacySource?.provider_id
  const rawProviderId = typeof providerId === 'string' ? providerId.trim().toLowerCase() : ''

  if (rawProviderId) {
    const matchedByProvider = CANONICAL_VENDOR_RULES.find(rule =>
      rule.providerIds?.includes(rawProviderId),
    )
    if (matchedByProvider) return vendorDescriptor(matchedByProvider)
    // Preserve custom labels from older admin configurations only.
    if (!vendorId && !AGGREGATOR_PROVIDER_IDS.has(rawProviderId)) {
      const displayName = typeof legacySource?.provider_name === 'string' && legacySource.provider_name.trim()
        ? legacySource.provider_name.trim()
        : rawProviderId
      return {
        id: rawProviderId,
        name: displayName,
        logoId: null,
        priority: 100,
      }
    }
  }

  // Generic capabilities are weaker hints than a family name or a known vendor.
  const fallback = CANONICAL_VENDOR_RULES.find(rule => rule.fallbackPattern?.test(searchable))
  if (fallback) return vendorDescriptor(fallback)

  return {
    id: OTHER_MODEL_VENDOR_ID,
    name: OTHER_MODEL_VENDOR_ID,
    logoId: null,
    priority: 999,
  }
}

export function filterModelsByVendorAndSearch<T extends ModelVendorInput>(
  models: T[],
  vendorId: string,
  search: string,
  view: VendorView = 'catalog',
): T[] {
  const keywords = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (vendorId === ALL_MODEL_VENDOR_ID && !keywords.length) return models

  return models.filter(model => {
    const vendor = resolveModelVendor(model, view)
    if (vendorId !== ALL_MODEL_VENDOR_ID && vendor.id !== vendorId) return false
    if (!keywords.length) return true
    const label = vendor.id === OTHER_MODEL_VENDOR_ID ? otherVendorLabels : vendor.name
    const text = `${model.name} ${model.display_name || ''} ${label}`.toLowerCase()
    return keywords.every(keyword => text.includes(keyword))
  })
}

export function buildModelVendorGroups(models: ModelVendorInput[], view: VendorView = 'catalog'): ModelVendorGroup[] {
  const map = new Map<string, ModelVendorGroup>()
  for (const model of models) {
    const vendor = resolveModelVendor(model, view)
    const existing = map.get(vendor.id)
    if (existing) {
      existing.count += 1
    } else {
      map.set(vendor.id, { ...vendor, count: 1 })
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority
    if (b.count !== a.count) return b.count - a.count
    return a.name.localeCompare(b.name)
  })
}
