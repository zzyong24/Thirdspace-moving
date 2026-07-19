#!/usr/bin/env node
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { ShotFunOpenApiClient, extractResultUrls, extractStatus } from '../core/api-client.js';
import { generateVideo } from '../services/image-to-video-service.js';

const PROJECT_CODE = 'kids-talkshow-0106';
const MODEL = 'sd2.0-fast-720p';
const OUT_DIR = path.resolve('shotfun-output/projects/kids-talkshow-0106-sd2-batch');
const CLIP_DIR = path.join(OUT_DIR, 'clips');
const PROMPT_DIR = path.join(OUT_DIR, 'prompts');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');
const CONCURRENCY = Number(process.env.SHOTFUN_CONCURRENCY || 50);
const TIMEOUT_MS = Number(process.env.SHOTFUN_TIMEOUT_MS || 1_800_000);
const POLL_INTERVAL_MS = Number(process.env.SHOTFUN_POLL_INTERVAL_MS || 10_000);

const SPECS = [
  {
    id: '01-01',
    source: '01',
    label: 'like-me',
    durationSeconds: 12,
    confidence: 'high',
    sourcePath: 'shotfun-output/projects/kids-talkshow-source01-regen/runs/video-d8557a86/videos/video-01.mp4',
    prompt: [
      '12-second real-person TV studio kids talk-show, vertical 9:16, warm amber stage lights, realistic live audience, synchronized natural audio, no subtitles, no on-screen text.',
      'Host in a dark blazer leans in with a handheld microphone toward a toddler girl seated on a couch.',
      'Beat 1: host smiles and asks in English, "Who do you like more, your mom or your dad?"',
      'Beat 2: child thinks seriously, points to herself, and says, "I like... me."',
      'Beat 3: host reacts with amused surprise, "You like me?"',
      'Beat 4: child confidently repeats, "Yes, I like me."',
      'Audience laughter grows at the end.',
    ].join(' '),
  },
  {
    id: '02-01',
    source: '02',
    label: 'simple-things',
    durationSeconds: 11,
    confidence: 'high',
    prompt: [
      '11-second real-person studio kids talk-show, vertical 9:16, realistic warm stage lighting, synced English dialogue, no subtitles, no on-screen text.',
      'Host interviews a toddler girl in a pink sweater on a couch.',
      'Beat 1: host asks, "Who makes simple things complicated?"',
      'Beat 2: child answers, "Mom."',
      'Beat 3: host asks, "How?"',
      'Beat 4: child says with total certainty, "She asks five questions at the same time."',
      'Host breaks into laughter.',
    ].join(' '),
  },
  {
    id: '02-02',
    source: '02',
    label: 'secret-to-success',
    durationSeconds: 9,
    confidence: 'high',
    prompt: [
      '9-second real-person studio kids talk-show, vertical 9:16, realistic talk-show set, synced English dialogue, no subtitles.',
      'Host speaks with a toddler boy seated in a chair.',
      'Host asks, "What\'s your secret to success in life?"',
      'Child calmly replies, "I don\'t argue with people who don\'t want to listen. I just tell them they\'re right."',
      'Host laughs, "That\'s ridiculous."',
      'Child instantly answers, "You\'re right."',
      'Audience bursts out laughing.',
    ].join(' '),
  },
  {
    id: '02-03',
    source: '02',
    label: 'sleeping-five-more-minutes',
    durationSeconds: 5,
    confidence: 'low',
    notes: 'OCR only recovered the premise of a sleepy child and a "Five more minutes" style punchline.',
    prompt: [
      '5-second real-person studio kids talk-show, vertical 9:16, realistic live set, synced English dialogue, no subtitles.',
      'A sleepy toddler slumps in the chair while the host gently asks, "Are you sleeping already?"',
      'Without fully opening their eyes, the child mumbles, "Five more minutes."',
      'Quick host reaction and audience laugh.',
    ].join(' '),
  },
  {
    id: '02-04',
    source: '02',
    label: 'mirror-freshener',
    durationSeconds: 9,
    confidence: 'low',
    notes: 'OCR only exposed the words "mirror" and "freshener"; prompt preserves the premise rather than claiming verbatim recovery.',
    prompt: [
      '9-second real-person studio kids talk-show, vertical 9:16, realistic host-and-child setup, synced English dialogue, no subtitles.',
      'Host speaks with a small blond boy.',
      'Beat 1: host asks in English, "How does your mom clean the mirror?"',
      'Beat 2: child matter-of-factly replies, "She just sprays mirror freshener."',
      'Beat 3: host pauses, confused but amused, and the audience laughs hard.',
    ].join(' '),
  },
  {
    id: '02-05',
    source: '02',
    label: 'dad-after-work-sits',
    durationSeconds: 9,
    confidence: 'low',
    notes: 'OCR only made the ending premise stable: dad comes home from work and sits down.',
    prompt: [
      '9-second real-person studio kids talk-show, vertical 9:16, realistic audience and talk-show lighting, synced English dialogue, no subtitles.',
      'Host talks to a small boy with a serious face.',
      'Beat 1: host asks, "What does Daddy do after work?"',
      'Beat 2: child answers after a pause, "He sits."',
      'Beat 3: host asks, "And then?"',
      'Beat 4: child repeats dryly, "He still sits."',
      'Host and audience crack up.',
    ].join(' '),
  },
  {
    id: '03-01',
    source: '03',
    label: 'mommy-says-ok',
    durationSeconds: 10,
    confidence: 'high',
    prompt: [
      '10-second real-person studio kids talk-show, vertical 9:16, warm stage lights, synced English dialogue, no subtitles.',
      'Host asks a child, "So you mean you gotta ask Mommy before you do anything?"',
      'Child says, "Even Daddy."',
      'Then the child adds proudly, "Daddy can\'t do anything unless Mommy says, okay."',
      'Host laughs as the audience reacts.',
    ].join(' '),
  },
  {
    id: '03-02',
    source: '03',
    label: 'scared-of-mommy',
    durationSeconds: 13,
    confidence: 'high',
    prompt: [
      '13-second real-person studio kids talk-show, vertical 9:16, realistic late-night TV set, synced English dialogue, no subtitles.',
      'Host asks, "Are you scared of Daddy?" then follows with, "How about Mommy?"',
      'Child hesitates and says, "Daddy told me to."',
      'Host leans in: "Now wait, why Mommy?"',
      'Child delivers the punchline: "Actually, he is scared of Mommy too."',
      'Audience laughter and host reaction.',
    ].join(' '),
  },
  {
    id: '03-03',
    source: '03',
    label: 'babies-amazon',
    durationSeconds: 5,
    confidence: 'high',
    notes: 'The original beat is very short; padded to the model minimum while preserving the same joke.',
    prompt: [
      '5-second real-person studio kids talk-show, vertical 9:16, synced English dialogue, no subtitles.',
      'Host asks, "Where do babies come from?"',
      'Child answers instantly, "Babies come from Amazon."',
      'Host freezes for a beat while the audience laughs.',
    ].join(' '),
  },
  {
    id: '03-04',
    source: '03',
    label: 'delivery-online',
    durationSeconds: 13,
    confidence: 'high',
    prompt: [
      '13-second real-person studio kids talk-show, vertical 9:16, realistic talk-show staging, synced English dialogue, no subtitles.',
      'Child explains very seriously, "My mommy said delivery was coming, then she came home with my baby brother."',
      'Host asks, "So same place?"',
      'Child clarifies, "They get ordered online."',
      'Host repeats in disbelief, "Ordered online?"',
      'Audience erupts laughing.',
    ].join(' '),
  },
  {
    id: '03-05',
    source: '03',
    label: 'mommy-already-mad',
    durationSeconds: 14,
    confidence: 'high',
    prompt: [
      '14-second real-person studio kids talk-show, vertical 9:16, warm talk-show set, synced English dialogue, no subtitles.',
      'Host asks, "What\'s the fastest way Mommy gets upset?"',
      'Child says, "It\'s always Daddy."',
      'The child continues, "He just says this and Mommy\'s already mad."',
      'Host says, "So he didn\'t even do anything yet?"',
      'Child answers, "Mommy already knows. Daddy has that talent."',
      'Big audience laugh.',
    ].join(' '),
  },
  {
    id: '03-06',
    source: '03',
    label: 'daddy-hero',
    durationSeconds: 12,
    confidence: 'high',
    prompt: [
      '12-second real-person studio kids talk-show, vertical 9:16, realistic studio audience, synced English dialogue, no subtitles.',
      'Host asks, "So why is Daddy always tired?"',
      'Child replies, "Because he works a lot."',
      'Then the child adds with admiration, "Heroes come home tired. My daddy is a hero. Mom told me."',
      'Host melts and the audience laughs warmly.',
    ].join(' '),
  },
  {
    id: '03-07',
    source: '03',
    label: 'grandma-pays-dividends',
    durationSeconds: 14,
    confidence: 'high',
    prompt: [
      '14-second real-person studio kids talk-show, vertical 9:16, realistic live audience, synced English dialogue, no subtitles.',
      'Host asks, "Okay, be honest with me, who owns your heart the most?"',
      'Child answers, "Grandma."',
      'Host laughs and says, "You gotta explain that one to me."',
      'Child explains, "Daddy shares money with Mommy and not with me."',
      'Host laughs, "Grandma pays dividends."',
    ].join(' '),
  },
  {
    id: '03-08',
    source: '03',
    label: 'wife-upset-ice-cream',
    durationSeconds: 14,
    confidence: 'medium',
    prompt: [
      '14-second real-person studio kids talk-show, vertical 9:16, realistic stage talk-show, synced English dialogue, no subtitles.',
      'Host asks, "What should a husband do when his wife is upset?"',
      'Child answers like a tiny expert: "Stop talking immediately. Just listen. Your face should say, I\'m learning. After that, a long hug. Then ice cream."',
      'Host fights laughter while the audience roars.',
    ].join(' '),
  },
  {
    id: '04-01',
    source: '04',
    label: 'take-care-of-your-wife',
    durationSeconds: 15,
    confidence: 'high',
    prompt: [
      '15-second real-person home vertical smartphone video, not a TV set, natural room lighting, realistic father and young child, synced English dialogue, no subtitles, no on-screen text.',
      'A little child seriously lectures their seated dad in a living room.',
      'Child says, "Daddy, why were you fighting with Mommy last night? I heard Mommy crying."',
      'The child keeps going: "You\'re a big man. You have to take care of your wife, okay?"',
      'Dad softens and answers, "You\'re right. You\'re absolutely right."',
      'Tender, funny, unscripted family energy.',
    ].join(' '),
  },
  {
    id: '05-01',
    source: '05',
    label: 'family-secrets',
    durationSeconds: 8,
    confidence: 'high',
    prompt: [
      '8-second real-person studio kids talk-show, vertical 9:16, synced English dialogue, no subtitles.',
      'Host asks, "Do you know any family secrets?"',
      'Child says, "Yes."',
      'Host asks, "Can you tell us one?"',
      'Child replies, "No."',
      'When the host asks why, the child says, "Because it\'s a secret. Why would I tell?"',
      'Audience laughter.',
    ].join(' '),
  },
  {
    id: '05-02',
    source: '05',
    label: 'school-confusing',
    durationSeconds: 7,
    confidence: 'high',
    prompt: [
      '7-second real-person studio kids talk-show, vertical 9:16, synced English dialogue, no subtitles.',
      'Host asks, "How was school?"',
      'Child answers, "Confusing."',
      'Host asks, "Why?"',
      'Child says, "Teacher kept asking questions. We already knew."',
      'Quick host laugh.',
    ].join(' '),
  },
  {
    id: '05-03',
    source: '05',
    label: 'homework-answers',
    durationSeconds: 8,
    confidence: 'high',
    prompt: [
      '8-second real-person studio kids talk-show, vertical 9:16, synced English dialogue, no subtitles.',
      'Host asks, "Do you like homework?"',
      'Child says, "No."',
      'Host asks, "Why not?"',
      'Child answers, "Teacher already knows the answers. Then why would I do that?"',
      'Audience laughter.',
    ].join(' '),
  },
  {
    id: '06-01',
    source: '06',
    label: 'daddy-cooks-best',
    durationSeconds: 8,
    confidence: 'high',
    prompt: [
      '8-second real-person studio kids talk-show, vertical 9:16, realistic studio audience, synced English dialogue, no subtitles.',
      'Host asks, "Who cooks the best at home?"',
      'Child answers proudly, "Daddy, really."',
      'Then the child exposes the truth: "When Daddy cooks, Mommy already orders food online."',
      'Host and audience laugh hard.',
    ].join(' '),
  },
];

async function main() {
  await mkdir(CLIP_DIR, { recursive: true });
  await mkdir(PROMPT_DIR, { recursive: true });
  const manifest = await loadManifest();

  for (const spec of SPECS) {
    ensureClip(manifest, spec);
    await writePrompt(spec);
  }
  await saveManifest(manifest);

  for (const spec of SPECS.filter((item) => item.sourcePath)) {
    const clip = manifest.clips[spec.id];
    const finalPath = path.join(CLIP_DIR, `${spec.id}_${spec.label}.mp4`);
    if (!(await exists(finalPath))) {
      await copyFile(path.resolve(spec.sourcePath), finalPath);
    }
    Object.assign(clip, {
      status: 'SUCCESS',
      finalPath,
      reusedExisting: true,
      completedAt: new Date().toISOString(),
    });
  }
  await saveManifest(manifest);

  const createTargets = SPECS.filter((spec) => !spec.sourcePath && !manifest.clips[spec.id].taskNo);
  await mapLimit(createTargets, CONCURRENCY, async (spec) => {
    const clip = manifest.clips[spec.id];
    try {
      const task = await retry(() => generateVideo({
        projectCode: PROJECT_CODE,
        model: MODEL,
        aspectRatio: '9:16',
        durationSeconds: spec.durationSeconds,
        generateAudio: true,
        prompt: spec.prompt,
        wait: false,
      }), `create ${spec.id}`);
      Object.assign(clip, {
        taskNo: task.taskNo,
        status: 'CREATED',
        createdAt: new Date().toISOString(),
      });
      await saveManifest(manifest);
      console.error(`created ${spec.id}: ${task.taskNo}`);
    } catch (error) {
      Object.assign(clip, {
        status: 'FAILED_CREATE',
        error: error.message,
        failedAt: new Date().toISOString(),
      });
      await saveManifest(manifest);
      console.error(`failed create ${spec.id}: ${error.message}`);
    }
  });

  const pollTargets = Object.values(manifest.clips)
    .filter((clip) => clip.taskNo && clip.status !== 'SUCCESS');
  const client = new ShotFunOpenApiClient({ timeoutMs: TIMEOUT_MS, pollIntervalMs: POLL_INTERVAL_MS });
  await mapLimit(pollTargets, CONCURRENCY, async (clip) => {
    try {
      const task = await waitForTask(client, clip);
      const urls = extractResultUrls(task);
      if (!urls.length) throw new Error(`${clip.id} completed without result URL`);
      const finalPath = path.join(CLIP_DIR, `${clip.id}_${clip.label}.mp4`);
      await retry(() => downloadFile(urls[0], finalPath), `download ${clip.id}`);
      Object.assign(manifest.clips[clip.id], {
        status: 'SUCCESS',
        url: urls[0],
        finalPath,
        completedAt: new Date().toISOString(),
      });
      await saveManifest(manifest);
      console.error(`completed ${clip.id}: ${finalPath}`);
    } catch (error) {
      Object.assign(manifest.clips[clip.id], {
        status: 'FAILED',
        error: error.message,
        failedAt: new Date().toISOString(),
      });
      await saveManifest(manifest);
      console.error(`failed ${clip.id}: ${error.message}`);
    }
  });

  manifest.clips = sortClipMap(manifest.clips);
  await saveManifest(manifest);
  const failed = Object.values(manifest.clips).filter((clip) => clip.status !== 'SUCCESS');
  console.log(JSON.stringify({
    ok: failed.length === 0,
    manifest: MANIFEST_PATH,
    clips: Object.values(manifest.clips),
    failedCount: failed.length,
  }, null, 2));
}

function ensureClip(manifest, spec) {
  manifest.clips[spec.id] ||= {
    id: spec.id,
    source: spec.source,
    label: spec.label,
    model: MODEL,
    durationSeconds: spec.durationSeconds,
    confidence: spec.confidence,
    notes: spec.notes || '',
    promptFile: path.join(PROMPT_DIR, `${spec.id}_${spec.label}.txt`),
  };
}

async function writePrompt(spec) {
  const promptPath = path.join(PROMPT_DIR, `${spec.id}_${spec.label}.txt`);
  await writeFile(promptPath, `${spec.prompt}\n`, 'utf8');
}

async function loadManifest() {
  if (await exists(MANIFEST_PATH)) {
    const data = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
    if (Array.isArray(data.clips)) {
      data.clips = Object.fromEntries(data.clips.map((clip) => [clip.id, clip]));
    }
    data.clips ||= {};
    return data;
  }
  return {
    projectCode: PROJECT_CODE,
    model: MODEL,
    concurrency: CONCURRENCY,
    createdAt: new Date().toISOString(),
    clips: {},
  };
}

async function saveManifest(manifest) {
  const output = {
    ...manifest,
    clips: Object.values(sortClipMap(manifest.clips)),
  };
  await writeFile(MANIFEST_PATH, JSON.stringify(output, null, 2));
  manifest.clips = Object.fromEntries(output.clips.map((clip) => [clip.id, clip]));
}

function sortClipMap(clips) {
  return Object.fromEntries(
    Object.values(clips)
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((clip) => [clip.id, clip]),
  );
}

async function waitForTask(client, clip) {
  const deadline = Date.now() + TIMEOUT_MS;
  let lastTask;
  while (Date.now() < deadline) {
    lastTask = await retry(() => client.queryTask(clip.taskNo), `query ${clip.id}`);
    const status = extractStatus(lastTask);
    const progress = lastTask?.progress ?? lastTask?.data?.progress;
    console.error(`${clip.id} ${clip.taskNo}: ${status || 'pending'} ${progress ?? ''}`);
    if (['success', 'succeeded', 'completed', 'done'].includes(status)) return lastTask;
    if (['failed', 'failure', 'error', 'cancelled', 'canceled', 'timeout'].includes(status)) {
      throw new Error(`Task ${clip.taskNo} failed with status=${status}: ${lastTask.errorMessage || 'no error message'}`);
    }
    await sleep(POLL_INTERVAL_MS);
  }
  throw new Error(`${clip.id} ${clip.taskNo} still not complete after ${TIMEOUT_MS}ms`);
}

async function downloadFile(url, dest) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed ${response.status} ${response.statusText}: ${url}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  await writeFile(dest, bytes);
}

async function retry(fn, label, attempts = 5) {
  let lastError;
  for (let index = 1; index <= attempts; index += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      console.error(`${label} failed attempt ${index}/${attempts}: ${error.message}`);
      if (index < attempts) await sleep(1_000 * index);
    }
  }
  throw lastError;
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
