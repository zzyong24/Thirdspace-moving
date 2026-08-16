# X-23 生产模型兼容矩阵与单次视频实跑

## 状态与确认

- 状态：用户已确认全面检查生产模型，并授权生成一条短视频。
- 确认日期：2026-08-16。
- 任务：`X-23-MODEL-COMPATIBILITY-VIDEO-SMOKE`。
- 上游：`SERVICE_CONTRACT.md` 的签名模型目录、受管凭据、幂等、未知结果先查询与客户语言约束；`X-17` 的“供应商凭据只在 Electron 主进程内存”边界。
- 本规格不改变 Growth、Activity、OmniHi 或 Moving 的数据权威，不新增模型、价格、钱包或计费规则；只修复 Moving 主进程向现有视频引擎提供受管媒体通道的本机适配错误，并记录一次生产兼容性验证。

## 已确认现状

1. Growth 签名目录是客户端允许展示和调用的唯一集合；供应商实时目录只用于求可用性交集，不能直接暴露为客户目录。
2. 当前签名目录包含 13 个文字模型、1 个图片模型和 `seedance/seedance-2.0-fast` 视频模型。
3. 文字模型若使用 `openai_chat`，主进程会创建随机鉴权的本机 Responses 桥；Codex 子进程获得的 `FANZI_BASE_URL/FANZI_KEY` 也被错误替换成该文字桥地址和本机随机令牌。
4. 视频引擎因此把 `/models`、`/videos/generations`、`/jobs/:id` 发到仅支持 `/v1/responses` 的文字桥，得到 404；这不是额度不足，也不是视频模型下架。

## 用户结果

1. 给出签名目录内全部文字模型的三层结果：目录允许、最小普通对话、最小智能体工具调用；不能把轻量测试结论夸大为所有长上下文和所有技能都稳定。
2. 视频生成继续执行阻塞性免费预检；只有模型实时可见且参数兼容时才提交一次付费任务。
3. 成功后下载到当前 Moving 项目，使用 `ffprobe` 验证容器、时长、分辨率、视频编码和音轨；失败或状态未知时保留任务号并只查询，不重新提交。
4. 客户界面和最终说明不出现供应商凭据、内部令牌、原始网关响应或可复用的后台身份信息。

## 本机受管媒体代理

### 生命周期与秘密边界

- 每个 Codex 会话在 Electron 主进程内创建一个仅监听 `127.0.0.1` 随机端口的媒体代理；会话停止、重启或应用退出时关闭。
- 代理持有本次授权得到的受管上游 base URL 与 token；子进程只获得本机代理 URL、随机 256-bit bearer 与固定的 `omnihi_media` 格式标记。
- 上游 token 不写磁盘、不进入 renderer、不进入子进程环境、不进入 stdout/stderr、错误、测试夹具或诊断文件。
- 本机 bearer 每次代理启动重新生成；拒绝带 `Origin` 的请求，并使用常量时间比较验证 bearer。

### 严格路由

第一版只允许本任务及现有 `gen-video.mjs` 文生视频闭环所需的三类请求：

| 本机请求 | 上游请求 | 用途 |
| --- | --- | --- |
| `GET /media/v1/models` | `GET <signed-media-base>/models` | 免费模型可见性预检 |
| `POST /media/v1/videos/generations` | `POST <signed-media-base>/videos/generations` | 单次任务提交 |
| `GET /media/v1/jobs/:taskId` | `GET <signed-media-base>/jobs/:taskId` | 查询、轮询、未知状态续取 |

- 其余 path、method、query、跳转和带用户信息的 URL 全部拒绝；代理不提供任意转发能力。
- 请求体上限为 900KB；响应体上限为 2MB。只转发 JSON，下载成片仍由引擎访问结果中的公开 HTTPS URL。
- 代理对上游使用 `redirect: error`；上游非 2xx 状态原样保留，但对本机调用方只返回截断、脱敏的 JSON，不记录完整请求或响应体。
- `taskId` 仅允许 `[A-Za-z0-9._:-]` 且最长 200 字符，防止路径穿越或 URL 注入。

### 引擎选择

- `gen-video.mjs` 和免费预检不得再根据公共域名猜通道类型；当主进程注入 `SHOTFUN_VIDEO_API_FORMAT=omnihi_media` 时，按 OmniHi media 契约构造提交与轮询路径，并跳过不属于该合同的旧 `/api/pricing`。
- 未注入格式标记时保留现有公共域名识别和旧中转兼容行为，避免改动其他已批准路径。
- 签名目录中的 model、能力限制和默认项仍是参数权威；本机标记不能加入、替换或放宽模型。

## 单次付费任务约束

- 内容默认沿用现有《知行合一》短样片主题，生成一条新的竖屏、无音轨、最短兼容时长样片；这是在用户未指定新题材时的最小成本假设。
- 提交前依次回读签名配置、供应商 `/models`、本地历史账本和同输入任务；发现未知提交或同一幂等标识时先查询。
- 使用新的明确输出文件名和新的本地运行标识；只允许一次 `POST /videos/generations`。任何超时、断网或进程退出都不得自动再 POST。
- 生产参数以实时模型能力和供应商明确响应为准；不得静默改提示词、换模型、删参考素材或把 404 当作价格不足。

## 验收

- `TEST-X23-01`：媒体代理只监听 loopback；错误 bearer、`Origin`、未知路由、错误 method、非法 taskId、超限 body 均 fail closed。
- `TEST-X23-02`：允许的 models/submit/job 请求只转发到固定签名上游，不接受调用方提供 upstream URL；上游 Authorization 不泄露到响应或日志。
- `TEST-X23-03`：引擎在本机代理 URL + `SHOTFUN_VIDEO_API_FORMAT=omnihi_media` 下选择 media 合同，免费预检不请求旧 `/api/pricing`。
- `TEST-X23-04`：13 个签名文字模型均保存 HTTP 状态、耗时、普通对话结果与工具调用结果；失败项保留类别，不打印或保存 bearer。
- `TEST-X23-05`：视频任务提交计数恰好为 1；有 taskId、终态和本地文件；`ffprobe` 确认为有效竖屏视频。若终态失败，则有可归属错误且证明未重复提交。
- `TEST-X23-06`：聚焦测试、全量 `node --test test/*.test.mjs`、Electron/引擎语法检查通过。

## 完成条件

- 兼容矩阵和视频任务证据写入 `docs/build/`，不包含任何秘密。
- 若真实成片成功，记录绝对路径、文件哈希、媒体探测结果和生产 taskId；若失败，记录唯一提交与可续查信息。
- BACKLOG 更新为完成并提交独立 git commit；本任务不发布安装包、不修改生产模型目录、不调整额度。
