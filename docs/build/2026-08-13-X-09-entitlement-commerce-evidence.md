# X-09 商业身份、额度与受管模型联调证据

日期：2026-08-13（America/Los_Angeles）

## 本次结论

- Activity、Growth 已部署媒措Moving独立身份；Moving 不复用 CreatorOS 的 `productKey`、`projectKey` 或客户端身份。
- 已在本机真实激活并进入客户端，链路为：Activity 授权 → v3 短票 → Growth 签名配置 → 唯一 AI 钱包 → Moving 主界面。
- 软件购买码和 AI 充值码保持两套独立用途；真实 AI 充值码兑换已到账，客户端通过一次性入口打开 Growth 额度中心。
- 文字、图片、视频模型均由 Growth 签名下发，客户端不展示或保存明文供应商密钥，也不再接受用户填写 API Key。
- 文字模型、GPT Image 2 与 Seedance 2.0 均已完成真实生产调用。Seedance 根因不是持续外部故障：OmniHi 当前正式合同已切换为 `POST /media/v1/videos/generations` + `input/parameters` 嵌套请求和 `GET /media/v1/jobs/{job_id}` 轮询，Moving 的旧 `/videos` 扁平请求已修正。

## 生产发布版本

| 系统 | 版本 | 结果 |
| --- | --- | --- |
| Activity | `d619f285dd0d8bd74e695cdb20adb78417498cd9` | Moving 独立激活、v3 配置短票、精确 Growth scopes 已上线 |
| Growth | `fe0e09daef1bdbc8bf432fd82f298ca788ed1357` | Moving 钱包余额/有效代理安全投影、线下核款交易就绪语义及供应商用量实时刷新已上线 |
| Moving | 本提交 | Activity/Growth 只读权益投影、一次性额度入口、浅色品牌界面和受管模型页 |

Growth 公网 `health/live` 与 `health/ready` 均返回 200；数据库、schema、worker、outbox/inbox、兑换码 keyring 与真实发码履约 provider 均为 ready。健康响应明确给出 `transaction_providers=ready`、`payment_providers=not_required_offline_billing`：保持“线下核款→人工审批→真实发码”现行合同，不伪造在线支付就绪。

## 真机界面证据

- [媒措Moving 主界面](evidence/moving-main-growth-activity-2026-08-13.png)
- [Growth 受管模型页](evidence/moving-managed-models-2026-08-13.png)
- [Growth AI 额度弹窗](evidence/moving-growth-credit-2026-08-13.png)
- [Growth 真实余额回读](evidence/moving-wallet-live-2026-08-13.png)
- [Seedance 2.0 真实 4 秒成片](evidence/moving-seedance-2-smoke-2026-08-13.mp4)

实际点击 AI 额度弹窗时曾复现一次页面变空：原因是压缩 renderer 中把 React 状态 setter 当作字符串调用 `startsWith`。已修正并补回归断言；修复后真实点击无 `pageerror`，且能成功打开 Growth 一次性额度入口。

## 验证结果

| 范围 | 结果 |
| --- | --- |
| Activity | 524 项：521 通过，3 跳过 |
| Growth | 1059 项：957 通过，102 跳过 |
| Moving | 40/40 通过 |
| 真机激活 | 通过；有效期与渠道来自 Activity |
| 一次性额度入口 | 通过；短票只放 Authorization，入口 code 不回传 renderer |
| 充值码兑换 | 通过；钱包到账与供应商预算同步成功 |
| 文字生成 | 通过 |
| GPT Image 2 | 通过 |
| 钱包余额 | 真机回读 `250,000` 可用额度，不再显示“以 Growth 页面为准”占位 |
| 渠道中心 | 服务端只对钱包归属的 active + active contract 代理返回可见；当前普通客户真机隐藏，正/负例测试通过 |
| Seedance 2.0 | 真实任务从 queued→running→succeeded；4.041667 秒、H.264、496×864、24fps，续取同一任务号成功且未重复提交 |

## 2026-08-14 文字模型路由与余额纠偏

- 用户真机截图证明此前并未完整打通：客户端实际以 `minimax-m3` 调用 Codex Responses wire，网关返回 `model_endpoint_mismatch`，界面还直接暴露了原始 JSON 与错误的写死排障话术。
- Moving 现在只从 Growth 签名模型清单中选择 Codex Responses 兼容的文字模型；图片模型不会再因 `isDefault` 被误选。当前真实选择为 `gpt-5.6-terra`，未来 Growth 下发 GPT-5.5 时会按优先级自动采用。
- 新增错误呈现边界：接口不兼容与供应商余额不足均转为可操作的中文提示，不再向用户暴露网关响应、URL 或内部请求结构；历史会话中的旧错误记录不会被篡改。
- 第一轮在原有超长会话中重试后，路由错误已经消失，但上游真实返回 402。继续核查发现客户端的 `250,000` 额度是旧供应商用量快照，并非当前可用值。
- Growth `fe0e09d` 已部署：安全钱包投影会在快照超过 15 秒时向 OmniHi 刷新预算用量，再返回客户端。公网 `/health/ready` 与本机 readiness 均为 200。
- 真机新建会话后发送“请只回复：媒措文字模型已打通”，实际收到“媒措文字模型已打通”。调用前客户端显示 `175,600`，调用后刷新为 `157,485`，证明文字生成、供应商计量、Growth 回读与 Moving 展示形成真实闭环。
- [文字模型真实对话与余额证据](evidence/moving-text-model-live-2026-08-14.png)

本轮回归：Moving 43/43 通过；Growth 958 通过、102 跳过；Growth 前端生产构建通过。超长历史会话仍可能因真实上下文成本超过剩余额度而失败，这属于余额/上下文约束，不再是模型接口路由错误。

## 本次关闭

- Moving 已回读 Growth 钱包真实可用额度；无钱包保持未知，不用首赠额或本地常量冒充余额。
- 渠道中心可见性由 Growth 的有效代理身份投影决定；入口仍由 Growth 会话二次鉴权。
- Growth 已在不改变线下核款模式的前提下恢复完整 readiness 200。
- Seedance 2.0 当前官方协议、提交、轮询、下载与续取已真实走通。

本地临时激活码/充值码文件在验收后删除；生产侧测试凭据仍只保存在权限为 600 的受控文件中。本证据不记录任何激活码、充值码或供应商密钥。
