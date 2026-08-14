# X-09 商业身份、额度与受管模型联调证据

日期：2026-08-13（America/Los_Angeles）

## 本次结论

- Activity、Growth 已部署媒措Moving独立身份；Moving 不复用 CreatorOS 的 `productKey`、`projectKey` 或客户端身份。
- 已在本机真实激活并进入客户端，链路为：Activity 授权 → v3 短票 → Growth 签名配置 → 唯一 AI 钱包 → Moving 主界面。
- 软件购买码和 AI 充值码保持两套独立用途；真实 AI 充值码兑换已到账，客户端通过一次性入口打开 Growth 额度中心。
- 文字、图片、视频模型均由 Growth 签名下发，客户端不展示或保存明文供应商密钥，也不再接受用户填写 API Key。
- 文字模型和 GPT Image 2 已完成真实生产调用；Seedance 2.0 请求已经到达 OmniHi，但供应商连续返回 `503 upstream_unavailable`，因此当前不能把“真实出视频成功”标为完成。

## 生产发布版本

| 系统 | 版本 | 结果 |
| --- | --- | --- |
| Activity | `d619f285dd0d8bd74e695cdb20adb78417498cd9` | Moving 独立激活、v3 配置短票、精确 Growth scopes 已上线 |
| Growth | `ee4b915b7436194f67cb1dbd4d36d095df26eabb` | Moving 商品、会员、AI 钱包、充值码、签名模型配置和一次性额度入口已上线 |
| Moving | 本提交 | Activity/Growth 只读权益投影、一次性额度入口、浅色品牌界面和受管模型页 |

Growth `health/live` 返回 200；数据库、schema、worker、outbox/inbox 和兑换码 keyring 均为 ready。`health/ready` 仍为 503，原因是既有发布商品的 `transaction_providers=disabled_for_published_offering`，不是本次 Moving 链路故障。

## 真机界面证据

- [媒措Moving 主界面](evidence/moving-main-growth-activity-2026-08-13.png)
- [Growth 受管模型页](evidence/moving-managed-models-2026-08-13.png)
- [Growth AI 额度弹窗](evidence/moving-growth-credit-2026-08-13.png)

实际点击 AI 额度弹窗时曾复现一次页面变空：原因是压缩 renderer 中把 React 状态 setter 当作字符串调用 `startsWith`。已修正并补回归断言；修复后真实点击无 `pageerror`，且能成功打开 Growth 一次性额度入口。

## 验证结果

| 范围 | 结果 |
| --- | --- |
| Activity | 524 项：521 通过，3 跳过 |
| Growth | 1057 项：955 通过，102 跳过 |
| Moving | 38/38 通过 |
| 真机激活 | 通过；有效期与渠道来自 Activity |
| 一次性额度入口 | 通过；短票只放 Authorization，入口 code 不回传 renderer |
| 充值码兑换 | 通过；钱包到账与供应商预算同步成功 |
| 文字生成 | 通过 |
| GPT Image 2 | 通过 |
| Seedance 2.0 | 已接到供应商；供应商当前 503，待外部恢复后复验成片 |

## 尚未关闭

- Moving 内“渠道中心”只对有效代理显示所需的代理身份只读投影尚未加入签名 bundle；渠道审核、阶梯批采、数字库存和发码本身已经由 Growth 承担。
- Growth 发布商品的交易 provider readiness 需单独恢复。
- Seedance 2.0 需在 OmniHi 恢复后完成一次真实视频成功回执。

本地临时激活码/充值码文件在验收后删除；生产侧测试凭据仍只保存在权限为 600 的受控文件中。本证据不记录任何激活码、充值码或供应商密钥。
