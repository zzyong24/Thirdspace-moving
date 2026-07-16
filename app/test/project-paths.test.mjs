import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { assertSafeCanvasId, safeCanvasPath, sanitizeProjectDirectoryName } from '../dist-electron/project-paths.js';

test('canvas paths stay inside the canvases directory', () => {
  const root = path.resolve('D:/project');
  assert.equal(safeCanvasPath(root, 'canvas_abc-123'), path.join(root, 'canvases', 'canvas_abc-123.json'));
  for (const unsafe of ['../escape', '..\\escape', '/absolute', '', 'a'.repeat(121)]) {
    assert.throws(() => assertSafeCanvasId(unsafe), /Invalid canvas id/);
  }
});

test('project directory names remove Windows traversal and reserved punctuation', () => {
  assert.equal(sanitizeProjectDirectoryName('  demo:one/..  '), 'demo_one_');
  assert.equal(sanitizeProjectDirectoryName('...'), '');
});
