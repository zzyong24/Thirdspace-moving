//! 供应商错误 → 统一 AppError 码的显式映射表（SERVICE_CONTRACT §4.2 / §5）。
//!
//! 输入：HTTP 状态码 + OpenAI 错误体的 `error.type` 字段；
//! 输出：`(code, retriable)`。写成显式映射表函数便于测试与扩表。

use crate::error::AppError;

/// 显式映射表：`(HTTP status, error.type) -> (统一错误码, retriable)`。
///
/// 规则（按优先级）：
/// 1. 401/403 → `E_PROVIDER_AUTH`（key 无效/过期，不重试）；
/// 2. 402 → `E_PROVIDER_BALANCE`（余额不足，不重试）；
/// 3. 429 → 若 type 表明配额耗尽（`insufficient_quota` 等）→ `E_PROVIDER_BALANCE`，
///    否则 `E_PROVIDER_RATE`（限流，自动退避重试）；
/// 4. 408 → `E_PROVIDER_TRANSIENT`（可重试）；
/// 5. 其余 4xx → 按 type 细分（认证类 → AUTH / 限流类 → RATE / 配额类 → BALANCE），
///    默认 `E_PROVIDER_PARAM`（不重试）；
/// 6. 5xx 及未知 → `E_PROVIDER_TRANSIENT`（可重试）。
pub fn map_provider_error(status: u16, error_type: Option<&str>) -> (&'static str, bool) {
    match status {
        // 1. 认证：状态码优先（OpenAI 的 401 错误体 type 是 invalid_request_error，不得误映射为 PARAM）
        401 | 403 => ("E_PROVIDER_AUTH", false),
        // 2. 余额
        402 => ("E_PROVIDER_BALANCE", false),
        // 3. 限流 vs 配额耗尽（OpenAI 二者共用 429，靠 type 区分）
        429 => match error_type {
            Some("insufficient_quota" | "insufficient_user_quota" | "billing_not_active") => {
                ("E_PROVIDER_BALANCE", false)
            }
            _ => ("E_PROVIDER_RATE", true),
        },
        // 4. 请求超时
        408 => ("E_PROVIDER_TRANSIENT", true),
        // 5. 其余 4xx：按 type 细分，默认参数错误
        s if (400..500).contains(&s) => match error_type {
            Some("authentication_error" | "invalid_api_key" | "permission_error") => {
                ("E_PROVIDER_AUTH", false)
            }
            Some("rate_limit_exceeded" | "rate_limit_error") => ("E_PROVIDER_RATE", true),
            Some("insufficient_quota") => ("E_PROVIDER_BALANCE", false),
            _ => ("E_PROVIDER_PARAM", false),
        },
        // 6. 5xx 及未知状态 → 瞬态（可重试）
        _ => ("E_PROVIDER_TRANSIENT", true),
    }
}

/// 便捷构造：按映射表生成 AppError（message 由调用方先行脱敏）。
pub fn provider_error(
    status: u16,
    error_type: Option<&str>,
    message: impl Into<String>,
) -> AppError {
    let (code, retriable) = map_provider_error(status, error_type);
    AppError::new(code, message, retriable)
        .with_detail(serde_json::json!({ "status": status, "provider_error_type": error_type }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_auth_statuses_to_e_provider_auth() {
        assert_eq!(map_provider_error(401, None), ("E_PROVIDER_AUTH", false));
        // OpenAI 的 401 错误体 type 是 invalid_request_error，状态码优先，不得被误映射为 PARAM
        assert_eq!(
            map_provider_error(401, Some("invalid_request_error")),
            ("E_PROVIDER_AUTH", false)
        );
        assert_eq!(map_provider_error(403, None), ("E_PROVIDER_AUTH", false));
    }

    #[test]
    fn maps_rate_and_balance_by_status_and_type() {
        // 429 默认限流（可重试）
        assert_eq!(map_provider_error(429, None), ("E_PROVIDER_RATE", true));
        assert_eq!(
            map_provider_error(429, Some("rate_limit_exceeded")),
            ("E_PROVIDER_RATE", true)
        );
        // 429 + insufficient_quota → 余额不足（不重试）
        assert_eq!(
            map_provider_error(429, Some("insufficient_quota")),
            ("E_PROVIDER_BALANCE", false)
        );
        assert_eq!(map_provider_error(402, None), ("E_PROVIDER_BALANCE", false));
    }

    #[test]
    fn maps_param_and_transient() {
        assert_eq!(
            map_provider_error(400, Some("invalid_request_error")),
            ("E_PROVIDER_PARAM", false)
        );
        assert_eq!(map_provider_error(404, None), ("E_PROVIDER_PARAM", false));
        assert_eq!(map_provider_error(408, None), ("E_PROVIDER_TRANSIENT", true));
        assert_eq!(map_provider_error(500, None), ("E_PROVIDER_TRANSIENT", true));
        assert_eq!(
            map_provider_error(503, Some("server_error")),
            ("E_PROVIDER_TRANSIENT", true)
        );
    }
}
