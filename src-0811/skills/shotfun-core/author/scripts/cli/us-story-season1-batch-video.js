#!/usr/bin/env node
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { ShotFunOpenApiClient, extractResultUrls, extractStatus } from '../core/api-client.js';
import { createClient, uploadFiles } from '../core/shotfun-service.js';
import { generateVideo } from '../services/image-to-video-service.js';

const PROJECT_CODE = 'us-story-season1';
const MODEL = 'happy-horse-720p';
const DOC_PATH = path.resolve('docs/新大陆的火种_固定家族线与34集标准剧本.md');
const ROOT = path.resolve('shotfun-output/projects/us-story-season1');
const OUT_DIR = path.join(ROOT, 'final');
const STORYBOARD_DATA_PATH = path.join(OUT_DIR, 'review-workbench', 'data.json');
const CHARACTER_MANIFEST_PATH = path.join(ROOT, 'characters', 'manifest.json');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');
const CONCURRENCY = Number(process.env.SHOTFUN_CONCURRENCY || 50);
const TIMEOUT_MS = Number(process.env.SHOTFUN_TIMEOUT_MS || 300_000);
const POLL_INTERVAL_MS = Number(process.env.SHOTFUN_POLL_INTERVAL_MS || 10_000);
const SUBMIT_QPS = Number(process.env.SHOTFUN_SUBMIT_QPS || 10);
const RETRY_FAILED = process.env.SHOTFUN_RETRY_FAILED === '1';
const REGENERATE_SUCCESS = process.env.SHOTFUN_REGENERATE_SUCCESS === '1';
const EPISODE_FROM = Number(process.env.US_STORY_EPISODE_FROM || 4);
const EPISODE_TO = Number(process.env.US_STORY_EPISODE_TO || 19);

const style = [
  '15-second cinematic historical drama with synchronized natural audio',
  'realistic period detail',
  'low saturation',
  'restrained acting',
  'no subtitles',
  'no on-screen text',
  'no modern objects',
].join(', ');

const phasePrompts = [
  'Establish the location, time of day, weather, and the social tension before anyone acts.',
  'Show the central action or conflict of this scene through body language and clear blocking.',
  'Stage the key dialogue as natural short spoken lines in Chinese, with reaction shots and period ambience.',
  'End on a strong emotional image or hook that connects to the next beat.',
];

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const characterManifest = await loadCharacterManifest();
  await ensureRemoteCharacterUrls(characterManifest);

  const scriptEpisodes = parseEpisodes(await readFile(DOC_PATH, 'utf8'));
  const episodes = scriptEpisodes
    .filter((episode) => episode.number >= EPISODE_FROM && episode.number <= EPISODE_TO);
  const storyboardEpisodes = await loadManualStoryboardEpisodes();
  const groupSpecs = episodes.flatMap((episode) => {
    const storyboardEpisode = storyboardEpisodes.get(episode.number);
    if (storyboardEpisode) return buildManualStoryboardGroups(episode, storyboardEpisode, characterManifest);
    return buildEpisodeGroups(episode, characterManifest);
  });

  const manifest = await loadManifest();
  for (const spec of groupSpecs) ensureGroup(manifest, spec);
  await saveManifest(manifest);
  const client = new ShotFunOpenApiClient({ timeoutMs: TIMEOUT_MS, pollIntervalMs: POLL_INTERVAL_MS });
  const episodeIdsInRange = new Set(episodes.map((episode) => episode.episodeId));
  const inRequestedRange = (group) => episodeIdsInRange.has(group.episode);
  const targets = Object.values(manifest.groups)
    .filter(inRequestedRange)
    .filter((group) => group.prompt && (REGENERATE_SUCCESS || group.status !== 'SUCCESS' || !group.localPath))
    .sort(compareGroups);

  await processInBatches(targets, CONCURRENCY, async (batch) => {
    await mapLimit(batch, batch.length, async (group) => {
      await processGroup(group, manifest, client);
    });
  });

  await saveManifest(manifest);
  console.log(JSON.stringify({
    ok: true,
    manifest: MANIFEST_PATH,
    episodes: episodes.map((episode) => episode.episodeId),
    totalGroups: Object.keys(manifest.groups).length,
    success: Object.values(manifest.groups).filter((group) => group.status === 'SUCCESS').length,
    failed: Object.values(manifest.groups).filter((group) => group.status === 'FAILED').map((group) => keyOf(group)),
  }, null, 2));
}

async function loadCharacterManifest() {
  return JSON.parse(await readFile(CHARACTER_MANIFEST_PATH, 'utf8'));
}

async function ensureRemoteCharacterUrls(characterManifest) {
  const client = createClient();
  for (const character of Object.values(characterManifest.characters)) {
    if (character.url || !character.localPath) continue;
    const upload = await uploadFiles(client, [character.localPath], 'us-story-season1/characters');
    character.url = upload.urls[0];
    character.uploadedAt = new Date().toISOString();
    console.error(`uploaded character ${character.id}: ${character.url}`);
  }
  await writeFile(CHARACTER_MANIFEST_PATH, `${JSON.stringify(characterManifest, null, 2)}\n`, 'utf8');
}

async function processGroup(group, manifest, client) {
  const current = manifest.groups[keyOf(group)];
  if (!current) return;
  if (!REGENERATE_SUCCESS && current.status === 'SUCCESS' && current.url && current.localPath && await exists(current.localPath)) {
    return;
  }

  if (!current.taskNo || (RETRY_FAILED && current.status === 'FAILED')) {
    try {
      await acquireSubmitSlot();
      const task = await retry(() => generateVideo({
        projectCode: PROJECT_CODE,
        model: MODEL,
        aspectRatio: '16:9',
        durationSeconds: 15,
        generateAudio: true,
        imageUrls: current.imageUrls.filter(Boolean),
        prompt: current.prompt,
        wait: false,
      }), `create ${current.episode}-${current.group}`);
      Object.assign(manifest.groups[keyOf(current)], {
        taskNo: task.taskNo,
        status: 'CREATED',
        errorMessage: undefined,
        createdAt: new Date().toISOString(),
      });
      await saveManifest(manifest);
      console.error(`created ${current.episode}-${current.group}: ${task.taskNo}`);
    } catch (error) {
      Object.assign(manifest.groups[keyOf(current)], {
        status: 'CREATE_BLOCKED',
        errorMessage: error.message,
        failedAt: new Date().toISOString(),
      });
      await saveManifest(manifest);
      console.error(`blocked ${current.episode}-${current.group}: ${error.message}`);
      return;
    }
  }

  const refreshed = manifest.groups[keyOf(current)];
  if (!refreshed.taskNo) return;

  const task = await waitForTask(client, refreshed);
  if (task.pending) {
    Object.assign(manifest.groups[keyOf(refreshed)], {
      status: 'RUNNING',
      errorMessage: task.errorMessage,
      lastProgress: task.progress,
      lastCheckedAt: new Date().toISOString(),
    });
    await saveManifest(manifest);
    console.error(`pending ${refreshed.episode}-${refreshed.group}: ${task.status || 'unknown'} ${task.progress ?? ''}`);
    return;
  }
  if (task.failed) {
    if (isContinuableTaskError(task.errorMessage)) {
      Object.assign(manifest.groups[keyOf(refreshed)], {
        status: 'RUNNING',
        errorMessage: task.errorMessage,
        lastCheckedAt: new Date().toISOString(),
      });
      await saveManifest(manifest);
      console.error(`continuable ${refreshed.episode}-${refreshed.group}: ${task.errorMessage}`);
      return;
    }
    Object.assign(manifest.groups[keyOf(refreshed)], {
      status: 'FAILED',
      errorMessage: task.errorMessage,
      failedAt: new Date().toISOString(),
    });
    await saveManifest(manifest);
    console.error(`failed ${refreshed.episode}-${refreshed.group}: ${task.errorMessage}`);
    return;
  }
  const urls = extractResultUrls(task);
  if (!urls.length) throw new Error(`${refreshed.episode}-${refreshed.group} completed without result URL`);
  Object.assign(manifest.groups[keyOf(refreshed)], {
    status: 'SUCCESS',
    url: urls[0],
    completedAt: new Date().toISOString(),
  });
  await saveManifest(manifest);
  console.error(`done ${refreshed.episode}-${refreshed.group}: ${urls[0]}`);

  const localPath = localGroupPath(refreshed);
  if (REGENERATE_SUCCESS || refreshed.promptUpdatedAt || !(await exists(localPath))) {
    await retry(() => downloadFile(urls[0], localPath), `download ${refreshed.episode}-${refreshed.group}`);
  }
  Object.assign(manifest.groups[keyOf(refreshed)], { localPath });
  await saveManifest(manifest);
}

function parseEpisodes(text) {
  const episodes = [];
  const re = /^### 第(\d+)集《([^》]+)》([\s\S]*?)(?=^### 第\d+集《|^## |\Z)/gm;
  let match;
  while ((match = re.exec(text))) {
    const number = Number(match[1]);
    const title = match[2];
    const body = match[3].trim();
    const cast = (body.match(/^登场人物：(.+)$/m)?.[1] || '').split(/[、，,]/).map((item) => item.trim()).filter(Boolean);
    const scenes = parseScenes(body);
    episodes.push({
      number,
      episodeId: `EP${String(number).padStart(2, '0')}`,
      title,
      cast,
      body,
      scenes,
    });
  }
  return episodes;
}

function parseScenes(body) {
  const matches = [...body.matchAll(/\n(\d+)\.\s+([^\n]+)\n([\s\S]*?)(?=\n\d+\.\s+[^\n]+\n|\n### |\Z)/g)];
  return matches.map((match) => ({
    number: Number(match[1]),
    heading: match[2].trim(),
    text: match[3].trim(),
  }));
}

function buildEpisodeGroups(episode, characterManifest) {
  const scenes = episode.scenes.length ? episode.scenes : [{ number: 1, heading: episode.title, text: episode.body }];
  const groups = [];
  for (let index = 0; index < 12; index += 1) {
    const scene = scenes[Math.min(scenes.length - 1, Math.floor(index / 4))];
    const phase = index % 4;
    const group = `G${String(index + 1).padStart(2, '0')}`;
    const imageUrls = refsForGroup(episode, scene, characterManifest);
    const sceneText = compactText(scene.text, 850);
    const prompt = [
      `${episode.episodeId}-${group}, ${style}.`,
      `Episode ${episode.number} "${episode.title}", scene ${scene.number}: ${scene.heading}.`,
      phasePrompts[phase],
      `Story beat: ${sceneText}`,
      'Keep the three running lines visible when relevant: Blackwood family survival, community/governance choices, and land/trade/external relationships.',
      'Audio: natural historical ambience, short Chinese dialogue when characters speak, restrained music only when needed.',
    ].join(' ');
    groups.push({
      episode: episode.episodeId,
      episodeNumber: episode.number,
      group,
      title: `${episode.title}-${scene.number}-${phase + 1}`,
      sceneHeading: scene.heading,
      prompt,
      imageUrls,
    });
  }
  return groups;
}

async function loadManualStoryboardEpisodes() {
  if (!(await exists(STORYBOARD_DATA_PATH))) return new Map();
  const data = JSON.parse(await readFile(STORYBOARD_DATA_PATH, 'utf8'));
  const entries = (data.episodes || [])
    .filter((episode) => episode.epNo >= EPISODE_FROM && episode.epNo <= EPISODE_TO)
    .filter((episode) => episode.revisedStoryboard?.groups?.length)
    .filter((episode) => episode.revisedStoryboard.groups.every((group) => group.manualStoryboard));
  return new Map(entries.map((episode) => [episode.epNo, episode]));
}

function buildManualStoryboardGroups(scriptEpisode, storyboardEpisode, characterManifest) {
  return storyboardEpisode.revisedStoryboard.groups.map((group) => ({
    episode: scriptEpisode.episodeId,
    episodeNumber: scriptEpisode.number,
    group: group.group,
    title: group.title,
    sceneHeading: group.sceneHeading,
    prompt: group.prompt,
    imageUrls: refsForManualGroup(scriptEpisode, group, characterManifest),
    storyboardBeat: group.storyboardBeat,
    storyFunction: group.storyFunction,
    sourceStoryboardDoc: group.sourceStoryboardDoc,
    manualStoryboard: true,
  }));
}

function refsForManualGroup(scriptEpisode, group, characterManifest) {
  const sceneLike = {
    heading: group.sceneHeading || '',
    text: [
      scriptEpisode.body,
      group.title,
      group.storyboardBeat,
      group.prompt,
    ].join(' '),
  };
  return refsForGroup(scriptEpisode, sceneLike, characterManifest);
}

function refsForGroup(episode, scene, characterManifest) {
  const ids = new Set();
  const text = `${episode.cast.join(' ')} ${scene.heading} ${scene.text}`;
  const add = (id) => {
    const character = characterManifest.characters[id];
    if (character?.url) ids.add(id);
  };

  if (text.includes('爱德华')) add('edward');
  if (text.includes('玛莎')) add('martha');
  if (text.includes('塔霍')) add('taho');
  if (text.includes('萨莫')) add('samo');
  if (text.includes('乔纳森少年')) add('jonathan_teen');
  if (text.includes('乔纳森') && !text.includes('乔纳森少年')) add(episode.number <= 9 ? 'jonathan_teen' : 'jonathan_adult');
  if (text.includes('露丝')) add('ruth');
  if (text.includes('少年托马斯')) add('thomas_teen');
  if (text.includes('托马斯') && !text.includes('少年托马斯')) add('thomas_adult');
  if (text.includes('少年内森')) add('nathan_teen');
  if (text.includes('内森') && !text.includes('少年内森')) add('nathan_teen');
  if (text.includes('少女伊莱莎') || text.includes('伊莱莎幼年') || text.includes('伊莱莎')) add('elisa_teen');
  if (text.includes('安妮')) add('anne');
  if (text.includes('科菲')) add('cofi');
  if (text.includes('富兰克林')) add('franklin');
  if (text.includes('威廉·宾')) add('penn');
  if (text.includes('梅塔科姆')) add('metacom');
  if (text.includes('罗杰')) add('roger');
  if (text.includes('种植园主女儿')) add('planter_daughter');
  if (text.includes('种植园主')) add('plantation_owner');
  if (text.includes('玛丽')) add('mary_servant');
  if (text.includes('牧师')) add('pastor');
  if (text.includes('英国商人')) add('british_merchant');
  if (text.includes('英国军官')) add('british_officer');
  if (text.includes('荷兰商人')) add('dutch_merchant');
  if (text.includes('犹太移民')) add('jewish_immigrant');
  if (text.includes('记账员')) add('bookkeeper');
  if (text.includes('测量员')) add('surveyor');
  if (text.includes('莱纳佩代表')) add('lenape_representative');
  if (text.includes('天主教移民')) add('catholic_immigrant');
  if (text.includes('新教商人')) add('protestant_merchant');
  if (text.includes('殖民地律师')) add('colonial_lawyer');
  if (text.includes('英国税务员') || text.includes('税务员')) add('tax_collector');
  if (text.includes('帽匠')) add('hatter');
  if (text.includes('年轻华盛顿') || text.includes('华盛顿')) add('washington_young');
  if (text.includes('土地商人')) add('land_speculator');
  if (text.includes('边疆农民') || text.includes('农民')) add('frontier_farmer');
  if (text.includes('商人') && !text.includes('英国商人') && !text.includes('荷兰商人') && !text.includes('新教商人') && !text.includes('土地商人')) add('british_merchant');
  if (text.includes('威廉') && !text.includes('威廉·宾')) add(episode.number <= 4 ? 'william_child' : 'william_adult');

  const urls = [...ids].map((id) => characterManifest.characters[id]?.url).filter(Boolean);
  return urls.slice(0, 6);
}

function compactText(value, maxLength) {
  const stripped = String(value)
    .replace(/旁白（V\.O\.）/g, 'Narration:')
    .replace(/（V\.O\.）/g, ' voiceover:')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped.length > maxLength ? `${stripped.slice(0, maxLength - 1)}…` : stripped;
}

function ensureGroup(manifest, spec) {
  const key = keyOf(spec);
  const previous = manifest.groups[key] || {};
  const localPath = previous.localPath || localGroupPath(spec);
  const promptChanged = previous.prompt && previous.prompt !== spec.prompt;
  const shouldResetTask = promptChanged || REGENERATE_SUCCESS;
  manifest.groups[key] = {
    ...previous,
    ...spec,
    key,
    model: MODEL,
    localPath,
    ...(shouldResetTask ? {
      taskNo: undefined,
      status: 'PENDING',
      url: undefined,
      errorMessage: undefined,
      createdAt: undefined,
      completedAt: undefined,
      failedAt: undefined,
      promptUpdatedAt: new Date().toISOString(),
    } : {}),
  };
}

async function loadManifest() {
  if (await exists(MANIFEST_PATH)) {
    const data = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
    const groups = Array.isArray(data.groups) ? data.groups : Object.values(data.groups || {});
    return {
      projectCode: data.projectCode || PROJECT_CODE,
      model: data.model || MODEL,
      concurrency: CONCURRENCY,
      groups: Object.fromEntries(groups.map((group) => [keyOf(group), normalizeExistingGroup(group)])),
    };
  }
  return { projectCode: PROJECT_CODE, model: MODEL, concurrency: CONCURRENCY, groups: {} };
}

function normalizeExistingGroup(group) {
  return {
    ...group,
    key: keyOf(group),
    localPath: group.localPath || localGroupPath(group),
  };
}

async function saveManifest(manifest) {
  const sortedGroups = Object.values(manifest.groups).sort(compareGroups);
  const output = { ...manifest, groups: sortedGroups };
  const tempPath = `${MANIFEST_PATH}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  await rename(tempPath, MANIFEST_PATH);
  manifest.groups = Object.fromEntries(sortedGroups.map((group) => [keyOf(group), group]));
}

let submitWindowStart = 0;
let submitWindowCount = 0;

async function acquireSubmitSlot() {
  while (true) {
    const now = Date.now();
    if (now - submitWindowStart >= 1_000) {
      submitWindowStart = now;
      submitWindowCount = 0;
    }
    if (submitWindowCount < SUBMIT_QPS) {
      submitWindowCount += 1;
      return;
    }
    await sleep(1_000 - (now - submitWindowStart));
  }
}

async function waitForTask(client, group) {
  const deadline = Date.now() + TIMEOUT_MS;
  let lastTask;
  while (Date.now() < deadline) {
    try {
      lastTask = await retry(() => client.queryTask(group.taskNo), `query ${group.episode}-${group.group}`);
    } catch (error) {
      if (isContinuableTaskError(error.message)) {
        return {
          pending: true,
          status: 'query_retry_later',
          errorMessage: error.message,
          progress: lastTask?.progress ?? lastTask?.data?.progress,
          task: lastTask,
        };
      }
      throw error;
    }
    const status = extractStatus(lastTask);
    const progress = lastTask?.progress ?? lastTask?.data?.progress;
    console.error(`${group.episode}-${group.group} ${group.taskNo}: ${status || 'pending'} ${progress ?? ''}`);
    if (['success', 'succeeded', 'completed', 'done'].includes(status)) return lastTask;
    if (['timeout', 'timedout', 'timed_out'].includes(status)) {
      return {
        pending: true,
        status,
        errorMessage: lastTask.errorMessage || lastTask?.data?.errorMessage || lastTask?.msg || `status=${status}`,
        progress,
        task: lastTask,
      };
    }
    if (['failed', 'failure', 'error', 'cancelled', 'canceled'].includes(status)) {
      return {
        failed: true,
        task: lastTask,
        errorMessage: lastTask.errorMessage || lastTask?.data?.errorMessage || lastTask?.msg || `status=${status}`,
      };
    }
    await sleep(POLL_INTERVAL_MS);
  }
  return {
    pending: true,
    status: extractStatus(lastTask),
    progress: lastTask?.progress ?? lastTask?.data?.progress,
    task: lastTask,
  };
}

function isContinuableTaskError(message) {
  return /Throttling\.RateQuota|rate limit|任务执行超时|query.*timeout|timeout/i.test(String(message || ''));
}

async function downloadFile(url, dest) {
  await mkdir(path.dirname(dest), { recursive: true });
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed ${response.status} ${response.statusText}: ${url}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  await writeFile(dest, bytes);
}

async function retry(fn, label, attempts = 5) {
  let last;
  for (let index = 1; index <= attempts; index += 1) {
    try {
      return await fn();
    } catch (error) {
      last = error;
      console.error(`${label} failed attempt ${index}/${attempts}: ${error.message}`);
      if (index < attempts) await sleep(1_000 * index);
    }
  }
  throw last;
}

async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await mapper(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function localGroupPath(group) {
  return path.join(OUT_DIR, group.episode.toLowerCase(), 'groups', `${group.group}.mp4`);
}

function keyOf(group) {
  return `${group.episode}-${group.group}`;
}

function compareGroups(a, b) {
  const episodeOrder = a.episode.localeCompare(b.episode);
  if (episodeOrder !== 0) return episodeOrder;
  return a.group.localeCompare(b.group);
}

async function processInBatches(items, batchSize, handler) {
  for (let index = 0; index < items.length; index += batchSize) {
    const batch = items.slice(index, index + batchSize);
    await handler(batch, index / batchSize);
  }
}

async function exists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error.message, stack: error.stack }, null, 2));
  process.exit(1);
});
