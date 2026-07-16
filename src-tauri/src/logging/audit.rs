//! 写审计日志 `logs/write_audit.jsonl`（SERVICE_CONTRACT §2 写审计契约）。
//!
//! 所有写 `ai-context/` 的 command 在原子替换后追加一行：
//! `{ts, api_id, path, version_id?, origin: app|assistant|external}`。

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::AppError;

/// 写入来源。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WriteOrigin {
    App,
    Assistant,
    External,
}

/// 单条写审计记录。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WriteAuditRecord {
    /// RFC3339 时间戳。
    pub ts: String,
    /// 契约 API 编号，如 "API-012"。
    pub api_id: String,
    /// 被写文件的项目内相对路径。
    pub path: String,
    /// 版本号（提示词卡等带版本的写入）。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version_id: Option<String>,
    pub origin: WriteOrigin,
}

/// 向 `<logs_dir>/write_audit.jsonl` 追加一条记录（目录不存在则创建）。
pub fn append_write_audit(logs_dir: &Path, record: &WriteAuditRecord) -> Result<(), AppError> {
    std::fs::create_dir_all(logs_dir)
        .map_err(|e| AppError::new("E_FS_WRITE", format!("创建日志目录失败：{e}"), false))?;
    let line = serde_json::to_string(record)
        .map_err(|e| AppError::new("E_FS_WRITE", format!("审计记录序列化失败：{e}"), false))?;
    super::ai_log::append_jsonl_line(&logs_dir.join("write_audit.jsonl"), &line)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn write_audit_appends_jsonl_lines() {
        let dir = tempfile::tempdir().unwrap();
        let rec1 = WriteAuditRecord {
            ts: "2026-07-16T10:00:00Z".into(),
            api_id: "API-012".into(),
            path: "ai-context/storyboard/shots.json".into(),
            version_id: None,
            origin: WriteOrigin::App,
        };
        let rec2 = WriteAuditRecord {
            ts: "2026-07-16T10:01:00Z".into(),
            api_id: "API-028".into(),
            path: "ai-context/prompts/shot-001.json".into(),
            version_id: Some("v3".into()),
            origin: WriteOrigin::Assistant,
        };
        append_write_audit(dir.path(), &rec1).unwrap();
        append_write_audit(dir.path(), &rec2).unwrap();

        let content = std::fs::read_to_string(dir.path().join("write_audit.jsonl")).unwrap();
        let lines: Vec<&str> = content.lines().collect();
        assert_eq!(lines.len(), 2);
        let back1: WriteAuditRecord = serde_json::from_str(lines[0]).unwrap();
        assert_eq!(back1, rec1);
        // origin 序列化为契约小写枚举；version_id 为 None 时不出现
        assert!(lines[0].contains("\"origin\":\"app\""));
        assert!(!lines[0].contains("version_id"));
        assert!(lines[1].contains("\"origin\":\"assistant\""));
        assert!(lines[1].contains("\"version_id\":\"v3\""));
    }
}
