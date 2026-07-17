# fanzi-mcp — opencode → FanziAI 中转站 媒体生成桥

opencode 大脑（文本 LLM）**不直连任何外部生成 API**。所有付费媒体生成（图/视频）走这台
最小 MCP server：`opencode serve` 把它当本地工具挂载，agent 调用工具 → server → FanziAI 中转站
（`https://api.fanziai.com`）。这是 `knowledge/contracts/relay-routing.md` 里"线 B：媒体走 MCP → 网关 → 中转站"的落地件。

传输方式：**stdio**（server 的 stdout 是 MCP 协议通道；所有诊断日志走 stderr）。
opencode 通过 `opencode.json` 的 `mcp` 字段以子进程方式拉起它。

---

## 一、工具清单

| 工具 | 作用 | 中转站接口 | 关键行为 |
|------|------|-----------|---------|
| `generate_image` | 文生图，返回图片 URL | `POST /v1/images/generations`（**同步**返回 url） | 默认用最便宜模型，~18s 内返回，落在 MCP 超时内 |
| `generate_video` | 文生视频，提交+短轮询 | `POST /v1/videos` 提交 → `GET /v1/videos/{id}` 轮询 | 视频要 2–3 分钟 > MCP 客户端 ~60s 超时；**短轮询至多 ~40s**，没出就返回 `task_id` 让 agent 自查 |
| `query_video_task` | 查一次视频任务状态/URL | `GET /v1/videos/{task_id}` | 给 agent 拿着 `generate_video` 返回的 `task_id` 反复 poll 用 |

### 工具入参 / 出参

**generate_image**
- 入参：`prompt`（必填）、`model?`、`size?`
- 出参 JSON：`{ model, size, status_code, url, elapsed_ms }`；失败时多一个 `error` 字段
- URL 提取兼容多种返回形态：`url` / `metadata.url` / `data[0].url` / `output.url`

**generate_video**
- 入参：`prompt`（必填）、`model?`、`duration?`（秒）
- 出参 JSON（两种）：
  - 快速出片：`{ submitted:true, task_id, model, duration, status, url }`
  - 仍在渲染：`{ submitted:true, task_id, status:'in_progress', url:null, note:'…call query_video_task…' }`
  - 失败：`{ submitted:true, task_id, status:'failed', error, note:'failed jobs are auto-refunded by the relay' }`
- `VIDEO_DONE` 判定：`status ∈ {success, succeeded, completed}`

**query_video_task**
- 入参：`task_id`（必填）
- 出参 JSON：`{ task_id, status, progress, done, url, status_code }`

---

## 二、已验参数（Phase0/1 硬数据）

> 这些是 spike 阶段真实跑通的事实，新会话直接用，别再试错。

- **图模型默认 `gemini-2.5-flash-image`**：最便宜（~$0.24/张），且快（~18s，能塞进 MCP 同步超时）。这是图侧"一次同步调用就拿 url"能成立的前提——别换成慢模型，否则 MCP 客户端会先超时。
- **图接口同步**：`POST /v1/images/generations` 直接在响应里带 url，不需要轮询。
- **视频模型默认 `seedance_2_fast_480p`**：最便宜的视频档，按秒计费（~$0.55/秒）。
- **视频不传 `size`**：spike 实测传 size 反而出问题，默认只传 `model` / `prompt` / `duration`。
- **视频默认 `duration=4`**：最短档，省钱。
- **视频是异步的**：`POST /v1/videos` 拿 `task_id`（或 `id`），再 `GET /v1/videos/{id}` 轮询；真实耗时 2–3 分钟。
- **MCP 客户端 ~60s 超时**是硬墙：所以 `generate_video` 采用"提交 + 短轮询（8×5s≈40s）"，超 40s 没好就返回 `task_id`，让 agent 用 `query_video_task` 自查，而不是死等在一次工具调用里。
- **失败自动退**：中转站对失败的视频任务自动退款，工具会在 `note` 里提示。
- **key 永不落盘**：`server.mjs` 只从 `FANZIAI_API_KEY` 或桌面端 `%APPDATA%/fanzi-canvas/settings.json` 的
  `providers.fanziai.apiKey` 读取，启动只打印长度、绝不打印内容；所有日志走 stderr。

---

## 三、怎么本地跑

> 前置：Node 18+；本目录依赖只有 `@modelcontextprotocol/sdk`。**node_modules 不入库**（见根 `.gitignore`）。

```powershell
# 1) 装依赖（缓存请指到 D 盘，别写 C:）
cd D:\fanzi-opencode-engine\opencode-engine\mcp
$env:npm_config_cache = 'D:\fanzi-opencode-cache\npm'
npm install

# 2) 提供 key（二选一）——绝不要把 key 写进任何文件
$env:FANZIAI_API_KEY = '<你的key>'      # 方式A：临时注入到当前 shell
#  方式B：什么都不设，server 自动读 %APPDATA%\fanzi-canvas\settings.json 里的 providers.fanziai.apiKey

# 3) 握手冒烟测（只列工具，零付费调用）
node smoke_client.mjs
#   期望输出：TOOLS: generate_image, query_video_task, generate_video  /  HANDSHAKE_OK
```

### 起 opencode serve（把本 MCP 挂上去）

`launch_serve.mjs` 负责 headless 拉起 `opencode serve`，并把 key、密码、XDG 缓存注入子进程（全部不落盘 / 不打印）：

```powershell
node launch_serve.mjs
#   默认绑 127.0.0.1:7777，必须设 OPENCODE_SERVER_PASSWORD（脚本从 serve_pw.txt 读，该文件被 gitignore）
#   XDG_CACHE/DATA/CONFIG + TMP 全部指向 D:\fanzi-opencode-cache，绝不写 C 盘
```

可用环境变量覆盖：`OPENCODE_ENGINE_ROOT` / `OPENCODE_BIN` / `OPENCODE_HOST` / `OPENCODE_PORT` /
`FANZI_CACHE_ROOT` / `OPENCODE_SERVER_PASSWORD` / `FANZIAI_API_KEY`。

> △ 触发会话用 `POST /session/{id}/prompt_async` + `parts`（**不是** `/prompt` + `text`）。
> 见 `../scaffold/prompt_async_client.mjs` 与 `../docs/README.md`。

### 文件清单

| 文件 | 作用 |
|------|------|
| `server.mjs` | MCP server 本体（stdio，3 个工具） |
| `package.json` | 仅依赖 `@modelcontextprotocol/sdk` |
| `launch_serve.mjs` | headless 拉起 `opencode serve`（注入 key/密码/XDG，全不落盘） |
| `smoke_client.mjs` | stdio 握手冒烟测（列工具，零付费） |
