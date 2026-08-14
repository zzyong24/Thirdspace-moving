# Change Impact Analysis

## Change Request

- **Change ID**: `CHG-001`
- **Requested By**: user
- **Date**: 2026-08-13
- **Source Artifact / ID**: `DEC-015`, `DEC-016`, `DEC-017`, `DEC-018`
- **Change Summary**: 将 0.8.11 迭代项目重新品牌化为“媒措Moving”，补全产品能力，并接入 Growth、Activity 与链动小铺，形成会员、积分、计费、许可证和渠道交付闭环。
- **Reason**: 原单仓“只做增量优化”定位无法描述新的商业数据权威、跨项目旅程和产品身份隔离要求。

## Impact Matrix

| Area | Impacted IDs / Files | Impact Type | Required Action |
| --- | --- | --- | --- |
| Product spec | `PRODUCT_POSITIONING.md`, `X-09` | invalidate | 形成并确认新的 `PRODUCT_SPEC.md` |
| Business flow | 新 `FLOW-*` | create | 描述购买/激活、续费、积分充值扣费、退款撤权和创作出片旅程 |
| Domain model | 新 `ENT-*` | create | 区分 Growth 商业与积分权威、Activity 许可证权威、Moving 本地创作数据 |
| IA / page specs | 旧 house style 与现有页面 | review | 在合同通过后确定品牌、商业入口、账户与权益反馈页面 |
| Frontend | `src-0811/dist/*`, renderer 相关实现 | invalidate | DESIGN 通过后按真实合同拆分页面切片并做浏览器/桌面验证 |
| Mock data | 旧 relay/license 示例 | revise | 商业链路不得用本地示例价或 fixture 冒充生产事实 |
| Backend / contracts | Moving/Growth/Activity/Creator 交互 | invalidate | 建立签名配置、身份隔离、卡密、积分账本与撤权幂等合同 |
| Release evidence | `INTEGRATION_REPORT.md`, `RELEASE_REVIEW.md` | invalidate | 四项目同一 release set 上取得 `program-gate GO` 后重建 |

## Decision

- **Confirmation Required**: yes
- **User Decision**: approved
- **Decision Log ID**: `DEC-015`, `DEC-016`, `DEC-017`, `DEC-018`
- **Manifest Updates Required**: `1-plan=invalidated`、`2-contract=invalidated`、`3-design/4-build/5-ship=not-started`，从 PLAN 重新推进。

## Completion Standard

- `PRODUCT_SPEC.md` 清零方向级未决项并通过 product gate、scope smell 与收敛评审。
- 跨项目 FLOW、权威边界、独立产品身份和生产配置来源在 CONTRACT 中可执行且可测试。
- 每个参与仓的局部验收与父旅程回执均绑定同一部署集合；最终发布以 `program-gate GO` 为唯一跨项目完成依据。
- Growth 生产价格只从已授权后台读取；取得权限前保持“配置驱动/待回填”，不得猜测。

---

## Change Request CHG-002

- **Change ID**: `CHG-002`
- **Requested By**: user
- **Date**: 2026-08-14
- **Source Artifact / ID**: `DEC-026`, `FR-001`, `FR-004`, `FR-022`, `HARD-007`
- **Change Summary**: 以 CreatorOS 已验证发布工程为参考，将媒措Moving首个发行身份统一为 `1.0.0`，修复受管文字协议错配，补齐品牌图标、系统安全存储边界、发行代码保护、自有签名更新清单及 GitHub macOS/Windows 双端打包与安装态验证。
- **Reason**: 当前客户端虽可在开发机运行，但仍显示 Electron 通用图标、访问原作者更新源、把 Chat 受管模型强制送 Responses，且没有可重复的双端安装包工作流，不能作为独立产品交付。

### Impact Matrix

| Area | Impacted IDs / Files | Impact Type | Required Action |
| --- | --- | --- | --- |
| Product/release identity | `FR-001`, `src-0811/package.json` | revise | 统一 `productName/appId/executableName/version=1.0.0` 与全套图标 |
| Model protocol | `FR-004`, `managed-runtime-access.cjs`, `main.cjs` | revise | 按签名 `apiFormat` 选 wire，回归真实 Chat/Responses 路由 |
| Security | `NFR-002`, build staging, Electron Fuses | create/revise | 保留 safeStorage；补秘密扫描、保守混淆、ASAR integrity 与诚实 attestation |
| Update authority | `FR-001`, `update-service.cjs` | replace | 删除 fanziai/xiaofan 更新源，固定本仓签名分平台 manifest |
| Packaging | `FR-022`, `HARD-007`, `.github/workflows/desktop-release.yml` | create | macOS arm64 DMG + Windows x64 NSIS，同一 SHA 安装后真启动再上传 |
| Release evidence | `PROJECT_CONTEXT.md`, `INTEGRATION_REPORT.md`, `RELEASE_REVIEW.md` | revise | 区分构建通过、安装态通过、平台签名/公证通过，不混写 |

### Decision

- **Confirmation Required**: yes
- **User Decision**: approved in request
- **Decision Log ID**: `DEC-026`
- **Manifest Updates Required**: `4-build` 保持 draft；新增 X-10 研究/实现/CI 证据，SHIP 仍需最终 release confirmation。

### Completion Standard

- ThirdSpace 知识库文档与项目差异规格可追溯。
- 本地聚焦测试、保护/秘密/版本/更新/包结构 Gate 通过。
- GitHub 同一 commit 的 macOS/Windows jobs 均产出安装包，并在上传前完成安装后真启动 smoke。
- 无真实证书回执的平台只标注测试/未签名，不宣称正式分发就绪。
