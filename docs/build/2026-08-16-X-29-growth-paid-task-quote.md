# X-29 Growth 付费任务报价预检执行记录

- 状态：客户端主进程、本机代理与视频引擎接线完成，自动化验证及真实 5 秒视频闭环通过。
- 真实付费提交：1（只提交一次，任务号已先写入本地账本）。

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

- `npm test`：`95 passed`。
- 受保护 release stage：`11 protected modules`，secret scan 与 release verify 通过。
- `electron/main.cjs` 语法检查通过。
- 新增回归覆盖：loopback bearer、请求不外发、ticket 不进 URL、报价响应校验、余额不足和过期报价
  均在视频提交前阻断。
- 生产报价：`seedance/seedance-2.0-fast`、5 秒、480p、静音，预计 `1.86000000 CNY`、
  需要 `93000` 单位；提交前可用 `152003` 单位，允许执行。
- 完成后只读刷新：可用 `59003` 单位；`152003 - 93000 = 59003`，与提交前报价精确一致，
  第二个同规格任务被余额闸正确阻断，没有再次提交。
- 真实任务：`job_media_seedance_seedance-_83e3b73c_vsZuyV9TfVo47a-WRBDnRA`；生成过程中一次
  HTTP 503 只续查同一任务，没有重复提交；120.44 秒完成，下载 1.82 秒。
- 成片：`artifacts/T165-知行合一-5秒静音样片.mp4`，H.264、496×864、5.042 秒、无音轨、
  1,064,516 bytes，SHA-256 `9d973e5cce41af8a7d006b4affbb66e190d62309f8d83e7ebb3d1da7e18eb486`。
- 最终 GitHub 双端流水线：`31955766880`，绑定提交 `20276317dc61487303a39ceb4b284032854293d7`，
  总结论 `success`。macOS arm64 已完成 Developer ID 签名、公证、staple、Gatekeeper 和 DMG
  启动验证；Windows x64 已完成 NSIS 构建、解包启动、真实安装/启动/卸载验证；两端产物均已上传。
