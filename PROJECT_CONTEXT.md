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
node --test test/desktop-core.test.mjs test/opencode-provider.test.mjs test/project-paths.test.mjs test/settings-store.test.mjs test/upload.test.mjs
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

## 变更纪律

- 保留真实三栏和五类入口；视觉与商业绑定以 `UI_RULES.md` / `PAGE_SPEC.md` 为准。
- renderer 不得直接 import Electron/Node；商业秘密只在 main/preload 窄桥。
- 用户可见界面不得显示密钥、完整卡密、内部 API/任务 ID、provider/schema/webhook 等实现术语。
- 工作树可能含用户未提交的 `src-0811/engine/gen-video.mjs`、`src-0811/engine/lib/upload.mjs`、`test/upload.test.mjs` 等改动；除任务明确需要，不覆盖、不回退、不纳入提交。

