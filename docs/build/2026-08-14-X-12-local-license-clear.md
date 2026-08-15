# X-12 Moving 本机激活状态清理记录

时间：2026-08-14 21:50:49（America/Los_Angeles）

## 范围

仅清理当前 Mac 上媒措Moving的本地激活投影；不调用 Activity 撤权接口，不修改 Growth 账户、钱包、额度、项目、会话或工作区。

## 已执行

- 将主授权状态改为 `projectKey=moving`、`status=none`，保留原设备标识。
- 将当前 userData 的授权镜像同步改为未激活状态。
- 从活动目录移出主授权旧文件、授权备份、Growth 权益缓存和 `omnihi-main` 受管凭证。
- 原文件整体移入可恢复目录：`~/.Trash/Moving-license-state-before-clear-20260814-215049/`。
- 保留明确的未激活状态文件，防止历史目录或备份在下次启动时自动迁回旧激活码。

## 验收

- 主授权：`status=none`，无 `encryptedCode`，设备标识仍存在。
- userData 镜像：`status=none`，无 `encryptedCode`，设备标识仍存在。
- 主授权 `.bak`：活动目录不存在。
- 权益缓存：活动目录不存在。
- 受管模型凭证：活动目录不存在。
- 备份目录包含 5 个原始文件，可从废纸篓恢复。

## 边界

Activity 服务端仍可能记录该激活码与本设备的绑定；如果需要解除设备占用，必须另走 Activity 的正式解绑/撤权流程。本操作没有执行该动作。
