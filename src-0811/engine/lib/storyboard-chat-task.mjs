import { createHash } from "node:crypto";

const SYSTEM_PROMPT = `你是媒措Moving的正式短剧分镜编译器。你的输出会直接进入分镜分组、参考素材绑定和视频提示词编译，不是聊天草稿。

必须只返回一个 JSON 对象，不得使用 Markdown 代码块，不得解释。严格遵守用户消息里的剧本范围、角色、场景和道具名单，不扩写范围外剧情，不改写原台词，不遗漏对白。

输出契约：
{
  "use_default_clothing": "true 或 false",
  "change_clothing_reason": "无，或明确的换装原因与镜头范围",
  "chapters": [{
    "chapter_number": 1,
    "chapter_title": "第1集",
    "scenes": [{
      "scene_number": "EP01_SC01",
      "scene_title": "本镜剧情作用",
      "set": ["场景定义中的精确名称"],
      "characters": ["角色定义中的精确名称"],
      "props": ["道具定义中的精确名称"],
      "shot_type": "景别与构图",
      "camera_movement": "单一主运镜、起点和终点",
      "scene_description": "可直接拍摄的空间、站位、光线和环境状态",
      "action": "从首帧即开始的连续肢体动作、重心、手部、视线、呼吸、接触与动作结果",
      "performance": "人物情绪目标、表情变化和反应",
      "narrator_instructions": "说话角色精确名称、旁白或无",
      "voice_type": "对白、旁白、内心独白或无",
      "voice_content": "与原剧本逐字一致的台词；无则写无",
      "duration": 6,
      "ambient_sound": "环境声",
      "sound_effects": "与动作同步的拟音",
      "transition": "与下一镜的连续性或转场"
    }]
  }]
}

质量规则：
1. 每镜必须有明确剧情信息增量，通常 4–15 秒；台词镜时长必须容纳完整台词和动作反应。
2. 不得用“人物站着、镜头推进、电影感”等空话代替动作。首帧就要有生命微动，动作具有起点、过程和结果。
3. 同一角色、场景、道具名称必须全程一致；characters/set/props 只能写实际出现在该镜的资产。
4. 一镜只设一个主运镜，避免无因果的镜头堆砌；保持人物方位、持物手、视线、光线和上一镜结束状态连续。
5. voice_content 必须逐字保留原文，不合并给其他角色，不重复，不添加原文没有的关键台词。
6. scene_number 必须连续、唯一；顶层和每个 scenes 字段必须完整。`;

export async function runChatTask(options, deps = {}) {
  const content = text(options?.content);
  const taskCode = text(options?.taskCode);
  const projectCode = text(options?.projectCode);
  if (!content) throw new Error("分镜文本任务缺少 content");
  if (!taskCode) throw new Error("分镜文本任务缺少 taskCode");

  const model = text(process.env.SHOTFUN_CHAT_MODEL || options?.model);
  const baseUrl = text(options?.baseUrl || process.env.FANZI_BASE_URL).replace(/\/+$/, "");
  const apiKey = text(options?.apiKey || process.env.FANZI_KEY);
  const requestId = createHash("sha256").update(`${projectCode}\n${taskCode}\n${content}`).digest("hex");
  const request = {
    provider: "xiaofan-relay",
    endpoint: baseUrl ? `${baseUrl}/chat/completions` : "",
    model: model || null,
    taskCode,
    requestId,
    promptSha256: createHash("sha256").update(content).digest("hex"),
  };
  if (options?.dryRun) return { ok: true, dryRun: true, request, text: "", taskNo: "" };
  if (!baseUrl || !apiKey) throw new Error("缺 FANZI_BASE_URL/FANZI_KEY，未提交分镜文本模型请求");
  if (!model) throw new Error("缺文本模型；请在软件设置中配置默认文本模型");

  const fetchImpl = deps.fetch || globalThis.fetch;
  const controller = new AbortController();
  const timeoutMs = positiveInteger(options?.timeoutMs, 240_000);
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetchImpl(request.endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "Idempotency-Key": requestId,
        "X-Client-Request-Id": requestId,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content },
        ],
        max_tokens: positiveInteger(options?.maxTokens, 32_000),
      }),
    });
  } catch (error) {
    if (error?.name === "AbortError") throw new Error(`分镜文本模型请求超过 ${Math.round(timeoutMs / 1000)} 秒；状态未知，禁止自动重交`);
    throw new Error(`分镜文本模型请求失败: ${error?.message || error}`);
  } finally {
    clearTimeout(timer);
  }

  const raw = await response.text();
  let body;
  try { body = JSON.parse(raw); } catch { body = raw; }
  if (!response.ok) {
    const message = text(body?.error?.message || body?.message || (typeof body === "string" ? body : "")).slice(0, 500);
    throw new Error(`分镜文本模型 HTTP ${response.status}: ${message || "上游未返回错误详情"}`);
  }
  const reply = extractReplyText(body);
  if (!reply) throw new Error("分镜文本模型成功响应但没有可解析正文");
  return { ok: true, text: reply, taskNo: `relay-${requestId.slice(0, 20)}`, request, raw: body };
}

function extractReplyText(body) {
  const direct = body?.choices?.[0]?.message?.content ?? body?.choices?.[0]?.text ?? body?.output_text ?? body?.data?.output_text;
  if (typeof direct === "string") return direct.trim();
  if (Array.isArray(direct)) return direct.map((item) => text(item?.text || item?.content || item)).filter(Boolean).join("\n");
  if (Array.isArray(body?.output)) return body.output.flatMap((item) => Array.isArray(item?.content) ? item.content : []).map((item) => text(item?.text || item?.content)).filter(Boolean).join("\n");
  return "";
}

function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function text(value) {
  return String(value ?? "").trim();
}
