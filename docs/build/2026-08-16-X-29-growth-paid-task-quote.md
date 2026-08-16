# X-29 Growth 付费任务报价预检执行记录

- 状态：客户端主进程、本机代理与视频引擎接线完成，自动化验证通过。
- 真实付费提交：0。

## 实现

- 主进程在每次报价时取得 fresh Activity 配置票据并调用 Growth API-311；票据不进入 renderer、
  Codex 子进程或本地日志。
- 受管媒体代理新增随机 bearer 保护的 `/media/v1/paid-task-quotes`，报价请求不转发到 OmniHi，
  供应商长期 token 仍只驻留主进程内存。
- 视频引擎在上传素材和付费 POST 前依次确认模型可见、本地规格兼容、报价完整、余额覆盖和报价至少
  剩余 5 秒；任一失败均不提交视频。
- 用户输出只显示预计金额、额度是否足够和可执行恢复方向，不暴露 Activity、Growth、provider、
  ticket、pricingVersion 等内部术语。

## 验证

- `npm test`：`93 passed`。
- 受保护 release stage：`11 protected modules`，secret scan 与 release verify 通过。
- `electron/main.cjs` 语法检查通过。
- 新增回归覆盖：loopback bearer、请求不外发、ticket 不进 URL、报价响应校验、余额不足和过期报价
  均在视频提交前阻断。
