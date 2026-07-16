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
