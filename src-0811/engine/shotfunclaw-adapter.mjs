// 将作者工作流生成的能力计划编译成 engine/batch-run.mjs 可接受的 items。
// 默认只输出计划，不发网络请求、不写付费任务。
import { readFileSync } from "node:fs";
import { compileAuthorPlan, SHOTFUNCLAW_ADAPTER_CONTRACT } from "./lib/shotfunclaw-adapter.mjs";

function arg(name, fallback = "") {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function has(name) {
  return process.argv.includes(`--${name}`);
}

if (has("self-test")) {
  const plan = compileAuthorPlan(
    [
      { capability: "image.generate", args: { prompt: "16:9 horizontal character reference sheet", out: "角色.png", aspectRatio: "16:9", model: "gpt-image2" } },
      { capability: "video.generate", args: { prompt: "0-5s: actor walks across the room", out: "片段.mp4", seconds: 5, model: "sd2.0-720p" } },
    ],
    { imageModel: "CX-gpt-image-2", videoModel: "sdvip720p" },
  );
  let hiddenBlocked = false;
  try {
    compileAuthorPlan([{ capability: "image.generate", taskCode: "character_design_new", args: { prompt: "16:9 horizontal", out: "x.png" } }]);
  } catch {
    hiddenBlocked = true;
  }
  const ok = plan[0].args.model === "CX-gpt-image-2" && plan[1].args.model === "sdvip720p" && hiddenBlocked;
  console.log(JSON.stringify({ ok, contract: SHOTFUNCLAW_ADAPTER_CONTRACT, plan, hiddenBlocked }, null, 2));
  process.exit(ok ? 0 : 1);
}

const planFile = arg("plan");
if (!planFile) {
  console.error("用法: node shotfunclaw-adapter.mjs --plan <author-plan.json> [--image-model <id>] [--video-model <id>] [--chat-model <id>]");
  process.exit(2);
}

const source = JSON.parse(readFileSync(planFile, "utf8"));
const items = Array.isArray(source) ? source : source.items;
const compiled = compileAuthorPlan(items, {
  imageModel: arg("image-model"),
  videoModel: arg("video-model"),
  chatModel: arg("chat-model"),
});
console.log(JSON.stringify({ schemaVersion: "xiaofan.shotfunclaw-batch.v1", dryRun: true, items: compiled }, null, 2));
