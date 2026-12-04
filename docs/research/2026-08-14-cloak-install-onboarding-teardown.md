# Cloak 安装与首次引导体验对标调研

日期：2026-08-14  
任务：`X-11-CLOAK-UX-TEARDOWN`  
范围：只读检查本机 Cloak、官方文档、官方公开仓库与 Release；不修改 Cloak，不提取或复用其受保护源代码与品牌素材。

## 结论

Cloak 的优势不是单个页面精致，而是把“下载—安装—系统信任—运行环境—模型能力—第一个工作区—第一次对话”做成了一条连续成功路径。Moving 当前已经具备双端构建和安全更新基础，但仍缺少定制 DMG、正式签名公证、透明图标资产和首次启动的渐进式引导。

## 可核验证据

### 本机安装包（Cloak 0.1.60，macOS ARM64）

- Bundle ID：`com.college43.cloak`；单一 ARM64 Mach-O，约 46MB。
- 可执行文件包含 Tauri updater `2.10.1` 标识，使用 AppKit/WebKit，而非 Electron。
- Developer ID：`Developer ID Application: Yang He (UX2UTG7JKF)`。
- Hardened Runtime、可信时间戳和 stapled notarization ticket 均存在。
- `codesign --verify --deep --strict` 通过；`spctl` 返回 `accepted` / `Notarized Developer ID`；`stapler validate` 通过。
- 这解释了它即便保留 quarantine 属性也能直接打开，不需要让用户执行 `xattr`。
- 它使用了 `allow-jit`、`allow-unsigned-executable-memory`、`disable-library-validation` 等 entitlement。Moving 不应照搬，应维持当前更严格边界，除非有经过评审的运行时必要性。

### DMG 结构

- HFS+ 只读卷，卷名 `Cloak`，约 76.5MB。
- 820×500 TIFF 品牌背景，Finder 窗口记录为约 820×560。
- 可见对象只有 `Cloak.app` 与指向 `/Applications` 的符号链接；`.background`、`.DS_Store`、`.VolumeIcon.icns` 是隐藏支撑文件。
- 背景左侧用产品人格和一句欢迎语建立关系；右侧只保留“应用图标 → Applications”的唯一动作；底部用 01/02/03 重述拿起、安放、开始。
- 用户截图里出现 `.background` 和 `.VolumeIcon.icns`，是 Finder 开启了“显示隐藏文件”后的表现，不是正常用户视图。

### 图标

- Cloak 图标为 1024×1024、带 alpha 的圆角主体，画布四角透明。
- Moving 当前 `src-0811/build-assets/icon.png` 虽声明带 alpha，但四角实际像素为 `(255,255,255,255)`，因此 Dock 中出现白色方板；问题在源图，不在 macOS。

### 官方发布与更新

- 官方 Release 同时提供 macOS ARM64/x64 DMG、用于更新的 `.app.tar.gz`、Windows NSIS EXE/MSI，以及 Linux AppImage/DEB/RPM。
- Tauri `latest.json` 按平台给出下载地址和 updater signature。
- Release 发布后，公开工作流把产物同步到七牛，重写 `latest.json` 下载地址、刷新 CDN，并回写 Release。
- 可借鉴的是“GitHub Release 为发行事件、CDN 为下载面、签名清单为更新权威”的分层，不应直接复用 Cloak 的密钥、域名或代码。

来源：

- [Cloak 官网](https://www.43cloak.com/index.html)
- [Cloak 官方公开仓库](https://github.com/43-COLLEGE-TEAM/Cloak)
- [安装与启动](https://github.com/43-COLLEGE-TEAM/Cloak/blob/main/docs/manual/1-%E5%AE%89%E8%A3%85%E4%B8%8E%E9%85%8D%E7%BD%AE/01-%E5%AE%89%E8%A3%85%E4%B8%8E%E5%90%AF%E5%8A%A8.md)
- [初始引导](https://github.com/43-COLLEGE-TEAM/Cloak/blob/main/docs/manual/1-%E5%AE%89%E8%A3%85%E4%B8%8E%E9%85%8D%E7%BD%AE/02-%E5%88%9D%E5%A7%8B%E5%BC%95%E5%AF%BC.md)
- [首次登录与工作区](https://github.com/43-COLLEGE-TEAM/Cloak/blob/main/docs/manual/1-%E5%AE%89%E8%A3%85%E4%B8%8E%E9%85%8D%E7%BD%AE/03-%E9%A6%96%E6%AC%A1%E7%99%BB%E5%BD%95%E4%B8%8E%E5%B7%A5%E4%BD%9C%E5%8C%BA.md)
- [更新与版本](https://github.com/43-COLLEGE-TEAM/Cloak/blob/main/docs/manual/1-%E5%AE%89%E8%A3%85%E4%B8%8E%E9%85%8D%E7%BD%AE/08-%E6%9B%B4%E6%96%B0%E4%B8%8E%E7%89%88%E6%9C%AC.md)

## 首次引导流程

```mermaid
flowchart LR
    A[价值欢迎页] --> B[自动检查 Agent 环境]
    B -->|缺失| B1[自动配置 / 重试 / 稍后]
    B -->|就绪| C[选择服务商并配置 API]
    C -->|暂时没有| C1[稍后再说]
    C --> D[创建两个新手工作区]
    D -->|完成| E[开启问候]
    D -->|跳过| E1[开启旅程]
    E --> F[进入新手村并看到真实文件]
    E1 --> G[进入空工作台]
```

1. **价值先于设置**：欢迎页把产品定义为“AI 同事”，不是先展示技术选项。
2. **环境检查自动化**：先判断 Agent 是否就绪，再提供自动加载、重试和稍后处理。
3. **模型配置渐进化**：内置服务商、自定义端点、取 Key 链接与跳过路径并存。
4. **替用户准备结果**：不是停在“配置成功”，而是创建“我的第一个工作区”和“新手村”。
5. **第一次打开就有内容**：完成页进入主界面后，文件区已经包含新手资料，避免空白页。
6. **个人与团队分流**：个人工作区无需登录；只有访问团队工作区时才要求登录，不提前制造阻力。

## Moving 对标建议

### 应直接吸收

| Cloak 模式 | Moving 对应方案 |
| --- | --- |
| 定制 DMG 背景 | 设计 Moving 专属 820×500/同等比例安装背景，固定 App 与 Applications 坐标 |
| 正式签名和公证 | Developer ID 签名、Apple notarization、staple、Gatekeeper 安装态验证 |
| 四角透明的 1024 图标 | 重做透明源图，并从同一 master 生成 PNG/ICNS/ICO |
| 价值欢迎 → 自动检查 → 可用结果 | “认识 Moving → 授权/运行时体检 → Growth 能力体检 → 创建第一个短片项目” |
| 每一步可跳过、可恢复 | 非强制步骤允许稍后；设置页可重新打开引导；失败提供重试和归属清晰的说明 |
| Release + CDN + 签名 updater | 保留 Moving 自有签名清单；正式阶段增加 Release 到下载域名的发布层 |

### 必须按 Moving 改写

- Moving 使用 Activity 授权与 Growth 受管模型，不应照搬 Cloak 的 BYO API Key 页面。
- 建议的四步引导：
  1. “欢迎来到媒措Moving——把一本书/一个商品变成可交付短片”；
  2. 自动确认激活、运行时和可用模型，不显示内部 endpoint/key；
  3. 选择创作方向，创建一个本地示例项目与提示模板；
  4. 进入项目，主按钮为“创建第一支短片”。
- 首次引导不得自动提交付费视频任务；只做本地模板和只读预检，付费生成必须由用户明确点击。
- Cloak 的品牌文案、Cappa/斗篷图形、安装背景和截图不可照搬。

## Moving 当前差距

| 项目 | 当前状态 | 目标 |
| --- | --- | --- |
| Dock 图标 | 四角是不透明白色 | 四角 alpha=0，同一 master 派生三端图标 |
| DMG | electron-builder 默认布局，仅设置标题 | 定制背景、窗口尺寸、图标位置和卷图标 |
| macOS 信任 | ad-hoc 测试签名，无 notarization | Developer ID + notarization + staple |
| 首次启动 | 直接进入现有工作台/授权流程 | 一次性、可重开的渐进引导 |
| 新手成功态 | 缺少预置的第一个创作项目 | 进入即看到可编辑的示例项目与明确 CTA |
| 更新下载面 | GitHub Release 预留，尚未发正式 Release | 正式 Release + 可选 CDN + 签名清单回读 |

## 后续实施门槛

本调研不直接改变产品行为。若进入实施，应单独形成并过审以下规格：

1. 图标 master 与多平台导出验收；
2. macOS DMG 视觉稿及 Finder 布局；
3. 首次引导状态机、跳过/重开语义和 Activity/Growth 只读预检合同；
4. Apple Developer ID/notarization 与 Windows Authenticode 密钥治理；
5. 正式 Release、更新清单和下载域名的发布回滚方案。
