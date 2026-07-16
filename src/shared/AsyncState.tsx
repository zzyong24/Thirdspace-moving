/**
 * AsyncState —— 统一异步三态封装（UI_RULES §3）：
 * loading（骨架屏）/ empty（引导文案 + 主 CTA）/ error（错误码映射文案 + 重试）。
 * 所有数据区块必须包一层，禁止裸内容。当前为最小实现，视觉细化在 DESIGN 切片补齐。
 */
import type { ReactNode } from "react";
import type { AppError } from "../api";

export interface AsyncStateProps {
  loading: boolean;
  error: AppError | null;
  /** 数据是否为空（由调用方判定，如 list.length === 0） */
  empty: boolean;
  /** empty 态引导文案 */
  emptyHint?: string;
  /** empty 态主 CTA */
  emptyAction?: ReactNode;
  /** error 态重试回调 */
  onRetry?: () => void;
  children: ReactNode;
}

export function AsyncState({
  loading,
  error,
  empty,
  emptyHint = "暂无数据",
  emptyAction,
  onRetry,
  children,
}: AsyncStateProps) {
  if (loading) {
    return (
      <div role="status" aria-label="加载中" data-async-state="loading">
        加载中…
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" data-async-state="error">
        <p>
          [{error.code}] {error.message}
        </p>
        {error.retriable && onRetry ? (
          <button type="button" onClick={onRetry}>
            重试
          </button>
        ) : null}
      </div>
    );
  }
  if (empty) {
    return (
      <div data-async-state="empty">
        <p>{emptyHint}</p>
        {emptyAction}
      </div>
    );
  }
  return <>{children}</>;
}
