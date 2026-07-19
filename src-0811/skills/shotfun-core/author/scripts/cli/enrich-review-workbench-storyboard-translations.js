#!/usr/bin/env node
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = '/Users/jason/Documents/shotfun-agent';
const DATA_PATH = path.join(ROOT, 'shotfun-output/projects/us-story-season1/final/review-workbench/data.json');
const STORYBOARD_DIR = path.join(ROOT, 'docs/分镜');
const CACHE_PATH = path.join(ROOT, 'shotfun-output/projects/us-story-season1/final/review-workbench/translation-cache.json');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function pad2(value) {
  return String(value).padStart(2, '0');
}

function stripLineValue(line, label) {
  return line.slice(label.length).replace(/\s+$/g, '').trim();
}

function hasEnglish(value) {
  return /[A-Za-z]/.test(String(value || ''));
}

async function loadJson(filePath, fallback) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

async function translate(text, cache) {
  const value = String(text || '').trim();
  if (!value || !hasEnglish(value)) return '';
  if (cache[value]) return cache[value];

  const url = new URL('https://translate.googleapis.com/translate_a/single');
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', 'en');
  url.searchParams.set('tl', 'zh-CN');
  url.searchParams.set('dt', 't');
  url.searchParams.set('q', value);

  let translated = '';
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error(`translate failed ${response.status}: ${value.slice(0, 80)}`);
      const payload = await response.json();
      translated = (payload?.[0] || []).map((part) => part?.[0] || '').join('').trim();
      break;
    } catch (error) {
      if (attempt === 4) {
        console.error(`translation skipped: ${error.message}: ${value.slice(0, 120)}`);
        translated = '';
      } else {
        await sleep(500 * attempt);
      }
    }
  }
  cache[value] = translated;
  await sleep(80);
  return translated;
}

async function translateLong(text, cache) {
  const value = String(text || '').trim();
  if (!value || !hasEnglish(value)) return '';
  if (value.length < 1300) return await translate(value, cache);
  const chunks = [];
  let rest = value;
  while (rest.length > 0) {
    let cut = Math.min(1200, rest.length);
    const dot = rest.lastIndexOf('. ', cut);
    if (dot > 400) cut = dot + 1;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return (await Promise.all(chunks.map((chunk) => translate(chunk, cache)))).join(' ');
}

async function findStoryboardDoc(epNo) {
  const prefix = `第${pad2(epNo)}集_`;
  const files = await readdir(STORYBOARD_DIR);
  const file = files.find((item) => item.startsWith(prefix) && item.endsWith('_详细分镜.md'));
  return file ? path.join(STORYBOARD_DIR, file) : '';
}

function parseStoryboardDoc(text) {
  const groups = [];
  let currentScene = '';
  let currentGroup = null;
  let currentShot = null;
  let dialogueMode = false;

  const finishShot = () => {
    if (currentGroup && currentShot) currentGroup.shots.push(currentShot);
    currentShot = null;
    dialogueMode = false;
  };
  const finishGroup = () => {
    finishShot();
    if (currentGroup) groups.push(currentGroup);
    currentGroup = null;
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    const sceneMatch = line.match(/^### 场景[^：]+：(.+)$/);
    if (sceneMatch) {
      finishGroup();
      currentScene = sceneMatch[1].trim();
      continue;
    }

    const groupMatch = line.match(/^#### (G\d{2}) 生成组：(.+)$/);
    if (groupMatch) {
      finishGroup();
      currentGroup = {
        group: groupMatch[1],
        title: groupMatch[2].trim(),
        sceneHeading: currentScene,
        shots: [],
      };
      continue;
    }

    const shotMatch = line.match(/^#### 镜头(\d+)$/);
    if (shotMatch && currentGroup) {
      finishShot();
      currentShot = { shotNo: Number(shotMatch[1]) };
      continue;
    }

    if (!currentGroup) continue;

    if (currentShot) {
      if (dialogueMode) {
        if (line.startsWith('表演：')) {
          dialogueMode = false;
          currentShot.performance = stripLineValue(line, '表演：');
        } else if (line.trim()) {
          currentShot.dialogue = currentShot.dialogue ? `${currentShot.dialogue}\n${line.trim()}` : line.trim();
        }
        continue;
      }
      if (line.startsWith('时长：')) currentShot.duration = stripLineValue(line, '时长：');
      else if (line.startsWith('景别：')) currentShot.shotSize = stripLineValue(line, '景别：');
      else if (line.startsWith('机位/运动：')) currentShot.camera = stripLineValue(line, '机位/运动：');
      else if (line.startsWith('画面：')) currentShot.visual = stripLineValue(line, '画面：');
      else if (line.startsWith('声音：')) currentShot.sound = stripLineValue(line, '声音：');
      else if (line === '对白：') dialogueMode = true;
      else if (line.startsWith('旁白（V.O.）：')) currentShot.narration = stripLineValue(line, '旁白（V.O.）：');
      else if (line.startsWith('表演：')) currentShot.performance = stripLineValue(line, '表演：');
      else if (line.startsWith('AI画面提示：')) currentShot.aiPrompt = stripLineValue(line, 'AI画面提示：');
      continue;
    }

    if (line.startsWith('组时长：')) currentGroup.duration = stripLineValue(line, '组时长：');
    else if (line.startsWith('剧情功能：')) currentGroup.storyFunction = stripLineValue(line, '剧情功能：');
    else if (line.startsWith('连续性要求：')) currentGroup.continuity = stripLineValue(line, '连续性要求：');
    else if (line.startsWith('组提示词：')) currentGroup.prompt = stripLineValue(line, '组提示词：');
  }
  finishGroup();
  return groups;
}

async function enrichGroup(group, docGroup, cache) {
  const merged = {
    ...group,
    ...docGroup,
    durationSeconds: group.durationSeconds || 15,
    manualStoryboard: true,
    prompt: docGroup.prompt || group.prompt,
    sourceStoryboardDoc: group.sourceStoryboardDoc,
  };
  merged.sceneHeadingZh = await translate(merged.sceneHeading, cache);
  merged.storyboardBeat = [
    merged.title,
    ...(merged.shots || []).map((shot) => shot.visual).filter(Boolean),
    ...(merged.shots || []).flatMap((shot) => [shot.dialogue, shot.narration]).filter(Boolean),
  ].join(' | ');
  merged.storyboardBeatZh = [
    merged.title,
    ...(merged.shots || []).map((shot) => shot.visualZh).filter(Boolean),
    ...(merged.shots || []).flatMap((shot) => [shot.dialogueZh, shot.narrationZh]).filter(Boolean),
  ].join(' | ');
  merged.promptZh = await translateLong(merged.prompt, cache);
  for (const shot of merged.shots || []) {
    shot.visualZh = await translate(shot.visual, cache);
    shot.dialogueZh = await translate(shot.dialogue, cache);
    shot.narrationZh = await translate(shot.narration, cache);
    shot.aiPromptZh = await translateLong(shot.aiPrompt, cache);
  }
  return merged;
}

async function main() {
  await mkdir(path.dirname(CACHE_PATH), { recursive: true });
  const data = await loadJson(DATA_PATH, {});
  const cache = await loadJson(CACHE_PATH, {});

  for (const episode of data.episodes || []) {
    if (episode.epNo < 4 || episode.epNo > 19) continue;
    const docPath = await findStoryboardDoc(episode.epNo);
    if (!docPath) continue;
    const docGroups = parseStoryboardDoc(await readFile(docPath, 'utf8'));
    const existing = episode.revisedStoryboard?.groups || [];
    const byGroup = new Map(existing.map((group) => [group.group, group]));
    const enriched = [];
    for (const docGroup of docGroups) {
      enriched.push(await enrichGroup(byGroup.get(docGroup.group) || {}, docGroup, cache));
    }
    episode.revisedStoryboard = {
      ...(episode.revisedStoryboard || {}),
      source: 'manual detailed storyboard regenerated from standard screenplay and EP01-EP03 references',
      docPath,
      bilingual: true,
      groups: enriched,
      groupedByScene: [...Map.groupBy(enriched, (group) => group.sceneHeading).entries()].map(([sceneHeading, groups], index) => ({
        index: index + 1,
        sceneHeading,
        sceneHeadingZh: groups[0]?.sceneHeadingZh || '',
        groups: groups.map((group) => group.group),
        storyBeats: groups.map((group) => `${group.group} ${group.title}：${group.storyFunction || ''}`),
      })),
    };
  }

  await writeFile(CACHE_PATH, `${JSON.stringify(cache, null, 2)}\n`, 'utf8');
  await writeFile(DATA_PATH, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({
    ok: true,
    dataPath: DATA_PATH,
    cachePath: CACHE_PATH,
    cacheEntries: Object.keys(cache).length,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
