# X-30 最终双端包与飞书安装包同步回执

- 发布分支：`codex/moving-v1-dual-platform`
- 发布代码 SHA：`67c41a9e4b90aa355577f3b24c889694e87faa46`
- GitHub Actions：[run 31956199555](https://github.com/zzyong24/Thirdspace-moving/actions/runs/31956199555)，结论 `success`
- 飞书交付页：[媒措Moving v1.0｜1 天体验与快速上手（测试版）](https://my.feishu.cn/wiki/QphAwrDxGixG1kkEeRYcadmKn2g)

## macOS arm64

- 安装包：`Meicuo-Moving-1.0.0-mac-arm64.dmg`
- 大小：`315,990,716 bytes`
- SHA-256：`6b82e1b0b390e6d98de16b766086e2b1116e21947e20f26fbefc5b29c4a74290`
- Developer ID 签名、Apple 公证、staple、Gatekeeper、运行时与 DMG 安装启动验证全部通过。

## Windows x64

- 安装包：`Meicuo-Moving-Setup-1.0.0-win-x64.exe`
- 大小：`248,941,677 bytes`
- SHA-256：`11e80a8d665ff819bbaa53aa374c656568918c14bf7492a2dc0619b3fa57148b`
- NSIS 构建、解包启动、真实安装、启动、卸载与 artifact 上传全部通过。
- Windows 安装包未做代码签名，流水线证明保持如实标注。

## 飞书同步与回读

- 保留快速上手页既有下载入口，使用原文件 token 原位覆盖双端附件。
- 文档安装包状态更新为 `2026 年 8 月 16 日更新`，文档 revision 为 `14`。
- 覆盖完成后通过文档素材接口重新下载两份附件；文件大小、SHA-256 和逐字节比较均与本次 Actions 源安装包一致。
- 因此页面现有 Mac 与 Windows 下载入口均指向本次最终构建产物。
