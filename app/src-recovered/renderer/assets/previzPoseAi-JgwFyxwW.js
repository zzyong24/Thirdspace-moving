import {
  ab as $,
  am as f,
  al as E,
  y as O,
  z as y,
  P as S,
} from "./index-CPAyzhTn.js";
const P = {
    hips: "髋/骨盆",
    spine: "腰椎",
    chest: "胸椎",
    neck: "脖子",
    head: "头",
    shoulderL: "左肩(整条上臂)",
    elbowL: "左肘(前臂)",
    handL: "左腕",
    shoulderR: "右肩(整条上臂)",
    elbowR: "右肘(前臂)",
    handR: "右腕",
    hipL: "左胯(整条大腿)",
    kneeL: "左膝(小腿)",
    footL: "左踝",
    hipR: "右胯(整条大腿)",
    kneeR: "右膝(小腿)",
    footR: "右踝",
  },
  u = ["wave", "arms-crossed", "phone-look"],
  L = (() => {
    const n = u.map((e) => S.find((o) => o.id === e)).filter((e) => !!e);
    return (n.length === u.length ? n : S.slice(0, 3)).map((e) => ({
      name: e.label,
      pose: e.bones,
    }));
  })();
let c = null;
function p() {
  if (c) return c;
  const n = O.map((e) => {
      const o = y[e];
      return `${e}(${P[e]}): x:[${o[0][0]},${o[0][1]}] y:[${o[1][0]},${o[1][1]}] z:[${o[2][0]},${o[2][1]}]`;
    }).join(`
`),
    s = L.map((e) => `「${e.name}」→ ${JSON.stringify(e.pose)}`).join(`
`);
  return (
    (c = `你是 3D 预演摆姿师。把用户的姿势描述(或参考图中单个人物的姿势)翻译成骨骼欧拉角 JSON(度,XYZ 序,人形白模执行)。只输出 JSON,不要解释。

【可用骨骼槽位与各轴合法范围(度)——严禁超范围、严禁发明新槽位】
${n}

【样例(稀疏编码:没动的骨不写)】
${s}

【输出格式】
{ "bones": { "槽位名": [x度, y度, z度], ... }, "mode": "override" }

【硬规则】
- 稀疏编码:只写需要偏离默认姿态的骨,通常 3~8 个槽位;全 0 的骨不写;
- 幅度先保守:表达出姿势意图即可,单轴尽量 ≤ 范围的 70%(白模是示意不是写实,过猛=断肢感);
- 左右对称动作两侧都写(镜像时 y/z 轴符号相反);
- 这是【静态定格】:不输出时间/动画/位移,只输出一帧姿势;
- 参考图有多人时,只翻译用户点名的那个人;没点名=画面主体。`),
    c
  );
}
async function w(n, s, e, o) {
  const i = (e.text ?? "").trim();
  if (!i && !e.imageUrl)
    throw new Error("AI 摆姿需要「姿势描述文字」或「参考图」至少一个");
  const h = (r) => {
    const a = [
      i
        ? `姿势描述:${i.slice(0, 800)}`
        : "请分析参考图中人物的姿势并输出骨骼 JSON。",
      e.actorName ? `(目标演员:${e.actorName})` : "",
      r
        ? `
【重来】上次输出解析失败:${r}。只输出合法 JSON。`
        : "",
    ]
      .filter(Boolean)
      .join("");
    return e.imageUrl
      ? [
          { role: "system", content: p() },
          {
            role: "user",
            content: [
              { type: "text", text: a },
              { type: "image_url", image_url: { url: e.imageUrl } },
            ],
          },
        ]
      : [
          { role: "system", content: p() },
          { role: "user", content: a },
        ];
  };
  let l = "";
  for (let r = 0; r < 2; r++) {
    const a = await $(
      n,
      { model: s, messages: h(r ? l : void 0), jsonMode: !0, max_tokens: 1500 },
      o == null ? void 0 : o.signal,
    );
    try {
      const t = f(a.content || ""),
        d = t && typeof t == "object" && t.bones ? t : { bones: t },
        m = E(d);
      if (!m) throw new Error("输出里没有任何合法槽位");
      return m;
    } catch (t) {
      l = t.message.slice(0, 200);
    }
  }
  throw new Error(
    `AI 摆姿失败(模型输出无法解析:${l})。${e.imageUrl ? "请确认所选模型支持看图,或" : "可"}换更强的文本模型再试`,
  );
}
export {
  L as POSE_FEWSHOT_EXAMPLES,
  p as buildPoseAiSystemPrompt,
  w as generatePoseFromPrompt,
};
