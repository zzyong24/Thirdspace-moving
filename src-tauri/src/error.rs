//! AppError —— 全局统一错误类型（SERVICE_CONTRACT §2 通用约定 + §5 错误码 schema）。
//! 与前端 `src/api/index.ts` 的 `AppError` 类型同构：
//! `{ code: string, message: string, detail?: unknown, retriable: boolean }`。

use serde::{Deserialize, Serialize};

/// 所有 Tauri command 的统一错误返回：`Result<T, AppError>`。
///
/// `code` 命名空间（契约 §5）：`E_FS_*` / `E_SCHEMA_*` / `E_TASK_*` /
/// `E_PROVIDER_*` / `E_BUDGET_*` / `E_KEYRING` / `E_FFMPEG` / `E_NOT_FOUND` / `E_VALIDATION`。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AppError {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<serde_json::Value>,
    pub retriable: bool,
}

impl AppError {
    pub fn new(code: impl Into<String>, message: impl Into<String>, retriable: bool) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
            detail: None,
            retriable,
        }
    }

    pub fn with_detail(mut self, detail: serde_json::Value) -> Self {
        self.detail = Some(detail);
        self
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "[{}] {}", self.code, self.message)
    }
}

impl std::error::Error for AppError {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serializes_without_detail_field_when_none() {
        let err = AppError::new("E_NOT_FOUND", "分镜不存在", false);
        let json = serde_json::to_value(&err).unwrap();
        assert_eq!(
            json,
            serde_json::json!({
                "code": "E_NOT_FOUND",
                "message": "分镜不存在",
                "retriable": false
            })
        );
        // detail 为 None 时不得出现在序列化结果里（与 TS 可选字段语义对齐）
        assert!(json.get("detail").is_none());
    }

    #[test]
    fn serializes_with_detail_and_roundtrips() {
        let err = AppError::new("E_PROVIDER_RATE", "供应商限流", true)
            .with_detail(serde_json::json!({ "retry_after_s": 2 }));
        let text = serde_json::to_string(&err).unwrap();
        let back: AppError = serde_json::from_str(&text).unwrap();
        assert_eq!(back, err);
        assert!(back.retriable);
        assert_eq!(back.detail.unwrap()["retry_after_s"], 2);
    }

    #[test]
    fn deserializes_ts_shape_without_detail() {
        // 前端可能回传不带 detail 的对象，必须能反序列化
        let back: AppError =
            serde_json::from_str(r#"{"code":"E_KEYRING","message":"钥匙串不可用","retriable":false}"#)
                .unwrap();
        assert_eq!(back.code, "E_KEYRING");
        assert!(back.detail.is_none());
    }
}
