//! 项目域（SERVICE_CONTRACT §2.1）：API-001 project_create /
//! API-002 project_open / API-003 project_recent。
//!
//! 分层：`core.rs` 为纯逻辑（路径/时间显式传入，tempdir 可测），本文件只做
//! Tauri command 包装（解析 app_config_dir、串联 recent 登记）。
//! 原子写 util 在 `fs_util.rs`（跨切片复用件）。

pub mod core;
pub mod fs_util;

use std::path::Path;

use chrono::Utc;
use tauri::Manager;

use crate::error::AppError;
pub use core::{ProjectMeta, ProjectSummary, RecentEntry};

/// App 配置目录（recent.json 所在），经 tauri path resolver 解析。
fn config_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, AppError> {
    app.path()
        .app_config_dir()
        .map_err(|e| AppError::new("E_FS_IO", format!("无法解析应用配置目录：{e}"), false))
}

/// API-001：创建项目。目录已存在 → E_EXISTS；无权限 → E_FS_DENIED。
/// 成功后登记最近列表（登记失败不影响主结果——recent 是可重建的衍生态）。
#[tauri::command]
pub fn project_create(
    app: tauri::AppHandle,
    path: String,
    name: String,
    template_id: Option<String>,
) -> Result<ProjectMeta, AppError> {
    let meta = core::create_project(Path::new(&path), &name, template_id.as_deref(), Utc::now())?;
    if let Ok(cfg) = config_dir(&app) {
        let _ = core::record_recent(&cfg, &meta.path, &meta.name, Utc::now());
    }
    Ok(meta)
}

/// API-002：打开项目。缺 manifest → E_NOT_PROJECT；major > 1 → E_SCHEMA_NEWER。
#[tauri::command]
pub fn project_open(app: tauri::AppHandle, path: String) -> Result<ProjectSummary, AppError> {
    let summary = core::open_project(Path::new(&path))?;
    if let Ok(cfg) = config_dir(&app) {
        let _ = core::record_recent(&cfg, &summary.meta.path, &summary.meta.name, Utc::now());
    }
    Ok(summary)
}

/// API-003：最近项目列表（去重、倒序、上限 20、missing 标记）。
#[tauri::command]
pub fn project_recent(app: tauri::AppHandle) -> Result<Vec<RecentEntry>, AppError> {
    core::list_recent(&config_dir(&app)?)
}
