/**
 * typed adapter —— 前端与 Rust 核心之间的唯一出入口（SERVICE_CONTRACT §0 L1 契约）。
 * 页面/组件禁止直接 import "@tauri-apps/api/core"，一律经由本模块。
 */
import { invoke as tauriInvoke } from "@tauri-apps/api/core";

/** 与 src-tauri/src/error.rs 的 AppError 同构（契约 §2 通用约定 + §5 错误码 schema）。 */
export interface AppError {
  /** 错误码，命名空间见契约 §5：E_FS_* / E_SCHEMA_* / E_TASK_* / E_PROVIDER_* / E_BUDGET_* / E_KEYRING / E_FFMPEG / E_NOT_FOUND / E_VALIDATION */
  code: string;
  message: string;
  detail?: unknown;
  retriable: boolean;
}

/** 判断任意抛出值是否为规范化后的 AppError。 */
export function isAppError(e: unknown): e is AppError {
  return (
    typeof e === "object" &&
    e !== null &&
    typeof (e as AppError).code === "string" &&
    typeof (e as AppError).message === "string" &&
    typeof (e as AppError).retriable === "boolean"
  );
}

/**
 * 错误规范化：任何来自 invoke 的拒因（Rust AppError 序列化对象 / 字符串 / 未知异常）
 * 统一收敛为 AppError，UI 层只处理这一种错误形态（UI_RULES §5：禁止裸 toast 未知错误）。
 */
export function normalizeError(e: unknown): AppError {
  if (isAppError(e)) return e;
  if (typeof e === "string") {
    return { code: "E_VALIDATION", message: e, retriable: false };
  }
  if (e instanceof Error) {
    return { code: "E_VALIDATION", message: e.message, detail: e, retriable: false };
  }
  return {
    code: "E_VALIDATION",
    message: "未知错误（已规范化）",
    detail: e,
    retriable: false,
  };
}

/**
 * 统一 invoke 封装：所有 Tauri command 调用必须走这里。
 * 失败时 reject 一个规范化的 AppError。
 */
export async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await tauriInvoke<T>(cmd, args);
  } catch (e) {
    throw normalizeError(e);
  }
}

// ---------------------------------------------------------------------------
// 具体 command 绑定（随契约 §2 各域逐步补齐）
// ---------------------------------------------------------------------------

/** 最小链路验证 command：证明 invoke 链路通。 */
export function ping(): Promise<string> {
  return invoke<string>("ping");
}

// ---- 项目域（SERVICE_CONTRACT §2.1，Rust 侧 src-tauri/src/project/）-------

/** API-001 出参：项目元信息（manju.project.json 内容 + 项目根绝对路径）。 */
export interface ProjectMeta {
  schema_version: string;
  name: string;
  created_at: string;
  path: string;
}

/** 各域摘要（API-002 出参组成部分；空文件/缺文件 = 0）。 */
export interface DomainSummary {
  /** 剧本字数（script.md 非空白字符数） */
  script_chars: number;
  asset_count: number;
  shot_count: number;
  take_count: number;
}

/** API-002 出参：ProjectMeta + 各域摘要。 */
export interface ProjectSummary {
  meta: ProjectMeta;
  summary: DomainSummary;
}

/** API-003 出参单条；missing = 路径已不存在（UI 置灰提示）。 */
export interface RecentEntry {
  path: string;
  name: string;
  last_opened: string;
  missing: boolean;
}

/** API-001 project_create：目录已存在 → E_EXISTS；无权限 → E_FS_DENIED。 */
export function projectCreate(args: {
  path: string;
  name: string;
  templateId?: string;
}): Promise<ProjectMeta> {
  return invoke<ProjectMeta>("project_create", args);
}

/** API-002 project_open：缺 manifest → E_NOT_PROJECT；major>1 → E_SCHEMA_NEWER。 */
export function projectOpen(path: string): Promise<ProjectSummary> {
  return invoke<ProjectSummary>("project_open", { path });
}

/** API-003 project_recent：最近项目（去重、倒序、上限 20、missing 标记）。 */
export function projectRecent(): Promise<RecentEntry[]> {
  return invoke<RecentEntry[]>("project_recent");
}
