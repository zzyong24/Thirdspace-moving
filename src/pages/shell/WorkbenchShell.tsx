/**
 * PAGE-002 项目工作台骨架（IA-002，布局规则 UI_RULES §2）。
 *
 * 路由决策（本切片记录）：采用**轻量自研 state 路由**（useState 保存当前阶段），
 * 不引入 react-router——占位阶段无 URL/深链语义需求；若后续切片需要
 * deep-link / 浏览器历史，再切换为 react-router 并保留本组件的 StageId 枚举。
 *
 * binding 现状：
 * - 阶段导航完成度徽标 = API-002 摘要（打开时）；API-033/034 增量刷新属后续切片。
 * - 顶栏任务小组件 / BudgetBar：binding 的 API-021/033 属 T-010 → 显式标「规划中」
 *   徽标（PAGE_SPEC 允许 planned 标识）。
 * - 各阶段页为占位路由，由后续切片（剧本/资产/分镜/提示词/生成/导出）填充。
 */
import { useState } from "react";
import {
  Boxes,
  Clapperboard,
  FileText,
  Home,
  Package,
  Settings,
  Sparkles,
  SquarePlay,
} from "lucide-react";

import type { DomainSummary, ProjectSummary } from "../../api";

/** 流水线阶段 id（UI_RULES §2 左侧导航顺序） */
export type StageId =
  | "script"
  | "assets"
  | "storyboard"
  | "prompts"
  | "generate"
  | "export"
  | "settings";

/** 完成度徽标状态（UI_RULES §2：未开始/进行中/已完成/有告警） */
export type StageProgress = "not_started" | "in_progress" | "done" | "warning";

/**
 * 完成度状态词（单一来源，测试锁定不许出现第二套）。
 * 备注：候选迁移到 src/shared/vocabulary.ts（UI_RULES §4 唯一定义处）——
 * 本切片不改 shared，先在 shell 域落地并上报扩展需求。
 */
export const STAGE_PROGRESS_LABEL: Record<StageProgress, string> = {
  not_started: "未开始",
  in_progress: "进行中",
  done: "已完成",
  warning: "有告警",
} as const;

interface StageDef {
  id: Exclude<StageId, "settings">;
  label: string;
  icon: typeof FileText;
  /** 完成度简单规则（本切片：仅用 project_open 摘要；API-033/034 刷新属后续切片） */
  progress: (s: DomainSummary) => StageProgress;
}

/** 六阶段定义（剧本→资产→分镜→提示词→生成→导出） */
const STAGES: StageDef[] = [
  {
    id: "script",
    label: "剧本",
    icon: FileText,
    progress: (s) => (s.script_chars > 0 ? "done" : "not_started"),
  },
  {
    id: "assets",
    label: "资产",
    icon: Boxes,
    progress: (s) => (s.asset_count > 0 ? "done" : "not_started"),
  },
  {
    id: "storyboard",
    label: "分镜",
    icon: Clapperboard,
    progress: (s) => (s.shot_count > 0 ? "done" : "not_started"),
  },
  {
    id: "prompts",
    label: "提示词",
    icon: Sparkles,
    // 摘要暂无提示词计数（后续切片扩展 DomainSummary，additive）
    progress: () => "not_started",
  },
  {
    id: "generate",
    label: "生成",
    icon: SquarePlay,
    progress: (s) => (s.take_count > 0 ? "done" : "not_started"),
  },
  {
    id: "export",
    label: "导出",
    icon: Package,
    progress: () => "not_started",
  },
];

const STAGE_TITLE: Record<StageId, string> = {
  script: "剧本",
  assets: "资产",
  storyboard: "分镜",
  prompts: "提示词",
  generate: "生成",
  export: "导出",
  settings: "设置",
};

/** 「规划中」徽标（PAGE_SPEC planned 标识的统一渲染） */
function PlannedBadge() {
  return (
    <span className="rounded-full border border-[#2a2f3d] px-2 py-0.5 text-[11px] text-[#5b6172]">
      规划中
    </span>
  );
}

export interface WorkbenchShellProps {
  project: ProjectSummary;
  onBackHome: () => void;
}

export function WorkbenchShell({ project, onBackHome }: WorkbenchShellProps) {
  // 轻量自研 state 路由（决策见文件头注释）
  const [stage, setStage] = useState<StageId>("script");

  const progressColor: Record<StageProgress, string> = {
    not_started: "text-[#5b6172]",
    in_progress: "text-[#4f7cff]",
    done: "text-[#3ecf8e]",
    warning: "text-[#f5a623]",
  };

  return (
    <div className="flex h-screen flex-col bg-[#0d0f14] text-[#e8eaf0]">
      {/* 全局顶栏：项目名 + 任务小组件（规划中）+ BudgetBar（规划中） */}
      <header className="flex h-12 shrink-0 items-center gap-4 border-b border-[#2a2f3d] bg-[#151821] px-4">
        <button
          type="button"
          onClick={onBackHome}
          title="返回首页"
          className="flex items-center gap-1 rounded-[6px] px-2 py-1 text-[12px] text-[#9aa1b4] hover:bg-[#1c202c]"
        >
          <Home size={14} aria-hidden />
          首页
        </button>
        <span className="text-[14px] font-medium">{project.meta.name}</span>
        <div className="ml-auto flex items-center gap-4">
          {/* 任务小组件（运行数/累计花费）：binding API-021/033 属 T-010 */}
          <div
            data-testid="task-widget-placeholder"
            className="flex items-center gap-2 text-[12px] text-[#5b6172]"
          >
            <span>生成任务</span>
            <PlannedBadge />
          </div>
          {/* BudgetBar：binding API-021 聚合，属 T-010 */}
          <div
            data-testid="budget-bar-placeholder"
            className="flex items-center gap-2 text-[12px] text-[#5b6172]"
          >
            <span>预算余量</span>
            <PlannedBadge />
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* 左侧流水线阶段导航（固定 200px，UI_RULES §2） */}
        <nav
          aria-label="流水线阶段"
          className="flex w-[200px] shrink-0 flex-col border-r border-[#2a2f3d] bg-[#151821] py-3"
        >
          <ul className="flex-1">
            {STAGES.map((def) => {
              const progress = def.progress(project.summary);
              const active = stage === def.id;
              const Icon = def.icon;
              return (
                <li key={def.id}>
                  <button
                    type="button"
                    onClick={() => setStage(def.id)}
                    aria-current={active ? "page" : undefined}
                    className={`flex w-full items-center gap-2 px-4 py-2.5 text-left text-[13px] ${
                      active
                        ? "border-r-2 border-[#4f7cff] bg-[#1c202c] text-[#e8eaf0]"
                        : "text-[#9aa1b4] hover:bg-[#1c202c]"
                    }`}
                  >
                    <Icon size={15} aria-hidden />
                    <span className="flex-1">{def.label}</span>
                    <span
                      data-stage-progress={progress}
                      data-testid={`stage-progress-${def.id}`}
                      className={`text-[11px] ${progressColor[progress]}`}
                    >
                      {STAGE_PROGRESS_LABEL[progress]}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {/* 底部固定：设置 */}
          <button
            type="button"
            onClick={() => setStage("settings")}
            aria-current={stage === "settings" ? "page" : undefined}
            className={`flex items-center gap-2 border-t border-[#2a2f3d] px-4 py-3 text-left text-[13px] ${
              stage === "settings" ? "bg-[#1c202c] text-[#e8eaf0]" : "text-[#9aa1b4] hover:bg-[#1c202c]"
            }`}
          >
            <Settings size={15} aria-hidden />
            设置
          </button>
        </nav>

        {/* 中央内容区：占位路由（各阶段页由后续切片填充） */}
        <main className="min-w-0 flex-1 overflow-auto p-8">
          <div className="mx-auto max-w-[1200px]">
            <h2 className="text-[20px] font-semibold">{STAGE_TITLE[stage]}</h2>
            <p
              data-testid={`stage-page-${stage}`}
              className="mt-4 rounded-[10px] border border-dashed border-[#2a2f3d] bg-[#151821] p-8 text-[13px] text-[#9aa1b4]"
            >
              「{STAGE_TITLE[stage]}」阶段页面由后续切片实现（PAGE_SPEC PAGE-003~010）。
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
