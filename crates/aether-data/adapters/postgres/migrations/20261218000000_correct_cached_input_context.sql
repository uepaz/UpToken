-- Only repair rows matching the old additive formula. The upstream token counts
-- and the amounts recorded at settlement remain authoritative.
WITH cached AS (
    SELECT request_id, input_tokens, input_context_tokens,
           lower(trim(split_part(coalesce(endpoint_api_format, api_format), ':', 1))) AS family,
           coalesce(cache_read_input_tokens, 0)::bigint AS reads,
           coalesce(nullif(cache_creation_input_tokens, 0),
                    cache_creation_input_tokens_5m::bigint + cache_creation_input_tokens_1h) AS writes
    FROM "usage"
    WHERE input_context_tokens > input_tokens
)
UPDATE "usage" AS u
SET input_context_tokens = c.input_tokens
FROM cached AS c
WHERE u.request_id = c.request_id
  AND u.input_context_tokens = c.input_context_tokens
  AND c.family IN ('openai', 'gemini', 'google')
  AND c.input_context_tokens = c.input_tokens + c.reads + c.writes
  AND c.input_tokens >= c.reads + CASE WHEN c.family = 'openai' THEN c.writes ELSE 0 END;
