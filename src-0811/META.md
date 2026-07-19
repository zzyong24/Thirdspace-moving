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
| `renderer/` | `app.asar/dist/` | Vite 构建产物（`index.html` + `index-*.js` 859KB minified + `index-*.css`）。**minified 无 sourcemap，非可改源码** |
| `engine/` | `app.asar.unpacked/engine/` | 59 个 `.mjs` 能力工具 + `lib/`（24 共享）+ `vendor/jsonrepair` |
| `skills/` | `app.asar.unpacked/skills/` | 21 个 skill 目录 / 20 个 `SKILL.md`（Agent Skills）+ `_shared/` 键石契约。**已排除 `shotfun-output/` 样例输出与 `*.mp4/mov/webm`**（83MB 样例媒体，与源码无关） |
| `package.json` / `project-skill-rules.json` | `app.asar/` | 依赖声明 + 首页 5 项目类型规则 |
| `build-assets/` | `app.asar/build-assets/` | `icon.ico` |

## 未包含（刻意排除）

- **运行时二进制**：`resources/runtime/{codex/codex.exe 313MB, node/node.exe 91MB, bin/ffmpeg.exe+ffprobe.exe 各 227MB}` + Win DLL 组 + `XiaofanDreamFactory.exe` 225MB —— 纯 Windows，随包 provision，不入 git（同旧 opencode-bin/node-bin 惯例）。
- `node_modules/`（bundled react 等依赖）。
- skills 内 `shotfun-output/` 样例运行输出 + 视频样例（83MB）。

## 恢复质量

- `electron/*.cjs`、`engine/*.mjs`、`skills/**/*.md` **保留完整中文注释与提示词**，可读性高。
- `renderer/` 是 minified bundle，**变量原名/TS 类型不可无损恢复**（React 19 + @xyflow/react 结构可辨，细节不可复原）。
- 本目录 = 可读的发行代码，**不等同于作者原始 git 仓**。
