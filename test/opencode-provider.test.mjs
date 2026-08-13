import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveApiBaseUrl, resolveApiRequestPath } from '../opencode-engine/mcp/api_target.mjs';
import fs from 'node:fs';
import path from 'node:path';

test('OpenCode uses the configured local OpenAI-compatible endpoint', () => {
  const base = resolveApiBaseUrl({ INFINITE_CANVAS_API_BASE_URL: 'http://127.0.0.1:9123/v1/' });
  assert.equal(base.protocol, 'http:');
  assert.equal(base.hostname, '127.0.0.1');
  assert.equal(base.port, '9123');
  assert.equal(resolveApiRequestPath(base, '/v1/images/generations'), '/v1/images/generations');
});

test('OpenCode preserves reverse-proxy prefixes without duplicating v1', () => {
  const base = resolveApiBaseUrl({ INFINITE_CANVAS_API_BASE_URL: 'https://example.test/openai/v1' });
  assert.equal(resolveApiRequestPath(base, '/v1/chat/completions'), '/openai/v1/chat/completions');
});

test('OpenCode rejects non-HTTP API schemes', () => {
  assert.throws(
    () => resolveApiBaseUrl({ INFINITE_CANVAS_API_BASE_URL: 'file:///tmp/key' }),
    /Unsupported API protocol/,
  );
});

test('legacy OpenCode provider stays isolated from the current 0.8.11 renderer', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const config = JSON.parse(fs.readFileSync(path.join(root, 'opencode-engine/opencode.json'), 'utf8'));
  assert.ok(config.provider['custom-openai']);
  assert.equal(config.provider.fanziai, undefined);

  const currentIndex = fs.readFileSync(path.join(root, 'src-0811/dist/index.html'), 'utf8');
  const bundleRef = currentIndex.match(/<script[^>]+type="module"[^>]+src="\.\/([^"?]+)"/)?.[1];
  assert.ok(bundleRef, 'current renderer entry bundle must be discoverable from index.html');
  const renderer = fs.readFileSync(path.join(root, 'src-0811/dist', bundleRef), 'utf8');
  assert.doesNotMatch(renderer, /provider:"custom-openai"/);
  assert.match(renderer, /runtime==="native"/);
});
