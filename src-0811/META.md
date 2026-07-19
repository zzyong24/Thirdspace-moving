# src-0811 — 小梵梦工厂 0.8.11 源码基线（逆向提取）

> **性质**：这是从**安装包发行物**逆向提取的 first-party 源码，**不是作者 git 仓**（朋友仓私有、不加协作者，DEC-014 定为"仅基于安装包"）。
> **地位**：自 DEC-014（2026-07-19）起为本项目**迭代基线**（取代旧 0.1.0 = dist-electron/src-recovered/opencode-engine）。
> **拆解报告**：[`../docs/research/2026-07-19-xiaofan-dreamfactory-0.8.11-teardown.md`](../docs/research/2026-07-19-xiaofan-dreamfactory-0.8.11-teardown.md)

## 来源与解包链

- 逆向对象：`小梵梦工厂 Setup 0.8.11.zip`（内含 NSIS `小梵梦工厂 Setup 0.8.11.exe`，405,458,104 B）。
- 解包链：`7zz`（zip → exe）→ `7zz e '$PLUGINSDIR/app-64.7z'`（403MB）→ `7zz e resources/app.asar`（20,358,189 B）→ `@electron/asar extract` + `7zz x app.asar.unpacked/{engine,skills}`。
- `package.json`：`name: shotfun-rebuild`、`version: 0.8.11`、`type: module`、`main: electron/main.cjs`。

## 目录职责

| 目录 | 来源（asar 内路径） | 内容 |
|---|---|---|
| `electron/` | `app.asar/electron/` | 主进程 16 个 `.cjs` 模块（main / codex-* / relay-* / runtime-* / license-* / update-service / preload …） |
| `dist/` | `app.asar/dist/` | Vite 构建产物（`index.html` + `index-*.js` 859KB minified + `index-*.css`）。**minified 无 sourcemap，非可改源码**。主进程 `loadFile(codeRoot/dist/index.html)` 硬编码此名，故保留 `dist/`（`.gitignore` 加例外令其入 git，因是逆向唯一副本） |
| `engine/` | `app.asar.unpacked/engine/` | 59 个 `.mjs` 能力工具 + `lib/`（24 共享）+ `vendor/jsonrepair` |
| `skills/` | `app.asar.unpacked/skills/` | 21 个 skill 目录 / 20 个 `SKILL.md`（Agent Skills）+ `_shared/` 键石契约。**已排除 `shotfun-output/` 样例输出与 `*.mp4/mov/webm`**（83MB 样例媒体，与源码无关） |
| `package.json` / `project-skill-rules.json` | `app.asar/` | 依赖声明 + 首页 5 项目类型规则 |
| `build-assets/` | `app.asar/build-assets/` | `icon.ico` |

## 未包含（刻意排除）

- **运行时二进制**：`resources/runtime/{codex/codex.exe 313MB, node/node.exe 91MB, bin/ffmpeg.exe+ffprobe.exe 各 227MB}` + Win DLL 组 + `XiaofanDreamFactory.exe` 225MB —— 纯 Windows，随包 provision，不入 git（同旧 opencode-bin/node-bin 惯例）。
- `node_modules/`（bundled react 等依赖）。
- skills 内 `shotfun-output/` 样例运行输出 + 视频样例（83MB）。

## mac 运行（X-01/X-03，2026-07-19 已验证冒烟通过）

新版 `runtime-paths.cjs` 已平台抽象，mac dev 运行只需 3 步：

```bash
cd src-0811
# 1. provision mac 运行时(codex 无 PATH 回退, 必须; node/ffmpeg/ffprobe 补齐更稳)
mkdir -p runtime/codex runtime/node runtime/bin
ln -sf "$(which codex)"   runtime/codex/codex     # OpenAI Codex CLI (brew, 0.144.5+)
ln -sf "$(which node)"    runtime/node/node
ln -sf "$(which ffmpeg)"  runtime/bin/ffmpeg
ln -sf "$(which ffprobe)" runtime/bin/ffprobe
# 2. 装 electron(唯一运行主进程所需的 npm 包; renderer 已 minified 打包)
npm install --no-save electron
# 3. 起
./node_modules/.bin/electron .
```

**已验证冒烟结果**（electron 43.1.1 / macOS arm64）：
- `auditApplicationPaths` **8/8 绿**（engine/skills/codex/node/ffmpeg/ffprobe 全定位）。
- 单实例锁 `lock=true` → `app ready`(0.21s) → `browser-window-created`(0.28s) → **`renderer did-finish-load`(0.38s，React19 从 `dist/index.html` 加载成功)** → 稳定存活至主动 kill。
- `codex` = OpenAI Codex CLI（`app-server`/`exec`/`apply` 子命令齐），mac 原生构建现成。

**未验证（需 license 卡密 + relay 账号，会真扣费）**：codex app-server JSON-RPC 会话往返、真实生成（图/视频/TTS/ASR）、付费门禁流程。

## 恢复质量

- `electron/*.cjs`、`engine/*.mjs`、`skills/**/*.md` **保留完整中文注释与提示词**，可读性高。
- `renderer/` 是 minified bundle，**变量原名/TS 类型不可无损恢复**（React 19 + @xyflow/react 结构可辨，细节不可复原）。
- 本目录 = 可读的发行代码，**不等同于作者原始 git 仓**。
