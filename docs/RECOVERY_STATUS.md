# 恢复状态

> **⚠ LEGACY（DEC-014, 2026-07-19）**：本文记录的是**旧 0.1.0（梵子画布节点画布 / OpenCode / Blender）**恢复历史。迭代基线已换代到 **小梵梦工厂 0.8.11**（见 [`../PRODUCT_POSITIONING.md`](../PRODUCT_POSITIONING.md)、[`src-0811/META.md`](../src-0811/META.md)、拆解报告 `research/2026-07-19-xiaofan-dreamfactory-0.8.11-teardown.md`）。以下内容仅作 legacy 参考。

## 已完成

- 安装器全部载荷与 ASAR 展开结果已复制到 `D:\AI\无限画布\recovery-baseline`。
- `workspace/app` 已包含完整 renderer、Electron、FFmpeg、OpenCode、MCP、Blender 和运行资源。
- 已安装独立 Electron 开发运行时并通过运行时入口检查。
- 已进行一次 8 秒桌面冒烟测试：窗口进程正常，MCP 桥启动成功，stderr 为空。
- `src-recovered/electron`：16 个第一方桌面模块已格式化。
- `src-recovered/renderer`：232 个第一方前端 JS/CSS/HTML 文件已格式化。
- 已增加 `npm run verify` 总校验：运行入口、262 个 JavaScript 文件语法、365 个本地资源引用和依赖漏洞审计全部通过。
- 已验证 0 个 npm 已知漏洞。
- 已生成 `release/win-unpacked/无限画布.exe`，并从正式 ASAR 成品成功启动。
- 已生成 494,449,805 字节的 NSIS 安装包 `release/InfiniteCanvas-0.1.0-Setup.exe`。
- 安装包 SHA-256：`2E1108D8E3D3F7AC4A84EB46B31928A1CB2308D42CF1C3A49FB57B28F1D89736`。
- 已修复自定义 `baseUrl` 重启后被默认地址覆盖的问题。
- 设置页已增加“API 地址”输入框，测试、保存、模型加载与余额查询使用自定义地址。
- 已移除硬编码第三方图片上传回退，默认回退改为本地服务。
- 已切换为本地开发直开模式；Playwright Electron 已验证无需激活即可进入完整工作台并打开自有 API 设置页。
- 桌面核心单元测试扩展为 19 组：场景检测、裁剪范围、尾帧围栏、混流、SSRF/路径安全、Blender、原子写、退出刷盘、MCP 发现、OpenCode Provider、透明设置存储和工程路径约束全部通过。
- 工程 IPC 已拒绝画布 ID 路径穿越、未经用户授权的工程根创建与越界画布写入；正常双画布保存/重载回归通过。
- 原安装包载荷完整性审计通过：renderer 2676、Electron 16、OpenCode 7145 个基线文件均为 0 缺失。
- 开发态和打包态均已真实启动 OpenCode 子进程，通过随机密码访问 `/config`，并确认读取 `custom-openai` 自有 API 配置。
- 工程生命周期回归已覆盖创建工程、创建第二画布、节点保存/重载、Provider 设置读写；设置按当前要求透明保存为 JSON，不再产生 `enc1:` 密文。
- 修复音频混流 `duration=first + -shortest` 导致短 TTS 截短整段视频的问题。
- 真实 FFmpeg 集成测试通过：5 秒视频 + 1 秒 TTS 的输出时长为 5.00 秒。
- 修复同一工程自动保存与退出刷盘并发时，固定 `.tmp` 和 Windows rename 竞争导致 `EPERM`/保存失败的问题。
- 原子写现按目标路径串行提交，每次使用独立临时文件并清理失败残留；20 路并发保存压力测试通过。
- 修复 Provider 私网地址未同步到主进程 SSRF 白名单，导致本地 API 被拒绝的问题。
- 新增真实 API 代理集成测试：Renderer 经 preload/IPC 成功访问本机 `127.0.0.1:8000/v1/models`。
- 云元数据 `169.254.169.254` 即使进入用户白名单或开启私网环境变量仍会拒绝。
- 修复用户在设置页保存新的私网 Base URL 后白名单未即时更新、必须重启才生效的问题。
- 自定义 API 的关键 bundle 补丁现已加入 `check-runtime` 标记校验，丢失会使 CI/verify 直接失败。

## 当前验证限制

- Windows 图形捕获在该 Electron 窗口上返回 `SetIsBorderRequired failed (0x80004002)`；因此本轮没有用失效截图继续坐标操作。
- 真实进程冒烟测试、MCP 启动日志、语法和资源引用均已通过，但完整 UI 点击回归仍待用可用的窗口捕获环境补做。

## 目录职责

- `dist`、`dist-electron`：当前可运行发布版，不直接做反格式化改写。
- `src-recovered`：反格式化后的恢复源码，是拆模块和迁移 TypeScript 的输入。
- `opencode-engine`、`opencode-bin`、`node-bin`、`blender`：随应用运行资源。

## 下一阶段

1. 从 renderer 主 bundle 提取 Provider/API、设置、工程存储、节点定义和 React 组件边界。
2. 建立 `src/main`、`src/preload`、`src/renderer`、`src/shared` TypeScript 工程。
3. 优先迁移自有 API 设置与通用 OpenAI-Compatible provider。
4. 移除原站登录、余额、充值、自动更新和品牌耦合。
5. 迁移画布、节点执行器、模板系统、媒体处理、3D/Blender 和 OpenCode 能力。
6. 增加单元测试、工程格式校验、构建与安装包配置。

## 已知事实

- 第一方 renderer 没有 sourcemap，变量原名和原 TS 类型无法无损恢复。
- Electron 发布代码保留了模块边界、函数名和大量注释，恢复质量高于 renderer。
- `src-recovered` 是可读的发布代码，不等同于作者的原 Git 仓库。
