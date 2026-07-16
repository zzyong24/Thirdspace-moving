//! 项目域核心逻辑（SERVICE_CONTRACT §2.1 API-001/002/003）。
//!
//! 与 Tauri 运行时解耦：本文件全部函数只依赖显式传入的路径与时间，
//! 便于 tempdir 单测；command 包装层见 `mod.rs`。

use std::path::Path;

use chrono::{DateTime, SecondsFormat, Utc};
use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::schema::Project;

use super::fs_util::{atomic_write, atomic_write_json, map_io_error};

/// 最近项目列表上限（契约 API-003：去重、按时间倒序、上限 20）。
pub const RECENT_LIMIT: usize = 20;

// ---------------------------------------------------------------------------
// 类型（与前端 src/api/index.ts 同构）
// ---------------------------------------------------------------------------

/// API-001 出参：项目元信息 = manju.project.json 内容 + 绝对路径。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ProjectMeta {
    pub schema_version: String,
    pub name: String,
    pub created_at: String,
    /// 项目根目录绝对路径（不落盘到 manju.project.json，随出参返回）
    pub path: String,
}

/// 各域摘要（API-002 出参组成部分；空文件/缺文件 = 0）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
pub struct DomainSummary {
    /// 剧本字数（script.md 非空白字符数）
    pub script_chars: u64,
    pub asset_count: u64,
    pub shot_count: u64,
    pub take_count: u64,
}

/// API-002 出参：`ProjectMeta + 各域摘要`。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ProjectSummary {
    pub meta: ProjectMeta,
    pub summary: DomainSummary,
}

/// API-003 出参单条：`{path, name, last_opened}` + missing 标记
/// （additive 字段：路径已不存在的条目打标记，UI 可置灰）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RecentEntry {
    pub path: String,
    pub name: String,
    pub last_opened: String,
    #[serde(default)]
    pub missing: bool,
}

/// `recent.json`（App 配置目录）文件形态，顶层带 schema_version（契约 §1 兼容规则）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
struct RecentFile {
    schema_version: String,
    entries: Vec<RecentEntry>,
}

// 备注：ai-context 各列表 json 的统一容器形态为 `{schema_version, <key>: []}` ——
// 契约 §1 要求每个 json 顶层带 schema_version，故列表不落成裸数组。

// ---------------------------------------------------------------------------
// API-001 project_create
// ---------------------------------------------------------------------------

/// 创建项目目录结构（契约 §1 目录布局）。目录已存在 → `E_EXISTS`（无副作用）。
///
/// `template_id`（StyleTemplate）当前只透传进 OVERVIEW.md 记录；风格模板的
/// 实际内容注入属后续切片（PAGE_SPEC PAGE-001 的模板下拉为 static 选项）。
pub fn create_project(
    root: &Path,
    name: &str,
    template_id: Option<&str>,
    now: DateTime<Utc>,
) -> Result<ProjectMeta, AppError> {
    if root.exists() {
        return Err(AppError::new(
            "E_EXISTS",
            format!("目录已存在：{}", root.display()),
            false,
        ));
    }

    // 目录结构（契约 §1）
    for d in [
        "ai-context/script",
        "ai-context/assets",
        "ai-context/storyboard",
        "ai-context/prompts",
        "ai-context/takes",
        "ai-context/assistant/sessions",
        "media/assets",
        "media/shots",
        "logs",
    ] {
        let dir = root.join(d);
        std::fs::create_dir_all(&dir).map_err(|e| map_io_error(&e, &dir))?;
    }

    let created_at = format_ts(now);

    // manju.project.json（schema::Project，schema_version "1.0"）
    let project = Project {
        schema_version: "1.0".to_string(),
        name: name.to_string(),
        created_at: created_at.clone(),
        default_provider_profile: None,
    };
    atomic_write_json(&root.join("manju.project.json"), &project)?;

    // OVERVIEW.md —— 助手与外部 agent 的入口文件
    let overview = format!(
        "# {name}\n\n> manju-studio 项目总览（题材/风格圣经/统计）。\n> 本文件是内置助手与外部 agent 的入口。\n\n- 创建时间：{created_at}\n- 风格模板：{}\n\n## 题材\n\n（待填写）\n\n## 风格圣经\n\n（待填写）\n",
        template_id.unwrap_or("无")
    );
    atomic_write(&root.join("ai-context/OVERVIEW.md"), overview.as_bytes())?;

    // ai-context 各列表 json（顶层 schema_version，契约 §1 兼容规则）
    let list_files: [(&str, &str); 3] = [
        ("ai-context/assets/assets.json", "assets"),
        ("ai-context/storyboard/shots.json", "shots"),
        ("ai-context/takes/takes.json", "takes"),
    ];
    for (rel, key) in list_files {
        let value = serde_json::json!({ "schema_version": "1.0", key: [] });
        atomic_write_json(&root.join(rel), &value)?;
    }

    // 写审计（契约 §2 写审计契约：所有写 ai-context 的 command 落审计行）
    for rel in [
        "ai-context/OVERVIEW.md",
        "ai-context/assets/assets.json",
        "ai-context/storyboard/shots.json",
        "ai-context/takes/takes.json",
    ] {
        append_write_audit(root, "API-001", rel, now)?;
    }

    Ok(ProjectMeta {
        schema_version: project.schema_version,
        name: project.name,
        created_at,
        path: root.to_string_lossy().to_string(),
    })
}

// ---------------------------------------------------------------------------
// API-002 project_open
// ---------------------------------------------------------------------------

/// 打开项目：校验 manju.project.json（缺 → `E_NOT_PROJECT`；major > 1 →
/// `E_SCHEMA_NEWER`），返回 meta + 各域摘要。只读，天然幂等。
pub fn open_project(root: &Path) -> Result<ProjectSummary, AppError> {
    let manifest_path = root.join("manju.project.json");
    let text = std::fs::read_to_string(&manifest_path).map_err(|e| {
        if e.kind() == std::io::ErrorKind::PermissionDenied {
            map_io_error(&e, &manifest_path)
        } else {
            AppError::new(
                "E_NOT_PROJECT",
                format!("该目录不是 manju 项目（缺少 manju.project.json）：{}", root.display()),
                false,
            )
        }
    })?;
    let project: Project = serde_json::from_str(&text).map_err(|e| {
        AppError::new(
            "E_NOT_PROJECT",
            format!("manju.project.json 无法解析：{e}"),
            false,
        )
    })?;

    // 兼容规则（契约 §1）：major > 1 → 提示升级 App
    let major = project
        .schema_version
        .split('.')
        .next()
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(0);
    if major > 1 {
        return Err(AppError::new(
            "E_SCHEMA_NEWER",
            format!(
                "项目数据版本（{}）高于本 App 支持的版本（1.x），请升级 manju-studio 后再打开",
                project.schema_version
            ),
            false,
        ));
    }

    let summary = DomainSummary {
        script_chars: count_script_chars(&root.join("ai-context/script/script.md")),
        asset_count: count_list_items(&root.join("ai-context/assets/assets.json"), "assets"),
        shot_count: count_list_items(&root.join("ai-context/storyboard/shots.json"), "shots"),
        take_count: count_list_items(&root.join("ai-context/takes/takes.json"), "takes"),
    };

    Ok(ProjectSummary {
        meta: ProjectMeta {
            schema_version: project.schema_version,
            name: project.name,
            created_at: project.created_at,
            path: root.to_string_lossy().to_string(),
        },
        summary,
    })
}

// ---------------------------------------------------------------------------
// API-003 project_recent
// ---------------------------------------------------------------------------

/// open/create 成功后登记最近项目：去重（按 path）、时间倒序、上限 20。
pub fn record_recent(
    config_dir: &Path,
    project_path: &str,
    name: &str,
    now: DateTime<Utc>,
) -> Result<(), AppError> {
    std::fs::create_dir_all(config_dir).map_err(|e| map_io_error(&e, config_dir))?;

    let mut entries = read_recent_file(config_dir);
    entries.retain(|e| e.path != project_path);
    entries.insert(
        0,
        RecentEntry {
            path: project_path.to_string(),
            name: name.to_string(),
            last_opened: format_ts(now),
            missing: false,
        },
    );
    entries.sort_by(|a, b| b.last_opened.cmp(&a.last_opened));
    entries.truncate(RECENT_LIMIT);

    atomic_write_json(
        &config_dir.join("recent.json"),
        &RecentFile {
            schema_version: "1.0".to_string(),
            entries,
        },
    )
}

/// 读取最近项目列表；路径已不存在的条目打 `missing` 标记。
pub fn list_recent(config_dir: &Path) -> Result<Vec<RecentEntry>, AppError> {
    let mut entries = read_recent_file(config_dir);
    entries.sort_by(|a, b| b.last_opened.cmp(&a.last_opened));
    for e in &mut entries {
        e.missing = !Path::new(&e.path).exists();
    }
    Ok(entries)
}

// ---------------------------------------------------------------------------
// 内部工具
// ---------------------------------------------------------------------------

/// rfc3339 秒级时间戳（全部落盘时间的统一格式，可按字典序比较排序）。
pub(crate) fn format_ts(t: DateTime<Utc>) -> String {
    t.to_rfc3339_opts(SecondsFormat::Secs, true)
}

/// recent.json 容错读取：缺文件/损坏一律回退空表（recent 是可重建的衍生态）。
fn read_recent_file(config_dir: &Path) -> Vec<RecentEntry> {
    std::fs::read_to_string(config_dir.join("recent.json"))
        .ok()
        .and_then(|text| serde_json::from_str::<RecentFile>(&text).ok())
        .map(|f| f.entries)
        .unwrap_or_default()
}

/// 剧本字数：script.md 的非空白字符数。缺文件/空文件 = 0。
fn count_script_chars(path: &Path) -> u64 {
    std::fs::read_to_string(path)
        .map(|text| text.chars().filter(|c| !c.is_whitespace()).count() as u64)
        .unwrap_or(0)
}

/// 列表 json 计数：读 `{schema_version, <key>: [...]}` 的数组长度。
/// 缺文件/空文件/损坏 = 0（摘要为展示用途，容错读取）。
fn count_list_items(path: &Path, key: &str) -> u64 {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|v| v.get(key).and_then(|a| a.as_array().map(|a| a.len() as u64)))
        .unwrap_or(0)
}

/// 写审计（契约 §2）：向 `logs/write_audit.jsonl` 追加
/// `{ts, api_id, path, origin}`。审计是日志（追加型），不走原子替换。
fn append_write_audit(
    project_root: &Path,
    api_id: &str,
    rel_path: &str,
    now: DateTime<Utc>,
) -> Result<(), AppError> {
    use std::io::Write;
    let audit_path = project_root.join("logs/write_audit.jsonl");
    let line = serde_json::json!({
        "ts": format_ts(now),
        "api_id": api_id,
        "path": rel_path,
        "origin": "app",
    });
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&audit_path)
        .map_err(|e| map_io_error(&e, &audit_path))?;
    writeln!(file, "{line}").map_err(|e| map_io_error(&e, &audit_path))
}

// ---------------------------------------------------------------------------
// 单测（tempdir；契约 §2.1 幂等语义 + 错误码 + 摘要统计）
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    fn now() -> DateTime<Utc> {
        Utc::now()
    }

    /// 契约 §1 全目录布局：create 后所有目录与 json 文件到位，schema_version "1.0"。
    #[test]
    fn create_scaffolds_full_structure() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("my-proj");

        let meta = create_project(&root, "测试项目", None, now()).unwrap();
        assert_eq!(meta.schema_version, "1.0");
        assert_eq!(meta.name, "测试项目");
        assert_eq!(meta.path, root.to_string_lossy());

        // 目录
        for d in [
            "ai-context/script",
            "ai-context/assets",
            "ai-context/storyboard",
            "ai-context/prompts",
            "ai-context/takes",
            "ai-context/assistant/sessions",
            "media/assets",
            "media/shots",
            "logs",
        ] {
            assert!(root.join(d).is_dir(), "缺目录 {d}");
        }
        // 文件 + schema_version
        assert!(root.join("ai-context/OVERVIEW.md").is_file());
        for f in [
            "manju.project.json",
            "ai-context/assets/assets.json",
            "ai-context/storyboard/shots.json",
            "ai-context/takes/takes.json",
        ] {
            let v: serde_json::Value =
                serde_json::from_str(&std::fs::read_to_string(root.join(f)).unwrap()).unwrap();
            assert_eq!(v["schema_version"], "1.0", "{f} schema_version 不为 1.0");
        }
        // 写审计（契约 §2 写审计契约：写 ai-context 后追加 write_audit.jsonl）
        let audit = std::fs::read_to_string(root.join("logs/write_audit.jsonl")).unwrap();
        assert!(audit.lines().count() >= 3, "ai-context 三个 json 写入应有审计行");
        assert!(audit.contains("API-001"));
    }

    /// 契约幂等语义：目录已存在即失败（E_EXISTS），且对已有内容无副作用。
    #[test]
    fn create_on_existing_dir_fails_e_exists_without_side_effects() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("proj");
        create_project(&root, "首建", None, now()).unwrap();
        let before = std::fs::read_to_string(root.join("manju.project.json")).unwrap();

        let err = create_project(&root, "重建", None, now()).unwrap_err();
        assert_eq!(err.code, "E_EXISTS");

        let after = std::fs::read_to_string(root.join("manju.project.json")).unwrap();
        assert_eq!(before, after, "第二次 create 不得改动既有文件");
    }

    /// 缺 manju.project.json → E_NOT_PROJECT。
    #[test]
    fn open_without_manifest_fails_e_not_project() {
        let tmp = tempfile::tempdir().unwrap();
        let err = open_project(tmp.path()).unwrap_err();
        assert_eq!(err.code, "E_NOT_PROJECT");
    }

    /// manifest 损坏（非法 JSON）同样按 E_NOT_PROJECT 处理。
    #[test]
    fn open_with_corrupt_manifest_fails_e_not_project() {
        let tmp = tempfile::tempdir().unwrap();
        std::fs::write(tmp.path().join("manju.project.json"), "not-json{").unwrap();
        let err = open_project(tmp.path()).unwrap_err();
        assert_eq!(err.code, "E_NOT_PROJECT");
    }

    /// major > 1 → E_SCHEMA_NEWER（契约 §1：读到更高 major 提示升级 App）。
    #[test]
    fn open_with_newer_major_fails_e_schema_newer() {
        let tmp = tempfile::tempdir().unwrap();
        std::fs::write(
            tmp.path().join("manju.project.json"),
            r#"{"schema_version":"2.0","name":"future","created_at":"2026-07-16T00:00:00Z"}"#,
        )
        .unwrap();
        let err = open_project(tmp.path()).unwrap_err();
        assert_eq!(err.code, "E_SCHEMA_NEWER");
    }

    /// 摘要统计：空项目全 0；写入剧本/资产/分镜/take 后计数正确。
    #[test]
    fn open_summary_counts_are_correct() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("proj");
        create_project(&root, "统计", None, now()).unwrap();

        // 新建项目：全 0
        let fresh = open_project(&root).unwrap();
        assert_eq!(fresh.summary, DomainSummary::default());
        assert_eq!(fresh.meta.name, "统计");

        // 剧本字数 = 非空白字符数（"第一章 你好世界" → 7）
        std::fs::write(
            root.join("ai-context/script/script.md"),
            "第一章 你好世界\n",
        )
        .unwrap();
        // 2 资产 / 3 镜 / 1 take
        std::fs::write(
            root.join("ai-context/assets/assets.json"),
            r#"{"schema_version":"1.0","assets":[{"id":"A-1"},{"id":"A-2"}]}"#,
        )
        .unwrap();
        std::fs::write(
            root.join("ai-context/storyboard/shots.json"),
            r#"{"schema_version":"1.0","shots":[{"shot_id":"S-1"},{"shot_id":"S-2"},{"shot_id":"S-3"}]}"#,
        )
        .unwrap();
        std::fs::write(
            root.join("ai-context/takes/takes.json"),
            r#"{"schema_version":"1.0","takes":[{"take_id":"TK-1"}]}"#,
        )
        .unwrap();

        let opened = open_project(&root).unwrap();
        assert_eq!(
            opened.summary,
            DomainSummary {
                script_chars: 7,
                asset_count: 2,
                shot_count: 3,
                take_count: 1,
            }
        );
    }

    /// recent：去重（同 path 取最新）、时间倒序、上限 20、missing 标记。
    #[test]
    fn recent_dedups_orders_caps_and_flags_missing() {
        let tmp = tempfile::tempdir().unwrap();
        let cfg = tmp.path().join("app-config");

        // 真实存在的项目目录 a；b 不存在（missing 标记对象）
        let a = tmp.path().join("proj-a");
        std::fs::create_dir_all(&a).unwrap();
        let a_str = a.to_string_lossy().to_string();

        let t0 = Utc::now() - chrono::Duration::minutes(10);
        let t1 = Utc::now() - chrono::Duration::minutes(5);
        let t2 = Utc::now();

        record_recent(&cfg, &a_str, "旧名", t0).unwrap();
        record_recent(&cfg, "/nonexistent/proj-b", "b", t1).unwrap();
        record_recent(&cfg, &a_str, "新名", t2).unwrap(); // 同 path 去重 + 更新

        let list = list_recent(&cfg).unwrap();
        assert_eq!(list.len(), 2, "同 path 必须去重");
        assert_eq!(list[0].path, a_str, "最近打开的排最前");
        assert_eq!(list[0].name, "新名");
        assert!(!list[0].missing);
        assert_eq!(list[1].path, "/nonexistent/proj-b");
        assert!(list[1].missing, "路径不存在的条目必须打 missing 标记");

        // 上限 20
        for i in 0..30 {
            record_recent(&cfg, &format!("/p/{i}"), &format!("p{i}"), Utc::now()).unwrap();
        }
        let capped = list_recent(&cfg).unwrap();
        assert_eq!(capped.len(), RECENT_LIMIT);
    }

    /// 配置目录还不存在时 list 返回空表（首启动无 recent.json）。
    #[test]
    fn recent_list_is_empty_when_no_file() {
        let tmp = tempfile::tempdir().unwrap();
        let list = list_recent(&tmp.path().join("no-such-dir")).unwrap();
        assert!(list.is_empty());
    }
}
