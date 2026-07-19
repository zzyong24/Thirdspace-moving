const fs = require("node:fs");
const path = require("node:path");

function fileExists(file) {
  try { return !!file && fs.statSync(file).isFile(); } catch { return false; }
}

function winQuote(value) {
  const text = String(value);
  if (!/[\s"&|<>^%()]/.test(text)) return text;
  return '"' + text.replace(/"/g, '""') + '"';
}

function resolveWindowsCommandProcessor(env = process.env, options = {}) {
  const platform = options.platform || process.platform;
  const exists = options.fileExists || fileExists;
  if (platform !== "win32") return "";
  const windowsRoot = env.SystemRoot || env.SYSTEMROOT || env.WINDIR || env.windir || "C:\\Windows";
  const candidates = [
    env.ComSpec,
    env.COMSPEC,
    path.win32.join(windowsRoot, "System32", "cmd.exe"),
    "C:\\Windows\\System32\\cmd.exe",
  ];
  for (const candidate of candidates) {
    if (candidate && exists(candidate)) return path.win32.resolve(candidate);
  }
  return "";
}

function buildCodexSpawnSpec({ codexExe, args = [], env = process.env, platform = process.platform, fileExists: exists, preferDirect = false } = {}) {
  if (!codexExe) throw new Error("codexExe is required");
  const canRead = exists || fileExists;
  const options = { env, windowsHide: true };
  const percentRisk = [codexExe, ...args].some((item) => String(item).includes("%"));
  if (platform === "win32" && !percentRisk && !preferDirect) {
    const commandProcessor = resolveWindowsCommandProcessor(env, { platform, fileExists: canRead });
    if (commandProcessor) {
      // chcp.com 不是 cmd 内建命令，也不能依赖客户 PATH；存在时使用同目录绝对路径。
      const chcp = path.win32.join(path.win32.dirname(commandProcessor), "chcp.com");
      const utf8Prefix = canRead(chcp) ? `${winQuote(chcp)} 65001>nul && ` : "";
      const cmdLine = `${utf8Prefix}${winQuote(codexExe)} ${args.map(winQuote).join(" ")}`;
      return {
        command: commandProcessor,
        args: ["/d", "/s", "/c", `"${cmdLine}"`],
        options: { ...options, windowsVerbatimArguments: true },
        mode: "cmd-utf8",
      };
    }
  }
  // 精简 Windows 环境可能没有可解析的 cmd.exe。代码页优化不能阻断聊天核心。
  return { command: codexExe, args, options, mode: "direct" };
}

module.exports = { buildCodexSpawnSpec, resolveWindowsCommandProcessor, winQuote };
