发版#19 · opencode 二进制放置说明
========================================
本目录的 opencode.exe (~155MB, 自包含 Bun 可执行体) 不进 git(见 .gitignore: vendor/**/*.exe)。
打包(npm run package)前必须手动放进来,否则 extraResources 会缺文件、打出的包跑不起 opencode。

放置:把 opencode.exe 拷到 ./opencode.exe
来源(本机 dev):D:/tmp/opencode-spike/node_modules/opencode-ai/bin/opencode.exe
  (= opencode-windows-x64/bin/opencode.exe,同一文件硬链接;版本 1.17.4)
换机重装:npm i -g opencode-ai@1.17.4 后,从其 node_modules/opencode-ai/bin/ 取;或保持与引擎兼容的版本。

打包后:electron-builder 把本目录 → resources/opencode-bin/;
运行时 opencode-process.ts 在 app.isPackaged 下解析 bin = resourcesPath/opencode-bin/opencode.exe。
验证:opencode.exe --version 应输出 1.17.4。
