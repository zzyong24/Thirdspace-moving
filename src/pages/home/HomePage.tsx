/**
 * PAGE-001 首页/项目列表（IA-001）。
 * binding：最近项目列表 = API-003；新建项目 = API-001；打开项目 = API-002；
 * 模板下拉 = static（随 API-001 的 template_id 提交）。
 * 错误展示（UI_RULES §5 / PAGE_SPEC 附录）：E_NOT_PROJECT / E_SCHEMA_NEWER /
 * E_EXISTS / E_FS_DENIED → 区块 ErrorState + 修复指引。
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { open as pickDirectory } from "@tauri-apps/plugin-dialog";
import { FolderOpen, FolderPlus, FolderX } from "lucide-react";

import {
  normalizeError,
  projectCreate,
  projectOpen,
  projectRecent,
  type AppError,
  type ProjectSummary,
  type RecentEntry,
} from "../../api";
import { AsyncState } from "../../shared/AsyncState";
import { formatTimestamp } from "../../shared/vocabulary";

/** 打开/新建失败的修复指引（PAGE_SPEC：区块 ErrorState + 指引）。 */
const ERROR_GUIDE: Record<string, string> = {
  E_NOT_PROJECT:
    "所选目录不是 manju 项目：请选择包含 manju.project.json 的项目根目录，或改用「新建项目」。",
  E_SCHEMA_NEWER:
    "项目数据版本高于当前 App 支持的版本：请升级 manju-studio 到最新版后再打开该项目。",
  E_EXISTS: "目标目录已存在：请换一个项目名称，或选择其他位置。",
  E_FS_DENIED: "没有该位置的写入权限：请更换目录，或检查系统的文件访问授权。",
};

/** 模板下拉（static，PAGE_SPEC PAGE-001）：StyleTemplate 列表随后续切片扩充。 */
const STYLE_TEMPLATES: { id: string | undefined; label: string }[] = [
  { id: undefined, label: "无模板" },
];

export interface HomePageProps {
  /** 打开/新建成功后的回调（App 路由切到 PAGE-002 工作台） */
  onOpened: (project: ProjectSummary) => void;
}

export function HomePage({ onOpened }: HomePageProps) {
  const queryClient = useQueryClient();
  const recentQuery = useQuery({
    queryKey: ["project_recent"],
    queryFn: projectRecent,
    retry: false,
  });

  /** 打开项目失败（区块 ErrorState，非 toast） */
  const [openError, setOpenError] = useState<AppError | null>(null);
  const [busy, setBusy] = useState(false);

  // 新建项目弹窗状态
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDir, setCreateDir] = useState("");
  const [createTemplate, setCreateTemplate] = useState<string | undefined>(undefined);
  const [createError, setCreateError] = useState<AppError | null>(null);

  async function openByPath(path: string) {
    setBusy(true);
    setOpenError(null);
    try {
      const summary = await projectOpen(path);
      queryClient.invalidateQueries({ queryKey: ["project_recent"] });
      onOpened(summary);
    } catch (e) {
      setOpenError(normalizeError(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenProject() {
    const dir = await pickDirectory({ directory: true, title: "选择项目目录" });
    if (typeof dir === "string" && dir) await openByPath(dir);
  }

  async function handlePickCreateDir() {
    const dir = await pickDirectory({ directory: true, title: "选择新项目所在位置" });
    if (typeof dir === "string" && dir) setCreateDir(dir);
  }

  async function handleCreate() {
    if (!createName.trim() || !createDir) return;
    setBusy(true);
    setCreateError(null);
    try {
      const meta = await projectCreate({
        path: `${createDir}/${createName.trim()}`,
        name: createName.trim(),
        templateId: createTemplate,
      });
      const summary = await projectOpen(meta.path);
      queryClient.invalidateQueries({ queryKey: ["project_recent"] });
      setShowCreate(false);
      onOpened(summary);
    } catch (e) {
      setCreateError(normalizeError(e));
    } finally {
      setBusy(false);
    }
  }

  const entries: RecentEntry[] = recentQuery.data ?? [];

  return (
    <main className="min-h-screen bg-[#0d0f14] px-8 py-10 text-[#e8eaf0]">
      <div className="mx-auto max-w-[960px]">
        <header className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-[20px] font-semibold">manju-studio</h1>
            <p className="mt-1 text-[13px] text-[#9aa1b4]">漫剧创作工作台 · 项目入口</p>
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setCreateError(null);
                setShowCreate(true);
              }}
              className="flex items-center gap-2 rounded-[6px] bg-[#4f7cff] px-4 py-2 text-[13px] hover:bg-[#6b91ff] disabled:opacity-50"
            >
              <FolderPlus size={16} aria-hidden />
              新建项目
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleOpenProject}
              className="flex items-center gap-2 rounded-[6px] border border-[#2a2f3d] bg-[#151821] px-4 py-2 text-[13px] hover:border-[#4f7cff] disabled:opacity-50"
            >
              <FolderOpen size={16} aria-hidden />
              打开项目
            </button>
          </div>
        </header>

        {/* 打开失败：区块 ErrorState + 修复指引（禁止裸 toast，UI_RULES §5） */}
        {openError ? (
          <div
            data-testid="open-error"
            role="alert"
            className="mb-6 rounded-[10px] border border-[#f0565a] bg-[#151821] p-4 text-[13px]"
          >
            <p className="font-medium text-[#f0565a]">
              [{openError.code}] {openError.message}
            </p>
            {ERROR_GUIDE[openError.code] ? (
              <p className="mt-2 text-[#9aa1b4]">{ERROR_GUIDE[openError.code]}</p>
            ) : null}
            <button
              type="button"
              onClick={() => setOpenError(null)}
              className="mt-3 rounded-[6px] border border-[#2a2f3d] px-3 py-1 text-[12px] hover:border-[#4f7cff]"
            >
              知道了
            </button>
          </div>
        ) : null}

        <section aria-label="最近项目">
          <h2 className="mb-4 text-[16px] font-medium">最近项目</h2>
          <AsyncState
            loading={recentQuery.isPending}
            error={recentQuery.isError ? normalizeError(recentQuery.error) : null}
            empty={entries.length === 0}
            emptyHint="还没有最近项目——从「新建项目」开始你的第一部漫剧。"
            emptyAction={
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="mt-3 rounded-[6px] bg-[#4f7cff] px-4 py-2 text-[13px] hover:bg-[#6b91ff]"
              >
                新建项目
              </button>
            }
            onRetry={() => recentQuery.refetch()}
          >
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {entries.map((entry) => (
                <li key={entry.path}>
                  <button
                    type="button"
                    disabled={entry.missing || busy}
                    onClick={() => openByPath(entry.path)}
                    className="w-full rounded-[10px] border border-[#2a2f3d] bg-[#151821] p-4 text-left hover:border-[#4f7cff] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <p className="text-[14px] font-medium">{entry.name}</p>
                    <p className="mt-1 truncate text-[12px] text-[#5b6172]" title={entry.path}>
                      {entry.path}
                    </p>
                    <p className="mt-2 flex items-center gap-2 text-[12px] text-[#9aa1b4]">
                      {formatTimestamp(entry.last_opened)}
                      {entry.missing ? (
                        <span className="flex items-center gap-1 text-[#f5a623]">
                          <FolderX size={12} aria-hidden />
                          路径不存在
                        </span>
                      ) : null}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          </AsyncState>
        </section>
      </div>

      {/* 新建项目弹窗（名称 / 位置 / 模板，PAGE_SPEC PAGE-001） */}
      {showCreate ? (
        <div
          role="dialog"
          aria-label="新建项目"
          className="fixed inset-0 flex items-center justify-center bg-black/60"
        >
          <div className="w-[420px] rounded-[10px] border border-[#2a2f3d] bg-[#1c202c] p-6">
            <h3 className="text-[16px] font-medium">新建项目</h3>

            <label className="mt-4 block text-[13px]">
              项目名称
              <input
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder="例如：都市修仙第一季"
                className="mt-1 w-full rounded-[6px] border border-[#2a2f3d] bg-[#151821] px-3 py-2 text-[13px] outline-none focus:border-[#4f7cff]"
              />
            </label>

            <div className="mt-4 text-[13px]">
              <span>位置</span>
              <div className="mt-1 flex gap-2">
                <input
                  readOnly
                  value={createDir}
                  placeholder="选择项目所在目录"
                  className="w-full rounded-[6px] border border-[#2a2f3d] bg-[#151821] px-3 py-2 text-[12px] text-[#9aa1b4]"
                />
                <button
                  type="button"
                  onClick={handlePickCreateDir}
                  className="shrink-0 rounded-[6px] border border-[#2a2f3d] px-3 py-2 text-[12px] hover:border-[#4f7cff]"
                >
                  选择…
                </button>
              </div>
            </div>

            <label className="mt-4 block text-[13px]">
              风格模板
              <select
                value={createTemplate ?? ""}
                onChange={(e) => setCreateTemplate(e.target.value || undefined)}
                className="mt-1 w-full rounded-[6px] border border-[#2a2f3d] bg-[#151821] px-3 py-2 text-[13px]"
              >
                {STYLE_TEMPLATES.map((t) => (
                  <option key={t.label} value={t.id ?? ""}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>

            {createError ? (
              <div
                data-testid="create-error"
                role="alert"
                className="mt-4 rounded-[6px] border border-[#f0565a] bg-[#151821] p-3 text-[12px]"
              >
                <p className="text-[#f0565a]">
                  [{createError.code}] {createError.message}
                </p>
                {ERROR_GUIDE[createError.code] ? (
                  <p className="mt-1 text-[#9aa1b4]">{ERROR_GUIDE[createError.code]}</p>
                ) : null}
              </div>
            ) : null}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowCreate(false)}
                className="rounded-[6px] border border-[#2a2f3d] px-4 py-2 text-[13px] hover:border-[#4f7cff]"
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy || !createName.trim() || !createDir}
                onClick={handleCreate}
                className="rounded-[6px] bg-[#4f7cff] px-4 py-2 text-[13px] hover:bg-[#6b91ff] disabled:opacity-50"
              >
                创建
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
