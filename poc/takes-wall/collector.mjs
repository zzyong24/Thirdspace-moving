#!/usr/bin/env node
/**
 * T-020 PoC 结果收集器：PoC 页面（WKWebView 内）把测量结果 POST 到这里，
 * 落盘 results.ndjson。WKWebView 控制台不打到 stdout，所以走 HTTP 回传。
 * 复跑：node poc/takes-wall/collector.mjs   （监听 127.0.0.1:4519）
 */
import { createServer } from "node:http";
import { appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// 注意：落盘位置可用 POC_RESULTS_FILE 覆盖。测量运行期间必须放在仓库外——
// 仓库内的写入会被 vite watcher 感知并触发 WebView 整页 reload，毁掉测量
//（T-020 实测踩坑：页面 POST → 落盘 → ~0.5s 后页面 reload 死循环）。
const outFile =
  process.env.POC_RESULTS_FILE ?? join(here, "results.ndjson");

const server = createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }
  if (req.method === "GET") {
    res.writeHead(200).end("ok");
    return;
  }
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      path: req.url,
      data: safeParse(body),
    });
    appendFileSync(outFile, line + "\n");
    console.log(line);
    res.writeHead(200).end("ok");
  });
});

function safeParse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

server.listen(4519, "127.0.0.1", () => {
  console.log(`collector listening on http://127.0.0.1:4519 -> ${outFile}`);
});
