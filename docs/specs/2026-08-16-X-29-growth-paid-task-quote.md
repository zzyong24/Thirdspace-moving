# X-29 Growth 付费任务报价预检接线

## 背景

本机受管媒体代理地址是随机 `127.0.0.1`，只开放带随机 bearer 的模型、提交和任务查询路由。旧引擎
`fetchRelayPricing` 却把 base origin 拼成无认证 `/api/pricing`，因此收到 401；即使跳过该调用，也只能
得到“价格未知”，不能满足付费提交前必须确认总费用和余额覆盖的质量闸。

用户已授权 Growth 新增 T-165/API-311。Growth 合同是价格、钱包与错误语义的权威，本规格只定义 Moving
消费边界。

## 需求

1. Electron 主进程在启动受管媒体代理时注入一个 quote callback。callback 每次从 license service 请求
   fresh 配置票据，调用 Growth `POST /api/client-config/paid-task-quotes`，不得把票据写盘或传给子进程。
2. 本机代理新增 `POST /media/v1/paid-task-quotes`，继续强制随机 loopback bearer、拒绝 Origin、closed
   JSON 和体积上限；只转发 callback 返回的脱敏合同，不代理任意 Growth URL。
3. `gen-video.mjs` 在素材上传和视频 POST 前，先完成 `/models` 可见性与本地能力校验，再按最终 model、
   mode、duration、resolution、generateAudio 请求单项 quote。
4. quote 必须满足合同版本、pricingVersion、金额/units 安全整数、allowed=true、covers=true、
   requiredUnits<=availableUnits、expiresAt 仍有至少 5 秒；任一不满足均抛稳定
   `VIDEO_PAID_PREFLIGHT_*`，视频 POST 次数为 0。
5. 移除受管 OmniHi 视频路径的 `/api/pricing` 与客户端静态旧价兜底。旧非受管 relay 行为保持，避免
   改动原作者兼容路径；当前产品正式路径只使用 Growth quote。
6. 用户可见输出只说“预计消耗 AI 额度”“当前额度充足/不足”“报价暂不可用”，不得出现 Growth、
   Activity、OmniHi、API、token、provider 或内部价格版本。日志只允许 quoteRef、requiredUnits、
   availableUnits、expiresAt 和稳定 code。

## 安全与兼容

- 预检不提交媒体、不扣费、不创建新的 run-ledger paid state；只在真正视频 POST 已接受后沿用既有账本。
- quoteRef 只作诊断关联，不是提交授权；引擎不能构造或修改价格字段。
- Growth 503/401/403/409、畸形响应和超时都失败关闭；不回退旧 `REGISTRY.pricePerSecond`。
- 批量计划可先用 Growth items 汇总，但 `gen-video` 单次执行必须以自身最终规格再取 fresh quote，避免
  计划与实际提交漂移。

## 验收

- 单测覆盖本机 bearer、closed route、callback 脱敏与 ticket 不下沉。
- 引擎覆盖 ready、insufficient、unavailable、expired、malformed；每个失败分支断言视频提交为 0。
- Growth 合同测试证明 5 秒 480p 静音为 1.86 CNY/93,000 units；Moving 只消费 units，不复制价格。
- 双仓聚焦测试、Moving 全量测试与 release verify 通过；不在自动测试中创建真实付费视频。
