//! LLM 适配层基础类型（SERVICE_CONTRACT §3）。

use serde::{Deserialize, Serialize};

/// OpenAI-compatible 端点配置。
///
/// 注意：key 本体**不**存于此结构（NFR-002：key 只进钥匙串）；
/// `api_key_ref` 仅保存钥匙串引用名，调用方在构造 [`super::LlmClient`] 时
/// 自行解析出明文 key 传入。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LlmProfile {
    /// 端点根地址，如 `https://api.deepseek.com/v1`（不含 `/chat/completions`）。
    pub base_url: String,
    /// 钥匙串引用名（非明文 key）。
    pub api_key_ref: String,
    /// 模型名，如 `deepseek-chat`。
    pub model: String,
}

/// Chat Completions 消息。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

impl ChatMessage {
    pub fn system(content: impl Into<String>) -> Self {
        Self { role: "system".into(), content: content.into() }
    }

    pub fn user(content: impl Into<String>) -> Self {
        Self { role: "user".into(), content: content.into() }
    }

    pub fn assistant(content: impl Into<String>) -> Self {
        Self { role: "assistant".into(), content: content.into() }
    }
}

/// 调用目的（契约 §3 日志字段 `purpose` 的枚举）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Purpose {
    Storyboard,
    Extract,
    Compile,
    Polish,
    Review,
    Assistant,
    Compliance,
}

impl Purpose {
    pub fn as_str(&self) -> &'static str {
        match self {
            Purpose::Storyboard => "storyboard",
            Purpose::Extract => "extract",
            Purpose::Compile => "compile",
            Purpose::Polish => "polish",
            Purpose::Review => "review",
            Purpose::Assistant => "assistant",
            Purpose::Compliance => "compliance",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn purpose_serializes_to_contract_lowercase() {
        // 契约 §3：purpose(storyboard|extract|compile|polish|review|assistant|compliance)
        assert_eq!(serde_json::to_value(Purpose::Storyboard).unwrap(), "storyboard");
        assert_eq!(serde_json::to_value(Purpose::Compliance).unwrap(), "compliance");
        assert_eq!(Purpose::Assistant.as_str(), "assistant");
    }
}
