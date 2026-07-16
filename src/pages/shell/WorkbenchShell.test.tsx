/**
 * PAGE-002 工作台骨架组件测试：六阶段导航 + 设置、完成度徽标规则、
 * 「规划中」徽标（任务小组件 / BudgetBar，binding API-021/033 属 T-010）、
 * 完成度状态词单一来源（不许出现第二套状态词）。
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

// vitest 未开 globals，RTL 不会自动注册 cleanup —— 显式清理避免跨用例 DOM 累积
afterEach(() => {
  cleanup();
});

import type { ProjectSummary } from "../../api";
import { STAGE_PROGRESS_LABEL, WorkbenchShell } from "./WorkbenchShell";

function summaryFixture(partial?: Partial<ProjectSummary["summary"]>): ProjectSummary {
  return {
    meta: {
      schema_version: "1.0",
      name: "测试项目",
      created_at: "2026-07-16T10:00:00Z",
      path: "/w/proj",
    },
    summary: {
      script_chars: 0,
      asset_count: 0,
      shot_count: 0,
      take_count: 0,
      ...partial,
    },
  };
}

describe("PAGE-002 工作台骨架", () => {
  it("渲染六阶段导航 + 底部设置 + 顶栏项目名", () => {
    render(<WorkbenchShell project={summaryFixture()} onBackHome={() => {}} />);

    for (const label of ["剧本", "资产", "分镜", "提示词", "生成", "导出", "设置"]) {
      expect(screen.getByRole("button", { name: new RegExp(label) })).toBeTruthy();
    }
    expect(screen.getByText("测试项目")).toBeTruthy();
  });

  it("任务小组件与 BudgetBar 位置显式标「规划中」徽标", () => {
    render(<WorkbenchShell project={summaryFixture()} onBackHome={() => {}} />);

    const planned = screen.getAllByText("规划中");
    // 任务小组件 + BudgetBar 两处
    expect(planned.length).toBeGreaterThanOrEqual(2);
  });

  it("完成度徽标按 project_open 摘要简单规则：有剧本=剧本已完成，无资产=资产未开始", () => {
    render(
      <WorkbenchShell
        project={summaryFixture({ script_chars: 120, asset_count: 0 })}
        onBackHome={() => {}}
      />,
    );

    expect(screen.getByTestId("stage-progress-script").textContent).toBe(
      STAGE_PROGRESS_LABEL.done,
    );
    expect(screen.getByTestId("stage-progress-assets").textContent).toBe(
      STAGE_PROGRESS_LABEL.not_started,
    );
  });

  it("完成度状态词只来自 STAGE_PROGRESS_LABEL（不许出现第二套状态词）", () => {
    const { container } = render(
      <WorkbenchShell
        project={summaryFixture({ script_chars: 1, shot_count: 2, take_count: 3 })}
        onBackHome={() => {}}
      />,
    );

    const allowed = new Set(Object.values(STAGE_PROGRESS_LABEL));
    const badges = container.querySelectorAll("[data-stage-progress]");
    expect(badges.length).toBe(6);
    for (const badge of badges) {
      expect(allowed.has(badge.textContent ?? "")).toBe(true);
    }
  });
});
