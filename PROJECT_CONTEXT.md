# PROJECT_CONTEXT — manju-studio

> Task Zero 基线（T-004 S0）。本文件回答：怎么装、怎么测、怎么建、怎么跑。
> 管控文档见 PRODUCT_SPEC.md / SERVICE_CONTRACT.md / PAGE_SPEC.md / UI_RULES.md / BACKLOG.md。

## 语言约定

- **文档一律简体中文；代码标识符（变量/函数/类型/文件名）一律英文。**
- **本项目产物语言 = 简体中文**（UI 文案、错误信息、提交说明正文均为中文）。

## 技术栈（DEC-006 定死）

- 桌面壳：Tauri v2 + Rust stable（`src-tauri/`）
- 前端：React 19 + TypeScript + Vite 7 + Tailwind v4（vite 插件方式）+ lucide-react + TanStack Query
- 包管理：pnpm
- 测试：cargo test（Rust）+ vitest（前端）

## 工具链版本（2026-07-16 基线实测）

| 工具 | 版本 | 位置 |
|---|---|---|
| node | v22.22.2 | `/opt/homebrew/opt/node@22/bin/node` |
| pnpm | 10.32.1 | `/opt/homebrew/bin/pnpm` |
| cargo / rustc | 1.94.1 | `~/.cargo/bin`（**不在默认 PATH**，见下） |
| tauri-cli | 2.11.2 | `cargo tauri`（`~/.cargo/bin/cargo-tauri`） |

> **注意**：本机 fish shell 默认 PATH 不含 `~/.cargo/bin`。跑任何 cargo 命令前先：
> ```bash
> export PATH="$HOME/.cargo/bin:$PATH"
> ```

## 精确命令清单

所有命令在仓库根执行（Rust 命令除外，注明 `src-tauri/`）：

```bash
# 安装依赖
pnpm install

# 前端测试（vitest，单次运行）
pnpm test -- --run

# 前端单测过滤（按文件/名称）
pnpm test -- --run src/shared/vocabulary.test.ts
pnpm test -- --run -t "formatCny"

# Rust 测试
cd src-tauri && cargo test
# Rust 单测过滤
cd src-tauri && cargo test error::

# 类型检查（不产出构建物）
pnpm exec tsc --noEmit
# Rust 编译检查
cd src-tauri && cargo check

# 前端构建（tsc + vite build，CI gate）
pnpm build

# 运行桌面 dev（起 vite:1420 + 编译 Rust 壳，首次较慢）
pnpm tauri dev

# 完整桌面构建（慢，日常不需要；CI gate 用 pnpm build + cargo check 替代）
pnpm tauri build
```

## 目录结构

```text
.
├── PRODUCT_SPEC.md / SERVICE_CONTRACT.md / PAGE_SPEC.md / UI_RULES.md / BACKLOG.md   # 管控文档（只读参考）
├── PROJECT_CONTEXT.md          # 本文件
├── docs/  orchestrator/        # 过程与编排资产（orchestrator/ 下 *.test.mjs 走 node:test，与 vitest 无关）
├── index.html  vite.config.ts  tsconfig*.json  package.json
├── src/                        # React 前端
│   ├── main.tsx                # 入口：QueryClientProvider + App
│   ├── App.tsx                 # Task Zero 占位页（验证 ping 链路）
│   ├── index.css               # Tailwind v4 入口（@import "tailwindcss"）
│   ├── api/index.ts            # typed adapter：invoke<T> 封装 + AppError + 错误规范化（L1 契约唯一出入口）
│   └── shared/
│       ├── vocabulary.ts       # 状态词汇表 + formatCny（UI_RULES §4 唯一定义处）
│       ├── vocabulary.test.ts
│       └── AsyncState.tsx      # loading/empty/error 三态封装（UI_RULES §3）
└── src-tauri/                  # Rust 核心（标准 Tauri v2 布局）
    ├── tauri.conf.json         # identifier: com.manju.studio, productName: manju-studio
    ├── Cargo.toml
    └── src/
        ├── main.rs / lib.rs    # ping command 注册于 invoke_handler
        ├── error.rs            # AppError（与 src/api/index.ts 同构）+ serde 测试
        └── schema.rs           # ai-context 核心 schema（Project/Shot/Asset/PromptCard/Take，schema_version "1.0"）
```

## 架构约定（脚手架期即生效）

- 前端调用 Rust 只能经 `src/api/index.ts` 的 `invoke<T>()`；组件禁止直接 import `@tauri-apps/api/core`。
- 所有 command 返回 `Result<T, AppError>`；前端 catch 到的一律是规范化后的 `AppError`（SERVICE_CONTRACT §2/§5）。
- 状态中文文案只从 `src/shared/vocabulary.ts` 取；数据区块必须包 `AsyncState`。
- `ai-context` 各 json 类型顶层带 `schema_version`（`major.minor`，起版 "1.0"），additive-only 加字段。

## 测试器基线证明（Task Zero 实测）

- `pnpm test -- --run` → 1 file / 5 tests passed，exit 0
- `cd src-tauri && cargo test` → 3 passed（error.rs serde），exit 0
- `pnpm build` → tsc + vite build 成功，exit 0
- `cargo check` → exit 0
- 红测试能力：vitest 与 cargo test 均已用故意失败测试验证能真实报红（证明后已删除）。
