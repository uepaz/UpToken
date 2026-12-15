type UsageTokenLike = {
  effective_input_tokens?: number | null
  input_tokens?: number | null
  cache_creation_input_tokens?: number | null
  cache_creation_ephemeral_5m_input_tokens?: number | null
  cache_creation_ephemeral_1h_input_tokens?: number | null
  cache_read_input_tokens?: number | null
  api_format?: string | null
  endpoint_api_format?: string | null
}

function toNonNegativeNumber(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(value, 0) : 0
}

function apiFamily(apiFormat: string | null | undefined): string {
  const family = String(apiFormat || '')
    .split(':', 1)[0]
    .trim()
    .toLowerCase()
  if (['openai_search', 'openai_realtime', '/v1/chat/completions', '/v1/responses', '/v1/responses/compact', '/v1/embeddings', '/v1/realtime', '/v1/rerank', '/v1/alpha/search'].includes(family)) return 'openai'
  if (['google', 'gemini_interactions', '/v1/interactions', '/v1beta/interactions'].includes(family)) return 'gemini'
  return family
}

export function getCacheCreationTokens(usage: UsageTokenLike): number {
  const explicit = toNonNegativeNumber(usage.cache_creation_input_tokens)
  const classified = toNonNegativeNumber(usage.cache_creation_ephemeral_5m_input_tokens)
    + toNonNegativeNumber(usage.cache_creation_ephemeral_1h_input_tokens)
  if (explicit === 0 && classified > 0) {
    return classified
  }
  return explicit
}

export function getCacheReadTokens(usage: UsageTokenLike): number {
  return toNonNegativeNumber(usage.cache_read_input_tokens)
}

function upstreamFamily(usage: UsageTokenLike) {
  return apiFamily(usage.endpoint_api_format?.trim() || usage.api_format)
}

export function getTotalInputContext(usage: UsageTokenLike): number {
  const input = toNonNegativeNumber(usage.input_tokens)
  const read = getCacheReadTokens(usage)
  const creation = getCacheCreationTokens(usage)
  switch (upstreamFamily(usage)) {
    case 'openai': return Math.max(input, creation + read)
    case 'gemini': return Math.max(input, read)
    default: return input + creation + read
  }
}

export function getEffectiveInputTokens(usage: UsageTokenLike): number {
  if (typeof usage.effective_input_tokens === 'number' && Number.isFinite(usage.effective_input_tokens)) {
    return Math.max(0, usage.effective_input_tokens)
  }
  const input = toNonNegativeNumber(usage.input_tokens)
  const read = getCacheReadTokens(usage)
  switch (upstreamFamily(usage)) {
    case 'openai': return Math.max(input - read - getCacheCreationTokens(usage), 0)
    case 'gemini': return Math.max(input - read, 0)
    default: return input
  }
}
