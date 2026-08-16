# 媒措Moving 当前工程增量更新调研

> 任务：`X-24-INCREMENTAL-UPDATE-AUDIT`
> 核验时间：2026-08-16 03:32 PDT
> 范围：当前有效基线 `src-0811/`、发行工作流、GitHub Release 实态。旧 `src-recovered/` 只作历史参考，不作为当前实现结论。

## 结论

**当前工程没有实现差分/增量更新。**

工程已经实现一套“用户手动检查更新 → 下载完整平台安装包 → 校验大小与 SHA-256 → 启动安装器”的客户端更新框架，但它属于**整包更新**：

- macOS 下载完整 `.dmg`；
- Windows 下载完整 NSIS `.exe`；
- 清单没有基线版本、差分包、chunk/blockmap 或补丁字段；
- 下载请求没有 HTTP Range、断点续传或复用旧包逻辑；失败时删除 `.partial`，重试会从零开始；
- 安装路径没有应用级原子切换和失败回滚协议。

而且截至核验时，**这套整包更新链路也尚未形成可供已安装客户端使用的生产闭环**：默认仓库是私有仓库，GitHub 没有任何 Release，默认 `latest.json` 匿名访问返回 HTTP 404；现有 Actions 只上传保留 14 天的 workflow artifact，不创建 Release，也不上传 `latest.json`。

## 能力判定

| 能力 | 当前状态 | 证据 |
| --- | --- | --- |
| 手动检查版本 | 已写代码 | renderer 通过 `update:check` 请求签名清单；没有启动时自动检查证据 |
| 整包下载 | 已写代码 | `downloadUpdateInstaller` 直接下载清单中的完整 DMG/EXE |
| 包完整性校验 | 已写代码 | Ed25519 清单签名、平台、版本、origin、size、SHA-256 均有校验 |
| 并发下载去重 | 已写代码 | 主进程用 `_updateDownloadPromise` 合并同进程重复下载 |
| 差分/增量下载 | **未实现** | 清单仅含一个平台安装包；客户端不读取 `.blockmap`，没有差分算法或旧版本基线 |
| 断点续传 | **未实现** | `.partial` 以 `w` 重写；请求无 `Range`；失败删除临时文件 |
| 自动静默更新 | 部分 | Windows 下载后可静默启动 NSIS 并退出应用；macOS 只用系统 `open` 打开 DMG，仍需用户安装 |
| 安装失败回滚 | **未实现** | 应用层只启动外部安装器，无旧版本备份、健康确认或自动回滚状态机 |
| 生产更新源 | **未就绪** | 私有仓库无 Release，默认匿名 feed 为 404；CI 权限为 `contents: read` 且只上传 Actions artifact |

## 关键代码证据

### 1. 更新清单描述的是完整安装包

`src-0811/scripts/generate-update-manifest.mjs` 为每个平台只写入：

- `url`
- `sha256`
- `size`
- `kind`

平台产物固定为 macOS DMG 与 Windows NSIS。没有 `fromVersion`、patch、chunk、blockmap 或差分索引。

### 2. 下载器每次从头写完整文件

`src-0811/electron/update-service.cjs`：

- 对清单 URL 发普通 `fetch`；
- 以 `fs.promises.open(partialPath, "w")` 打开临时文件；
- 顺序写入响应全部字节并计算整包 SHA-256；
- 失败时删除 `.partial`；
- 校验通过后改名为最终 `.dmg` 或 `.exe`。

代码没有发送 `Range`，没有根据已有文件偏移恢复，也没有读取本地旧版本内容生成/应用补丁。

### 3. 安装器是整包安装

`launchUpdateInstaller` 在 macOS 执行 `/usr/bin/open <完整 DMG>`；Windows 执行 `<完整 EXE> /S --updated --force-run`。主进程只在没有生成任务运行时允许安装；Windows 随后退出当前应用，macOS 不自动退出。

### 4. 本地虽生成 blockmap，但链路没有消费

本机 electron-builder 产出了：

- `Meicuo-Moving-1.0.0-mac-arm64.dmg`：276,020,126 bytes；
- `Meicuo-Moving-1.0.0-mac-arm64.dmg.blockmap`：293,111 bytes。

但当前代码、签名清单和 CI 上传列表都不引用 `.blockmap`，项目也没有安装 `electron-updater`。因此这个构建副产物不会带来差分下载能力。

### 5. 发布端没有形成更新闭环

`.github/workflows/desktop-package.yml`：

- `permissions.contents` 只有 `read`；
- macOS job 上传 DMG、证明与日志；
- Windows job上传 EXE、证明与日志；
- 两类 artifact 的保留期均为 14 天；
- 没有执行 `generate-update-manifest.mjs`，没有创建 GitHub Release，也没有上传 `latest.json` 或 blockmap。

实时核验：

- `zzyong24/Thirdspace-moving` 为 `PRIVATE`；
- Releases API 返回空列表；
- latest release API 返回 404；
- 客户端默认 feed 匿名访问返回 HTTP 404。

这与 X-10 规格中的边界一致：该任务明确“不自动发布 GitHub Release、不更新生产 latest.json”。因此 X-10 已完成的是**受信更新客户端与双端打包基础**，不是生产更新发布闭环，更不是差分增量更新。

## 测试覆盖

执行：

```text
node --test test/update-service.test.mjs
```

结果：3/3 通过，覆盖签名清单平台选择、篡改/外域拒绝、macOS 安装器启动行为。

现有测试没有覆盖：

- 实际下载成功/中断/重试；
- size 与 SHA-256 下载失败分支；
- Windows 安装后升级与重启；
- macOS 覆盖安装；
- 从旧版本到新版本的真实升级；
- 回滚；
- Release 与 `latest.json` 发布闭环。

## 如果要真正支持增量更新

需要另立实现任务并先确认发布与安全合同，至少补齐：

1. 公开且稳定的更新分发源，或带安全鉴权的私有分发服务；
2. 版本对版本的差分产物与签名清单，例如把 `fromVersion → targetVersion`、patch/hash/size 写入权威清单；
3. 客户端差分选择、下载、校验、补丁应用，以及不兼容时回退整包；
4. Range/断点续传与缓存清理策略；
5. 安装后健康确认、失败回滚和跨版本真实升级矩阵；
6. Release 发布、`latest.json` 更新和撤回/回滚的 CI 权限与审计流程。

这些会改变发布合同和安全边界，本次只读调研未修改发行行为。
