#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = '/Users/jason/Documents/shotfun-agent';
const OUT_DIR = path.join(ROOT, 'docs/分镜');
const DATA_PATH = path.join(ROOT, 'shotfun-output/projects/us-story-season1/final/review-workbench/data.json');

const emotionByEpisode = {
  4: '土地观念的碰撞、交易的诱惑、疾病与未来冲突的阴影',
  5: '商业冒险的幻灭、饥饿压力、利润如何改变殖民方向',
  6: '自由叙事的裂缝、契约与奴役的差异、账本中的人',
  7: '信仰共同体的压迫性、异见者的孤立、自由的边界',
  8: '被驱逐者的坚持、制度宽容的冒险、良心自由的灯光',
  9: '边境恐惧、旧友情破裂、战争后无人真正胜利',
  10: '港口商业的流动性、身份更替、市场连接陌生人',
  11: '宽容理想、土地测量的压力、理想被边界检验',
  12: '宗教共处的现实算计、法律的有限保护、邻居与敌人的距离',
  13: '臣民身份与权利意识并存、法律语言变成政治火种',
  14: '庄园优雅与奴役劳动的反差、自由叙事的道德追问',
  15: '公共事务、信息网络、殖民地共同身份的萌芽',
  16: '帝国规则进入作坊和家庭账本，女性视角看见成本',
  17: '帝国战争训练殖民者、森林战法、被轻视后的怨气',
  18: '胜利后的边界、西进欲望、纸面命令与土地饥渴',
  19: '十三个殖民地开始练习“我们”，革命前的代际交接',
};

const negativePrompt = [
  'modern clothing',
  'electric lights',
  'modern buildings',
  'plastic objects',
  'fantasy armor',
  'cartoon style',
  'text on screen',
  'subtitles burned into image',
  'Chinese dialogue',
  'Chinese narration',
].join(', ');

const shotProfiles = [
  [
    { duration: 6, shot: '特写到近景', camera: '固定镜头后轻微推近，先抓住环境细节，再落到人物反应' },
    { duration: 8, shot: '中景', camera: '缓慢横移，建立人物之间的空间关系和潜在冲突' },
  ],
  [
    { duration: 7, shot: '中景', camera: '手持轻微跟随，让动作进入画面中心' },
    { duration: 8, shot: '近景/反应镜头', camera: '正反打或轻微推近，突出人物选择和压力' },
  ],
  [
    { duration: 8, shot: '近景正反打', camera: '在说话者和倾听者之间克制切换' },
    { duration: 7, shot: '特写', camera: '停在眼神、手部或道具上，让台词后的余波留住' },
  ],
  [
    { duration: 7, shot: '远景到中景', camera: '先拉开空间，再缓慢靠近情绪落点' },
    { duration: 8, shot: '象征性特写/转场镜头', camera: '固定或缓慢上摇，用物件、土地、纸张或灯光完成钩子' },
  ],
];

function safeFileName(value) {
  return value.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '');
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function sentenceSplit(text) {
  return String(text)
    .replace(/"[^"]+"/g, (match) => match.replace(/[.!?]/g, (punct) => ({ '.': '<DOT>', '!': '<EXCL>', '?': '<Q>' })[punct]))
    .split(/(?<=[.!?])\s+/)
    .map((item) => item.replace(/<DOT>/g, '.').replace(/<EXCL>/g, '!').replace(/<Q>/g, '?'))
    .map((item) => item.trim())
    .filter(Boolean);
}

function extractQuotedLines(text) {
  return [...String(text).matchAll(/([A-Z][A-Za-z .'-]+?)\s+(?:says|asks|answers|replies|voiceover|says in English|asks in English|answers in English|voiceover in English):\s*"([^"]+)"/g)]
    .map((match) => `${match[1].replace(/\s+in English$/, '')}: ${match[2]}`);
}

function extractNarration(text) {
  const match = String(text).match(/Narration in English:\s*"([^"]+)"/);
  return match ? match[1] : '';
}

function extractSpeakers(text) {
  return [...String(text).matchAll(/([A-Z][A-Za-z .'-]+?)\s+(?:says|asks|answers|replies|says in English|asks in English|answers in English):\s*"([^"]+)"/g)]
    .map((match) => match[1].replace(/\s+in English$/, '').trim());
}

function visualBeatFromText(text, sceneHeading) {
  const narration = extractNarration(text);
  if (narration) {
    return `The scene holds a quiet visual metaphor for the voiceover in ${sceneHeading}: faces, hands, land, tools, papers, or firelight reveal the historical pressure without any on-screen text.`;
  }

  const speakers = extractSpeakers(text);
  if (speakers.length) {
    const uniqueSpeakers = [...new Set(speakers)];
    if (uniqueSpeakers.length === 1) {
      return `${uniqueSpeakers[0]} speaks in a restrained close exchange while nearby listeners absorb the meaning through silence, glances, and guarded body language.`;
    }
    return `${uniqueSpeakers.join(' and ')} speak in a restrained exchange; the camera tracks the shift from spoken words to the listeners' uneasy reactions.`;
  }

  return String(text).trim();
}

function buildShotText(group, shotIndex, profile) {
  const rawBeat = group.storyboardBeat || group.storyBeat || '';
  const visualBeat = visualBeatFromText(rawBeat, group.sceneHeading);
  const sentences = sentenceSplit(visualBeat);
  const quoted = extractQuotedLines(group.storyboardBeat || group.storyBeat || '');
  const narration = extractNarration(group.storyboardBeat || group.storyBeat || '');
  const firstSentence = sentences[0] || visualBeat || '';
  const secondSentence = sentences.slice(1).join(' ') || firstSentence;
  const isSecond = shotIndex === 1;
  const visual = isSecond
    ? `${secondSentence} The frame holds long enough for the audience to read the emotional consequence, not just the action.`
    : `${firstSentence} Period props, clothing, body distance, and weather should make the historical pressure readable without explanatory text.`;
  const sound = narration
    ? 'Natural ambience under restrained music; leave room for the English voiceover.'
    : quoted.length
      ? 'Natural ambience, quiet movement, and clear English dialogue recorded as part of the scene.'
      : 'Natural ambience, restrained music only if needed, no subtitles and no on-screen text.';
  const performance = isSecond
    ? '表演重点：台词之后保留半拍沉默，用眼神和身体距离表现未说出口的判断。'
    : '表演重点：动作克制，人物不要解释历史，只让处境和反应推动观众理解。';
  return {
    duration: profile.duration,
    shot: profile.shot,
    camera: profile.camera,
    visual,
    sound,
    performance,
    narration: isSecond ? narration : '',
    dialogue: isSecond ? quoted : [],
    aiPrompt: [
      group.sceneHeading,
      visual,
      'realistic historical drama',
      'low saturation',
      'natural light',
      'restrained acting',
      'no modern objects',
      'no subtitles',
      'English dialogue only when characters speak',
    ].join(', '),
  };
}

function groupFunction(group, index) {
  const beat = group.storyboardBeat || '';
  if (/Narration/.test(beat)) return '旁白主题落点';
  if (/says|asks|answers|replies/.test(beat)) return '英文对白与反应';
  if (index % 4 === 0) return '建立场景与压力';
  if (index % 4 === 1) return '推进动作与冲突';
  if (index % 4 === 2) return '人物选择与关系变化';
  return '情绪收束或下个 beat 钩子';
}

function groupSummary(group) {
  const beat = group.storyboardBeat || '';
  return beat.length > 46 ? `${beat.slice(0, 45)}...` : beat;
}

function renderEpisode(episode) {
  const storyboard = episode.revisedStoryboard;
  const groups = storyboard.groups;
  const title = episode.screenplay?.title || episode.title || episode.outline?.title || '';
  const lines = [];
  lines.push(`# 《新大陆的火种》第${episode.epNo}集《${title}》详细分镜`);
  lines.push('');
  lines.push('规格：约3分钟');
  lines.push('画幅建议：16:9 横屏主版，可后续裁切9:16短视频版');
  lines.push('影像风格：写实历史短剧，低饱和自然光，克制表演，准确时代服装和道具');
  lines.push(`核心情绪：${emotionByEpisode[episode.epNo] || '历史压力、人物选择、时代转折'}`);
  lines.push('语言规则：对白与旁白全部使用英文；画面不得出现字幕、屏幕文字或中文台词。');
  lines.push(`本集主题：${episode.outline?.summary?.split('\n')[0]?.replace(/^冷开场：/, '') || title}`);
  lines.push('');
  lines.push('## 分镜生成规则：15秒组');
  lines.push('');
  lines.push('本集采用12组结构。一个组是一条视频生成任务的最小提交单位，默认时长为15秒。每组内包含2个镜头，组内镜头总时长小于或等于15秒。');
  lines.push('');
  lines.push('换算规则：');
  lines.push('');
  lines.push('1. 1分钟 = 4个组。');
  lines.push('2. 3分钟 = 12个组。');
  lines.push('3. 每个组作为一次完整生成任务提交给视频生成模型，例如 Happy Horo、SD2.0 或同类图生/文生视频模型。');
  lines.push('4. 组内分镜用于指导模型完成连续动作，不建议把组内每个镜头拆成独立任务。');
  lines.push('5. 若某组不足15秒，用环境反应、人物停顿、道具细节或转场余韵补足。');
  lines.push('');
  lines.push('## 一、角色与视觉连续性');
  lines.push('');
  lines.push(`登场人物：${episode.screenplay?.characters || episode.outline?.coreCharacters || '见标准剧本'}`);
  lines.push('');
  lines.push('连续性要求：');
  lines.push('');
  lines.push('- 同一集内主要角色服装、发型、年龄状态和随身道具保持一致。');
  lines.push('- 布莱克伍德家族线出现时，优先保持家族成员的朴素服装、账本/圣经/邮包/铅字等可识别道具。');
  lines.push('- 原住民、非洲裔、欧洲殖民者和宗教群体的服装必须历史尊重、写实，不使用幻想化装饰。');
  lines.push('- 所有对白和旁白均为英文音频；禁止在画面中生成字幕、标题、标牌或中文文字。');
  lines.push('');
  lines.push('## 二、15秒组拆分总表');
  lines.push('');
  lines.push('| 组号 | 时长 | 包含分镜 | 剧情功能 | 生成任务摘要 |');
  lines.push('|---|---:|---|---|---|');
  groups.forEach((group, index) => {
    lines.push(`| ${group.group} | 15s | 镜头${index * 2 + 1}-${index * 2 + 2} | ${groupFunction(group, index)} | ${groupSummary(group)} |`);
  });
  lines.push('');
  lines.push('## 三、按组详细分镜');
  lines.push('');
  const groupsByScene = new Map();
  groups.forEach((group) => {
    const key = group.sceneHeading || '未标注场景';
    if (!groupsByScene.has(key)) groupsByScene.set(key, []);
    groupsByScene.get(key).push(group);
  });
  let sceneNo = 0;
  let shotNo = 1;
  for (const [sceneHeading, sceneGroups] of groupsByScene.entries()) {
    sceneNo += 1;
    lines.push(`### 场景${toChineseNumber(sceneNo)}：${sceneHeading}`);
    lines.push('');
    sceneGroups.forEach((group, localIndex) => {
      const globalIndex = groups.indexOf(group);
      const profiles = shotProfiles[globalIndex % 4];
      const shots = profiles.map((profile, index) => buildShotText(group, index, profile));
      lines.push(`#### ${group.group} 生成组：${group.title}`);
      lines.push('');
      lines.push('组时长：15秒');
      lines.push('提交单位：一次视频生成任务');
      lines.push(`组内分镜：镜头${shotNo}-${shotNo + 1}`);
      lines.push(`连续性要求：承接本场景的地点、光线、人物站位和情绪压力；本组必须只推进当前 beat，不复用同场景其他组的动作。`);
      lines.push(`组提示词：${group.prompt}`);
      lines.push('');
      shots.forEach((shot) => {
        lines.push(`#### 镜头${shotNo}`);
        lines.push('');
        lines.push(`时长：${shot.duration}秒`);
        lines.push(`景别：${shot.shot}`);
        lines.push(`机位/运动：${shot.camera}`);
        lines.push(`画面：${shot.visual}`);
        lines.push(`声音：${shot.sound}`);
        if (shot.dialogue.length) {
          lines.push('对白：');
          shot.dialogue.forEach((line) => lines.push(line));
        }
        if (shot.narration) lines.push(`旁白（V.O.）：${shot.narration}`);
        lines.push(shot.performance);
        lines.push(`AI画面提示：${shot.aiPrompt}`);
        lines.push('');
        shotNo += 1;
      });
    });
  }
  lines.push('## 四、时长结构');
  lines.push('');
  lines.push('G01-G04：约60秒，完成第一场景的建立、冲突和主题落点。');
  lines.push('G05-G08：约60秒，推进第二场景的行动、对话和人物关系变化。');
  lines.push('G09-G12：约60秒，完成第三场景的情绪收束、历史落点和下集钩子。');
  lines.push('总时长：约180秒。');
  lines.push('');
  lines.push('## 五、AI视频生成提示总纲');
  lines.push('');
  lines.push('统一风格提示：realistic historical drama, colonial North America, low saturation, natural light, restrained acting, detailed period costumes, historically respectful character design, no modern objects, no fantasy elements, no subtitles, no on-screen text, English dialogue only.');
  lines.push('');
  lines.push(`负面提示：${negativePrompt}.`);
  lines.push('');
  lines.push('角色一致性提示：使用本项目已锁定的角色参考图；同一角色跨组保持脸型、年龄、服装层次和主要道具一致。');
  lines.push('');
  return `${lines.join('\n')}\n`;
}

function toChineseNumber(value) {
  return ['零', '一', '二', '三', '四', '五', '六'][value] || String(value);
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const data = JSON.parse(await readFile(DATA_PATH, 'utf8'));
  const written = [];
  for (const episode of data.episodes) {
    if (episode.epNo < 4 || episode.epNo > 19) continue;
    if (!episode.revisedStoryboard?.groups?.length) {
      throw new Error(`Missing revised storyboard for ${episode.episodeLabel}`);
    }
    const title = episode.screenplay?.title || episode.title || `EP${pad2(episode.epNo)}`;
    const filePath = path.join(OUT_DIR, `第${pad2(episode.epNo)}集_${safeFileName(title)}_详细分镜.md`);
    await writeFile(filePath, renderEpisode(episode), 'utf8');
    written.push(filePath);
  }
  console.log(JSON.stringify({ ok: true, count: written.length, files: written }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
