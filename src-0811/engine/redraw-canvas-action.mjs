// 转绘画布四确定性动作(前端 project_run_redraw_canvas_action 调·不走 chat)。
// 对应 docs/文件落地设计-工程态.md 姊妹篇 §S9 / 前端 §7.6:
//   rename-character            改转绘角色名
//   replace-character-image     换转绘角色图(选新图覆盖)
//   regenerate-character-image  编辑提示词重生角色图(付费·gen-image)
//   set-character-fixed-voice   设/取消固定音色(>3 段的角色建议固定)
// 契约:先快照受影响文件 → 执行 → 成功返回 {ok:true,changedFiles,assetPaths,messageForAi};
//        失败回滚快照 + 返回 {ok:false,message}。最后一行输出该 JSON(主进程解析)。
// 用法: node redraw-canvas-action.mjs --dir <WORK_DIR> --action <名> --payload '<json>'
import { readFile, writeFile, mkdir, copyFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { projectPaths, relFromRoot } from "./lib/paths.mjs";
import { registerArtifact } from "./lib/project-state.mjs"; // P1-06:换图/重生后登记 artifact

const ENG = dirname(fileURLToPath(import.meta.url));
function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : d; }
const root = arg("dir", process.env.SHOTFUN_WORK_DIR);
const action = arg("action", "");
let payload = {};
try { payload = JSON.parse(arg("payload", "{}")); } catch { payload = {}; }

const done = (obj) => { console.log(JSON.stringify(obj)); process.exit(obj.ok ? 0 : 1); };
if (!root) done({ ok: false, message: "缺 --dir" });

const pp = projectPaths(root);
const registryPath = join(pp.redrawPlan, "asset_registry.json");

// 找资产图:已有图优先原位覆盖(角色/ 子目录兼容旧数据);两处都没有 → 落扁平 生成图/<id>.png。
// ★扁平是管线契约位(SKILL --images / validate-redraw 付费闸 / build-video-group-prompts 都先读扁平);
//   落 角色/ 会造出"画布显示有图、付费闸却报设定图缺失"的付费白花(审查 HIGH 实锤)。
function assetImagePath(assetId) {
  const a = join(pp.assetDir("character"), `${assetId}.png`);
  if (existsSync(a)) return a;
  return join(pp.resultAssets, `${assetId}.png`);
}

async function readRegistry() {
  if (!existsSync(registryPath)) return { schemaVersion: "asset_registry.v1", assets: [] };
  try { return JSON.parse(await readFile(registryPath, "utf8")); } catch { return { schemaVersion: "asset_registry.v1", assets: [] }; }
}

// 快照/回滚:把受影响文件拷进 .shotfun/tmp/canvas-snapshot/,失败时还原
async function snapshot(files) {
  const dir = join(pp.tmp, "canvas-snapshot", String(Date.now()));
  await mkdir(dir, { recursive: true });
  const map = [];
  for (const f of files) {
    if (existsSync(f)) { const s = join(dir, basename(f) + "." + map.length); await copyFile(f, s); map.push({ orig: f, snap: s }); }
    else map.push({ orig: f, snap: null }); // 原本不存在→回滚时删掉
  }
  return { dir, map };
}
async function rollback(snap) {
  for (const m of snap.map) {
    try { if (m.snap) await copyFile(m.snap, m.orig); else await rm(m.orig, { force: true }); } catch {}
  }
  await rm(snap.dir, { recursive: true, force: true }).catch(() => {});
}
async function cleanup(snap) { await rm(snap.dir, { recursive: true, force: true }).catch(() => {}); }

function runNode(script, args) {
  return new Promise((res) => {
    const p = spawn(process.execPath, [join(ENG, script), ...args], { windowsHide: true, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let err = ""; p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => res({ code: -1, err: e.message })); p.on("close", (code) => res({ code, err }));
  });
}

async function main() {
  const assetId = payload.assetId;
  if (!assetId && action !== "noop") return done({ ok: false, message: "payload 缺 assetId" });

  if (action === "rename-character") {
    if (!payload.newName) return done({ ok: false, message: "缺 newName" });
    const snap = await snapshot([registryPath]);
    try {
      const reg = await readRegistry();
      const a = (reg.assets || []).find((x) => x.id === assetId);
      if (!a) throw new Error(`资产 ${assetId} 不在 registry`);
      const oldName = a.targetName || (a.target && a.target.name) || a.name || assetId;
      // ★双写:target.name 是规范位(build-units/gen-character-refs/build-video-group-prompts 只读它,
      //   提示词里的名字从这来);targetName 供画布/旧数据。只写一处会分脑:UI 新名、付费提示词旧名。
      a.targetName = payload.newName;
      a.target = { ...(a.target && typeof a.target === "object" ? a.target : {}), name: payload.newName };
      await mkdir(dirname(registryPath), { recursive: true });
      await writeFile(registryPath, JSON.stringify(reg, null, 2), "utf8");
      await cleanup(snap);
      return done({ ok: true, changedFiles: ["转绘/asset_registry.json"], assetPaths: [], messageForAi: `转绘角色 ${assetId} 已改名:「${oldName}」→「${payload.newName}」。后续提示词/绑定请用新名。` });
    } catch (e) { await rollback(snap); return done({ ok: false, message: e.message }); }
  }

  if (action === "set-character-fixed-voice") {
    const snap = await snapshot([registryPath]);
    try {
      const reg = await readRegistry();
      const a = (reg.assets || []).find((x) => x.id === assetId);
      if (!a) throw new Error(`资产 ${assetId} 不在 registry`);
      a.fixedVoice = payload.fixed !== false;
      await writeFile(registryPath, JSON.stringify(reg, null, 2), "utf8");
      await cleanup(snap);
      return done({ ok: true, changedFiles: ["转绘/asset_registry.json"], assetPaths: [], messageForAi: `转绘角色 ${assetId} 音色已设为${a.fixedVoice ? "固定(跨片段一致)" : "不固定"}。` });
    } catch (e) { await rollback(snap); return done({ ok: false, message: e.message }); }
  }

  if (action === "replace-character-image") {
    if (!payload.newImagePath || !existsSync(payload.newImagePath)) return done({ ok: false, message: "缺 newImagePath 或文件不存在" });
    const target = assetImagePath(assetId);
    const snap = await snapshot([target]);
    try {
      await mkdir(dirname(target), { recursive: true });
      await copyFile(payload.newImagePath, target);
      await cleanup(snap);
      await registerArtifact(root, { type: "image", kind: "character", label: assetId, path: target, stage: "canvas-action", status: "ready" }).catch(() => {});
      return done({ ok: true, changedFiles: [relFromRoot(root, target)], assetPaths: [relFromRoot(root, target)], messageForAi: `转绘角色 ${assetId} 的设定图已替换为用户选的新图。后续该角色出现的片段会用新图当参考。` });
    } catch (e) { await rollback(snap); return done({ ok: false, message: e.message }); }
  }

  if (action === "regenerate-character-image") {
    if (!payload.prompt) return done({ ok: false, message: "缺 prompt" });
    const target = assetImagePath(assetId);
    const snap = await snapshot([target]);
    try {
      // 付费:重出设定图(gen-image 纯文生图;要保脸走 gen-image-edit 由调用方决定,这里默认 gen-image)
      const r = await runNode("gen-image.mjs", ["--prompt", payload.prompt, "--out", target, "--model", process.env.SHOTFUN_IMAGE_MODEL || payload.model || "CX-gpt-image-2"]);
      if (r.code !== 0 || !existsSync(target)) throw new Error("重生成失败:" + (r.err || "").slice(-160));
      await cleanup(snap);
      await registerArtifact(root, { type: "image", kind: "character", label: assetId, path: target, stage: "canvas-action", status: "ready" }).catch(() => {});
      return done({ ok: true, changedFiles: [relFromRoot(root, target)], assetPaths: [relFromRoot(root, target)], messageForAi: `转绘角色 ${assetId} 的设定图已按新提示词重生成。` });
    } catch (e) { await rollback(snap); return done({ ok: false, message: e.message }); }
  }

  return done({ ok: false, message: `未知 action: ${action}(支持 rename-character/replace-character-image/regenerate-character-image/set-character-fixed-voice)` });
}
main().catch((e) => done({ ok: false, message: e.message }));
