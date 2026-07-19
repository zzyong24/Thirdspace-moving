const path = require("node:path");
const { spawn } = require("node:child_process");

function stopProbeTree(child, env = process.env) {
  if (!child) return;
  if (process.platform === "win32" && child.pid) {
    const windowsRoot = env.SystemRoot || env.SYSTEMROOT || env.WINDIR || "C:\\Windows";
    const taskkill = path.win32.join(windowsRoot, "System32", "taskkill.exe");
    try {
      const killer = spawn(taskkill, ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" });
      killer.unref();
      return;
    } catch {}
  }
  try { child.kill(); } catch {}
}

function probeExecutable(command, args = [], options = {}, config = {}) {
  const timeoutMs = Math.max(1000, Number(config.timeoutMs) || 4000);
  const spawnImpl = config.spawnImpl || spawn;
  return new Promise((resolve) => {
    let child = null;
    let output = "";
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      stopProbeTree(child, options.env || process.env);
      finish({
        ok: false,
        reason: "timeout",
        retryable: true,
        message: `启动探测超过 ${Math.ceil(timeoutMs / 1000)} 秒，通常是系统安全扫描尚未结束`,
      });
    }, timeoutMs);
    try {
      child = spawnImpl(command, args, { windowsHide: true, ...options });
      child.stdout?.on?.("data", (chunk) => { output += chunk; });
      child.stderr?.on?.("data", (chunk) => { output += chunk; });
      child.on("error", (error) => finish({
        ok: false,
        reason: "spawn-error",
        retryable: ["EACCES", "EBUSY", "EPERM", "ENOENT"].includes(String(error?.code || "")),
        code: String(error?.code || ""),
        message: String(error?.message || error),
      }));
      child.on("close", (code) => finish({
        ok: code === 0,
        reason: code === 0 ? "ready" : "exit",
        retryable: code !== 0,
        code,
        version: String(output).split(/\r?\n/)[0].slice(0, 120),
        message: code === 0 ? "" : `启动探测异常退出（${code}）`,
      }));
    } catch (error) {
      finish({ ok: false, reason: "spawn-error", retryable: true, message: String(error?.message || error) });
    }
  });
}

async function probeCodexRuntime({ codexExe, env, buildLaunchSpec, probe = probeExecutable }) {
  if (!codexExe) {
    return {
      label: "Codex",
      path: "",
      ok: false,
      reason: "missing-file",
      retryable: false,
      message: "安装目录内没有 codex.exe，可能安装不完整或被安全软件隔离",
      preferDirect: false,
    };
  }
  const launch = buildLaunchSpec({ codexExe, args: ["--version"], env });
  const primary = await probe(launch.command, launch.args, launch.options, { timeoutMs: 12000 });
  if (primary.ok) return { label: "Codex", path: codexExe, launchMode: launch.mode, preferDirect: false, ...primary };

  // The command shell is the most environment-sensitive layer on trimmed Windows
  // systems. A real direct probe is both the recovery path and the launch strategy
  // used by subsequent Codex sessions in this app process.
  if (path.resolve(launch.command).toLowerCase() !== path.resolve(codexExe).toLowerCase()) {
    const direct = await probe(codexExe, ["--version"], { env, windowsHide: true }, { timeoutMs: 18000 });
    if (direct.ok) {
      return {
        label: "Codex",
        path: codexExe,
        launchMode: "direct-fallback",
        preferDirect: true,
        ...direct,
        message: "系统命令壳暂不可用，已自动切换为直接启动",
      };
    }
    return {
      label: "Codex",
      path: codexExe,
      ok: false,
      reason: direct.reason || primary.reason,
      retryable: !!(primary.retryable || direct.retryable),
      preferDirect: true,
      message: `Codex 文件存在，但暂时无法启动：${direct.message || primary.message || "未知原因"}`,
    };
  }
  return { label: "Codex", path: codexExe, launchMode: launch.mode, preferDirect: true, ...primary };
}

module.exports = { probeCodexRuntime, probeExecutable, stopProbeTree };
