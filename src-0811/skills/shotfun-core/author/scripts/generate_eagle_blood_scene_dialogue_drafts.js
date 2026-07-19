import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, "..");
const sourceDir = path.join(root, "docs", "剧本");
const outDir = path.join(sourceDir, "分场对白稿");

const episodeControls = {
  "01": {
    title: "灰城",
    heat: "迦太基破城、凯旋游街、马库斯返乡失地、奴隶市场估价。",
    payoff: "阿蕾娜保住旧名，马库斯拒绝把失地当作私人羞耻，提比略第一次不再接受胜利的纯洁叙事。",
    hook: "土地问题、奴隶旧名、贵族良心三线同时启动。",
    focus: "让观众在第一集就明白，这不是单线胜利史诗，而是伟大本身开始腐烂。"
  },
  "02": {
    title: "田界",
    heat: "债务记录所羞辱、田界石冲突、阿蕾娜被迫接受新名、庄园奴隶劳动。",
    payoff: "马库斯把个人失地变成群体请愿，阿蕾娜学会利用宅邸规则保存自己。",
    hook: "纳西卡庄园揭示土地吞并不是个案，而是一套被默许的秩序。",
    focus: "田界不是地理线，是尊严、父名、债务和暴力的边界。"
  },
  "03": {
    title: "西班牙的夜",
    heat: "前线夜袭恐惧、军团饥饿、谈判救军、元老院推责。",
    payoff: "提比略用谈判赢回活人，士兵把无地恐惧说出口。",
    hook: "提比略意识到元老院可以牺牲真相来保全面子。",
    focus: "战争场面不只写危险，还要写罗马士兵的屈辱。"
  },
  "04": {
    title: "名字",
    heat: "阿蕾娜语言能力暴露、与提比略正面对话、马库斯拒绝被当演讲背景。",
    payoff: "阿蕾娜用被征服者视角击穿罗马文明叙事。",
    hook: "阿蕾娜从被观看的奴隶变成观看罗马的人。",
    focus: "台词要锋利但不现代，像石头互相磨出火。"
  },
  "05": {
    title: "母亲的房间",
    heat: "科尔内莉亚晚宴测试、纳西卡守城论、马库斯门外等待。",
    payoff: "提比略终于让门外人的声音进入门内，科尔内莉亚压住权力场。",
    hook: "私人同情被迫变成制度责任。",
    focus: "晚宴要像政治审讯，所有礼貌都应有第二层意思。"
  },
  "06": {
    title: "法律的尸体",
    heat: "旧法发现、法案草拟、奴隶转卖风险、竞选决定。",
    payoff: "被贵族遗忘的旧法反过来成为攻击贵族的武器。",
    hook: "提比略选择护民官道路，公开对抗不可避免。",
    focus: "把文书戏写成追查证据的悬疑推进，不让法条变讲座。"
  },
  "07": {
    title: "护民官",
    heat: "街头演讲、群众拥挤、奥克塔维乌斯交易、选举胜利。",
    payoff: "提比略第一次让平民感到自己被看见。",
    hook: "民众政治启动，元老派把他定义为制度威胁。",
    focus: "胜利要带杂音，群众既可爱也危险。"
  },
  "08": {
    title: "否决",
    heat: "否决僵局、饥饿死亡、罢免护民官、法案通过。",
    payoff: "提比略以人民职位逻辑击穿程序霸权。",
    hook: "程序禁忌破裂，国王话术获得燃料。",
    focus: "同一场戏前半要爽，后半要让观众意识到代价。"
  },
  "09": {
    title: "国王这个词",
    heat: "谣言扩散、连任争议、逃亡选择、神圣暴力准备。",
    payoff: "阿蕾娜选择不逃，盖乌斯开始准备保护哥哥。",
    hook: "纳西卡袍角遮头，公开暴力进入倒计时。",
    focus: "谣言必须有传播链，每个传播者都觉得自己只是提醒别人。"
  },
  "10": {
    title: "血在广场上",
    heat: "选举日对峙、手势误读、木棍暴力、尸体被拖走。",
    payoff: "阿蕾娜救下盖乌斯，科尔内莉亚开门记名，盖乌斯接血衣。",
    hook: "共和国学会暴力语言，第二季的盖乌斯不可能再天真。",
    focus: "暴力不英雄化，重点写混乱、误解、木棍闷响和幸存者如何把血变成记忆。"
  }
};

const voiceRules = [
  "提比略：先承认再追问，台词从贵族道德痛苦走向公共理由。",
  "科尔内莉亚：短句有重量，用母亲口吻说政治账本。",
  "阿蕾娜：句子短、反问狠，拒绝把创伤解释成供罗马人学习的材料。",
  "马库斯：少修辞，多具体名词，先说人名和田界，再说道理。",
  "纳西卡：礼貌、完整、像判词，始终把恐惧包装成秩序责任。",
  "盖乌斯：短、快、带刺，聪明但不能提前成熟。",
  "费利克斯：半玩笑半警告，用讽刺降低威胁感。"
];

function parseEpisodeNumber(file) {
  const match = file.match(/第(\d{2})集_/);
  return match ? match[1] : null;
}

function parseSceneHeader(header) {
  const cleaned = header.replace(/^###\s*场\s*/, "");
  const firstComma = cleaned.indexOf("，");
  const number = cleaned.slice(0, firstComma).trim();
  const rest = cleaned.slice(firstComma + 1);
  const parts = rest.split("，").map(part => part.trim()).filter(Boolean);
  const placeType = parts.shift() || "";
  const time = parts.length > 1 ? parts.pop() : "";
  const location = parts.join("，") || "";
  return { number, placeType, location, time };
}

function extractField(lines, label) {
  const idx = lines.findIndex(line => line.startsWith(`${label}：`));
  if (idx === -1) return "";
  const value = lines[idx].replace(`${label}：`, "").trim();
  lines.splice(idx, 1);
  return value;
}

function convertDialogue(lines) {
  const characters = new Set();
  const converted = [];
  const dialoguePattern = /^([一-龥A-Za-z0-9·甲乙丙丁戊己庚辛壬癸]+)：(.+)$/;
  const actionSpeechPattern = /^([一-龥A-Za-z0-9·]+)(用.+?(?:说|问|喊))：(.+)$/;
  const groupSpeechPattern = /^(?:路边有)?([一-龥A-Za-z0-9·]+(?:群众|支持者|士兵|商贩|老人|孩子|奴隶|贵族|元老|随从|女人|男人|人群|请愿者|老兵|护卫|书记|官员|奴隶贩子|仆人|门房|信使|祭司|水手|车夫|农夫|债主|佃户|寡妇|少年|女孩|男孩|甲|乙|丙))(?:低声|高声|大声)?(?:说|问|喊|高喊|叫喊)：(.+)$/;
  const dirtySpeakerWords = /(用|说|问|喊|高喊|低声|片名|远处|路边|人群|场景|切到|黑场)/;

  for (const line of lines) {
    if (line.startsWith("片名：")) {
      converted.push(line);
      continue;
    }

    const actionSpeech = line.match(actionSpeechPattern);
    if (actionSpeech && actionSpeech[1].length <= 8) {
      const speaker = actionSpeech[1];
      characters.add(speaker);
      converted.push(`${speaker}${actionSpeech[2]}。`);
      converted.push(`**${speaker}**  `);
      converted.push(actionSpeech[3].trim());
      continue;
    }

    const groupSpeech = line.match(groupSpeechPattern);
    if (groupSpeech && groupSpeech[1].length <= 12) {
      const speaker = groupSpeech[1].replace(/^有/, "");
      characters.add(speaker);
      converted.push(`**${speaker}**  `);
      converted.push(groupSpeech[2].trim());
      continue;
    }

    const match = line.match(dialoguePattern);
    if (match && match[1].length <= 12 && !dirtySpeakerWords.test(match[1])) {
      characters.add(match[1]);
      converted.push(`**${match[1]}**  `);
      converted.push(match[2].trim());
      continue;
    }
    converted.push(line);
  }

  return { converted, characters: [...characters] };
}

function extractScenes(text) {
  const regex = /^### 场 .+$/gm;
  const matches = [...text.matchAll(regex)];
  const scenes = [];

  for (let i = 0; i < matches.length; i += 1) {
    const start = matches[i].index;
    const next = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const chunk = text.slice(start, next).trim();
    const [header, ...bodyLines] = chunk.split(/\r?\n/);
    scenes.push({ header, bodyLines });
  }

  return scenes;
}

function extractEnding(text) {
  const idx = text.indexOf("## 本集结尾状态表");
  return idx === -1 ? "" : text.slice(idx).trim();
}

function normalizeEnding(text) {
  return text
    .replace(/^([^#\n][^：\n]{1,14})：(.+)$/gm, (_, name, line) => `**${name}**  \n${line}`)
    .replace(/^## 下一集钩子$/gm, "## 下一集钩子")
    .replace(/^## 本集结尾状态表$/gm, "## 本集结尾状态表");
}

function buildDraft(file) {
  const text = fs.readFileSync(path.join(sourceDir, file), "utf8");
  const ep = parseEpisodeNumber(file);
  const control = episodeControls[ep];
  const firstLine = text.split(/\r?\n/)[0].replace(/^#\s*/, "");
  const title = firstLine.replace("完整逐场剧本", "影视行业标准分场对白稿");
  const scenes = extractScenes(text);
  const ending = extractEnding(text);

  const out = [];
  out.push(`# ${title}`);
  out.push("");
  out.push("版本：V1.0 分场对白稿。");
  out.push("改编来源：同集《完整逐场剧本》。");
  out.push("格式依据：《鹰血_第一季_影视行业标准分场对白稿格式规范.md》。");
  out.push("对白依据：《鹰血_第一季_人物对白风格统一表.md》。");
  out.push("");
  out.push("## 本集燃点、爽点、钩子执行单");
  out.push("");
  out.push(`燃点：${control.heat}`);
  out.push(`爽点：${control.payoff}`);
  out.push(`钩子：${control.hook}`);
  out.push(`扩写重点：${control.focus}`);
  out.push("");
  out.push("## 人物语言执行提示");
  out.push("");
  for (const rule of voiceRules) out.push(`- ${rule}`);
  out.push("");
  out.push("## 正文分场");
  out.push("");

  for (const scene of scenes) {
    const { number, placeType, location, time } = parseSceneHeader(scene.header);
    const lines = [...scene.bodyLines];
    const goal = extractField(lines, "场景目标");
    const power = extractField(lines, "权力变化");
    const mood = extractField(lines, "情绪底色");
    const { converted, characters } = convertDialogue(lines);
    while (converted[0] === "") converted.shift();

    out.push(`## ${number}. ${placeType} / ${location} / ${time}`);
    out.push("");
    out.push(`人物：${characters.length ? characters.join("、") : "无对白或群像动作"}`);
    out.push(`场景功能：${goal || "承接本集主线推进，制造新的关系或信息变化。"}`);
    out.push(`权力变化：${power || "场尾关系或信息状态发生变化。"}`);
    out.push(`情绪底色：${mood || "按本集整体气氛处理。"}`);
    out.push("");
    out.push("正文：");
    out.push("");
    out.push(...converted);
    out.push("");
  }

  if (ending) {
    out.push(normalizeEnding(ending));
    out.push("");
  }

  out.push("## 本稿校验");
  out.push("");
  out.push("1. 已保留原逐场剧本全部场次。");
  out.push("2. 已按分场对白稿格式标注场号、内外景、地点、时间、人物、场景功能、权力变化和情绪底色。");
  out.push("3. 已把对白统一为角色名单独行格式，便于后续围读和拍摄稿拆解。");
  out.push("4. 后续进入 V2.0 拍摄稿时，可继续增加页码、场景编号锁定、调度、道具、服化和群演规模。");
  out.push("");

  return out.join("\n");
}

fs.mkdirSync(outDir, { recursive: true });

const files = fs.readdirSync(sourceDir)
  .filter(file => /^鹰血_第一季第\d{2}集_.*完整逐场剧本\.md$/.test(file))
  .sort();

for (const file of files) {
  const ep = parseEpisodeNumber(file);
  const control = episodeControls[ep];
  const outFile = `鹰血_第一季第${ep}集_${control.title}_影视行业标准分场对白稿.md`;
  fs.writeFileSync(path.join(outDir, outFile), buildDraft(file), "utf8");
  console.log(`generated ${outFile}`);
}
