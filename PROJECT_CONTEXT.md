# Project Context · 媒措Moving

## 产品与实现基线

- 产品：媒措Moving；class L / multi topology；跨项目完成权属于 `program-gate`。
- 当前实现：`src-0811/`，来源为小梵梦工厂 0.8.11 安装包逆向提取的 first-party 发行源码。
- 客户端：Electron main/preload + React 19 minified renderer。renderer 无 sourcemap，当前以真实运行界面为行为 oracle；不得直接把压缩 bundle 当长期可维护源码。
- 支持目标：Windows x64、macOS Apple Silicon。

## 安装与运行

```bash
cd src-0811
npm install --no-save electron
mkdir -p runtime/codex runtime/node runtime/bin
ln -sf "$(which codex)" runtime/codex/codex
ln -sf "$(which node)" runtime/node/node
ln -sf "$(which ffmpeg)" runtime/bin/ffmpeg
ln -sf "$(which ffprobe)" runtime/bin/ffprobe
./node_modules/.bin/electron .
```

仅做不扣费的本地主界面检查时可在开发机临时使用：

```bash
SHOTFUN_SKIP_LICENSE=1 SHOTFUN_SKIP_LOGIN=1 ./node_modules/.bin/electron .
```

该开关不得进入发布包、测试成功回执或生产配置。

## 测试与检查

聚焦测试：

```bash
node --test test/<changed-area>.test.mjs
```

当前完整业务回归：

```bash
node --test test/*.test.mjs
```

Electron 与 engine 语法检查：

```bash
for f in src-0811/electron/*.cjs; do node --check "$f" || exit 1; done
for f in src-0811/engine/*.mjs src-0811/engine/lib/*.mjs; do node --check "$f" || exit 1; done
```

治理回归：

```bash
node --test orchestrator/process/*.test.mjs
node orchestrator/process/orphan-scan.mjs
node orchestrator/process/boundary-scan.mjs
node orchestrator/process/reconcile.mjs
```

## Task Zero 证据（2026-08-13）

- 测试器红线：临时 `bootstrap-runner-red.test.mjs` 以 `'red' !== 'green'` 失败，`node --test` exit 1；文件随后删除。
- 绿线：完整业务回归 21/21 PASS；治理测试 PASS；全部 `electron/*.cjs` 与 `engine/**/*.mjs` 语法检查 exit 0。
- 真实应用：macOS arm64 Electron 已完成开窗、renderer 加载、真实三栏/设置页面走查并主动关闭。
- 付费边界：真实 Codex relay、图片/视频/ASR和Growth生产支付会产生真实用量或需要正式权益，不在 Task Zero 冒充已验证；必须在对应 BUILD 切片用授权测试账户和program receipt验证。

## 商业身份与权益接入现状（2026-08-13）

- Moving 客户端身份固定为 `productKey=meicuo-moving`、`projectKey=moving`、`clientId=moving.desktop`，与 CreatorOS 和旧 `xiaofan-dream-factory` 身份隔离。
- 主进程已接 Activity v3 激活/状态/配置短票与 Growth 签名 bundle；严格校验响应原始字节、nonce、时间、摘要、Ed25519 签名、产品/渠道身份、版本单调性和硬过期。
- OmniHi 受管凭据仅由主进程持有并使用 Electron `safeStorage` 加密落盘；renderer 只得到品牌、公开链接、服务/模型目录、钱包是否关联和可用余额等脱敏投影。
- 退出授权会同步删除本地许可证、签名配置缓存与受管凭据；离线仅允许读取未硬过期的签名缓存，禁止提交新的付费任务。
- 客户端专项测试 10/10、当前工作树完整测试 31/31、Electron/engine 语法检查通过；真实 Electron 开窗稳定，证据见 `docs/build/evidence/x-09-entitlement-desktop-smoke.png`。
- 跨系统任务仍未完成：必须取得 Activity v3 发布回执、Growth Moving 正式 profile/SKU/channel/bundle 注册和 staging 真写真读/负例回执后，才能把 `X-09-ENTITLEMENT` 标记完成。

## 变更纪律

- 保留真实三栏和五类入口；视觉与商业绑定以 `UI_RULES.md` / `PAGE_SPEC.md` 为准。
- renderer 不得直接 import Electron/Node；商业秘密只在 main/preload 窄桥。
- 用户可见界面不得显示密钥、完整卡密、内部 API/任务 ID、provider/schema/webhook 等实现术语。
- 工作树可能含用户未提交的 `src-0811/engine/gen-video.mjs`、`src-0811/engine/lib/upload.mjs`、`test/upload.test.mjs` 等改动；除任务明确需要，不覆盖、不回退、不纳入提交。
