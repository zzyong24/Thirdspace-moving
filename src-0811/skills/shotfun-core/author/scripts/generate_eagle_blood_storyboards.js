import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, "..");
const sourceDir = path.join(root, "docs", "剧本", "分场对白稿");
const outDir = path.join(root, "docs", "剧本", "标准分镜脚本");

const episodeMeta = {
  "01": { title: "灰城", tone: "火、灰、凯旋喧闹与奴隶市场冷光交错" },
  "02": { title: "田界", tone: "泥土、债板、庄园硬日光与压住的怒火" },
  "03": { title: "西班牙的夜", tone: "前线寒夜、军营火光、元老院冷白石材" },
  "04": { title: "名字", tone: "书房阴影、奴隶牌、名字清单和尖锐静场" },
  "05": { title: "母亲的房间", tone: "晚宴灯火、祖先面具、门内门外的权力分层" },
  "06": { title: "法律的尸体", tone: "旧文书尘埃、油灯、法条像证据一样被照亮" },
  "07": { title: "护民官", tone: "街头硬光、人群热气、选举日的危险胜利" },
  "08": { title: "否决", tone: "广场高压日光、程序僵局、欢呼里的寒意" },
  "09": { title: "国王这个词", tone: "谣言像阴影流动，神庙与街巷逐步收紧" },
  "10": { title: "血在广场上", tone: "刺眼日光、木棍闷响、血衣与开门后的油灯" }
};

const highIntensityKeywords = [
  "暴力", "冲", "打", "杀", "死亡", "尸体", "血", "火", "烟", "灰",
  "群众", "广场", "战场", "军营", "凯旋", "奴隶市场", "选举", "否决",
  "元老院", "追", "逃", "护卫", "冲突", "屠杀", "破城"
];

const cameraByShot = [
  "固定广角建立空间，人物从画面边缘进入，最后用轻微推近锁定权力中心。",
  "中景跟拍或过肩切入对白，焦点在说话者与被压迫者之间转移。",
  "近景/特写保持克制，停留在手、眼神、道具或沉默反应上完成场尾变化。",
  "手持短促移动或低机位压迫，跟随混乱动作，剪辑点落在声音或身体反应上。"
];

const shotDurations = [6, 9, 7, 8];
const shotScales = ["全景/中景", "中近景/过肩", "近景/特写", "手持中景/碎片特写"];

function parseEpisodeNumber(file) {
  const match = file.match(/第(\d{2})集_/);
  return match ? match[1] : null;
}

function parseScenes(text) {
  const regex = /^## (\d+)\. (.+?) \/ (.+?) \/ (.*?)$/gm;
  const matches = [...text.matchAll(regex)];
  const scenes = [];

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const start = match.index;
    const next = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const chunk = text.slice(start, next).trim();
    const lines = chunk.split(/\r?\n/);
    const bodyStart = lines.findIndex(line => line === "正文：");
    const scene = {
      number: match[1],
      type: match[2].trim(),
      location: match[3].trim(),
      time: match[4].trim(),
      raw: chunk,
      characters: sanitizeCharacters(extractLine(lines, "人物")),
      function: extractLine(lines, "场景功能"),
      power: extractLine(lines, "权力变化"),
      mood: extractLine(lines, "情绪底色"),
      body: bodyStart === -1 ? "" : lines.slice(bodyStart + 1).join("\n").trim()
    };
    scenes.push(scene);
  }

  return scenes;
}

function extractLine(lines, label) {
  const prefix = `${label}：`;
  const line = lines.find(item => item.startsWith(prefix));
  return line ? line.slice(prefix.length).trim() : "";
}

function sanitizeCharacters(characters) {
  if (!characters) return "";
  const dirty = /(写着|试图|用|说|问|喊|高喊|低声|片名|远处|路边|切到|黑场|正文|画面|镜头)/;
  const cleaned = characters
    .split("、")
    .map(item => item.trim())
    .filter(item => item && !dirty.test(item))
    .filter(item => item.length <= 12);
  return [...new Set(cleaned)].join("、");
}

function cleanForOneLine(text, max = 120) {
  return text
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .replace(/片名：《鹰血》/g, "片名出现，不生成屏幕文字")
    .trim()
    .slice(0, max);
}

function extractDialogue(body) {
  const lines = body.split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length - 1; i += 1) {
    const speaker = lines[i].match(/^\*\*(.+?)\*\*\s*$/);
    if (speaker && lines[i + 1] && !lines[i + 1].startsWith("**")) {
      out.push(`${speaker[1]}：${lines[i + 1].trim()}`);
    }
  }
  return out.slice(0, 3);
}

function sceneSummary(scene) {
  const nonDialogue = scene.body
    .split(/\r?\n/)
    .filter(line => line.trim() && !line.startsWith("**") && !line.includes("："))
    .slice(0, 3)
    .join(" ");
  return cleanForOneLine(nonDialogue || scene.function || scene.power, 150);
}

function shouldUseFourthShot(scene) {
  const haystack = `${scene.location} ${scene.function} ${scene.power} ${scene.mood} ${scene.body}`;
  return highIntensityKeywords.some(keyword => haystack.includes(keyword));
}

function lighting(scene, epTone, shotIndex) {
  const base = `${epTone}。`;
  const time = scene.time;
  if (/夜|深夜|黎明前/.test(time)) {
    return `${base}主光来自油灯、火盆或月色，背景压暗，人物脸部保留半侧阴影；第 ${shotIndex} 镜重点让暗部吞掉未说出口的恐惧。`;
  }
  if (/清晨|黎明/.test(time)) {
    return `${base}低角度冷晨光穿过烟、雾或柱廊，人物边缘有微弱轮廓光，空气里保留尘埃颗粒。`;
  }
  if (/午|白天|上午|日/.test(time)) {
    return `${base}硬日光制造强阴影，石材和尘土反光压迫眼睛；人物不被柔化，权力关系清楚可见。`;
  }
  if (/傍晚|黄昏/.test(time)) {
    return `${base}金红色斜光混合灰尘或烟，背景逐渐变暗，画面带有一天将尽的疲惫。`;
  }
  return `${base}自然光与油灯混合，控制低饱和色彩，突出皮肤汗光、布料纹理和道具磨损。`;
}

function effects(scene, shotIndex, hasFourth) {
  const text = `${scene.location} ${scene.mood} ${scene.body}`;
  const items = [];
  if (/火|烧|烟|灰/.test(text)) items.push("火焰、烟雾、飘灰与热浪扭曲");
  if (/血|尸体|死亡|打|杀|伤/.test(text)) items.push("少量血迹、衣料破损、身体撞击尘土");
  if (/群众|广场|凯旋|市场|选举|元老院/.test(text)) items.push("群演延展、远处人群层次和环境尘土");
  if (/军营|战场|西班牙|努曼提亚/.test(text)) items.push("远处火光、营帐、兵器反光和夜雾");
  if (/书房|文书|账|记录|蜡板/.test(text)) items.push("纸张、蜡板、灰尘、墨迹和烛火微动");
  if (/河|台伯/.test(text)) items.push("水面反光、湿冷雾气和远处火点倒影");
  if (items.length === 0) items.push("无大型特效，强调真实服化道、环境尘土和可控群众调度");
  if (hasFourth && shotIndex === 4) items.push("动作碎片化处理，禁止慢镜美化暴力");
  return [...new Set(items)].join("；") + "。";
}

function visual(scene, shotIndex) {
  const summary = sceneSummary(scene);
  if (shotIndex === 1) {
    return `${scene.location}被完整交代：${summary} 人物按权力高低或危险距离分层站位，观众先读懂谁能移动、谁被困住。`;
  }
  if (shotIndex === 2) {
    const dialogue = extractDialogue(scene.body)[0];
    return `${scene.function || "本场核心冲突推进"}。镜头压到主要人物的动作与眼神，${dialogue ? `保留关键对白“${dialogue}”。` : "用动作和沉默承载冲突。"} `;
  }
  if (shotIndex === 3) {
    return `${scene.power || "场尾关系发生变化"}。画面落在道具、手部、旧盾、奴隶牌、文书、门或血迹等可见物上，让变化有物理落点。`;
  }
  return `强化本场高压 beat：人群、暴力、误解、交易或制度压力进入画面前景，角色被空间和声音挤压，场面不失控但必须让观众感到危险。`;
}

function sound(scene, shotIndex) {
  const dialogue = extractDialogue(scene.body);
  const selected = dialogue[shotIndex - 1] || dialogue[0] || "";
  const env = /外景/.test(scene.type) ? "风声、脚步、远处人群、动物或城市噪声" : "衣料摩擦、木门、油灯、呼吸和室内回声";
  if (selected) return `${env}压低，保留同期对白：${selected}。音乐克制，避免替人物解释情绪。`;
  return `${env}作为主要声音层；必要时用低频鼓点或弦乐长音托住紧张，不出现现代音色。`;
}

function productionNote(scene, shotIndex) {
  const notes = [
    "服装、发式、兵器、家具和书写材料必须符合罗马共和国中期质感。",
    "画面不得出现现代物件、屏幕文字、中文字幕或现代标识。",
    "反复出现的道具保持连续性：旧盾、田界石、奴隶牌、青铜戒指、祖先面具、蜡板、血衣。"
  ];
  if (/奴隶|俘虏|市场/.test(scene.raw)) notes.push("奴隶与俘虏呈现身份剥夺，不做猎奇凝视。");
  if (/广场|群众|选举|否决/.test(scene.raw)) notes.push("群众必须有层次：支持者、旁观者、煽动者、害怕者不要站成同一种表情。");
  if (/血|死亡|尸体|暴力/.test(scene.raw)) notes.push("暴力镜头以身体后果和幸存者反应为主，不做英雄化慢动作。");
  return notes[(shotIndex - 1) % notes.length];
}

function buildShot(ep, shotNo, scene, shotIndex, hasFourth, meta) {
  return {
    id: `EP${ep}-S${String(shotNo).padStart(3, "0")}`,
    sceneNumber: scene.number,
    scene,
    shotIndex,
    hasFourth,
    duration: shotDurations[shotIndex - 1],
    adjusted: false,
    scale: shotScales[shotIndex - 1],
    characters: scene.characters || "群像/无对白",
    sceneLabel: `${scene.type}/${scene.location}/${scene.time}`,
    visual: visual(scene, shotIndex),
    camera: cameraByShot[shotIndex - 1],
    effects: effects(scene, shotIndex, hasFourth),
    lighting: lighting(scene, meta.tone, shotIndex),
    sound: sound(scene, shotIndex),
    productionNote: productionNote(scene, shotIndex)
  };
}

function groupShotsByScene(ep, shots) {
  const groups = [];
  let groupNo = 1;
  const sceneNumbers = [...new Set(shots.map(shot => shot.sceneNumber))];

  for (const sceneNumber of sceneNumbers) {
    const sceneShots = shots.filter(shot => shot.sceneNumber === sceneNumber);
    let index = 0;

    while (index < sceneShots.length) {
      const groupShots = [sceneShots[index]];
      let duration = sceneShots[index].duration;
      index += 1;

      while (index < sceneShots.length) {
        const next = sceneShots[index];
        const sum = duration + next.duration;

        if (sum <= 15) {
          groupShots.push(next);
          duration = sum;
          index += 1;
          continue;
        }

        if (sum === 16) {
          const adjustable = next.duration > 5 ? next : groupShots.find(shot => shot.duration > 5);
          if (adjustable) {
            adjustable.duration -= 1;
            adjustable.adjusted = true;
            groupShots.push(next);
            duration = 15;
            index += 1;
          }
        }

        break;
      }

      const first = groupShots[0];
      groups.push({
        id: `EP${ep}-G${String(groupNo).padStart(3, "0")}`,
        sceneNumber,
        shots: groupShots,
        duration,
        characters: mergeValues(groupShots.map(shot => shot.characters)),
        sceneLabel: first.sceneLabel,
        note: groupShots.some(shot => shot.adjusted)
          ? "同场景内组合原为 16 秒，已将其中一个分镜减 1 秒并组为 15 秒。"
          : duration === 15
            ? "同场景内正好组合为 15 秒生成组。"
            : "同场景剩余分镜不足 15 秒，单独保留为短生成组。"
      });
      groupNo += 1;
    }
  }

  return groups;
}

function mergeValues(values) {
  return [...new Set(values.flatMap(value => value.split("、")).map(value => value.trim()).filter(Boolean))].join("、");
}

function buildEpisode(file) {
  const text = fs.readFileSync(path.join(sourceDir, file), "utf8");
  const ep = parseEpisodeNumber(file);
  const meta = episodeMeta[ep];
  const scenes = parseScenes(text);
  let shotNo = 1;
  const shots = [];

  for (const scene of scenes) {
    const hasFourth = shouldUseFourthShot(scene);
    const shotCount = hasFourth ? 4 : 3;
    for (let i = 1; i <= shotCount; i += 1) {
      shots.push(buildShot(ep, shotNo, scene, i, hasFourth, meta));
      shotNo += 1;
    }
  }

  const groups = groupShotsByScene(ep, shots);
  const totalDuration = shots.reduce((sum, shot) => sum + shot.duration, 0);
  const groupRows = [];
  const shotRows = [];
  const detail = [];

  for (const group of groups) {
    const shotIds = group.shots.map(shot => shot.id).join("、");
    groupRows.push(`| ${group.id} | 场 ${group.sceneNumber} | ${group.duration}s | ${shotIds} | ${group.characters} | ${group.sceneLabel} | ${group.note} |`);

    for (const shot of group.shots) {
      shot.groupId = group.id;
      shotRows.push(`| ${shot.id} | ${group.id} | 场 ${shot.sceneNumber} | ${shot.duration}s${shot.adjusted ? "（-1 调整）" : ""} | ${shot.characters} | ${shot.sceneLabel} | ${shot.scale} |`);
    }
  }

  for (const group of groups) {
    const shotIds = group.shots.map(shot => shot.id).join("、");
    detail.push(`### ${group.id}｜场 ${group.sceneNumber}｜${group.duration}s｜${shotIds}`);
    detail.push("");
    detail.push(`组人物：${group.characters}`);
    detail.push(`组场景：${group.sceneLabel}`);
    detail.push(`组时长：${group.duration} 秒`);
    detail.push(`组合逻辑：${group.note}`);
    detail.push("");

    for (const shot of group.shots) {
      detail.push(`#### ${shot.id}｜${shot.groupId}｜场 ${shot.sceneNumber}｜${shot.duration}s${shot.adjusted ? "｜时长-1秒调整" : ""}`);
      detail.push("");
      detail.push(`人物：${shot.characters}`);
      detail.push(`场景：${shot.scene.type} / ${shot.scene.location} / ${shot.scene.time}`);
      detail.push(`时长：${shot.duration} 秒${shot.adjusted ? "（为满足 15 秒分组，由原时长减 1 秒）" : ""}`);
      detail.push(`景别：${shot.scale}`);
      detail.push(`画面内容：${shot.visual}`);
      detail.push(`运镜：${shot.camera}`);
      detail.push(`特效：${shot.effects}`);
      detail.push(`光影：${shot.lighting}`);
      detail.push(`声音/对白：${shot.sound}`);
      detail.push(`制作备注：${shot.productionNote}`);
      detail.push("");
    }
  }

  const out = [];
  out.push(`# 《鹰血》第一季第 ${Number(ep)} 集《${meta.title}》标准分镜脚本`);
  out.push("");
  out.push("版本：V1.1 标准分镜脚本，含 15 秒同场景生成组。");
  out.push("来源：同集影视行业标准分场对白稿。");
  out.push("画幅：16:9 横屏主版，可后续裁切 9:16。");
  out.push("影像风格：写实历史政治剧，低饱和自然光，克制表演，强调身体代价与权力空间。");
  out.push(`本集光影基调：${meta.tone}。`);
  out.push(`镜头数量：${shots.length} 个。`);
  out.push(`生成组数量：${groups.length} 个。`);
  out.push(`估算总时长：${totalDuration} 秒，约 ${Math.round(totalDuration / 60)} 分钟。`);
  out.push("");
  out.push("## 一、15 秒分组总表");
  out.push("");
  out.push("| 分组编号 | 所属场次 | 组时长 | 包含分镜 | 人物 | 场景 | 组合说明 |");
  out.push("|---|---|---:|---|---|---|---|");
  out.push(...groupRows);
  out.push("");
  out.push("## 二、分镜总表");
  out.push("");
  out.push("| 镜头编号 | 分组编号 | 所属场次 | 时长 | 人物 | 场景 | 景别 |");
  out.push("|---|---|---|---:|---|---|---|");
  out.push(...shotRows);
  out.push("");
  out.push("## 三、按组详细分镜");
  out.push("");
  out.push(...detail);
  out.push("## 四、本集分镜校验");
  out.push("");
  out.push("1. 每个镜头均包含人物、场景、时长、运镜、特效、光影描述。");
  out.push("2. 每个分场至少拆为 3 个镜头；高强度场次自动增加第 4 个强化镜头。");
  out.push("3. 所有生成组均在同一场景内部组合，不跨场景。");
  out.push("4. 若同场景内两个分镜相加为 16 秒，已自动将其中一个分镜时长减少 1 秒，组合为 15 秒生成组。");
  out.push("5. 镜头描述服务原分场的场景功能与权力变化，不添加现代物件、字幕或屏幕文字。");
  out.push("");
  return out.join("\n");
}

fs.mkdirSync(outDir, { recursive: true });

const files = fs.readdirSync(sourceDir)
  .filter(file => /^鹰血_第一季第\d{2}集_.*影视行业标准分场对白稿\.md$/.test(file))
  .sort();

for (const file of files) {
  const ep = parseEpisodeNumber(file);
  const meta = episodeMeta[ep];
  const outFile = `鹰血_第一季第${ep}集_${meta.title}_标准分镜脚本.md`;
  fs.writeFileSync(path.join(outDir, outFile), buildEpisode(file), "utf8");
  console.log(`generated ${outFile}`);
}
