use super::{
    build_auth_error_response, query_param_value, resolve_authenticated_local_user, AppState,
    GatewayPublicRequestContext,
};
use crate::data::state::{UserReferralInviteQuery, UserReferralRewardQuery};
use axum::{
    body::Body,
    http,
    response::{IntoResponse, Response},
    Json,
};
use serde_json::json;

fn parse_user_referral_limit(query: Option<&str>) -> Result<usize, String> {
    match query_param_value(query, "limit") {
        Some(value) => value
            .parse::<usize>()
            .map(|value| value.clamp(1, 100))
            .map_err(|_| "limit 必须是正整数".to_string()),
        None => Ok(20),
    }
}

fn parse_user_referral_offset(query: Option<&str>) -> Result<usize, String> {
    match query_param_value(query, "offset") {
        Some(value) => value
            .parse::<usize>()
            .map_err(|_| "offset 必须是非负整数".to_string()),
        None => Ok(0),
    }
}

fn parse_user_referral_optional_bool(
    query: Option<&str>,
    key: &str,
) -> Result<Option<bool>, String> {
    let Some(value) = query_param_value(query, key) else {
        return Ok(None);
    };
    match value.trim().to_ascii_lowercase().as_str() {
        "" => Ok(None),
        "true" | "1" | "yes" => Ok(Some(true)),
        "false" | "0" | "no" => Ok(Some(false)),
        _ => Err(format!("{key} 必须是布尔值")),
    }
}

pub(super) async fn handle_users_me_referral_get(
    state: &AppState,
    request_context: &GatewayPublicRequestContext,
    headers: &http::HeaderMap,
) -> Response<Body> {
    let auth = match resolve_authenticated_local_user(state, request_context, headers).await {
        Ok(value) => value,
        Err(response) => return response,
    };
    if !state.has_referral_data_backend() {
        return build_auth_error_response(
            http::StatusCode::SERVICE_UNAVAILABLE,
            "邀请返利数据暂不可用",
            false,
        );
    }
    let dashboard = match state.referral_dashboard(&auth.user.id).await {
        Ok(Some(value)) => value,
        Ok(None) => {
            return build_auth_error_response(
                http::StatusCode::SERVICE_UNAVAILABLE,
                "邀请返利数据暂不可用",
                false,
            );
        }
        Err(err) => {
            return build_auth_error_response(
                http::StatusCode::INTERNAL_SERVER_ERROR,
                format!("referral dashboard failed: {err:?}"),
                false,
            );
        }
    };
    let base = headers
        .get("origin")
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or_default();
    let invitation_link = if base.is_empty() {
        format!("/register?invite={}", dashboard.invite_code)
    } else {
        format!("{base}/register?invite={}", dashboard.invite_code)
    };
    Json(json!({
        "invite_code": dashboard.invite_code,
        "invitation_link": invitation_link,
        "summary": {
            "total_invites": dashboard.total_invites,
            "effective_invites": dashboard.effective_invites,
            "paid_reward_usd": dashboard.paid_reward_usd,
            "pending_reward_usd": dashboard.pending_reward_usd,
            "reversed_reward_usd": dashboard.reversed_reward_usd,
        }
    }))
    .into_response()
}

pub(super) async fn handle_users_me_referral_invites_get(
    state: &AppState,
    request_context: &GatewayPublicRequestContext,
    headers: &http::HeaderMap,
) -> Response<Body> {
    let auth = match resolve_authenticated_local_user(state, request_context, headers).await {
        Ok(value) => value,
        Err(response) => return response,
    };
    if !state.has_referral_data_backend() {
        return build_auth_error_response(
            http::StatusCode::SERVICE_UNAVAILABLE,
            "邀请返利数据暂不可用",
            false,
        );
    }
    let query_str = request_context.request_query_string.as_deref();
    let limit = match parse_user_referral_limit(query_str) {
        Ok(value) => value,
        Err(detail) => {
            return build_auth_error_response(http::StatusCode::BAD_REQUEST, detail, false)
        }
    };
    let offset = match parse_user_referral_offset(query_str) {
        Ok(value) => value,
        Err(detail) => {
            return build_auth_error_response(http::StatusCode::BAD_REQUEST, detail, false)
        }
    };
    let first_paid = match parse_user_referral_optional_bool(query_str, "first_paid") {
        Ok(value) => value,
        Err(detail) => {
            return build_auth_error_response(http::StatusCode::BAD_REQUEST, detail, false)
        }
    };
    let query = UserReferralInviteQuery {
        search: query_param_value(query_str, "search"),
        first_paid,
        limit,
        offset,
    };
    match state.list_user_referral_invites(&auth.user.id, query).await {
        Ok(Some((items, total))) => Json(json!({
            "items": items,
            "total": total,
            "limit": limit,
            "offset": offset,
        }))
        .into_response(),
        Ok(None) => build_auth_error_response(
            http::StatusCode::SERVICE_UNAVAILABLE,
            "邀请返利数据暂不可用",
            false,
        ),
        Err(err) => build_auth_error_response(
            http::StatusCode::INTERNAL_SERVER_ERROR,
            format!("referral invites failed: {err:?}"),
            false,
        ),
    }
}

pub(super) async fn handle_users_me_referral_rewards_get(
    state: &AppState,
    request_context: &GatewayPublicRequestContext,
    headers: &http::HeaderMap,
) -> Response<Body> {
    let auth = match resolve_authenticated_local_user(state, request_context, headers).await {
        Ok(value) => value,
        Err(response) => return response,
    };
    if !state.has_referral_data_backend() {
        return build_auth_error_response(
            http::StatusCode::SERVICE_UNAVAILABLE,
            "邀请返利数据暂不可用",
            false,
        );
    }
    let query_str = request_context.request_query_string.as_deref();
    let limit = match parse_user_referral_limit(query_str) {
        Ok(value) => value,
        Err(detail) => {
            return build_auth_error_response(http::StatusCode::BAD_REQUEST, detail, false)
        }
    };
    let offset = match parse_user_referral_offset(query_str) {
        Ok(value) => value,
        Err(detail) => {
            return build_auth_error_response(http::StatusCode::BAD_REQUEST, detail, false)
        }
    };
    let status = query_param_value(query_str, "status")
        .map(|value| value.trim().to_ascii_lowercase())
        .filter(|value| !value.is_empty());
    if let Some(status_value) = status.as_deref() {
        if !matches!(status_value, "applied" | "pending" | "reversed") {
            return build_auth_error_response(
                http::StatusCode::BAD_REQUEST,
                "status 仅支持 applied、pending、reversed",
                false,
            );
        }
    }
    let query = UserReferralRewardQuery {
        search: query_param_value(query_str, "search"),
        referral_id: query_param_value(query_str, "referral_id"),
        status,
        limit,
        offset,
    };
    match state.list_user_referral_rewards(&auth.user.id, query).await {
        Ok(Some((items, total))) => Json(json!({
            "items": items,
            "total": total,
            "limit": limit,
            "offset": offset,
        }))
        .into_response(),
        Ok(None) => build_auth_error_response(
            http::StatusCode::SERVICE_UNAVAILABLE,
            "邀请返利数据暂不可用",
            false,
        ),
        Err(err) => build_auth_error_response(
            http::StatusCode::INTERNAL_SERVER_ERROR,
            format!("referral rewards failed: {err:?}"),
            false,
        ),
    }
}
