---
capability: calling-conventions
service: scripts/core/api-client.js
cli: scripts/cli/*.js
---

# Calling Conventions

ShotFun 所有 service / CLI 共享的统一调用约定。各 capability 的语义、入参、出参、失败处理见 [`model-catalog.md`](./model-catalog.md)；本文件只承担「调用模板 + 通用 CLI 选项 + 环境变量 + 输出 schema」。

## 认证与项目

- 认证：ShotFunClaw 桌面端会从登录态读取用户 `apiKey` 并注入为运行环境变量 `SHOTFUN_API_KEY`，OpenAPI 请求把它作为 `X-Api-Key` 发送。脚本直跑时也可从当前工作目录的 `.env.local`、`.shotfun-agent/.env` 或进程环境读取 `SHOTFUN_API_KEY`。凭证不能写入代码、manifest、日志或 git。只有实际检查运行环境后仍缺少 API Key 时，才明确告诉用户“我现在缺少 `SHOTFUN_API_KEY`”，并告诉用户可以去 [ShotFun API Keys](https://shotfun.cn/dashboard/api-keys) 获取 API Key，拿到后把它告诉你，再写入本地 `.env.local`。
- 项目名称：CLI 通过 `--project-code <project-name>` 传 ShotFun 项目名；未传时读取 `SHOTFUN_PROJECT_CODE`，仍为空则使用 `default`。OpenAPI 字段名仍叫 `projectCode`。
- 本地归档：CLI 通过 `--project-name` 覆盖本地 `shotfun-output/projects/<slug>/` 目录名；未传时读取 `SHOTFUN_PROJECT_NAME`，仍为空则使用 `default`。

输出目录结构详见 [`output-conventions.md`](./output-conventions.md)。

## 环境变量

Load priority:

1. CLI args
2. `<cwd>/.env.local`
3. `EXTEND.md`
4. env vars
5. `<cwd>/.shotfun-agent/.env`
6. `~/.shotfun-agent/.env`

`.env.local` 和 `.env` 使用普通 `KEY=value` 格式。新用户获取 API Key 后默认写入 `<cwd>/.env.local`，例如 `SHOTFUN_API_KEY=...`；该文件被 `.gitignore` 的 `.env.*` 规则忽略。`EXTEND.md` 支持 YAML front matter 中的 `env:` / `environment:` 字段，也支持顶层大写环境变量键。支持的 `EXTEND.md` 位置为 `<cwd>/.shotfun-agent/EXTEND.md`、`~/.shotfun-agent/EXTEND.md`，其中 cwd 级配置覆盖 home 级配置。`<cwd>/.shotfun-agent/` 已被 git 忽略；不要把包含密钥的 `EXTEND.md` 放到仓库跟踪路径。

必需：

- `SHOTFUN_API_KEY`

可选：

| 变量 | 作用 |
| --- | --- |
| `SHOTFUN_OUTPUT_DIR` | 自定义输出根目录 |
| `SHOTFUN_PROJECT_CODE` | 未传 `--project-code` 时的默认 ShotFun 项目名 |
| `SHOTFUN_TIMEOUT_MS` | 单任务轮询超时，默认 300000（5 分钟） |
| `SHOTFUN_POLL_INTERVAL_MS` | 任务轮询间隔 |
| `SHOTFUN_CONCURRENCY` | 工作流并发度上限；未配置时通用工作流默认 50，执行层默认不超过 50 |
| `SHOTFUN_DRY_RUN` | 全局开启 dry-run，等价于所有 CLI 追加 `--dry-run` |
| `SHOTFUN_CONFIRM_COST_ABOVE` | 成本超过该 credits 阈值时强制确认 |
| `SHOTFUN_FETCH_REMOTE` | 工作流远程下载预留开关；单能力 `--wait` 任务默认会下载媒体产物 |
| `SHOTFUN_KEEP_RAW` | 保留 `raw/` 目录中的原始响应 |

## 输出目录解析顺序

1. `SHOTFUN_OUTPUT_DIR`
2. `SKILL.md` 同级目录下 `./shotfun-output/projects/<project-slug>/runs/<run-id>/`
3. 当前目录不可写时使用 `~/ShotFun/outputs/projects/<project-slug>/runs/<run-id>/`

未指定 `--project-name` / `SHOTFUN_PROJECT_NAME` 时 `<project-slug>` 为 `default`。仓库 `.gitignore` 已忽略 `shotfun-output/` 与 `ShotFun/outputs/`；自定义路径由用户自行维护忽略规则。

## 安全约束

- 不提交 `.env.local`、生成资产、响应中的 token 或私有 URL
- OpenAPI 请求体必须通过 JSON 或 `FormData` 结构化提交
- 不用用户输入拼接 shell 命令
- 高成本 workflow 必须先做成本估算，并在超过门槛时要求显式确认（详见 [`../SKILL.md`](../SKILL.md) 模型决策协议第 3 节）

## 通用 CLI 选项

| 选项 | 作用 |
| --- | --- |
| `--wait` | 阻塞轮询直到任务终态（SUCCESS / FAILED）。不传时只返回创建响应。 |
| `--dry-run` | 不调用 OpenAPI，只输出执行计划，用于含糊请求或高成本任务的预演。 |
| `--agent-output` | 单能力 CLI 返回稳定的 `userArtifacts` JSON，剥离原始 `task` 对象。Agent 调用时建议默认带上。 |
| `--input '{"k":"v"}'` | 合并到 `inputParams`，覆盖脚本默认字段，用于传递 registry 未列入的扩展参数。 |
| `--confirm` | 工作流入口使用：表示用户已同意真实执行；未传时部分工作流强制 dry-run。 |
| `--resume <run-id>` | 工作流断点续跑。 |

模型选择不在 CLI 层决定。AI 必须按 [`../SKILL.md`](../SKILL.md) 的「模型决策协议」选 `--model` / `--kind` / `--operation`，可用清单见 [`./model-catalog.md`](./model-catalog.md)。

## OpenAPI 路由

- 提交任务：`POST /open-api/v1/task/create`
- 查询任务：`GET /open-api/v1/task/query/{taskNo}`
- 文件上传：`POST /open-api/v1/file/upload`
- 账号余额：`GET /open-api/v1/account/balance`

## 账号余额 / 积分准绳

付费生成前的积分判断必须使用 ShotFun 积分余额：

```bash
node scripts/cli/account-balance.js
```

该命令使用运行环境中的 `SHOTFUN_API_KEY` / `shotfun_api_key`，请求 `/open-api/v1/account/balance`，并输出：

```json
{
  "ok": true,
  "source": "shotfun-openapi",
  "auth": "SHOTFUN_API_KEY",
  "endpoint": "/open-api/v1/account/balance",
  "credits": 123.45,
  "frozenCredits": 20,
  "parentFrozenCredits": 0,
  "balance": {
    "balance": 143.45,
    "frozenCredits": 20,
    "parentFrozenCredits": 0,
    "effectiveAvailableCredits": 123.45
  }
}
```

`credits` 优先取 OpenAPI 返回的 `effectiveAvailableCredits`，用于表示真实可提交付费任务的可用积分；子账号场景下它包含父账号可用余额。如果后端只返回账面余额和冻结金额，`credits` 会按 `balance - frozenCredits` 计算。`balance.balance` 仍是当前 API Key 所属账号自身账面余额，`frozenCredits` / `parentFrozenCredits` 只用于展示或排查。

客户端会员页、设置页或 `/member/analytics/balance` 返回值只适合 UI 展示，不能作为付费生成的余额判断。只有 `account-balance` 返回的 ShotFun 积分余额确认不足，或真实付费任务接口明确返回积分不足时，才可以告诉用户积分不够。如果查询失败，说“无法确认 ShotFun 积分余额”，不要说“没有积分”。

## 单能力 CLI 标准输出

```json
{
  "ok": true,
  "taskNo": "task-123",
  "status": "SUCCESS",
  "resultUrls": ["https://..."],
  "assetRefs": ["Asset://asset-..."],
  "task": {},
  "category": "image"
}
```

- `resultUrls`：从 `resultUrl` / `resultData` 及嵌套字段递归提取的 HTTP URL。
- `assetRefs`：递归提取的 `Asset://...` 或 `asset-...` 引用。
- 加 `--agent-output` 后：剥离 `task`，只暴露稳定的 `userArtifacts`。

## 工作流标准输出

```json
{
  "ok": true,
  "runId": "20260514-031211-a1b2c3d4",
  "outputDir": "/abs/path/to/shotfun-output/...",
  "manifest": "/abs/path/to/manifest.json",
  "userArtifacts": [
    { "kind": "video", "name": "video", "url": "https://..." }
  ],
  "cost": { "estimated": 0, "currency": "CNY" }
}
```

stdout 只输出最终 JSON。进度、余额、成本摘要、人类可读错误和堆栈只写 stderr 或 `logs/run.jsonl`。

## 各 capability 调用入口

### 图片生成

```js
import { generateImage } from './scripts/services/text-to-image-service.js';

await generateImage({ projectCode, prompt, model, imageUrls, wait: true });
```

```bash
node scripts/cli/image-generate.js --project-code <project-name> --prompt "..." --wait --agent-output
```

带参考图时附 `--image-url <url>` 或 `--image-file <path>`。详见 [`model-catalog.md#图片生成`](./model-catalog.md#图片生成)。

### 视频生成（图生视频）

```js
import { generateVideo } from './scripts/services/image-to-video-service.js';

await generateVideo({ projectCode, prompt, imageUrls, model, wait: true });
```

```bash
node scripts/cli/video-generate.js --project-code <project-name> --prompt "..." --image-url <url> --wait --agent-output
```

`--asset-mode` 取值 `asset` / `direct-url` / `none`。详见 [`model-catalog.md#视频生成图生视频`](./model-catalog.md#视频生成图生视频)。

### 音频 / TTS

```js
import { generateAudio } from './scripts/services/audio-generation-service.js';

await generateAudio({ projectCode, kind: 'single', voiceName, text, wait: true });
await generateAudio({ projectCode, kind: 'clone-direct', voiceUrl, cloneName, voicePrefix, text, language: 'zh', wait: true });
```

```bash
node scripts/cli/audio-generate.js --project-code <project-name> --kind single --voice-platform <platform> --text "..." --wait
node scripts/cli/audio-generate.js --project-code <project-name> --kind clone-direct --voice-url <url> --clone-name Narrator --voice-prefix narrator --text "..." --language zh --wait
```

音色列表放在 `references/voice_<platform>.json`，格式见 [`voice-catalog-format.md`](./voice-catalog-format.md)。用户指定音色时传 `--voice-id`；未指定时会从该平台文件中自动推荐默认音色，并把表中的 `voiceId` 传给任务。

`kind=clone-direct` 对应 Worker 的 `qwencosy_clone_direct`，一次 TTS 任务内完成临时音色克隆和合成；不读取本地音色目录，也不走 `kind=clone` 的两步任务链。

详见 [`model-catalog.md#音频--tts`](./model-catalog.md#音频--tts)。

### 视频处理

```js
import { processVideo } from './scripts/services/video-processing-service.js';

await processVideo({ projectCode, operation: 'subtitle-remove', videoUrl, wait: true });
```

```bash
node scripts/cli/video-process.js --project-code <project-name> --operation subtitle-remove --video-url <url> --wait --agent-output
```

详见 [`model-catalog.md#视频处理`](./model-catalog.md#视频处理)。

### 项目素材

```bash
node scripts/cli/project-assets.js --project-code <project-name> --action asset-group-create --name "Hero refs" --wait
node scripts/cli/project-assets.js --project-code <project-name> --action asset-create --group-id 123 --url <url> --name hero --asset-type Image --wait
node scripts/cli/project-assets.js --project-code <project-name> --action asset-create --group-id 123 --file ./voice.m4a --name voice --asset-type Audio --wait
```

详见 [`model-catalog.md#项目素材`](./model-catalog.md#项目素材)。

### 单镜头工作流

```bash
node scripts/cli/one-shot.js --project-code <project-name> --prompt "..." --confirm
node scripts/cli/run-workflow.js --workflow single-shot --project-code <project-name> --prompt "..." --image-url <url> --confirm
```

详见 [`model-catalog.md#单镜头工作流`](./model-catalog.md#单镜头工作流)。
