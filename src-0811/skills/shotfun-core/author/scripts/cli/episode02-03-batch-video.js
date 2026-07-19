#!/usr/bin/env node
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { ShotFunOpenApiClient, extractResultUrls, extractStatus } from '../core/api-client.js';
import { generateVideo } from '../services/image-to-video-service.js';

const PROJECT_CODE = 'us-story-ep2-3';
const MODEL = 'happy-horse-720p';
const OUT_DIR = path.resolve('shotfun-output/projects/us-story-ep2-3/final');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');
const CONCURRENCY = Number(process.env.SHOTFUN_CONCURRENCY || 50);
const TIMEOUT_MS = Number(process.env.SHOTFUN_TIMEOUT_MS || 1_800_000);
const POLL_INTERVAL_MS = Number(process.env.SHOTFUN_POLL_INTERVAL_MS || 10_000);
const RETRY_FAILED = process.env.SHOTFUN_RETRY_FAILED === '1';

const refs = {
  edward: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/15/642a1243f23f47798665352b6dc174dd.png',
  martha: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/15/bf6e4ad245c44f098d8944360811c0cc.png',
  william: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/15/a3b8f1d6e8cd4429a6bbf48192b95899.png',
  captain: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/17/7c1e7cb5c9ed415286785c4533128915.png',
  elder: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/17/3d92d75d79b44110bb19602a9374c492.png',
  servant: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/17/eef2332df1b34b42b77ac5b2301519a1.png',
  taho: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/17/84286e57ecaf4b4197c9d21085c72651.png',
  samo: 'https://shotfuns.oss-cn-wulanchabu.aliyuncs.com/2026/05/26/17/839373036d9343d197fff68097ea97ba.png',
};

const style = '15-second cinematic historical drama with synchronized natural audio, 17th century realistic period detail, low saturation, restrained acting, no subtitles, no on-screen text, no modern objects.';

const groupSpecs = [
  {
    episode: 'EP2',
    group: 'G01',
    title: '风暴中的船舱',
    prompt: `EP2-G01, ${style} Inside a storm-tossed 17th century wooden ship at night. Barrels roll, passengers are sick, Martha holds William close while Edward braces cargo. Captain shouts for everyone to hold on. Audio: storm wind, creaking hull, vomiting, strained wood, urgent captain voice.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.captain],
  },
  {
    episode: 'EP2',
    group: 'G02',
    title: '偏离航线',
    prompt: `EP2-G02, ${style} Daylight inside the same cramped ship cabin after the storm. The captain announces they have drifted off course. Thomas the indentured servant steps forward and challenges the hierarchy. Edward answers by proposing they write a shared agreement. Audio: ship creaks, muted argument, tense room tone.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.servant, refs.captain],
  },
  {
    episode: 'EP2',
    group: 'G03',
    title: '签署公约',
    prompt: `EP2-G03, ${style} Same ship cabin at dusk. The group gathers around a rough wooden table and signs the compact. Thomas hesitates, Martha says winter will not only freeze masters, then Thomas signs. End on William watching the feather pen. Audio: quill scratching, low voices, ship movement.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.servant, refs.captain, refs.elder],
  },
  {
    episode: 'EP2',
    group: 'G04',
    title: '纸上的共同体',
    prompt: `EP2-G04, ${style} Close views inside a dim Mayflower cabin: rough paper covered with signatures, ink drying, weary men and women surrounding the table. Edward holds William's shoulder while the elder lifts the compact and speaks solemnly. Thomas listens, no longer outside the circle. Audio: quill, wood creak, low solemn voices, sea outside.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.servant, refs.elder],
  },
  {
    episode: 'EP2',
    group: 'G05',
    title: '甲板上的寒岸',
    prompt: `EP2-G05, ${style} On the deck of a 17th century wooden sailing ship in cold grey daylight. Passengers climb up from below deck and see a bleak unfamiliar coastline, pine forest, icy surf. William grips the rail, Martha pulls her shawl tighter, Edward looks from the signed paper toward the shore. Audio: cold wind, waves, rigging, quiet awe.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.captain],
  },
  {
    episode: 'EP2',
    group: 'G06',
    title: '谁负责活下去',
    prompt: `EP2-G06, ${style} Back in the ship cabin. Men argue over who will build shelters first, who guards supplies, who obeys orders. Martha interrupts by placing a small food ration and seed pouch on the table, grounding the argument in survival. Edward and Thomas exchange a tense but respectful look. Audio: overlapping argument, wooden cups, ship ambience.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.servant, refs.elder],
  },
  {
    episode: 'EP2',
    group: 'G07',
    title: '多数人的承诺',
    prompt: `EP2-G07, ${style} The elder explains majority agreement to tired passengers in the Mayflower cabin. Some nod, some resist. Thomas asks if a poor servant's voice counts the same; Edward answers that the winter will test every promise. William watches adults discovering self-government. Audio: low debate, ship rocking, distant gulls.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.servant, refs.elder],
  },
  {
    episode: 'EP2',
    group: 'G08',
    title: '上岸前夜',
    prompt: `EP2-G08, ${style} Night before landing. Inside cramped bunks of the Mayflower, passengers sleep badly. Martha checks William's blanket, Edward reads silently from a worn Bible, Thomas repairs a rope by lamplight. Outside the porthole, a black cold shoreline waits. Audio: quiet breathing, creaking hull, small lamp flame, distant waves.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.servant],
  },
  {
    episode: 'EP2',
    group: 'G09',
    title: '小船下水',
    prompt: `EP2-G09, ${style} Cold morning on the Mayflower deck. Sailors lower a small boat toward choppy water. Edward helps carry tools, Martha holds the seed pouch, William tries to see over adults. The captain points toward the icy landing place. Audio: pulleys, rope strain, waves slapping wood, wind.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.captain],
  },
  {
    episode: 'EP2',
    group: 'G10',
    title: '第一步',
    prompt: `EP2-G10, ${style} A small landing boat reaches a rocky cold shore. Boots step into shallow water, hands pass tools and bundles. Edward steadies William as he steps onto the new land. Martha looks back at the ship, then forward to the forest. Audio: surf, wet stones, people straining, gulls, cold wind.`,
    imageUrls: [refs.edward, refs.martha, refs.william],
  },
  {
    episode: 'EP2',
    group: 'G11',
    title: '荒野的审判',
    prompt: `EP2-G11, ${style} On the bleak New England shore, settlers stand small before forest and winter sky. The signed compact is folded into a coat while axes and shovels are lifted. William opens a tiny blank notebook but has no words yet. Audio: wind through pines, waves, muted footsteps, distant hammering begins.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.elder],
  },
  {
    episode: 'EP2',
    group: 'G12',
    title: '明天上岸',
    prompt: `EP2-G12, ${style} Dusk on the shoreline and ship. The Mayflower rests offshore as settlers prepare fires near the landing place. The elder says tomorrow they go fully ashore. William sees dark trees moving in the wind, hinting at unseen people beyond the forest. Audio: small fire crackle, sea wind, distant forest sounds, restrained music.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.elder],
  },
  {
    episode: 'EP3',
    group: 'G01',
    title: '雪中的定居点',
    prompt: `EP3-G01, ${style} Snowy early morning at the tiny Plymouth settlement. Martha covers a sick settler with a blanket while William carries firewood and notices a figure near the trees. Men raise their muskets. Taho, a Wampanoag hunter, stands at the forest edge with a spear. Audio: winter wind, distant birds, anxious breaths.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.taho],
  },
  {
    episode: 'EP3',
    group: 'G02',
    title: '翻译出现',
    prompt: `EP3-G02, ${style} Forest edge in daylight. Samo appears as interpreter and lowers the tension. He teaches William how to use fish to fertilize corn. Martha speaks with calm respect to Taho. The mood is cautious but not hostile. Audio: light wind, footsteps on snow, quiet dialogue.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.taho, refs.samo],
  },
  {
    episode: 'EP3',
    group: 'G03',
    title: '朋友知道何时停下',
    prompt: `EP3-G03, ${style} At dusk in the cornfield, William offers a small piece of bread to Taho. Taho takes it, then points toward the land. William asks if they will always be friends. Taho replies that friends know when to stop. End on young corn shoots emerging from soil. Audio: soft wind, quiet dialogue.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.taho],
  },
  {
    episode: 'EP3',
    group: 'G04',
    title: '第一个冬天',
    prompt: `EP3-G04, ${style} Inside a crude Plymouth hut during winter. Sick settlers lie under rough blankets, breath visible in cold air. Martha gives water to a feverish woman while Edward splits thin firewood. William silently counts the empty places near the fire. Audio: coughs, winter wind through gaps, fire crackle, subdued sorrow.`,
    imageUrls: [refs.edward, refs.martha, refs.william],
  },
  {
    episode: 'EP3',
    group: 'G05',
    title: '举枪与长矛',
    prompt: `EP3-G05, ${style} Outside the snowy settlement, armed settlers form a nervous line with old muskets. Across the open ground, Taho stands still at the forest edge, spear down but ready. William sees fear on both sides. Martha tells the men not to fire. Audio: snow crunch, tense breathing, musket metal, wind.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.taho],
  },
  {
    episode: 'EP3',
    group: 'G06',
    title: '不是空地',
    prompt: `EP3-G06, ${style} Samo stands between settlers and Wampanoag visitors, translating with careful gestures. Taho points to the village site, paths, river, and hunting ground, showing this land already has memory. Edward listens uneasily. William studies footprints in snow leading in both directions. Audio: careful voices, wind, distant water.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.taho, refs.samo],
  },
  {
    episode: 'EP3',
    group: 'G07',
    title: '土地教种子',
    prompt: `EP3-G07, ${style} Spring thaw near Plymouth. Samo and Taho show William and Martha how to place fish with corn seed in small mounds. Martha opens her old seed pouch but realizes English seeds are not enough here. The mood is practical, cautious cooperation. Audio: wet soil, birds, quiet instruction, soft wind.`,
    imageUrls: [refs.martha, refs.william, refs.taho, refs.samo],
  },
  {
    episode: 'EP3',
    group: 'G08',
    title: '一小块面包',
    prompt: `EP3-G08, ${style} Dusk beside a small cornfield. William breaks off a small piece of bread and offers it to Taho with both hands. Taho studies him, accepts it without smiling, then gives William a kernel of corn. Martha watches, hopeful but guarded. Audio: soft wind, cloth movement, quiet exchange.`,
    imageUrls: [refs.martha, refs.william, refs.taho],
  },
  {
    episode: 'EP3',
    group: 'G09',
    title: '救命的帮助',
    prompt: `EP3-G09, ${style} Montage-like continuous scene: settlers learn to mend fishing nets, plant corn, and carry water while Wampanoag visitors observe and occasionally correct them. Edward offers thanks, but Taho remains cautious. William writes a few words in his notebook. Audio: work sounds, water, birds, low voices.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.taho, refs.samo],
  },
  {
    episode: 'EP3',
    group: 'G10',
    title: '两个家门口',
    prompt: `EP3-G10, ${style} Wampanoag camp at evening. Taho sits with Samo and looks toward distant smoke from Plymouth. Families prepare food around fire. The scene shows this is their home, not background. Samo speaks quietly about strangers who are hungry now but may want more later. Audio: campfire, night insects, low conversation.`,
    imageUrls: [refs.taho, refs.samo],
  },
  {
    episode: 'EP3',
    group: 'G11',
    title: '会一直做朋友吗',
    prompt: `EP3-G11, ${style} William and Taho stand at the edge of the cornfield at sunset. Young corn shoots line the soil. William asks if they will always be friends. Taho looks over the land before answering that friends know when to stop. William does not fully understand. Audio: evening wind, soft dialogue, distant settlement sounds.`,
    imageUrls: [refs.william, refs.taho],
  },
  {
    episode: 'EP3',
    group: 'G12',
    title: '土地不会忘记',
    prompt: `EP3-G12, ${style} Close on corn shoots emerging from dark soil, then wider view of Plymouth huts on one side and forest paths on the other. A measuring rope and wooden stake lie unused near the field, hinting future land conflict. William watches silently. Audio: wind in leaves, distant hammer, restrained ominous music.`,
    imageUrls: [refs.edward, refs.martha, refs.william, refs.taho],
  },
];

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  await Promise.all(['ep2', 'ep3'].map((dir) => mkdir(path.join(OUT_DIR, dir, 'groups'), { recursive: true })));

  const manifest = await loadManifest();
  for (const spec of groupSpecs) ensureGroup(manifest, spec);
  await saveManifest(manifest);

  const createTargets = Object.values(manifest.groups)
    .filter((group) => group.prompt && (!group.taskNo || (RETRY_FAILED && group.status === 'FAILED')));
  await mapLimit(createTargets, CONCURRENCY, async (group) => {
    const task = await retry(() => generateVideo({
      projectCode: PROJECT_CODE,
      model: MODEL,
      aspectRatio: '16:9',
      durationSeconds: 15,
      generateAudio: true,
      imageUrls: group.imageUrls.filter(Boolean),
      prompt: group.prompt,
      wait: false,
    }), `create ${group.episode}-${group.group}`);
    Object.assign(manifest.groups[keyOf(group)], {
      taskNo: task.taskNo,
      status: 'CREATED',
      errorMessage: undefined,
      createdAt: new Date().toISOString(),
    });
    await saveManifest(manifest);
    console.error(`created ${group.episode}-${group.group}: ${task.taskNo}`);
  });

  const client = new ShotFunOpenApiClient({ timeoutMs: TIMEOUT_MS, pollIntervalMs: POLL_INTERVAL_MS });
  const pollTargets = Object.values(manifest.groups)
    .filter((group) => group.taskNo && (group.status !== 'SUCCESS' || !group.url));
  await mapLimit(pollTargets, CONCURRENCY, async (group) => {
    const task = await waitForTask(client, group);
    if (task.failed) {
      Object.assign(manifest.groups[keyOf(group)], {
        status: 'FAILED',
        errorMessage: task.errorMessage,
        failedAt: new Date().toISOString(),
      });
      await saveManifest(manifest);
      console.error(`failed ${group.episode}-${group.group}: ${task.errorMessage}`);
      return;
    }
    const urls = extractResultUrls(task);
    if (!urls.length) throw new Error(`${group.episode}-${group.group} completed without result URL`);
    Object.assign(manifest.groups[keyOf(group)], {
      status: 'SUCCESS',
      url: urls[0],
      completedAt: new Date().toISOString(),
    });
    await saveManifest(manifest);
    console.error(`done ${group.episode}-${group.group}: ${urls[0]}`);
  });

  const downloadTargets = Object.values(manifest.groups).filter((group) => group.status === 'SUCCESS' && group.url);
  await mapLimit(downloadTargets, CONCURRENCY, async (group) => {
    const localPath = localGroupPath(group);
    if (!(await exists(localPath))) {
      await retry(() => downloadFile(group.url, localPath), `download ${group.episode}-${group.group}`);
    }
    Object.assign(manifest.groups[keyOf(group)], { localPath });
    await saveManifest(manifest);
  });

  await saveManifest(manifest);
  console.log(JSON.stringify({
    ok: true,
    manifest: MANIFEST_PATH,
    groups: Object.values(manifest.groups).map((group) => ({
      episode: group.episode,
      group: group.group,
      status: group.status,
      taskNo: group.taskNo,
      localPath: group.localPath,
    })),
  }, null, 2));
}

function ensureGroup(manifest, spec) {
  const key = keyOf(spec);
  const previous = manifest.groups[key] || {};
  const localPath = previous.localPath || previous.finalPath || localGroupPath(spec);
  manifest.groups[key] = {
    ...spec,
    ...previous,
    key,
    model: MODEL,
    localPath,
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
    localPath: group.localPath || group.finalPath || localGroupPath(group),
  };
}

async function saveManifest(manifest) {
  const sortedGroups = Object.values(manifest.groups).sort(compareGroups);
  const output = { ...manifest, groups: sortedGroups };
  await writeFile(MANIFEST_PATH, JSON.stringify(output, null, 2));
  manifest.groups = Object.fromEntries(sortedGroups.map((group) => [keyOf(group), group]));
}

async function waitForTask(client, group) {
  const deadline = Date.now() + TIMEOUT_MS;
  let lastTask;
  while (Date.now() < deadline) {
    lastTask = await retry(() => client.queryTask(group.taskNo), `query ${group.episode}-${group.group}`);
    const status = extractStatus(lastTask);
    const progress = lastTask?.progress ?? lastTask?.data?.progress;
    console.error(`${group.episode}-${group.group} ${group.taskNo}: ${status || 'pending'} ${progress ?? ''}`);
    if (['success', 'succeeded', 'completed', 'done'].includes(status)) return lastTask;
    if (['failed', 'failure', 'error', 'cancelled', 'canceled', 'timeout'].includes(status)) {
      return {
        failed: true,
        task: lastTask,
        errorMessage: lastTask.errorMessage || lastTask?.data?.errorMessage || lastTask?.msg || `status=${status}`,
      };
    }
    await sleep(POLL_INTERVAL_MS);
  }
  throw new Error(`${group.episode}-${group.group} ${group.taskNo} still not complete after ${TIMEOUT_MS}ms; last=${JSON.stringify(lastTask)}`);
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
