//! AI 调用日志 `logs/ai_calls-YYYYMMDD.jsonl`（NFR-001 / SERVICE_CONTRACT §3）。
//!
//! 字段：`{ts, purpose, model, prompt_hash(sha256 前16位), tokens_in/out,
//! cost_est, duration_ms, ok, error_code?}`。按天滚动；[`retain`] 清理 >30 天旧文件。

use std::path::{Path, PathBuf};

use chrono::NaiveDate;
use serde::{Deserialize, Serialize};

use crate::error::AppError;

/// 日志保留窗口（天），契约 §1：保留 ≥30 天。
pub const RETENTION_DAYS: i64 = 30;

/// 单条 AI 调用记录（契约 §3 字段全集）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AiCallRecord {
    /// RFC3339 时间戳。
    pub ts: String,
    /// storyboard|extract|compile|polish|review|assistant|compliance。
    pub purpose: String,
    pub model: String,
    /// sha256 前 16 位 hex（不落 prompt 原文）。
    pub prompt_hash: String,
    pub tokens_in: Option<u64>,
    pub tokens_out: Option<u64>,
    pub cost_est: Option<f64>,
    pub duration_ms: u64,
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error_code: Option<String>,
}

/// prompt 摘要：sha256 十六进制前 16 位。
pub fn prompt_hash(prompt: &str) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(prompt.as_bytes());
    let hex: String = digest.iter().map(|b| format!("{b:02x}")).collect();
    hex[..16].to_string()
}

/// 追加写入器：绑定 `logs/` 目录，按天选文件。
#[derive(Debug, Clone)]
pub struct AiCallLogger {
    dir: PathBuf,
}

impl AiCallLogger {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self { dir: dir.into() }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    /// 以今天（UTC）为滚动日期追加一条记录，返回写入的文件路径。
    pub fn append(&self, record: &AiCallRecord) -> Result<PathBuf, AppError> {
        self.append_on(chrono::Utc::now().date_naive(), record)
    }

    /// 以指定日期追加（滚动逻辑的可测入口）。目录不存在则创建。
    pub fn append_on(&self, date: NaiveDate, record: &AiCallRecord) -> Result<PathBuf, AppError> {
        std::fs::create_dir_all(&self.dir).map_err(|e| {
            AppError::new("E_FS_WRITE", format!("创建日志目录失败：{e}"), false)
        })?;
        let path = self.dir.join(format!("ai_calls-{}.jsonl", date.format("%Y%m%d")));
        let line = serde_json::to_string(record).map_err(|e| {
            AppError::new("E_FS_WRITE", format!("日志记录序列化失败：{e}"), false)
        })?;
        append_jsonl_line(&path, &line)?;
        Ok(path)
    }
}

/// 启动时清理：删除 `dir` 下文件名带日期戳（`*-YYYYMMDD.jsonl`）且
/// 早于保留窗口（>30 天）的日志文件，返回被删除的路径列表。
pub fn retain(dir: &Path) -> Result<Vec<PathBuf>, AppError> {
    retain_with_today(dir, chrono::Utc::now().date_naive())
}

/// [`retain`] 的可测入口：注入"今天"。
pub fn retain_with_today(dir: &Path, today: NaiveDate) -> Result<Vec<PathBuf>, AppError> {
    let mut removed = Vec::new();
    if !dir.exists() {
        return Ok(removed);
    }
    let entries = std::fs::read_dir(dir)
        .map_err(|e| AppError::new("E_FS_READ", format!("读取日志目录失败：{e}"), false))?;
    for entry in entries {
        let Ok(entry) = entry else { continue };
        let path = entry.path();
        let Some(date) = dated_jsonl_date(&path) else {
            continue; // 无日期戳的文件（write_audit.jsonl 等）不参与清理
        };
        if (today - date).num_days() > RETENTION_DAYS {
            std::fs::remove_file(&path).map_err(|e| {
                AppError::new("E_FS_WRITE", format!("删除过期日志失败：{e}"), false)
            })?;
            removed.push(path);
        }
    }
    removed.sort();
    Ok(removed)
}

/// 从 `*-YYYYMMDD.jsonl` 文件名解析日期戳；不匹配返回 None。
fn dated_jsonl_date(path: &Path) -> Option<NaiveDate> {
    let name = path.file_name()?.to_str()?;
    let stem = name.strip_suffix(".jsonl")?;
    let (_, date_part) = stem.rsplit_once('-')?;
    if date_part.len() != 8 {
        return None;
    }
    NaiveDate::parse_from_str(date_part, "%Y%m%d").ok()
}

/// 以追加模式写一行（自动补 `\n`）。模块内共用（audit 也用）。
pub(crate) fn append_jsonl_line(path: &Path, line: &str) -> Result<(), AppError> {
    use std::io::Write;
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|e| AppError::new("E_FS_WRITE", format!("打开日志文件失败：{e}"), false))?;
    file.write_all(line.as_bytes())
        .and_then(|_| file.write_all(b"\n"))
        .map_err(|e| AppError::new("E_FS_WRITE", format!("写日志失败：{e}"), false))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn record(purpose: &str) -> AiCallRecord {
        AiCallRecord {
            ts: "2026-07-16T10:00:00Z".into(),
            purpose: purpose.into(),
            model: "test-model".into(),
            prompt_hash: prompt_hash("hello"),
            tokens_in: Some(10),
            tokens_out: Some(5),
            cost_est: None,
            duration_ms: 123,
            ok: true,
            error_code: None,
        }
    }

    #[test]
    fn prompt_hash_is_16_hex_chars_and_deterministic() {
        let h = prompt_hash("你好，世界");
        assert_eq!(h.len(), 16);
        assert!(h.chars().all(|c| c.is_ascii_hexdigit()));
        assert_eq!(h, prompt_hash("你好，世界"));
        assert_ne!(h, prompt_hash("你好，世界！"));
    }

    #[test]
    fn ai_call_log_rolls_by_day() {
        let dir = tempfile::tempdir().unwrap();
        let logger = AiCallLogger::new(dir.path());
        let d1 = NaiveDate::from_ymd_opt(2026, 7, 15).unwrap();
        let d2 = NaiveDate::from_ymd_opt(2026, 7, 16).unwrap();

        let p1 = logger.append_on(d1, &record("storyboard")).unwrap();
        logger.append_on(d1, &record("polish")).unwrap();
        let p2 = logger.append_on(d2, &record("assistant")).unwrap();

        assert_eq!(p1.file_name().unwrap(), "ai_calls-20260715.jsonl");
        assert_eq!(p2.file_name().unwrap(), "ai_calls-20260716.jsonl");

        let day1 = std::fs::read_to_string(&p1).unwrap();
        let lines: Vec<&str> = day1.lines().collect();
        assert_eq!(lines.len(), 2);
        let back: AiCallRecord = serde_json::from_str(lines[0]).unwrap();
        assert_eq!(back.purpose, "storyboard");
        // ok 时 error_code 不出现在 JSON 行里
        assert!(!lines[0].contains("error_code"));
        assert_eq!(std::fs::read_to_string(&p2).unwrap().lines().count(), 1);
    }

    #[test]
    fn retain_removes_files_older_than_30_days_only() {
        let dir = tempfile::tempdir().unwrap();
        let old = dir.path().join("ai_calls-20260601.jsonl"); // 45 天前
        let edge = dir.path().join("ai_calls-20260616.jsonl"); // 恰好 30 天，保留
        let fresh = dir.path().join("ai_calls-20260715.jsonl");
        let audit = dir.path().join("write_audit.jsonl"); // 无日期戳，不参与清理
        let other = dir.path().join("notes.txt");
        for p in [&old, &edge, &fresh, &audit, &other] {
            std::fs::write(p, "x\n").unwrap();
        }

        let today = NaiveDate::from_ymd_opt(2026, 7, 16).unwrap();
        let removed = retain_with_today(dir.path(), today).unwrap();

        assert_eq!(removed, vec![old.clone()]);
        assert!(!old.exists());
        assert!(edge.exists());
        assert!(fresh.exists());
        assert!(audit.exists());
        assert!(other.exists());
    }
}
