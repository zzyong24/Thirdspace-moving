import path from 'node:path';

const SAFE_CANVAS_ID = /^[A-Za-z0-9_-]{1,120}$/;

export function assertSafeCanvasId(canvasId: unknown): asserts canvasId is string {
  if (typeof canvasId !== 'string' || !SAFE_CANVAS_ID.test(canvasId)) {
    throw new Error('Invalid canvas id');
  }
}

export function safeCanvasPath(rootPath: string, canvasId: unknown): string {
  assertSafeCanvasId(canvasId);
  return path.join(rootPath, 'canvases', `${canvasId}.json`);
}

export function sanitizeProjectDirectoryName(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/[\\/:*?"<>|\x00-\x1F]/g, '_')
    .replace(/[. ]+$/g, '')
    .slice(0, 80);
}
