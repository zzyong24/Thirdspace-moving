//! 全链路日志（PRODUCT_SPEC NFR-001 / SERVICE_CONTRACT §2 写审计契约 + §3）。
//!
//! - AI 调用日志：`logs/ai_calls-YYYYMMDD.jsonl`，按天滚动，保留 ≥30 天
//!   （启动时调 [`retain`] 清理超期文件）。
//! - 写审计日志：`logs/write_audit.jsonl`（各域写 `ai-context/` 后调
//!   [`append_write_audit`]）。
//! - **key 永不入日志**：所有可能含供应商响应原文的字段先过 [`redact`]。
//!
//! 本模块不依赖 `llm` 模块（`llm` 依赖本模块）。

pub mod ai_log;
pub mod audit;
pub mod redact;

pub use ai_log::{prompt_hash, retain, retain_with_today, AiCallLogger, AiCallRecord, RETENTION_DAYS};
pub use audit::{append_write_audit, WriteAuditRecord, WriteOrigin};
pub use redact::redact;
