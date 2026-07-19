#!/usr/bin/env node
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { ShotFunOpenApiClient, extractResultUrls, extractStatus } from '../core/api-client.js';
import { generateVideo } from '../services/image-to-video-service.js';

const PROJECT_CODE = 'us-story-ep1';
const MODEL = 'happy-horse-720p';
const OUT_DIR = path.resolve('shotfun-output/projects/us-story-ep1/final/episode-01');
const GROUP_DIR = path.join(OUT_DIR, 'groups');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');
const CONCURRENCY = Number(process.env.SHOTFUN_CONCURRENCY || 50);
const TIMEOUT_MS = Number(process.env.SHOTFUN_TIMEOUT_MS || 1_800_000);
const POLL_INTERVAL_MS = Number(process.env.SHOTFUN_POLL_INTERVAL_MS || 10_000);

const refs = {
  edward: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/15/642a1243f23f47798665352b6dc174dd.png',
  martha: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/15/bf6e4ad245c44f098d8944360811c0cc.png',
  william: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/15/a3b8f1d6e8cd4429a6bbf48192b95899.png',
  official: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/15/4bbd2b05a99c43b9aa3fd5b4b911012c.png',
};

const groupSpecs = [
  {
    group: 'G01',
    status: 'SUCCESS',
    taskNo: 'bfbf22664c4f4938ad42b3f109a56ff0',
    sourcePath: 'shotfun-output/projects/us-story-ep1/runs/video-595e12b7/videos/video-01.mp4',
  },
  {
    group: 'G02',
    status: 'SUCCESS',
    taskNo: '51ced5c3636a4461aa1fd2f2383740c2',
    sourcePath: 'shotfun-output/projects/us-story-ep1/runs/video-fafa94f7/videos/video-01.mp4',
  },
  {
    group: 'G03',
    status: 'SUCCESS',
    taskNo: '0701123e88184e4cb2f8fa193bbf41cb',
    sourcePath: 'shotfun-output/projects/us-story-ep1/runs/video-938a12d1/videos/video-01.mp4',
  },
  {
    group: 'G04',
    taskNo: '331f02da58f24af1a17ff5dda06ff9c7',
    prompt: '',
  },
  {
    group: 'G05',
    imageUrls: [refs.edward, refs.martha, refs.william],
    prompt: "G05, 15-second cinematic historical drama with synchronized natural audio. Inside the 17th century cottage at dawn, close-up of a small cloth seed pouch placed beside an old worn Bible inside a wooden chest. Then young William stands near the doorway looking at empty shelves and asks softly in English: 'Is there really freedom across the sea?' Edward stops packing, vulnerable for a moment, and answers: 'I don't know. But there is none left here.' Realistic restrained acting, low saturation, cold dawn light, no subtitles. Audio: soft object sounds, faint wind, quiet child voice, father's restrained reply.",
  },
  {
    group: 'G06',
    taskNo: '1b14e9fbe1a7427ea146b174af95aa10',
    prompt: '',
  },
  {
    group: 'G07',
    imageUrls: [refs.edward, refs.martha, refs.william],
    prompt: "G07, 15-second cinematic historical drama with synchronized natural audio. Puritan family standing in an almost emptied 17th century cottage doorway, cold dawn light pouring in, walls bare, wooden chest packed. Edward, Martha, and young William quietly face the open door, leaving home forever. The image transitions through bright cold light into a foggy English harbor: wooden sailing ship, people carrying luggage, ropes, gulls, sea mist. Audio: quiet room tone, soft wind, distant harbor ambience emerging, gulls, waves, restrained low music, no subtitles.",
  },
  {
    group: 'G08',
    imageUrls: [refs.edward, refs.martha, refs.william],
    prompt: "G08, 15-second cinematic historical drama with synchronized natural audio. Foggy 17th century English harbor. Edward carries a wooden chest, Martha holds young William's hand, the family walks through emigrants and sailors toward a wooden sailing ship. William keeps looking back; Martha notices but does not hurry him. End on close-up of Martha gripping the small cloth seed pouch, her knuckles tense. Audio: harbor workers, ropes, footsteps on wet wood, distant bell, gulls, soft sea wind, no subtitles, no modern sounds.",
  },
  {
    group: 'G09',
    imageUrls: [refs.edward, refs.martha, refs.william, refs.official],
    prompt: "G09, 15-second cinematic historical drama with synchronized natural audio. At the gangplank of a 17th century wooden sailing ship in a foggy English harbor. Young William stops before boarding and asks in English: 'Father, will we ever come back?' Edward looks toward the ship, not the shore, and answers heavily: 'No.' Then Puritan families board the ship while the English official watches silently from far away, neither stopping nor blessing them. Audio: waves grow louder, wooden gangplank creaks, ropes tightening, quiet dialogue, harbor wind, no subtitles.",
  },
  {
    group: 'G10',
    imageUrls: [refs.edward, refs.martha, refs.william],
    prompt: "G10, 15-second cinematic historical drama with synchronized natural audio. On the deck of a 17th century wooden sailing ship, slight natural rocking. Young William stands by the rail looking back at the foggy English shore as houses disappear. Martha places a shawl over his shoulders and says softly in English: 'Look ahead. Not only behind.' William hesitates. Close-up of Edward holding the worn Bible, then the view opens toward sea fog as the ship begins to move. Audio: creaking wood, wind in sailcloth, soft waves, mother's gentle voice, low restrained music, no subtitles.",
  },
  {
    group: 'G11',
    imageUrls: [refs.edward, refs.martha, refs.william],
    prompt: "G11, 15-second cinematic historical drama with synchronized natural audio. Wide shot from shore: a 17th century wooden sailing ship departs a foggy English harbor. Puritan emigrants stand small on deck, the shore recedes, sea mist slowly swallows the ship. The mood is melancholy and vast, low saturation, realistic period detail. End with fog filling the frame and a soft fade toward black. Audio: waves, gulls fading, ropes and sail creaks becoming distant, low music swell, no subtitles, no modern sounds.",
  },
  {
    group: 'G12',
    imageUrls: [refs.edward, refs.martha, refs.william],
    prompt: "G12, 15-second cinematic historical drama with synchronized natural audio, teaser for next episode. A 17th century wooden sailing ship at dusk on darker open sea, gently rocking. Distant storm clouds gather but no full storm yet. Cut inside a dim ship cabin: young William wakes uneasily as the wooden hull groans. The sea grows louder, ropes strain above, first muted thunder far away. Audio: waves increasing, wood creaking, rope strain, child's uneasy breath, distant thunder, no subtitles, no modern sounds.",
  },
];

async function main() {
  await mkdir(GROUP_DIR, { recursive: true });
  const manifest = await loadManifest();

  for (const spec of groupSpecs) {
    ensureGroup(manifest, spec);
  }
  await saveManifest(manifest);

  for (const spec of groupSpecs.filter((item) => item.sourcePath)) {
    const group = manifest.groups[spec.group];
    const finalPath = path.join(GROUP_DIR, `${spec.group}.mp4`);
    if (!(await exists(finalPath))) {
      await copyFile(path.resolve(spec.sourcePath), finalPath);
    }
    Object.assign(group, { status: 'SUCCESS', finalPath, taskNo: spec.taskNo });
  }
  await saveManifest(manifest);

  const createTargets = groupSpecs.filter((spec) => spec.prompt && !manifest.groups[spec.group].taskNo);
  await mapLimit(createTargets, CONCURRENCY, async (spec) => {
    const task = await retry(async () => generateVideo({
      projectCode: PROJECT_CODE,
      model: MODEL,
      aspectRatio: '16:9',
      durationSeconds: 15,
      generateAudio: true,
      imageUrls: spec.imageUrls,
      prompt: spec.prompt,
      wait: false,
    }), `create ${spec.group}`);
    manifest.groups[spec.group].taskNo = task.taskNo;
    manifest.groups[spec.group].status = 'CREATED';
    manifest.groups[spec.group].createdAt = new Date().toISOString();
    await saveManifest(manifest);
    console.error(`created ${spec.group}: ${task.taskNo}`);
  });

  const pollTargets = Object.values(manifest.groups)
    .filter((group) => group.taskNo && group.status !== 'SUCCESS');
  const client = new ShotFunOpenApiClient({ timeoutMs: TIMEOUT_MS, pollIntervalMs: POLL_INTERVAL_MS });
  await mapLimit(pollTargets, CONCURRENCY, async (group) => {
    const task = await waitForTask(client, group);
    const urls = extractResultUrls(task);
    if (!urls.length) throw new Error(`${group.group} completed without result URL`);
    const finalPath = path.join(GROUP_DIR, `${group.group}.mp4`);
    await retry(() => downloadFile(urls[0], finalPath), `download ${group.group}`);
    Object.assign(manifest.groups[group.group], {
      status: 'SUCCESS',
      url: urls[0],
      finalPath,
      completedAt: new Date().toISOString(),
    });
    await saveManifest(manifest);
    console.error(`completed ${group.group}: ${finalPath}`);
  });

  manifest.groups = sortGroupMap(manifest.groups);
  await saveManifest(manifest);
  console.log(JSON.stringify({ ok: true, manifest: MANIFEST_PATH, groups: Object.values(manifest.groups) }, null, 2));
}

function ensureGroup(manifest, spec) {
  manifest.groups[spec.group] ||= { group: spec.group, model: MODEL };
  if (spec.taskNo && !manifest.groups[spec.group].taskNo) manifest.groups[spec.group].taskNo = spec.taskNo;
}

async function loadManifest() {
  if (await exists(MANIFEST_PATH)) {
    const data = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
    if (Array.isArray(data.groups)) {
      data.groups = Object.fromEntries(data.groups.map((group) => [group.group, group]));
    }
    data.groups ||= {};
    return data;
  }
  return {
    projectCode: PROJECT_CODE,
    model: MODEL,
    concurrency: CONCURRENCY,
    groups: {},
  };
}

async function saveManifest(manifest) {
  const output = {
    ...manifest,
    groups: Object.values(sortGroupMap(manifest.groups)),
  };
  await writeFile(MANIFEST_PATH, JSON.stringify(output, null, 2));
  manifest.groups = Object.fromEntries(output.groups.map((group) => [group.group, group]));
}

function sortGroupMap(groups) {
  return Object.fromEntries(Object.values(groups).sort((a, b) => a.group.localeCompare(b.group)).map((group) => [group.group, group]));
}

async function waitForTask(client, group) {
  const deadline = Date.now() + TIMEOUT_MS;
  let lastTask;
  while (Date.now() < deadline) {
    lastTask = await retry(() => client.queryTask(group.taskNo), `query ${group.group}`);
    const status = extractStatus(lastTask);
    const progress = lastTask?.progress ?? lastTask?.data?.progress;
    console.error(`${group.group} ${group.taskNo}: ${status || 'pending'} ${progress ?? ''}`);
    if (['success', 'succeeded', 'completed', 'done'].includes(status)) return lastTask;
    if (['failed', 'failure', 'error', 'cancelled', 'canceled', 'timeout'].includes(status)) {
      throw new Error(`Task ${group.taskNo} failed with status=${status}: ${lastTask.errorMessage || 'no error message'}`);
    }
    await sleep(POLL_INTERVAL_MS);
  }
  throw new Error(`${group.group} ${group.taskNo} still not complete after ${TIMEOUT_MS}ms; last=${JSON.stringify(lastTask)}`);
}

async function downloadFile(url, dest) {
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
