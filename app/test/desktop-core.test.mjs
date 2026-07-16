import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { assertClipRange, buildClipArgs, buildSceneDetectArgs, parseSceneDetectOutput } from '../dist-electron/video-reclone-media.js';
import { assertConfinedInput, buildExtractLastFrameArgs } from '../dist-electron/extract-last-frame.js';
import { assertMuxPathsConfined, buildAudioFilterFragment, buildMuxAudioArgs, validateMuxRequest } from '../dist-electron/mux-audio.js';
import { isEncryptedToken, isHttpsUrl, shellOpenPathDenyReason, ssrfDenyReason } from '../dist-electron/security-guards.js';
import { buildBlenderDownloadUrl, buildBlenderExtractRoot, buildBlenderInstalledExePath, buildFailureCleanupTargets, checkAlreadyInstalled } from '../dist-electron/blender-installer.js';
import { atomicWriteWithFsync, fsyncEnabled } from '../dist-electron/atomic-write.js';
import { confineToAllowedRootsSync, createWillQuitFlushMachine, writeJsonAtomicSync } from '../dist-electron/quit-flush-sync.js';
import { removeBridgeFile, resolveBridgeFilePath, writeBridgeFile } from '../dist-electron/mcp-bridge-file.js';

test('scene detection uses safe defaults and filters cuts', () => {
  const args = buildSceneDetectArgs('input.mp4', 9);
  assert.ok(args.includes("select='gt(scene,0.35)',showinfo"));
  const parsed = parseSceneDetectOutput(
    'Duration: 00:00:10.000\npts_time:0.2\npts_time:2.0\npts_time:2.4\npts_time:8.5\npts_time:9.7',
    1
  );
  assert.deepEqual(parsed, { durationSec: 10, cutTimesSec: [2, 8.5] });
});

test('clip ranges reject invalid and out-of-source values', () => {
  assert.throws(() => assertClipRange(-1, 2), /开始时间无效/);
  assert.throws(() => assertClipRange(1, 0), /时长无效/);
  assert.throws(() => assertClipRange(9, 2, 10), /超过源视频/);
  assert.deepEqual(buildClipArgs('in.mp4', 'out.mp4', 1.5, 2).slice(0, 6), ['-y', '-ss', '1.5', '-i', 'in.mp4', '-t']);
});

test('last-frame extraction is bounded and validates paths', async () => {
  const args = buildExtractLastFrameArgs('in.mp4', 'out.png', { sseofSeconds: 1 });
  assert.equal(args[args.indexOf('-sseof') + 1], '-0.3');
  await assert.doesNotReject(() => assertConfinedInput('D:\\project\\in.mp4', async () => true));
  await assert.rejects(() => assertConfinedInput('C:\\secret\\in.mp4', async () => false), /不在允许根内/);
});

test('audio mux never truncates video when the first TTS track is short', () => {
  const req = {
    videoPath: 'D:\\project\\video.mp4',
    outputPath: 'D:\\project\\out.mp4',
    audioTracks: [
      { path: 'D:\\project\\tts.wav', offsetSec: 2, volume: 1 },
      { path: 'D:\\project\\bgm.wav', offsetSec: 0, volume: 0.15, loop: true }
    ]
  };
  const args = buildMuxAudioArgs(req);
  const filter = args[args.indexOf('-filter_complex') + 1];
  assert.match(filter, /duration=longest/);
  assert.match(filter, /,apad\[aout\]$/);
  assert.ok(args.includes('-shortest'));
  assert.deepEqual(buildAudioFilterFragment(req.audioTracks[0], 1, 'a0'), {
    chain: '[1:a]adelay=2000|2000,volume=1[a0]',
    label: '[a0]'
  });
});

test('audio mux rejects malformed requests and unconfined paths', async () => {
  assert.throws(() => validateMuxRequest({}), /视频路径必填/);
  assert.throws(
    () => validateMuxRequest({ videoPath: 'a', outputPath: 'b', audioTracks: [{ path: 'c', offsetSec: -1 }] }),
    /offsetSec 不合法/
  );
  await assert.rejects(
    () => assertMuxPathsConfined(
      { videoPath: 'ok', outputPath: 'bad', audioTracks: [{ path: 'ok2' }] },
      async (value) => value !== 'bad'
    ),
    /输出路径不在允许根内/
  );
});

test('security guards reject unsafe schemes, SSRF and token confusion', () => {
  assert.equal(isHttpsUrl('https://example.com/a'), true);
  assert.equal(isHttpsUrl('http://example.com/a'), false);
  assert.ok(shellOpenPathDenyReason('https://example.com'));
  assert.ok(shellOpenPathDenyReason('C:\\Windows\\System32\\cmd.exe'));
  assert.ok(ssrfDenyReason('http://127.0.0.1:9999/a'));
  assert.ok(ssrfDenyReason('http://169.254.169.254/latest/meta-data'));
  assert.equal(
    ssrfDenyReason('http://127.0.0.1:8000/v1/models', null, {
      userAllowedPrivateHosts: new Set(['127.0.0.1:8000'])
    }),
    null
  );
  assert.ok(
    ssrfDenyReason('http://169.254.169.254/latest/meta-data', null, {
      userAllowedPrivateHosts: new Set(['169.254.169.254:80']),
      envAllowPrivate: true
    })
  );
  assert.equal(ssrfDenyReason('https://example.com/api'), null);
  assert.equal(isEncryptedToken('enc1:abc'), true);
  assert.equal(isEncryptedToken('sk-test'), false);
});

test('Blender paths and cleanup plans remain deterministic', () => {
  assert.match(buildBlenderDownloadUrl(), /^https:\/\//);
  assert.equal(buildBlenderExtractRoot(), 'D:\\Blender');
  assert.equal(buildBlenderInstalledExePath(), 'D:\\Blender\\blender-4.5.11-windows-x64\\blender.exe');
  assert.deepEqual(checkAlreadyInstalled((candidate) => candidate.endsWith('blender.exe')), {
    installed: true,
    exe: 'D:\\Blender\\blender-4.5.11-windows-x64\\blender.exe'
  });
  const cleanup = buildFailureCleanupTargets('D:\\tmp', 'extract');
  assert.ok(cleanup.some((candidate) => candidate.endsWith('fanzi-blender-download')));
  assert.ok(cleanup.some((candidate) => candidate.includes('blender-4.5.11-windows-x64')));
});

test('concurrent atomic writes never share temp files or corrupt JSON', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'infinite-canvas-atomic-'));
  const dest = path.join(dir, 'project.json');
  const payloads = Array.from({ length: 20 }, (_, index) => JSON.stringify({ index, text: 'x'.repeat(2048) }));
  await Promise.all(payloads.map((payload) => atomicWriteWithFsync(dest, payload)));
  const parsed = JSON.parse(await fsp.readFile(dest, 'utf8'));
  assert.ok(Number.isInteger(parsed.index) && parsed.index >= 0 && parsed.index < payloads.length);
  assert.equal(parsed.text.length, 2048);
  const leftovers = (await fsp.readdir(dir)).filter((name) => name.endsWith('.tmp'));
  assert.deepEqual(leftovers, []);
  await fsp.rm(dir, { recursive: true, force: true });
});

test('sync exit write, path fence and quit state machine are deterministic', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'infinite-canvas-sync-'));
  const dest = path.join(dir, 'nested', 'snapshot.json');
  writeJsonAtomicSync(dest, { ok: true, count: 2 });
  assert.deepEqual(JSON.parse(fs.readFileSync(dest, 'utf8')), { ok: true, count: 2 });
  assert.equal(confineToAllowedRootsSync(dest, [dir]), true);
  assert.equal(confineToAllowedRootsSync(path.join(path.dirname(dir), 'outside.json'), [dir]), false);

  const machine = createWillQuitFlushMachine();
  assert.deepEqual(machine.onWillQuit(), { intercept: true, sendFlush: true });
  assert.deepEqual(machine.onWillQuit(), { intercept: false, sendFlush: false });
  assert.deepEqual(machine.onAck(), { shouldQuitNow: true });
  assert.deepEqual(machine.onTimeout(), { shouldQuitNow: false });
  assert.deepEqual(machine._state(), { requested: true, quitted: true });
  await fsp.rm(dir, { recursive: true, force: true });
});

test('MCP bridge discovery file is atomic, complete and removable', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'infinite-canvas-mcp-'));
  const file = resolveBridgeFilePath(dir);
  writeBridgeFile(file, { url: 'http://127.0.0.1:7778', ticket: 'secret-ticket' }, { appVersion: '0.1.0', appName: '无限画布' }, 123456);
  const content = JSON.parse(await fsp.readFile(file, 'utf8'));
  assert.equal(content.schema, 'fanzi-mcp-bridge/1');
  assert.equal(content.url, 'http://127.0.0.1:7778');
  assert.equal(content.ticket, 'secret-ticket');
  assert.equal(content.updatedAt, 123456);
  assert.equal(content.appName, '无限画布');
  assert.equal(fs.existsSync(`${file}.tmp`), false);
  removeBridgeFile(file);
  assert.equal(fs.existsSync(file), false);
  removeBridgeFile(file);
  await fsp.rm(dir, { recursive: true, force: true });
});

test('fsync defaults on and can be explicitly disabled', () => {
  const previous = process.env.FANZI_NO_FSYNC;
  delete process.env.FANZI_NO_FSYNC;
  assert.equal(fsyncEnabled(), true);
  process.env.FANZI_NO_FSYNC = 'true';
  assert.equal(fsyncEnabled(), false);
  if (previous == null) delete process.env.FANZI_NO_FSYNC;
  else process.env.FANZI_NO_FSYNC = previous;
});
