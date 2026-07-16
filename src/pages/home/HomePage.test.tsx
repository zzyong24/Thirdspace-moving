/**
 * PAGE-001 首页组件测试：空态 / 错误态（recent 加载失败）/ 打开失败区块 ErrorState
 * （E_NOT_PROJECT 修复指引）/ 最近列表渲染。
 * api 与 dialog 插件均 mock，测试只验证 UI 契约（PAGE_SPEC PAGE-001 + UI_RULES §3/§5）。
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AppError, RecentEntry } from "../../api";
import { HomePage } from "./HomePage";

vi.mock("../../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api")>();
  return {
    ...actual,
    projectRecent: vi.fn(),
    projectOpen: vi.fn(),
    projectCreate: vi.fn(),
  };
});
vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
}));

import { projectOpen, projectRecent } from "../../api";
import { open as dialogOpen } from "@tauri-apps/plugin-dialog";

function renderHome(onOpened = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <HomePage onOpened={onOpened} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

// vitest 未开 globals，RTL 不会自动注册 cleanup —— 显式清理避免跨用例 DOM 累积
afterEach(() => {
  cleanup();
});

describe("PAGE-001 首页", () => {
  it("空态：无最近项目时展示引导文案与「新建项目」CTA", async () => {
    vi.mocked(projectRecent).mockResolvedValue([]);
    renderHome();

    await waitFor(() => {
      expect(screen.getByText(/还没有最近项目/)).toBeTruthy();
    });
    // 主 CTA 存在（empty 态引导 + 顶部按钮，至少一个）
    expect(screen.getAllByRole("button", { name: /新建项目/ }).length).toBeGreaterThan(0);
  });

  it("错误态：recent 加载失败走 AsyncState error（展示错误码映射文案）", async () => {
    const err: AppError = {
      code: "E_FS_IO",
      message: "配置目录读取失败",
      retriable: false,
    };
    vi.mocked(projectRecent).mockRejectedValue(err);
    renderHome();

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toContain("E_FS_IO");
      expect(alert.textContent).toContain("配置目录读取失败");
    });
  });

  it("打开失败 E_NOT_PROJECT：区块 ErrorState + 修复指引文案", async () => {
    vi.mocked(projectRecent).mockResolvedValue([]);
    vi.mocked(dialogOpen).mockResolvedValue("/tmp/not-a-project");
    const err: AppError = {
      code: "E_NOT_PROJECT",
      message: "该目录不是 manju 项目",
      retriable: false,
    };
    vi.mocked(projectOpen).mockRejectedValue(err);

    renderHome();
    await userEvent.click(screen.getByRole("button", { name: /打开项目/ }));

    await waitFor(() => {
      const block = screen.getByTestId("open-error");
      expect(block.textContent).toContain("E_NOT_PROJECT");
      // 修复指引（PAGE_SPEC：E_NOT_PROJECT → 区块 ErrorState + 指引）
      expect(block.textContent).toContain("manju.project.json");
    });
  });

  it("打开失败 E_SCHEMA_NEWER：区块 ErrorState + 升级指引", async () => {
    vi.mocked(projectRecent).mockResolvedValue([]);
    vi.mocked(dialogOpen).mockResolvedValue("/tmp/future-project");
    const err: AppError = {
      code: "E_SCHEMA_NEWER",
      message: "项目数据版本（2.0）高于本 App 支持的版本",
      retriable: false,
    };
    vi.mocked(projectOpen).mockRejectedValue(err);

    renderHome();
    await userEvent.click(screen.getByRole("button", { name: /打开项目/ }));

    await waitFor(() => {
      const block = screen.getByTestId("open-error");
      expect(block.textContent).toContain("E_SCHEMA_NEWER");
      expect(block.textContent).toContain("升级");
    });
  });

  it("最近列表：渲染项目卡片，missing 条目展示「路径不存在」", async () => {
    const entries: RecentEntry[] = [
      {
        path: "/w/proj-a",
        name: "项目甲",
        last_opened: "2026-07-16T10:00:00Z",
        missing: false,
      },
      {
        path: "/w/proj-b",
        name: "项目乙",
        last_opened: "2026-07-15T09:00:00Z",
        missing: true,
      },
    ];
    vi.mocked(projectRecent).mockResolvedValue(entries);
    renderHome();

    await waitFor(() => {
      expect(screen.getByText("项目甲")).toBeTruthy();
      expect(screen.getByText("项目乙")).toBeTruthy();
      expect(screen.getByText(/路径不存在/)).toBeTruthy();
    });
  });
});
