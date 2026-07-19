#!/usr/bin/env node
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { ShotFunOpenApiClient, extractResultUrls, extractStatus } from '../core/api-client.js';
import { generateVideo } from '../services/image-to-video-service.js';

const DEFAULT_MODEL = 'sd2.0-fast-720p';
const DEFAULT_CONCURRENCY = Number(process.env.SHOTFUN_CONCURRENCY || 50);
const DEFAULT_TIMEOUT_MS = Number(process.env.SHOTFUN_TIMEOUT_MS || 1_800_000);
const DEFAULT_POLL_INTERVAL_MS = Number(process.env.SHOTFUN_POLL_INTERVAL_MS || 10_000);

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const spec = JSON.parse(await readFile(options.specFile, 'utf8'));
  validateSpec(spec);

  const model = options.model || spec.model || DEFAULT_MODEL;
  const projectCode = options.projectCode || spec.projectCode || 'default';
  const outputDir = path.resolve(options.outputDir || spec.outputDir || `shotfun-output/projects/${projectCode}`);
  const clipDir = path.join(outputDir, 'clips');
  const promptDir = path.join(outputDir, 'prompts');
  const manifestPath = path.join(outputDir, 'manifest.json');
  const concurrency = Number(options.concurrency || spec.concurrency || DEFAULT_CONCURRENCY);
  const timeoutMs = Number(options.timeoutMs || spec.timeoutMs || DEFAULT_TIMEOUT_MS);
  const pollIntervalMs = Number(options.pollIntervalMs || spec.pollIntervalMs || DEFAULT_POLL_INTERVAL_MS);

  await mkdir(clipDir, { recursive: true });
  await mkdir(promptDir, { recursive: true });

  const manifest = await loadManifest({ manifestPath, projectCode, model, concurrency, specFile: options.specFile });
  for (const clip of spec.clips) {
    ensureClip(manifest, clip, { promptDir, model });
    await writePrompt(promptDir, clip);
  }
  await saveManifest(manifestPath, manifest);

  const createTargets = spec.clips.filter((clip) => {
    const existing = manifest.clips[clip.id];
    return !clip.sourcePath && existing.status !== 'SUCCESS' && !existing.taskNo;
  });

  await mapLimit(createTargets, concurrency, async (clip) => {
    try {
      const result = await retry(() => generateVideo({
        projectCode,
        model,
        aspectRatio: clip.aspectRatio || spec.aspectRatio || '9:16',
        durationSeconds: Number(clip.durationSeconds),
        generateAudio: clip.generateAudio ?? spec.generateAudio ?? true,
        prompt: clip.prompt,
        wait: false,
      }), `create ${clip.id}`);
      Object.assign(manifest.clips[clip.id], {
        taskNo: result.taskNo,
        status: 'CREATED',
        createdAt: new Date().toISOString(),
      });
      await saveManifest(manifestPath, manifest);
      console.error(`created ${clip.id}: ${result.taskNo}`);
    } catch (error) {
      Object.assign(manifest.clips[clip.id], {
        status: 'FAILED_CREATE',
        error: error.message,
        failedAt: new Date().toISOString(),
      });
      await saveManifest(manifestPath, manifest);
      console.error(`failed create ${clip.id}: ${error.message}`);
    }
  });

  const reuseTargets = spec.clips.filter((clip) => clip.sourcePath);
  for (const clip of reuseTargets) {
    const finalPath = path.join(clipDir, `${clip.id}_${clip.label}.mp4`);
    if (!(await exists(finalPath))) {
      const sourceBytes = await readFile(path.resolve(clip.sourcePath));
      await writeFile(finalPath, sourceBytes);
    }
    Object.assign(manifest.clips[clip.id], {
      status: 'SUCCESS',
      finalPath,
      reusedExisting: true,
      completedAt: manifest.clips[clip.id].completedAt || new Date().toISOString(),
    });
  }
  await saveManifest(manifestPath, manifest);

  const pollTargets = Object.values(manifest.clips).filter((clip) => clip.taskNo && clip.status !== 'SUCCESS');
  const client = new ShotFunOpenApiClient({ timeoutMs, pollIntervalMs });
  await mapLimit(pollTargets, concurrency, async (clip) => {
    try {
      const task = await waitForTask(client, clip, { timeoutMs, pollIntervalMs });
      const urls = extractResultUrls(task);
      if (!urls.length) throw new Error(`${clip.id} completed without result URL`);
      const finalPath = path.join(clipDir, `${clip.id}_${clip.label}.mp4`);
      await retry(() => downloadFile(urls[0], finalPath), `download ${clip.id}`);
      Object.assign(manifest.clips[clip.id], {
        status: 'SUCCESS',
        url: urls[0],
        finalPath,
        completedAt: new Date().toISOString(),
      });
      await saveManifest(manifestPath, manifest);
      console.error(`completed ${clip.id}: ${finalPath}`);
    } catch (error) {
      Object.assign(manifest.clips[clip.id], {
        status: 'FAILED',
        error: error.message,
        failedAt: new Date().toISOString(),
      });
      await saveManifest(manifestPath, manifest);
      console.error(`failed ${clip.id}: ${error.message}`);
    }
  });

  const failed = Object.values(manifest.clips).filter((clip) => clip.status !== 'SUCCESS');
  await saveManifest(manifestPath, manifest);
  console.log(JSON.stringify({
    ok: failed.length === 0,
    manifest: manifestPath,
    failedCount: failed.length,
    clips: Object.values(manifest.clips).sort((a, b) => a.id.localeCompare(b.id)),
  }, null, 2));
}

function parseArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--spec-file') options.specFile = takeOption(args, ++index, arg);
    else if (arg === '--project-code') options.projectCode = takeOption(args, ++index, arg);
    else if (arg === '--model') options.model = takeOption(args, ++index, arg);
    else if (arg === '--output-dir') options.outputDir = takeOption(args, ++index, arg);
    else if (arg === '--concurrency') options.concurrency = Number(takeOption(args, ++index, arg));
    else if (arg === '--timeout-ms') options.timeoutMs = Number(takeOption(args, ++index, arg));
    else if (arg === '--poll-interval-ms') options.pollIntervalMs = Number(takeOption(args, ++index, arg));
    else if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (!options.specFile) throw new Error('Missing --spec-file');
  return options;
}

function printUsage() {
  console.log(`Kids talk-show batch video

Usage:
  node scripts/cli/kids-talkshow-batch-video.js --spec-file <spec.json> [options]

Options:
  --project-code <name>
  --model <model-key>
  --output-dir <path>
  --concurrency <n>
  --timeout-ms <n>
  --poll-interval-ms <n>
`);
}

function validateSpec(spec) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new Error('Spec must be a JSON object.');
  if (!Array.isArray(spec.clips) || !spec.clips.length) throw new Error('Spec must include a non-empty clips array.');
  for (const clip of spec.clips) {
    if (!clip.id) throw new Error('Each clip requires id.');
    if (!clip.label) throw new Error(`Clip ${clip.id} requires label.`);
    if (!Number.isFinite(Number(clip.durationSeconds))) throw new Error(`Clip ${clip.id} requires numeric durationSeconds.`);
    if (!clip.prompt && !clip.sourcePath) throw new Error(`Clip ${clip.id} requires prompt or sourcePath.`);
  }
}

async function loadManifest({ manifestPath, projectCode, model, concurrency, specFile }) {
  if (await exists(manifestPath)) {
    const data = JSON.parse(await readFile(manifestPath, 'utf8'));
    if (Array.isArray(data.clips)) data.clips = Object.fromEntries(data.clips.map((clip) => [clip.id, clip]));
    data.clips ||= {};
    return data;
  }
  return {
    projectCode,
    model,
    concurrency,
    specFile: path.resolve(specFile),
    createdAt: new Date().toISOString(),
    clips: {},
  };
}

function ensureClip(manifest, clip, { promptDir, model }) {
  manifest.clips[clip.id] ||= {
    id: clip.id,
    source: clip.source || '',
    label: clip.label,
    model,
    durationSeconds: Number(clip.durationSeconds),
    confidence: clip.confidence || 'high',
    notes: clip.notes || '',
    promptFile: path.join(promptDir, `${clip.id}_${clip.label}.txt`),
  };
}

async function writePrompt(promptDir, clip) {
  if (!clip.prompt) return;
  await writeFile(path.join(promptDir, `${clip.id}_${clip.label}.txt`), `${clip.prompt}\n`, 'utf8');
}

async function saveManifest(manifestPath, manifest) {
  const output = {
    ...manifest,
    clips: Object.values(manifest.clips).sort((a, b) => a.id.localeCompare(b.id)),
  };
  await writeFile(manifestPath, JSON.stringify(output, null, 2));
  manifest.clips = Object.fromEntries(output.clips.map((clip) => [clip.id, clip]));
}

async function waitForTask(client, clip, { timeoutMs, pollIntervalMs }) {
  const deadline = Date.now() + timeoutMs;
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
    await sleep(pollIntervalMs);
  }
  throw new Error(`${clip.id} ${clip.taskNo} still not complete after ${timeoutMs}ms`);
}

async function downloadFile(url, destination) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed ${response.status} ${response.statusText}: ${url}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  await writeFile(destination, bytes);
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
      const current = next++;
      results[current] = await mapper(items[current], current);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) || 1 }, worker));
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

function takeOption(args, index, flag) {
  const value = args[index];
  if (value === undefined) throw new Error(`${flag} requires a value`);
  return value;
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error.message, stack: error.stack }, null, 2));
  process.exit(1);
});
