发版#19 · node 二进制放置说明(B 方案:塞 node.exe 给 MCP 跑)
========================================
引擎的 opencode.json 里 MCP 用 ["node", "./mcp/server.mjs"] 启动 → 用户机若没装 node 则 MCP 起不来、
一句话出片全瘫。B 方案=随包带一个 node.exe,打包态把本目录加进 opencode 子进程的 PATH,让 "node" 解析到它。

本目录的 node.exe (~87MB) 不进 git(见 .gitignore: vendor/**/*.exe)。打包前必须手动放进来。

放置:把 node.exe 拷到 ./node.exe
来源(本机 dev):C:/Program Files/nodejs/node.exe (版本 v24.14.0,与 dev 跑 MCP 同版本)
  注:Windows node.exe 自包含可独立跑,无需额外 DLL。
换机:装同主版本 Node(≥20)的 node.exe 即可。

打包后:electron-builder 把本目录 → resources/node-bin/;
运行时 opencode-process.ts 在 app.isPackaged 下把 resourcesPath/node-bin 前插进 opencode serve 子进程的 PATH。
验证:node.exe --version 应输出 v24.x。
