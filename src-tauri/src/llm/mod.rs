//! LLM 适配层（SERVICE_CONTRACT §3 · T-007）。
//!
//! 统一走 OpenAI-compatible Chat Completions 形态（`base_url + api_key + model`），
//! 覆盖 DeepSeek / Kimi / 通义 / OpenAI / Claude 网关等任何兼容端点。
//!
//! - 非流式：[`LlmClient::chat`]；流式（SSE，供 T-015）：[`LlmClient::chat_stream`]。
//! - 结构化输出共用封装：[`structured_call`]（优先 `response_format: json_schema`，
//!   失败/不支持时降级「schema 嵌入 prompt + 输出抽取 + serde 校验重试 ≤2」）。
//! - 错误映射：[`error_map::map_provider_error`]（HTTP 状态 + OpenAI 错误体 type → 统一 AppError 码）。
//! - 重试：TRANSIENT/RATE 退避 `2s × 2^attempt` 上限 30s，≤3 次（契约 §4.2），sleep 可注入。
//! - 每次调用落 `logs/ai_calls-YYYYMMDD.jsonl`（NFR-001，见 `crate::logging`）。
//!
//! 本模块为内部库，不注册 Tauri command；消费方：T-008/009/012/015/016。

pub mod client;
pub mod error_map;
pub mod extract;
pub mod retry;
pub mod sse;
pub mod structured;
pub mod types;

pub use client::{ChatOutcome, ChatRequest, LlmClient};
pub use structured::{structured_call, structured_call_with_schema, PromptParts};
pub use types::{ChatMessage, LlmProfile, Purpose};
