//! ai-context 核心 schema 的 Rust 类型（SERVICE_CONTRACT §1 目录布局的最小字段版）。
//!
//! 兼容规则（契约 §1）：每个 json 文件带顶层 `schema_version`，格式 `major.minor`
//! 两位（如 "1.0"）；minor 递增 = 新增字段（additive-only），major 递增 = 破坏性变更。
//! 本文件全部类型 `1.0` 起版。字段将随各域切片逐步补齐，当前只保留最小骨架。

#![allow(dead_code)] // 骨架阶段：类型先于使用点落地

use serde::{Deserialize, Serialize};

/// schema_version 默认值（契约定稿即全部文件 "1.0" 起版）。
pub fn default_schema_version() -> String {
    "1.0".to_string()
}

/// `manju.project.json` —— 项目清单。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Project {
    #[serde(default = "default_schema_version")]
    pub schema_version: String,
    pub name: String,
    pub created_at: String,
    /// 默认供应商/模型配置引用（provider profile id）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub default_provider_profile: Option<String>,
}

/// `ai-context/storyboard/shots.json` 中的单镜。
/// 契约 §1 注释字段：{shot_id, group_id, 镜号, 景别, 时长, 转场, 主体动作, 叙事功能, 台词, 音效, asset_refs[], status}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Shot {
    #[serde(default = "default_schema_version")]
    pub schema_version: String,
    pub shot_id: String,
    pub group_id: String,
    /// 镜号（展示用序号，mono 字体）
    pub shot_no: u32,
    /// 景别
    pub framing: String,
    /// 时长（秒）
    pub duration_s: f64,
    /// 转场
    pub transition: String,
    /// 主体动作
    pub subject_action: String,
    /// 叙事功能
    pub narrative_function: String,
    /// 台词
    pub dialogue: String,
    /// 音效
    pub sfx: String,
    pub asset_refs: Vec<String>,
    /// 分镜状态：draft | final（中文文案见前端 vocabulary.ts：草稿/定稿）
    pub status: String,
}

/// `ai-context/assets/assets.json` 中的单资产索引项。
/// 契约 §1 注释字段：[{id, type, name, desc, locked_take, ref_media[], referenced_by_shots[]}]
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Asset {
    #[serde(default = "default_schema_version")]
    pub schema_version: String,
    pub id: String,
    /// 资产类型（角色/场景/道具等）
    pub r#type: String,
    pub name: String,
    pub desc: String,
    /// 已锁定的 take id；None = 草稿（未锁定）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub locked_take: Option<String>,
    pub ref_media: Vec<String>,
    pub referenced_by_shots: Vec<String>,
}

/// 提示词单版本（版本仅追加，不覆盖 —— 契约 §2.5）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct PromptVersion {
    pub version_id: String,
    /// 来源：compile | polish | review | manual（中文文案：编译/润色/审核/手改）
    pub source: String,
    pub content: String,
    pub created_at: String,
}

/// 单通道提示词：当前版指针 + 版本历史。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
pub struct PromptChannel {
    /// 当前版 version_id（回滚 = 指针切换，API-017）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub current: Option<String>,
    pub versions: Vec<PromptVersion>,
}

/// `ai-context/prompts/<shot-id>.json` —— 双通道提示词卡。
/// 契约 §1 注释：{image:{current,versions[]}, video_group:{current,versions[]}}
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct PromptCard {
    #[serde(default = "default_schema_version")]
    pub schema_version: String,
    pub shot_id: String,
    pub image: PromptChannel,
    pub video_group: PromptChannel,
}

/// `ai-context/takes/takes.json` 中的单 take 元数据。
/// 契约 §1 注释字段：[{take_id, shot_id, task_id, media_path, selected, created_at, cost}]
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Take {
    #[serde(default = "default_schema_version")]
    pub schema_version: String,
    pub take_id: String,
    pub shot_id: String,
    pub task_id: String,
    /// media/ 下的相对路径（契约 DEC-003：ai-context 只存相对路径引用）
    pub media_path: String,
    pub selected: bool,
    pub created_at: String,
    /// 花费（CNY）
    pub cost: f64,
}
