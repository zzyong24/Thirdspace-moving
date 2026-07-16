/**
 * 状态词汇表 —— UI_RULES §4（product-integrity 共享词汇）的唯一定义处。
 * 全站所有状态中文文案必须从本模块取值，禁止出现第二套同义词。
 */

/** 任务状态（契约任务终/非终态） */
export type TaskStatus =
  | "PENDING"
  | "RUNNING"
  | "SUCCEEDED"
  | "FAILED"
  | "CANCELLED"
  | "EXPIRED";

/** 任务状态中文文案（UI_RULES §4） */
export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  PENDING: "排队中",
  RUNNING: "生成中",
  SUCCEEDED: "已完成",
  FAILED: "失败",
  CANCELLED: "已取消",
  EXPIRED: "已过期",
} as const;

/** 资产状态 */
export type AssetStatus = "DRAFT" | "LOCKED";

export const ASSET_STATUS_LABEL: Record<AssetStatus, string> = {
  DRAFT: "草稿",
  LOCKED: "已锁定",
} as const;

/** 分镜状态 */
export type ShotStatus = "DRAFT" | "FINAL";

export const SHOT_STATUS_LABEL: Record<ShotStatus, string> = {
  DRAFT: "草稿",
  FINAL: "定稿",
} as const;

/** 提示词版本来源（PromptCardEditor 来源徽标四色固定） */
export type PromptSource = "compile" | "polish" | "review" | "manual";

export const PROMPT_SOURCE_LABEL: Record<PromptSource, string> = {
  compile: "编译",
  polish: "润色",
  review: "审核",
  manual: "手改",
} as const;

/**
 * 花费格式（UI_RULES §4）：`¥0.00`，两位小数。
 * 非法输入（NaN/Infinity）按 0 处理，避免 UI 出现 "¥NaN"。
 */
export function formatCny(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `¥${safe.toFixed(2)}`;
}
