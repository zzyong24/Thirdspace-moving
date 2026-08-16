# X-23 生产模型兼容矩阵与单次视频实跑

- 日期：2026-08-16
- 任务：`X-23-MODEL-COMPATIBILITY-VIDEO-SMOKE`
- 结论：OmniHi 上游的普通 Chat 与视频生成均可用；撤掉 New API 后，Moving 自己缺少原中间层承担的 Codex 完整工具协议转换与媒体路由。视频路由已修复并完成一次真实出片；文字智能体兼容仍需单独补齐，不能把普通聊天成功等同于完整智能体可用。

## 1. 根因

历史链路是：

`Moving → New API（协议转换与业务路由）→ OmniHi`

当前链路改成：

`Moving → OmniHi`

底层模型供应商没有变化，但 New API 原先还承担两类适配：

1. 把 Codex Responses/工具调用语义转换为 OmniHi 的 OpenAI Chat 兼容格式；
2. 把文字、图片、视频请求分流到不同上游接口。

撤掉 New API 后，文字普通对话仍能通过 `openai_chat`，但 Codex 完整本机工具协议没有被当前 Responses→Chat 桥完整还原。代码核对确认，当前桥只把 `type=function` 的工具定义传给 Chat Completions，其他 Responses/Codex 原生工具类型会被过滤；同时主进程曾把视频引擎的 `FANZI_BASE_URL/FANZI_KEY` 覆盖成只支持 `/v1/responses` 的本机文字桥，导致视频的 `/models`、`/videos/generations`、`/jobs/:id` 被发往错误服务并返回 404。

因此本次故障不是额度不足，也不是 OmniHi 不支持 Chat，而是移除 New API 后的客户端兼容层不完整。

## 2. 文字模型生产探测

权威允许集合来自 Growth 签名目录，共 13 个文字模型。每个模型执行一次最小普通对话和一次最小函数调用探测，不记录或输出受管凭据。

| 模型 | 普通 Chat | 最小函数调用 | 说明 |
| --- | --- | --- | --- |
| `glm-5.2` | PASS | PASS | 返回有效参数 |
| `gpt-5.6-luna` | PASS | PASS | 返回有效参数 |
| `gpt-5.6-terra` | PASS | PASS | 返回有效参数 |
| `gpt-5.6-sol` | PASS | PASS | 返回有效参数 |
| `deepseek-v4-flash` | PASS | PASS | 返回有效参数 |
| `claude-haiku-4.5` | PASS | PASS | 返回有效参数 |
| `claude-sonnet-4.6` | PASS | PASS | 返回有效参数 |
| `claude-opus-4.8` | PASS | TIMEOUT | 60 秒内未完成函数调用 |
| `gemini-3.5-flash` | PASS | PASS | 返回有效参数 |
| `gemini-3.1-pro-preview` | PASS | PASS | 返回有效参数 |
| `kimi-k2.6` | PASS | PASS | 返回有效参数 |
| `minimax-m3` | PASS | PASS | 返回有效参数 |
| `deepseek-v4-pro` | PASS | PASS | 返回有效参数 |

范围解释：12 个模型能在最小 OpenAI 兼容探测中返回函数参数，不代表它们已经通过 Moving/Codex 的文件、终端和生成工具全链路。真实桌面回读中：

- `deepseek-v4-flash` 的完整 Codex 请求确定性返回上游 400，参考号 `TXT-20260816-8E386996`，未生成视频；
- `gpt-5.6-sol` 的完整文字回复成功，但会话没有获得本机文件/终端工具，因而无法由智能体提交视频。

当前可下结论为：13/13 普通 Chat 可用，12/13 最小函数调用可用；完整 Moving 智能体仍未达到 12/13 可用，需继续完善 Responses→Chat 的工具定义、工具结果和多轮状态转换。

## 3. 视频路由修复

新增 Electron 主进程内的受管媒体代理：

- 仅监听随机 `127.0.0.1` 端口；
- 使用随机本机 Bearer，拒绝浏览器 Origin；
- 只允许 `GET /models`、`POST /videos/generations`、`GET /jobs/:id`；
- Growth 签发的长期上游凭据只保留在主进程内存，不进入 renderer、不写盘、不交给生成脚本；
- 视频引擎优先使用独立的 `SHOTFUN_VIDEO_*` 运行时通道，不再复用文字桥的 `FANZI_*`；
- 明确标记 `omnihi_media`，绕开只适用于旧 New API 的 `/api/pricing` 预检。

## 4. 单次真实视频任务

- 模型：`seedance/seedance-2.0-fast`
- 规格：5 秒、9:16、720×1280
- 提交次数：1
- 上游任务：`job_media_seedance_seedance-_83e3b73c_XIYTUAqF-9k_q8Vp05cykA`
- 上游生成耗时：196.34 秒
- 总耗时：201.52 秒
- 本地状态：`completed`
- 输出：[王阳明_知行合一_5秒兼容性实测_20260816.mp4](</Users/zyongzhu/Library/Application Support/shotfun-rebuild/projects/王阳明·知行合一_5秒样片_p_mssxqd66/王阳明_知行合一_5秒兼容性实测_20260816.mp4>)
- 文件大小：1,501,962 bytes
- 实际时长：5.085011 秒
- 视频：H.264，720×1280
- 音频：上游仍返回 AAC 音轨；请求中的 `--no-audio` 未被供应商产物落实，记录为非阻塞的媒体参数差异
- SHA-256：`683b0d271da682c289d90fe346f0a153595e88b74e55b5e8bba5e9f602a01038`

任务提交前已确认：目标文件不存在、工程任务为 `pending` 且没有 `taskNo`。拿到任务号后只轮询同一任务，没有重提。

## 5. 验证

- `node --test test/*.test.mjs`：PASS，78/78
- `node --check src-0811/electron/managed-media-broker.cjs`：PASS
- `node --check src-0811/electron/main.cjs`：PASS
- `node --check src-0811/engine/gen-video.mjs`：PASS
- 真实免费模型预检：PASS
- 真实付费视频提交、轮询、下载：PASS
- `ffprobe` 与 SHA-256：PASS

## 6. 后续边界

本次已经恢复视频独立通道，但没有宣称文字智能体全部恢复。后续应以真实 Codex 多轮工具调用为验收目标，补齐当前 Responses→Chat 桥，或恢复等价于原 New API 的协议适配能力；不能再以“模型列表可见”或“普通 Chat 200”代替智能体全链路验收。
