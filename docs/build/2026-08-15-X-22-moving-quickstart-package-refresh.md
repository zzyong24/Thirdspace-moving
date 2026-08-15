# X-22 飞书快速上手页安装包更新记录

日期：2026-08-15  
任务：`X-22-MOVING-QUICKSTART-PACKAGE-REFRESH`

## 来源

- 飞书页面：https://my.feishu.cn/wiki/QphAwrDxGixG1kkEeRYcadmKn2g
- 底层文档：`JlCqdS2W8oXhtUxCZiccy8P6n8d`
- GitHub Actions：https://github.com/zzyong24/Thirdspace-moving/actions/runs/31898226742
- 产品提交：`9c0c926eef916698e1a37c1401ed051033a6f0ae`

## 原位覆盖

保留已有飞书附件 token 和下载卡片，只覆盖文件内容，避免既有页面入口和引用失效。

### macOS

- 文件：`Meicuo-Moving-1.0.0-mac-arm64.dmg`
- 飞书文件 token：`LMMvb43rwolVrUxjYSOco9qhnLd`
- 新文件版本：`7674314715048184761`
- 大小：315,945,274 bytes
- SHA-256：`d98795ee3b18ce94713eeb57bfde5a23047d61258890982ee4d4a325d1cbe6e8`
- Apple 公证：`Accepted`
- 公证 submission ID：`671a2691-2528-4e70-b039-87c1cf9694bc`
- 签名口径：`developer-id-notarized-stapled`

### Windows

- 文件：`Meicuo-Moving-Setup-1.0.0-win-x64.exe`
- 飞书文件 token：`TkvLb5FdLo3cWNxVXuocW2T6nad`
- 新文件版本：`7674315128225696713`
- 大小：248,934,068 bytes
- SHA-256：`2967e1639233b6b842ff4ff4fbe0f4749a006e35da70b586d8c3e7dba1420580`
- Actions 验证：NSIS 构建、未安装态启动、真实安装启动与卸载通过
- 签名口径：`unsigned-test`，未把未签名 Windows 包描述为已认证包

## 页面更新

- 文档 revision：12 → 13
- 在“软件下载”表格后新增用户可见说明：macOS 已通过 Apple 安全认证；Windows 已通过安装、启动与卸载验证；用户应优先使用本页安装包。
- 文档其余快速上手正文、附件 token 和下载位置保持不变。

## 回下载验收

通过飞书文档媒体接口分别重新下载两个附件，再与 GitHub Actions 源文件计算 SHA-256：

- macOS：远端与源文件哈希一致
- Windows：远端与源文件哈希一致

飞书文档 XML 的 `<source size>` 保留了附件卡片首次插入时的静态值，但相同 token 的实际文件版本、下载大小和回下载哈希均已更新；客户通过页面下载得到的是本次新包。
