//! 结构化输出共用封装（SERVICE_CONTRACT §3 核心）。
//!
//! 策略：优先 `response_format: json_schema`；端点不支持（PARAM 错误）或
//! 返回内容解析失败时，降级为「schema 嵌入 prompt + 输出抽取（剥栅栏 +
//! 首个平衡 JSON）+ serde 校验」，校验失败自动重试 ≤2 次，重试时把
//! 校验错误反馈进 prompt。**所有域的结构化调用一律走本封装，禁止各写一套。**

use schemars::JsonSchema;
use serde::de::DeserializeOwned;
use serde_json::{json, Value};

use crate::error::AppError;

use super::client::{ChatRequest, LlmClient};
use super::extract::extract_json;
use super::types::{ChatMessage, Purpose};

/// 降级 prompt 的固定指令句（也作为测试区分主/降级请求的标记）。
pub const FALLBACK_PROMPT_MARKER: &str = "只输出一个符合以下 JSON Schema 的 JSON";

/// 重试反馈句前缀（校验错误回填进 prompt 时使用）。
pub const FEEDBACK_MARKER: &str = "上一次输出未通过校验";

/// 降级路径校验失败后的最大重试次数（契约 §3：≤2）。
pub const MAX_VALIDATION_RETRIES: u32 = 2;

/// 结构化调用的 prompt 输入。
#[derive(Debug, Clone, PartialEq)]
pub struct PromptParts {
    pub system: Option<String>,
    pub user: String,
}

impl PromptParts {
    pub fn user(user: impl Into<String>) -> Self {
        Self { system: None, user: user.into() }
    }

    pub fn with_system(mut self, system: impl Into<String>) -> Self {
        self.system = Some(system.into());
        self
    }
}

/// 结构化调用：schema 由 `T` 经 schemars 自动生成。
pub async fn structured_call<T>(
    client: &LlmClient,
    purpose: Purpose,
    parts: &PromptParts,
) -> Result<T, AppError>
where
    T: DeserializeOwned + JsonSchema,
{
    let schema = serde_json::to_value(schemars::schema_for!(T))
        .map_err(|e| AppError::new("E_VALIDATION", format!("JSON Schema 生成失败：{e}"), false))?;
    structured_call_with_schema(client, purpose, parts, &schema).await
}

/// 结构化调用（显式 schema 版）：优先 response_format，失败降级抽取+校验重试。
pub async fn structured_call_with_schema<T>(
    client: &LlmClient,
    purpose: Purpose,
    parts: &PromptParts,
    schema: &Value,
) -> Result<T, AppError>
where
    T: DeserializeOwned,
{
    // —— 主路径：response_format json_schema ——
    let mut req = ChatRequest::new(purpose, base_messages(parts));
    req.response_format = Some(json!({
        "type": "json_schema",
        "json_schema": {
            "name": "structured_output",
            "strict": true,
            "schema": schema,
        }
    }));
    let mut primary_parse_error: Option<String> = None;
    match client.chat(&req).await {
        Ok(outcome) => match parse_structured::<T>(&outcome.content) {
            Ok(value) => return Ok(value),
            // 端点"支持"却回了不合 schema 的内容 → 走降级
            Err(e) => primary_parse_error = Some(e),
        },
        // 端点不支持 response_format（参数被拒）→ 走降级；其余错误原样透传
        Err(err) if err.code == "E_PROVIDER_PARAM" => {}
        Err(err) => return Err(err),
    }

    // —— 降级路径：schema 嵌入 prompt + 抽取 + serde 校验，失败重试 ≤2 ——
    let mut last_error = primary_parse_error;
    for _attempt in 0..=MAX_VALIDATION_RETRIES {
        let user = build_fallback_user(parts, schema, last_error.as_deref());
        let mut messages = Vec::new();
        if let Some(system) = &parts.system {
            messages.push(ChatMessage::system(system.clone()));
        }
        messages.push(ChatMessage::user(user));
        let req = ChatRequest::new(purpose, messages);
        let outcome = client.chat(&req).await?; // 供应商错误（含其内部重试耗尽）直接透传
        match parse_structured::<T>(&outcome.content) {
            Ok(value) => return Ok(value),
            Err(e) => last_error = Some(e),
        }
    }
    Err(AppError::new(
        "E_VALIDATION",
        format!(
            "结构化输出校验失败（降级路径已重试 {MAX_VALIDATION_RETRIES} 次）：{}",
            last_error.unwrap_or_default()
        ),
        false,
    )
    .with_detail(json!({ "fallback_attempts": MAX_VALIDATION_RETRIES + 1 })))
}

/// 主路径消息：system（可选）+ user 原文。
fn base_messages(parts: &PromptParts) -> Vec<ChatMessage> {
    let mut messages = Vec::new();
    if let Some(system) = &parts.system {
        messages.push(ChatMessage::system(system.clone()));
    }
    messages.push(ChatMessage::user(parts.user.clone()));
    messages
}

/// 构造降级路径的 user prompt：原始诉求 + schema 全文 + （重试时）上一轮校验错误。
fn build_fallback_user(parts: &PromptParts, schema: &Value, prev_error: Option<&str>) -> String {
    let schema_text = serde_json::to_string_pretty(schema).unwrap_or_else(|_| schema.to_string());
    let mut prompt = format!(
        "{}\n\n你必须{FALLBACK_PROMPT_MARKER}对象，不要输出任何解释、前后缀或 markdown 栅栏。\nJSON Schema：\n{schema_text}",
        parts.user
    );
    if let Some(err) = prev_error {
        prompt.push_str(&format!(
            "\n\n{FEEDBACK_MARKER}：{err}。请修正后重新只输出符合 schema 的 JSON。"
        ));
    }
    prompt
}

/// serde 校验：先直接反序列化，失败再走抽取（剥栅栏 + 平衡 JSON）后反序列化。
/// Err 返回给上层回填进重试 prompt 的校验错误文本。
fn parse_structured<T: DeserializeOwned>(content: &str) -> Result<T, String> {
    match serde_json::from_str::<T>(content) {
        Ok(value) => Ok(value),
        Err(direct_err) => {
            let Some(extracted) = extract_json(content) else {
                return Err(format!("输出中未找到 JSON（{direct_err}）"));
            };
            serde_json::from_str::<T>(&extracted).map_err(|e| format!("JSON 不符合 schema：{e}"))
        }
    }
}

#[cfg(test)]
mod tests {
    use httpmock::prelude::*;
    use serde::Deserialize;
    use serde_json::json;

    use super::*;
    use crate::llm::types::LlmProfile;

    #[derive(Debug, PartialEq, Deserialize, schemars::JsonSchema)]
    struct ShotIdea {
        title: String,
        duration_s: u32,
    }

    fn test_client(server: &MockServer) -> LlmClient {
        let profile = LlmProfile {
            base_url: server.base_url(),
            api_key_ref: "keyring://test".into(),
            model: "test-model".into(),
        };
        LlmClient::new(profile, "test-key").unwrap()
    }

    #[tokio::test]
    async fn structured_call_prefers_response_format_json_schema() {
        let server = MockServer::start_async().await;
        let mock = server
            .mock_async(|when, then| {
                when.method(POST)
                    .path("/chat/completions")
                    .body_contains("json_schema");
                then.status(200).json_body(json!({
                    "choices": [{"message": {"content": "{\"title\":\"开场\",\"duration_s\":5}"}}],
                    "usage": {"prompt_tokens": 20, "completion_tokens": 10}
                }));
            })
            .await;

        let client = test_client(&server);
        let parts = PromptParts::user("给我一个开场镜头创意");
        let out: ShotIdea = structured_call(&client, Purpose::Storyboard, &parts)
            .await
            .unwrap();

        assert_eq!(out, ShotIdea { title: "开场".into(), duration_s: 5 });
        // 只发了一次请求，且带 response_format
        assert_eq!(mock.hits_async().await, 1);
    }

    #[tokio::test]
    async fn structured_call_falls_back_and_extracts_fenced_json() {
        let server = MockServer::start_async().await;
        // 主路径：带 response_format 的请求被端点拒绝（不支持）
        let primary = server
            .mock_async(|when, then| {
                when.method(POST)
                    .path("/chat/completions")
                    .body_contains("response_format");
                then.status(400).json_body(json!({
                    "error": {"message": "response_format is not supported", "type": "invalid_request_error"}
                }));
            })
            .await;
        // 降级路径：schema 已嵌入 prompt（以 FALLBACK_PROMPT_MARKER 区分），
        // 模型回了带 markdown 栅栏的 JSON
        let fallback = server
            .mock_async(|when, then| {
                when.method(POST)
                    .path("/chat/completions")
                    .body_contains(FALLBACK_PROMPT_MARKER);
                then.status(200).json_body(json!({
                    "choices": [{"message": {"content":
                        "好的，结果如下：\n```json\n{\"title\":\"开场\",\"duration_s\":5}\n```\n请查收。"}}]
                }));
            })
            .await;

        let client = test_client(&server);
        let parts = PromptParts::user("给我一个开场镜头创意").with_system("你是分镜师");
        let out: ShotIdea = structured_call(&client, Purpose::Storyboard, &parts)
            .await
            .unwrap();

        assert_eq!(out, ShotIdea { title: "开场".into(), duration_s: 5 });
        assert_eq!(primary.hits_async().await, 1);
        assert_eq!(fallback.hits_async().await, 1);
    }

    #[tokio::test]
    async fn structured_call_retries_twice_on_validation_failure_then_errors() {
        let server = MockServer::start_async().await;
        let primary = server
            .mock_async(|when, then| {
                when.method(POST)
                    .path("/chat/completions")
                    .body_contains("response_format");
                then.status(400).json_body(json!({
                    "error": {"message": "unsupported", "type": "invalid_request_error"}
                }));
            })
            .await;
        // 降级路径永远回非 JSON → 校验失败 → 首次 + 2 次重试 = 3 次
        let garbage = server
            .mock_async(|when, then| {
                when.method(POST)
                    .path("/chat/completions")
                    .body_contains(FALLBACK_PROMPT_MARKER);
                then.status(200).json_body(json!({
                    "choices": [{"message": {"content": "抱歉，我做不到。"}}]
                }));
            })
            .await;

        let client = test_client(&server);
        let parts = PromptParts::user("给我一个开场镜头创意");
        let err = structured_call::<ShotIdea>(&client, Purpose::Extract, &parts)
            .await
            .unwrap_err();

        assert_eq!(err.code, "E_VALIDATION");
        assert!(!err.retriable);
        assert_eq!(primary.hits_async().await, 1);
        assert_eq!(garbage.hits_async().await, 1 + MAX_VALIDATION_RETRIES as usize);
    }

    #[test]
    fn fallback_prompt_embeds_schema_and_feeds_validation_error_back() {
        let parts = PromptParts::user("给我一个开场镜头创意");
        let schema = serde_json::to_value(schemars::schema_for!(ShotIdea)).unwrap();

        let first = build_fallback_user(&parts, &schema, None);
        assert!(first.contains("给我一个开场镜头创意"));
        assert!(first.contains(FALLBACK_PROMPT_MARKER));
        assert!(first.contains("duration_s"), "schema 必须全文嵌入 prompt");
        assert!(!first.contains(FEEDBACK_MARKER));

        let retry = build_fallback_user(&parts, &schema, Some("missing field `title`"));
        assert!(retry.contains(FEEDBACK_MARKER));
        assert!(retry.contains("missing field `title`"), "校验错误必须反馈进 prompt");
    }
}
