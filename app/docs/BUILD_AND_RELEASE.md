# 构建与交付

## 开发运行

```powershell
npm install
npm run verify
npm start
```

## Windows unpacked 成品

```powershell
npm run pack:win
```

输出：`release/win-unpacked/无限画布.exe`

该成品已完成 10 秒真实进程冒烟测试：

- EXE 进程正常存活。
- MCP bridge 正常启动并写出发现文件。
- `resources/app.asar` 存在且大小为 825,323,490 字节。
- FFmpeg 位于 `resources/app.asar.unpacked/node_modules/ffmpeg-static/ffmpeg.exe`，大小为 82,797,568 字节。
- stderr 为空。

## Windows 安装包

```powershell
npm run dist:win
```

输出：`release/InfiniteCanvas-0.1.0-Setup.exe`

- 大小：492,417,908 字节。
- SHA-256：`7856C8BF3EC0139121C7B4EC55D2BBCD017673A10702C1340007FB63A55B5ACA`
- 安装方式：NSIS，可选择安装目录，创建桌面和开始菜单快捷方式。

## 当前打包注意项

- 当前使用 Electron 默认图标，独立品牌图标尚未制作。
- 当前没有代码签名证书；electron-builder 的签名步骤不会产生受信任发布者身份。
- Renderer 默认 provider 已改为 `custom-openai`，默认地址为 `http://127.0.0.1:8000/v1`。
- 设置页已增加可编辑的“API 地址”，保存与测试连接均使用用户填写值。
- 当前恢复工程是本地开发直开版，不包含启动激活阻断；工作台和自有 API 配置会参与 UI 回归测试。
- 音频混流已修复短 TTS 导致视频被截短的问题；真实 FFmpeg 测试为 5 秒视频 + 1 秒 TTS → 5.00 秒输出。
- 工程原子写已改为“唯一临时文件 + 按目标路径串行提交”，20 路并发保存压力测试通过。
- 本地自有 API 已通过 Electron 端到端验证：Renderer → preload → IPC → SSRF 白名单 → `127.0.0.1:8000/v1/models`。
- 设置页保存新的私网 Provider 地址时会立即刷新白名单，无需重启软件。
