use std::collections::{BTreeSet, VecDeque};

use serde_json::{Map, Value};

/// Canonicalize Chat client dialects before applying provider-specific rules.
pub(crate) fn normalize_client_fields(body: &mut Map<String, Value>) {
    if let Some(key) = body
        .remove("promptCacheKey")
        .filter(|value| !value.is_null())
    {
        body.entry("prompt_cache_key").or_insert(key);
    }
    if let Some(tools) = body.get_mut("tools").and_then(Value::as_array_mut) {
        for tool in tools {
            normalize_function_tool(tool);
        }
    }
    let accepts_tools = body.get("tools").is_none_or(Value::is_array);
    let Some(messages) = body.get_mut("messages").and_then(Value::as_array_mut) else {
        return;
    };
    let mut additions = Vec::new();
    if accepts_tools
        && messages
            .iter()
            .any(|message| message.get("tools").is_some())
    {
        messages.retain_mut(|message| {
            if !matches!(
                message.get("role").and_then(Value::as_str),
                Some("system" | "developer")
            ) {
                return true;
            }
            let Some(fields) = message.as_object_mut() else {
                return true;
            };
            let Some(tools) = fields.get_mut("tools").and_then(Value::as_array_mut) else {
                return true;
            };
            if tools.is_empty() || !tools.iter().all(|tool| tool_name(tool).is_some()) {
                return true;
            }
            additions.append(tools);
            fields.remove("tools");
            fields
                .keys()
                .any(|key| !matches!(key.as_str(), "role" | "content"))
                || fields.get("content").is_some_and(|value| {
                    !value.is_null() && value != "" && !value.as_array().is_some_and(Vec::is_empty)
                })
        });
    }
    pair_missing_call_ids(messages);
    if !additions.is_empty() {
        let tools = body
            .entry("tools")
            .or_insert_with(|| Value::Array(Vec::new()))
            .as_array_mut()
            .expect("validated tools array");
        let mut names = tools
            .iter()
            .filter_map(tool_name)
            .map(str::to_owned)
            .collect::<BTreeSet<_>>();
        for mut tool in additions {
            normalize_function_tool(&mut tool);
            if tool_name(&tool).is_some_and(|name| names.insert(name.to_owned())) {
                tools.push(tool);
            }
        }
    }
}

fn tool_name(tool: &Value) -> Option<&str> {
    tool.pointer("/function/name")
        .or_else(|| tool.get("name"))?
        .as_str()
        .map(str::trim)
        .filter(|name| !name.is_empty())
}

fn normalize_function_tool(tool: &mut Value) {
    if tool.get("function").is_some()
        || tool_name(tool).is_none()
        || tool
            .get("type")
            .is_some_and(|kind| kind != "function" && kind != "")
    {
        return;
    }
    let Some(fields) = tool.as_object_mut() else {
        return;
    };
    let mut function = Map::new();
    for key in ["name", "description", "strict"] {
        if let Some(value) = fields.remove(key) {
            function.insert(key.to_owned(), value);
        }
    }
    for key in ["parameters", "inputSchema", "input_schema"] {
        if let Some(schema) = fields.remove(key) {
            function.entry("parameters").or_insert(schema);
        }
    }
    fields.insert("type".into(), "function".into());
    fields.insert("function".into(), Value::Object(function));
}

fn missing_id(value: Option<&Value>) -> bool {
    value.is_none_or(|id| id.is_null() || id.as_str().is_some_and(|id| id.trim().is_empty()))
}

fn pair_missing_call_ids(messages: &mut [Value]) {
    if !messages.iter().any(|message| {
        message
            .get("tool_calls")
            .and_then(Value::as_array)
            .is_some_and(|calls| calls.iter().any(|call| missing_id(call.get("id"))))
    }) {
        return;
    }
    let mut reserved = BTreeSet::new();
    for message in messages.iter() {
        if let Some(id) = message.get("tool_call_id").and_then(Value::as_str) {
            reserved.insert(id.to_owned());
        }
        if let Some(calls) = message.get("tool_calls").and_then(Value::as_array) {
            reserved.extend(
                calls
                    .iter()
                    .filter_map(|call| call.get("id")?.as_str().map(str::to_owned)),
            );
        }
    }
    let mut pending = VecDeque::new();
    for (turn, message) in messages.iter_mut().enumerate() {
        if message.get("role").and_then(Value::as_str) == Some("tool") {
            if missing_id(message.get("tool_call_id")) {
                if let Some(id) = pending.pop_front() {
                    message["tool_call_id"] = Value::String(id);
                }
            }
            continue;
        }
        pending.clear();
        if message.get("role").and_then(Value::as_str) != Some("assistant") {
            continue;
        }
        let Some(calls) = message.get_mut("tool_calls").and_then(Value::as_array_mut) else {
            continue;
        };
        for (index, call) in calls.iter_mut().enumerate() {
            if !missing_id(call.get("id"))
                || call
                    .pointer("/function/name")
                    .and_then(Value::as_str)
                    .is_none()
            {
                continue;
            }
            // Use stable positions so appending another turn preserves the cached prefix.
            let mut id = format!("call_chat_{turn}_{index}");
            while reserved.contains(&id) {
                id.push('_');
            }
            call["id"] = Value::String(id.clone());
            pending.push_back(id);
        }
    }
}
