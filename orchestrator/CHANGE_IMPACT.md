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

---

## Change Request CHG-003

- **Change ID**: `CHG-003`
- **Requested By**: user
- **Date**: 2026-08-15
- **Source Artifact / ID**: `DEC-027`, `NFR-002`, `PAGE-001`, `PAGE-004`
- **Change Summary**: 删除客户端对系统钥匙串/凭据管理器的运行时依赖，将激活码改为设备绑定应用内密文、模型运行凭据改为进程内存；同时把客户界面的内部系统与凭据术语收口为产品语言。
- **Reason**: 现有启动路径会要求用户解锁钥匙串，且界面显示 Activity、Growth、API Key 等内部实现，既干扰使用也违背单一产品心智。

### Impact Matrix

| Area | Impacted IDs / Files | Impact Type | Required Action |
| --- | --- | --- | --- |
| Security/storage | `NFR-002`, `license-service.cjs`, `managed-credential-store.cjs`, `main.cjs` | revise | 设备绑定 AES-GCM + 内存凭据，删除 `safeStorage` 依赖并补 fail-closed 测试 |
| Migration | legacy `encryptedCode` | revise | 启动不读取旧密文；以一次重新激活迁移，不自动删除系统条目 |
| Customer language | `UI_RULES.md`, `PAGE_SPEC.md`, renderer patch | revise | 禁止内部系统/凭据术语，固定授权、会员、有效期、额度中心口径 |
| Release protection | `prepare-release.mjs`, protection attestation | revise | attestation 改为 device-bound local encryption + memory-only credential，不再声称 OS credential encryption |
| Validation | focused/full tests, release verify, temporary-user-data smoke | create/revise | 证明无 `safeStorage` 调用、无明文、无落盘运行凭据、无客户界面内部术语 |

### Decision

- **Confirmation Required**: yes
- **User Decision**: approved in request
- **Decision Log ID**: `DEC-027`
- **Manifest Updates Required**: `4-build` 保持 draft；X-17 作为已确认的增量安全切片完成规格审查后实施，不改变服务端合同或父旅程完成权。

### Completion Standard

- X-17 规格审查 PASS 后才开工。
- 聚焦红绿测试、全量测试、release verify 和临时用户数据目录 Electron 冒烟通过。
- 不自动读取/删除旧钥匙串数据，不把秘密移到明文或 renderer，不 push、不发布。
