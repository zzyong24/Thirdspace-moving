#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { ShotFunOpenApiClient, extractResultUrls } from '../core/api-client.js';
import { generateImage } from '../services/text-to-image-service.js';
import { generateVideo } from '../services/image-to-video-service.js';

const PROJECT_CODE = process.env.SHOTFUN_PROJECT_CODE || '0515001';
const RUN_ID = process.env.EAGLE_BLOOD_RUN_ID || '20260529-eagle-blood-ep01-first10';
const OUT_DIR = path.resolve('shotfun-output/projects/eagle-blood-ep01/runs', RUN_ID);
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');
const STORYBOARD_PATH = path.resolve('docs/剧本/标准分镜脚本/鹰血_第一季第01集_灰城_标准分镜脚本.md');
const IMAGE_MODEL = process.env.EAGLE_BLOOD_IMAGE_MODEL || 'z-image';
const VIDEO_MODEL = 'happy-horse-720p';
const CONCURRENCY = Number(process.env.SHOTFUN_CONCURRENCY || 50);
const TIMEOUT_MS = Number(process.env.SHOTFUN_TIMEOUT_MS || 1_800_000);
const POLL_INTERVAL_MS = Number(process.env.SHOTFUN_POLL_INTERVAL_MS || 10_000);
const RETRY_FAILED = process.env.SHOTFUN_RETRY_FAILED === '1';

const VISUAL_STYLE = [
  'cinematic realistic historical drama reference image',
  'Roman Republic and Carthage, circa 146 BCE',
  'low saturation natural light, restrained acting, historically plausible clothing and props',
  'no subtitles, no captions, no on-screen text, no modern objects',
].join(', ');

const ASSETS = [
  character('alyra', '阿蕾娜 / Alyra', 'Carthaginian noble girl enslaved by Rome, 15-16 years old, ash on face, dark hair, wary intelligent eyes, simple torn North African tunic, small bronze ring hidden as emotional anchor.'),
  character('tiberius', '提比略·格拉古 / Tiberius Gracchus', 'young Roman aristocrat around 18, restrained posture, thoughtful eyes, clean white tunic with simple elite mantle, morally unsettled but not yet revolutionary.'),
  character('cornelia', '科尔内莉亚 / Cornelia', 'Roman aristocratic matron, dignified, severe intelligence, late 30s to 40s, elegant stola, controlled face, a mother who speaks like a political ledger.'),
  character('marcus', '马库斯·卢基乌斯 / Marcus Lucius', 'Roman veteran farmer, 30s, sun-burned face, rough hands, old military cloak, carries the fatigue of campaigns and the shame of losing land.'),
  character('felix', '费利克斯 / Felix', 'Greek slave tutor, 40s, thin, ironic eyes, simple but neat slave tunic, carries writing tools, clever survival humor under restraint.'),
  character('nasica', '纳西卡 / Nasica', 'Roman noble conservative, 40s-50s, clean patrician features, controlled courteous expression, expensive but sober toga, believes cruelty preserves order.'),
  character('gaius', '盖乌斯·格拉古 / Gaius Gracchus', 'sharp Roman teenage boy, younger brother of Tiberius, alert dark eyes, quick dangerous intelligence, aristocratic tunic slightly less formal.'),
  character('vibius', '维比乌斯 / Vibius', 'Roman military officer in Carthage, 30s-40s, practical unsentimental face, bronze helmet and campaign cloak, not sadistic but used to pricing human life.'),
  character('quintus', '昆图斯 / Quintus', 'estate overseer, hard face, riding cloak, practical cruelty, carries wax tablets and debt authority, not noble but protected by noble power.'),
  character('lucia', '卢西娅 / Lucia', 'poor Roman woman connected to Marcus, worn face, practical eyes, plain rural clothing, dignity under hunger.'),
  character('publius', '普布利乌斯 / Publius', 'Roman household agent and buyer, middle-aged, careful expression, modest elite servant clothing, skilled at turning people into entries.'),
  character('tarentius', '塔伦提乌斯 / Tarentius', 'landless Roman commoner, anxious and blunt, rough cloak, tired eyes, part of the first petitioning crowd.'),
  character('sabina', '萨宾娜 / Sabina', 'Roman household slave woman, cautious, knows kitchen hierarchy, plain working tunic, survival through obedience and small warnings.'),
  character('slave_trader_a', '奴隶贩子甲 / Slave Trader A', 'Roman slave trader, calculating, coarse cloak, market-stained hands, appraises captives like livestock.'),
  character('slave_trader_b', '奴隶贩子乙 / Slave Trader B', 'second Roman slave trader, younger, sharp-eyed, practical, carrying tally tablet and rope tags.'),
  character('young_noble_a', '贵族甲 / Young Roman Noble A', 'young Roman nobleman after triumph, polished and careless, expensive tunic, amused by cheap slaves and victory profits.'),
  character('young_noble_b', '贵族乙 / Young Roman Noble B', 'second young Roman nobleman, relaxed cruelty, fine cloak, speaks about war spoils as fashion and business.'),
  character('estate_guard', '护卫 / Estate Guard', 'Roman estate guard, rough hired muscle, leather armor, short club, loyal to property not honor.'),
  character('gate_soldier', '守门兵 / Gate Soldier', 'Roman city gate soldier, bored but alert, worn helmet, spear, recognizes military shields and rank.'),
  character('lower_politician', '低级政客 / Low Politician', 'minor Roman politician, ambitious, oily smile, cheap toga, speaks to crowds for advantage.'),
  character('female_steward', '女管事 / Female Steward', 'senior female household steward, controlled and observant, keys at belt, maintains order among slaves.'),
  character('generic_slave_woman', '女奴 / Household Slave Woman', 'Roman household slave woman, work-worn, wary, plain linen tunic, moves quietly through kitchens and corridors.'),
  prop('bronze_ring', '青铜戒指', 'small worn Carthaginian bronze ring, hidden family keepsake, close-up prop reference, no text.'),
  prop('family_god_statue', '迦太基家族神像', 'small Carthaginian household god statue, cracked by war, soot and ash, sacred domestic object, no text.'),
  prop('slave_tag', '阿蕾娜奴隶牌', 'Roman slave tag on leather cord, one side Roman name, reverse scratched with hidden old name, avoid legible real text, close-up aged bronze.'),
  prop('marcus_old_shield', '马库斯旧盾', 'worn Roman veteran shield, old campaign scratches, faded legion marks without readable text, mud and age, heroic but battered.'),
  prop('boundary_stone', '田界石', 'old rural Roman boundary stone half buried in mud, scraped family mark without readable text, symbol of stolen land.'),
  prop('ancestor_masks', '祖先面具', 'Roman aristocratic ancestor wax masks on a dark wall, severe faces, oil lamp shadows, no text.'),
  prop('wax_tablet_manuscript', '提比略文稿与蜡板', 'Roman wax tablet and parchment draft on desk, scratched-out line, reed pen, oil lamp, no readable text.'),
  prop('eagle_standard', '罗马鹰旗', 'Roman eagle standard in triumph procession, bronze eagle, red cloth, hard daylight, no text.'),
  prop('carthage_war_trophies', '迦太基战利品与船首', 'Carthaginian war trophies in Roman triumph, broken ship prow, silver vessels, weapons, captured wealth, no readable labels.'),
];

const GROUP_REF_RULES = {
  'EP01-G001': ['alyra', 'vibius', 'bronze_ring', 'family_god_statue'],
  'EP01-G002': ['alyra', 'vibius', 'bronze_ring', 'family_god_statue'],
  'EP01-G003': ['alyra', 'vibius', 'slave_trader_a', 'slave_trader_b', 'carthage_war_trophies'],
  'EP01-G004': ['alyra', 'vibius', 'slave_trader_a', 'slave_trader_b', 'carthage_war_trophies'],
  'EP01-G005': ['cornelia', 'tiberius', 'nasica', 'eagle_standard', 'carthage_war_trophies'],
  'EP01-G006': ['cornelia', 'tiberius', 'nasica', 'gaius', 'eagle_standard'],
  'EP01-G007': ['young_noble_a', 'young_noble_b', 'gaius', 'tiberius', 'cornelia'],
  'EP01-G008': ['young_noble_a', 'young_noble_b', 'gaius', 'tiberius', 'cornelia'],
  'EP01-G009': ['marcus', 'estate_guard', 'boundary_stone', 'marcus_old_shield'],
  'EP01-G010': ['marcus', 'estate_guard', 'boundary_stone', 'marcus_old_shield'],
};

function character(id, name, brief) {
  return {
    id,
    name,
    type: 'character',
    aspectRatio: '2:3',
    prompt: `${VISUAL_STYLE}. Full-body character reference and clean portrait feel for ${name}. ${brief} Neutral simple background, consistent face and costume for future video reference.`,
  };
}

function prop(id, name, brief) {
  return {
    id,
    name,
    type: 'prop',
    aspectRatio: '1:1',
    prompt: `${VISUAL_STYLE}. Key prop reference image for ${name}. ${brief} Isolated cinematic prop study, neutral dark background, no labels.`,
  };
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const manifest = await loadManifest();
  manifest.runId = RUN_ID;
  manifest.projectCode = PROJECT_CODE;
  manifest.models = { image: IMAGE_MODEL, video: VIDEO_MODEL };
  manifest.assets ||= {};
  manifest.groups ||= {};

  for (const asset of ASSETS) ensureAsset(manifest, asset);
  const groups = await parseFirstGroups(10);
  for (const group of groups) ensureGroup(manifest, group);
  await saveManifest(manifest);

  const assetsToGenerate = Object.values(manifest.assets)
    .filter((asset) => !asset.url || (RETRY_FAILED && asset.status === 'FAILED'));
  await mapLimit(assetsToGenerate, CONCURRENCY, async (asset) => {
    await generateAsset(manifest, asset);
    await saveManifest(manifest);
  });

  for (const group of groups) {
    const refIds = GROUP_REF_RULES[group.id] || [];
    const imageUrls = refIds.map((id) => manifest.assets[id]?.url).filter(Boolean);
    manifest.groups[group.id].referenceAssetIds = refIds;
    manifest.groups[group.id].imageUrls = imageUrls;
    if (!imageUrls.length) {
      manifest.groups[group.id].status = 'BLOCKED_NO_REFS';
    }
  }
  await saveManifest(manifest);

  const videoTargets = Object.values(manifest.groups)
    .filter((group) => group.imageUrls?.length)
    .filter((group) => !group.taskNo || (RETRY_FAILED && group.status === 'FAILED'));

  await mapLimit(videoTargets, CONCURRENCY, async (group) => {
    await createVideoTask(manifest, group);
    await saveManifest(manifest);
  });

  const client = new ShotFunOpenApiClient({ timeoutMs: TIMEOUT_MS, pollIntervalMs: POLL_INTERVAL_MS });
  const pollTargets = Object.values(manifest.groups)
    .filter((group) => group.taskNo && group.status !== 'SUCCESS');
  await mapLimit(pollTargets, CONCURRENCY, async (group) => {
    await pollVideoTask(manifest, client, group);
    await saveManifest(manifest);
  });

  await downloadSuccessfulVideos(manifest);
  await saveManifest(manifest);
  console.log(JSON.stringify({
    ok: true,
    manifest: MANIFEST_PATH,
    assetCount: Object.keys(manifest.assets).length,
    videoGroupCount: Object.keys(manifest.groups).length,
    assets: Object.values(manifest.assets).map(({ id, name, status, taskNo, url, localPath }) => ({ id, name, status, taskNo, url, localPath })),
    groups: Object.values(manifest.groups).map(({ id, title, status, taskNo, url, localPath, referenceAssetIds }) => ({ id, title, status, taskNo, url, localPath, referenceAssetIds })),
  }, null, 2));
}

function ensureAsset(manifest, asset) {
  manifest.assets[asset.id] ||= {
    id: asset.id,
    name: asset.name,
    type: asset.type,
    prompt: asset.prompt,
    aspectRatio: asset.aspectRatio,
    status: 'PENDING',
  };
}

function ensureGroup(manifest, group) {
  manifest.groups[group.id] ||= { id: group.id, status: 'PENDING' };
  Object.assign(manifest.groups[group.id], {
    title: group.title,
    sceneNumber: group.sceneNumber,
    durationSeconds: group.durationSeconds,
    shotIds: group.shotIds,
    characters: group.characters,
    sceneLabel: group.sceneLabel,
    prompt: group.prompt,
  });
}

async function generateAsset(manifest, asset) {
  try {
    console.error(`asset:start ${asset.id} ${asset.name}`);
    const result = await generateImage({
      projectCode: PROJECT_CODE,
      model: IMAGE_MODEL,
      aspectRatio: asset.aspectRatio,
      resolution: '720p',
      prompt: asset.prompt,
      negativePrompt: 'modern clothing, modern objects, readable text, captions, subtitles, logo, watermark, extra limbs, distorted face',
      wait: true,
    });
    const url = result.resultUrls?.[0] || result.artifacts?.find((item) => item.url)?.url;
    if (!url) throw new Error('image task completed without result URL');
    Object.assign(manifest.assets[asset.id], {
      status: 'SUCCESS',
      taskNo: result.taskNo,
      url,
      localPath: result.artifacts?.find((item) => item.localPath)?.localPath || result.localFiles?.[0]?.path,
      completedAt: new Date().toISOString(),
    });
    console.error(`asset:done ${asset.id} ${url}`);
  } catch (error) {
    Object.assign(manifest.assets[asset.id], {
      status: 'FAILED',
      errorMessage: error.message,
      failedAt: new Date().toISOString(),
    });
    console.error(`asset:failed ${asset.id} ${error.message}`);
  }
}

async function createVideoTask(manifest, group) {
  try {
    console.error(`video:create ${group.id} refs=${group.imageUrls.length}`);
    const result = await generateVideo({
      projectCode: PROJECT_CODE,
      model: VIDEO_MODEL,
      assetMode: 'direct-url',
      aspectRatio: '16:9',
      durationSeconds: Number(group.durationSeconds),
      generateAudio: true,
      imageUrls: group.imageUrls,
      prompt: group.prompt,
      wait: false,
    });
    Object.assign(manifest.groups[group.id], {
      status: 'CREATED',
      taskNo: result.taskNo,
      createdAt: new Date().toISOString(),
    });
    console.error(`video:created ${group.id} ${result.taskNo}`);
  } catch (error) {
    Object.assign(manifest.groups[group.id], {
      status: 'FAILED',
      errorMessage: error.message,
      failedAt: new Date().toISOString(),
    });
    console.error(`video:failed-create ${group.id} ${error.message}`);
  }
}

async function pollVideoTask(manifest, client, group) {
  try {
    console.error(`video:poll ${group.id} ${group.taskNo}`);
    const task = await client.waitForTask(group.taskNo, { timeoutMs: TIMEOUT_MS, pollIntervalMs: POLL_INTERVAL_MS });
    const urls = extractResultUrls(task);
    if (!urls.length) throw new Error('video task completed without result URL');
    Object.assign(manifest.groups[group.id], {
      status: 'SUCCESS',
      url: urls[0],
      completedAt: new Date().toISOString(),
    });
    console.error(`video:done ${group.id} ${urls[0]}`);
  } catch (error) {
    Object.assign(manifest.groups[group.id], {
      status: 'FAILED',
      errorMessage: error.message,
      failedAt: new Date().toISOString(),
    });
    console.error(`video:failed-poll ${group.id} ${error.message}`);
  }
}

async function parseFirstGroups(limit) {
  const text = await readFile(STORYBOARD_PATH, 'utf8');
  const tableRows = [...text.matchAll(/^\| (EP01-G\d{3}) \| 场 (\d+) \| (\d+)s \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/gm)];
  const groups = [];
  for (const row of tableRows.slice(0, limit)) {
    const [, id, sceneNumber, durationSeconds, shotIds, characters, sceneLabel] = row;
    const detail = extractGroupDetail(text, id);
    groups.push({
      id,
      title: `第1集 ${id} 场${sceneNumber}`,
      sceneNumber,
      durationSeconds: Number(durationSeconds),
      shotIds: shotIds.split('、').map((item) => item.trim()),
      characters: characters.split('、').map((item) => item.trim()),
      sceneLabel,
      prompt: buildVideoPrompt({ id, sceneNumber, durationSeconds, characters, sceneLabel, detail }),
    });
  }
  return groups;
}

function extractGroupDetail(text, groupId) {
  const start = text.indexOf(`### ${groupId}`);
  if (start === -1) return '';
  const next = text.indexOf('\n### EP01-G', start + 1);
  return text.slice(start, next === -1 ? undefined : next).trim();
}

function buildVideoPrompt({ id, sceneNumber, durationSeconds, characters, sceneLabel, detail }) {
  const compact = sanitizeForVideoPrompt(detail)
    .replace(/^#+\s*/gm, '')
    .replace(/\|/g, ' ')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 2500);
  return [
    `${id}, ${durationSeconds}-second cinematic historical drama video, 16:9, 720P.`,
    `Scene ${sceneNumber}: ${sanitizeForVideoPrompt(sceneLabel)}.`,
    `Visible characters: ${sanitizeForVideoPrompt(characters)}. Use the attached reference images to preserve faces, costumes, and key props.`,
    'Ancient Roman Republic and Carthage, circa 146 BCE, realistic period detail, low saturation natural light, restrained acting, no modern objects.',
    'Keep the scene historically serious but non-graphic; no explicit injury, no gore, no sexualized imagery.',
    'No subtitles, no captions, no on-screen text, no logo, no watermark.',
    'Camera and action plan from storyboard:',
    compact,
  ].join(' ');
}

function sanitizeForVideoPrompt(value) {
  return String(value)
    .replaceAll('奴隶市场', '战后登记市场')
    .replaceAll('奴隶贩子甲', '市场登记员甲')
    .replaceAll('奴隶贩子乙', '市场登记员乙')
    .replaceAll('奴隶贩子', '市场登记员')
    .replaceAll('奴隶牌', '身份牌')
    .replaceAll('奴隶', '被登记者')
    .replaceAll('俘虏', '战后人群')
    .replaceAll('吐口水', '冷漠注视')
    .replaceAll('血水', '脏水')
    .replaceAll('slaves', 'registered captives')
    .replaceAll('slave', 'registered captive')
    .replaceAll('captives', 'registered people')
    .replaceAll('captive', 'registered person');
}

async function downloadSuccessfulVideos(manifest) {
  const videoDir = path.join(OUT_DIR, 'videos');
  await mkdir(videoDir, { recursive: true });
  for (const group of Object.values(manifest.groups)) {
    if (group.status !== 'SUCCESS' || !group.url) continue;
    const localPath = path.join(videoDir, `${group.id}.mp4`);
    if (!group.localPath) {
      await downloadFile(group.url, localPath);
      group.localPath = localPath;
    }
  }
}

async function downloadFile(url, localPath) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`download failed ${response.status} ${response.statusText}: ${url}`);
  await writeFile(localPath, Buffer.from(await response.arrayBuffer()));
}

async function loadManifest() {
  try {
    return JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
  } catch {
    return {
      runId: RUN_ID,
      projectCode: PROJECT_CODE,
      createdAt: new Date().toISOString(),
      assets: {},
      groups: {},
    };
  }
}

async function saveManifest(manifest) {
  manifest.updatedAt = new Date().toISOString();
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
}

async function mapLimit(items, limit, fn) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      await fn(item);
    }
  });
  await Promise.all(workers);
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error.message, details: error.details }, null, 2));
  process.exit(1);
});
