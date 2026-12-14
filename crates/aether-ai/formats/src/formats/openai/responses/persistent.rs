use serde_json::Value;

use super::request::OpenAiResponsesRequestContractViolation as Violation;

pub(super) fn map_codex_effort(
    body: &mut serde_json::Map<String, Value>,
    model: &str,
    capabilities: &super::codex::CodexResponsesModelCapabilities,
) {
    let Some(effort) = body.get_mut("reasoning").and_then(|r| r.get_mut("effort")) else {
        return;
    };
    if effort.as_str() != Some("persistent") {
        return;
    }
    // An alias may have a capability card even when its upstream ID is opaque.
    static ASTRA: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| {
        regex::Regex::new(r"(?i)^gpt-6\.3-astra(?:-[0-9]{4}-[0-9]{2}-[0-9]{2})?$")
            .expect("valid Astra model pattern")
    });
    if capabilities.supports_reasoning_effort("persistent")
        || ASTRA.is_match(model.rsplit('/').next().unwrap_or(model))
    {
        *effort = Value::String("disabled".into());
    }
}

fn persistent_setting(item: &Value) -> Option<&Value> {
    item.get("reasoning")?
        .get("experimental")?
        .get("persistent")
}

pub(crate) fn is_persistent_update(item: &Value) -> bool {
    item.get("type").and_then(Value::as_str) == Some("configuration_update")
        && persistent_setting(item).is_some()
}

fn input_items(body: &Value) -> &[Value] {
    match body.get("input") {
        Some(Value::Array(items)) => items,
        Some(item @ Value::Object(_)) => std::slice::from_ref(item),
        _ => &[],
    }
}

pub fn has_native_persistent_reasoning(body: &Value) -> bool {
    persistent_setting(body).is_some() || input_items(body).iter().any(is_persistent_update)
}

pub fn requires_persistent_responses(body: &Value) -> bool {
    body.pointer("/reasoning/effort").and_then(Value::as_str) == Some("persistent")
        || has_native_persistent_reasoning(body)
}

/// The public Responses contract uses a hosted clock and owns its deadline.
/// Codex's effort shorthand is a separate, client-managed mode.
pub fn validate_persistent_reasoning(body: &Value) -> Result<(), Violation> {
    if !has_native_persistent_reasoning(body) {
        return Ok(());
    }
    for item in
        std::iter::once(body).chain(input_items(body).iter().filter(|item| {
            item.get("type").and_then(Value::as_str) == Some("configuration_update")
        }))
    {
        if let Some(setting) = persistent_setting(item) {
            if setting.get("deadline").and_then(Value::as_str) != Some("24h") {
                return Err(Violation {
                    field: "reasoning.experimental.persistent.deadline",
                    reason: "Persistent reasoning requires a deadline of \"24h\"",
                });
            }
        }
        if item
            .pointer("/reasoning/effort")
            .is_some_and(|value| !value.is_null())
        {
            return Err(Violation {
                field: "reasoning.effort",
                reason: "Omit reasoning.effort when using persistent reasoning",
            });
        }
    }
    if !body
        .get("tools")
        .and_then(Value::as_array)
        .is_some_and(|tools| {
            tools
                .iter()
                .any(|tool| tool.get("type").and_then(Value::as_str) == Some("clock"))
        })
    {
        return Err(Violation {
            field: "tools",
            reason: "Persistent reasoning requires the hosted clock tool",
        });
    }
    for field in ["truncation", "conversation"] {
        if body.get(field).is_some_and(|value| !value.is_null()) {
            return Err(Violation {
                field,
                reason: "Persistent reasoning is incompatible with truncation and conversations",
            });
        }
    }
    if body
        .pointer("/multi_agent/enabled")
        .and_then(Value::as_bool)
        == Some(true)
        || body.get("multi_agent").and_then(Value::as_bool) == Some(true)
    {
        return Err(Violation {
            field: "multi_agent",
            reason: "Persistent reasoning is incompatible with multi-agent mode",
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        build_codex_model_catalog_metadata, convert_request, convert_request_pure,
        finalize_openai_provider_request_with_codex_model_capabilities,
        resolve_codex_responses_model_capabilities, FormatContext, FormatError,
        OpenAiProviderRequestFinalization, CODEX_RESPONSES_LITE_HEADER,
    };
    use serde_json::json;

    const MODEL: &str = "gpt-6.3-astra";

    fn native_request() -> Value {
        json!({
            "model": MODEL,
            "input": "test",
            "background": true,
            "reasoning": {"experimental": {"persistent": {"deadline": "24h"}}},
            "tools": [{"type":"clock"}, {"type":"function","name":"lookup"}]
        })
    }

    fn finalization(provider_type: &'static str) -> OpenAiProviderRequestFinalization<'static> {
        OpenAiProviderRequestFinalization {
            source_api_format: "openai:responses",
            provider_api_format: "openai:responses",
            provider_type,
            provider_model: MODEL,
            source_model: "vip-coding",
            body_rules: None,
            upstream_is_stream: false,
            require_body_stream_field: false,
        }
    }

    #[test]
    fn native_persistent_survives_repeated_finalization_and_disables_lite() {
        let metadata = build_codex_model_catalog_metadata(&[json!({
            "slug": MODEL, "use_responses_lite": true, "default_reasoning_level": "low",
            "supported_reasoning_levels": [{"effort":"persistent"}]
        })]);
        let caps = resolve_codex_responses_model_capabilities(MODEL, MODEL, Some(&metadata));
        for provider in ["codex", "openai", "custom"] {
            let mut original = native_request();
            original["include"] = json!(["file_search_call.results"]);
            let mut body = original.clone();
            for _ in 0..2 {
                finalize_openai_provider_request_with_codex_model_capabilities(
                    &mut body,
                    finalization(provider),
                    Some(&caps),
                )
                .unwrap();
            }
            assert_eq!(body["reasoning"], original["reasoning"]);
            assert_eq!(body["tools"], original["tools"]);
            assert_eq!(body["background"], true);
            if provider == "codex" {
                assert_eq!(
                    body["include"],
                    json!(["file_search_call.results", "reasoning.encrypted_content"])
                );
                let mut headers = std::collections::BTreeMap::from([(
                    CODEX_RESPONSES_LITE_HEADER.to_owned(),
                    "true".to_owned(),
                )]);
                super::super::codex::apply_codex_openai_responses_lite_header_for_request_body_with_capabilities(
                    &mut headers, Some(&body), provider, "openai:responses", MODEL, MODEL, Some(&caps),
                );
                assert!(!headers.contains_key(CODEX_RESPONSES_LITE_HEADER));
            } else {
                assert_eq!(body["include"], original["include"]);
            }
        }
    }

    #[test]
    fn persistent_rejects_conflicting_or_incomplete_requests() {
        for (path, value, field) in [
            ("/reasoning/effort", json!("high"), "reasoning.effort"),
            (
                "/reasoning/experimental/persistent",
                json!(true),
                "reasoning.experimental.persistent.deadline",
            ),
            (
                "/reasoning/experimental/persistent",
                json!({"deadline":"1h"}),
                "reasoning.experimental.persistent.deadline",
            ),
            (
                "/tools",
                json!([{"type":"function","name":"clock"}]),
                "tools",
            ),
            ("/truncation", json!("auto"), "truncation"),
            ("/multi_agent", json!({"enabled":true}), "multi_agent"),
            ("/conversation", json!("conv_1"), "conversation"),
        ] {
            let mut body = native_request();
            if let Some(target) = body.pointer_mut(path) {
                *target = value;
            } else if path == "/reasoning/effort" {
                body["reasoning"]["effort"] = value;
            } else {
                body[field] = value;
            }
            let error =
                crate::validate_openai_responses_request_contract(&body, "openai:responses")
                    .unwrap_err();
            assert_eq!(error.field, field);
        }
    }

    #[test]
    fn persistent_renewal_keeps_history_and_cannot_cross_protocols() {
        let mut body = native_request();
        let history = json!([
            {"type":"reasoning_deadline","id":"rd_1","deadline":"2026-12-15T12:00:00Z","reason":"activated"},
            {"type":"current_time_reminder","id":"ctr_1","current_time":"2026-12-14T12:00:00Z"},
            {"type":"clock_call","id":"cc_1","call_id":"call_1"},
            {"type":"clock_call_output","id":"cco_1","call_id":"call_1","output":"2026-12-14T12:00:00Z"},
            {"type":"function_call_output","call_id":"call_2","output":"done"},
            {"type":"configuration_update","reasoning":body["reasoning"]}
        ]);
        body["input"] = history.clone();
        crate::provider_compat::codex_backend::finalize_codex_backend_profile(
            "openai:responses",
            "custom",
            "https://relay.example/v1/responses",
            &mut body,
            false,
            None,
        )
        .unwrap();
        assert_eq!(body["input"], history);
        for target in ["openai:chat", "claude:messages", "gemini:generate_content"] {
            assert!(matches!(
                convert_request("openai:responses", target, &body, &FormatContext::default()),
                Err(FormatError::LossyConversionBlocked { .. })
            ));
            assert!(matches!(
                convert_request_pure("openai:responses", target, &body),
                Err(FormatError::LossyConversionBlocked { .. })
            ));
        }
        body["input"][5]["reasoning"]["experimental"]["persistent"]["deadline"] = json!("1h");
        assert!(validate_persistent_reasoning(&body).is_err());
    }

    #[test]
    fn codex_persistent_effort_is_scoped_to_capable_models() {
        for (model, effort, expected) in [
            (MODEL, "persistent", "disabled"),
            ("openai/gpt-6.3-astra-2026-12-10", "persistent", "disabled"),
            (MODEL, "disabled", "disabled"),
            (MODEL, "high", "high"),
            ("gpt-6.2-astra", "persistent", "persistent"),
        ] {
            let mut body = json!({"model":model, "input":"test", "reasoning":{"effort":effort}});
            let mut context = finalization("codex");
            context.provider_model = model;
            crate::finalize_openai_provider_request(&mut body, context).unwrap();
            assert_eq!(body["reasoning"]["effort"], expected);
            assert!(body["reasoning"].get("experimental").is_none());
        }
    }
}
