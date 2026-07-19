// 自适应源片理解规划（纯函数·零网络）：上下文 owner 单元、前向重叠、基础抽帧密度、
// 关键动作局部复查范围与修复结果合并。15 秒是高密度上下文下限，不是固定源片切片规则。

export const ADAPTIVE_ANALYSIS_VERSION = "shotfun.adaptive-analysis.v1";
export const DEFAULT_ANALYSIS_OPTIONS = Object.freeze({
  minContextSeconds: 15,
  normalContextSeconds: 30,
  maxContextSeconds: 45,
  overlapSeconds: 2,
  lowDensityFps: 1,
  mediumDensityFps: 1.5,
  highDensityFps: 2,
  denseReviewFps: 4,
  maxBaseFrames: 64,
  maxDenseSecondsPerBatch: 12,
});

const round = (value) => Math.round(Number(value) * 1000) / 1000;
const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function planAdaptiveAnalysisUnits(durationSeconds, cutTimes = [], options = {}) {
  const duration = finite(durationSeconds, 0);
  if (!(duration > 0)) return [];
  const o = { ...DEFAULT_ANALYSIS_OPTIONS, ...options };
  const minContext = Math.max(8, finite(o.minContextSeconds, 15));
  const normalContext = Math.max(minContext, finite(o.normalContextSeconds, 30));
  const maxContext = Math.max(normalContext, finite(o.maxContextSeconds, 45));
  const overlap = clamp(finite(o.overlapSeconds, 2), 0, minContext / 2);
  const cuts = [...new Set((cutTimes || []).map(Number).filter((n) => Number.isFinite(n) && n > 0 && n < duration).map(round))].sort((a, b) => a - b);
  const units = [];
  let ownerStart = 0;
  while (ownerStart < duration - 0.001) {
    const remaining = duration - ownerStart;
    const localCuts = cuts.filter((t) => t > ownerStart + 0.25 && t < Math.min(duration, ownerStart + maxContext));
    const density = classifyCutDensity(ownerStart, Math.min(duration, ownerStart + maxContext), localCuts);
    const targetLength = density === "high" ? Math.min(20, normalContext) : density === "medium" ? normalContext : maxContext;
    let ownerEnd = remaining <= targetLength ? duration : chooseNaturalBoundary(ownerStart, targetLength, minContext, maxContext, localCuts);
    if (!(ownerEnd > ownerStart)) ownerEnd = Math.min(duration, ownerStart + targetLength);
    // 不制造极短尾单元：尾巴小于 minContext 时向前挪当前边界，给尾单元留出完整上下文。
    // 只有剩余总长本就不足两个最小单元时才合并，避免把 owner 撑破 maxContext。
    const tail = duration - ownerEnd;
    if (tail > 0 && tail < minContext) {
      const rebalancedEnd = duration - minContext;
      ownerEnd = rebalancedEnd - ownerStart >= minContext ? rebalancedEnd : duration;
    }
    const start = units.length === 0 ? ownerStart : Math.max(0, ownerStart - overlap);
    const end = ownerEnd;
    const fps = density === "high" ? o.highDensityFps : density === "medium" ? o.mediumDensityFps : o.lowDensityFps;
    const frameCount = clamp(Math.ceil((end - start) * fps), 16, finite(o.maxBaseFrames, 64));
    const index = units.length + 1;
    units.push({
      index,
      partId: `part-${String(index).padStart(3, "0")}`,
      start: round(start), end: round(end),
      ownerStart: round(ownerStart), ownerEnd: round(ownerEnd),
      overlapBeforeSeconds: round(ownerStart - start),
      density, baselineFps: fps, frameCount,
      cutTimes: localCuts.filter((t) => t >= ownerStart && t <= ownerEnd),
    });
    ownerStart = ownerEnd;
  }
  return units;
}

function classifyCutDensity(start, end, cuts) {
  const span = Math.max(1, end - start);
  const intervals = [];
  let prev = start;
  for (const cut of cuts) { intervals.push(cut - prev); prev = cut; }
  intervals.push(end - prev);
  intervals.sort((a, b) => a - b);
  const median = intervals[Math.floor(intervals.length / 2)] || span;
  const cutsPer15 = cuts.length * 15 / span;
  if (median <= 2.5 || cutsPer15 >= 5) return "high";
  if (median <= 5 || cutsPer15 >= 2.5) return "medium";
  return "low";
}

function chooseNaturalBoundary(ownerStart, targetLength, minContext, maxContext, cuts) {
  const target = ownerStart + targetLength;
  const min = ownerStart + minContext;
  const max = ownerStart + maxContext;
  const candidates = cuts.filter((cut) => cut >= min && cut <= max);
  if (!candidates.length) return target;
  // 优先 target 附近的真实切镜；若等距，取稍晚边界以减少付费/分析单元数。
  return candidates.sort((a, b) => Math.abs(a - target) - Math.abs(b - target) || b - a)[0];
}

const NOOP_RE = /^(?:无|没有|不适用|none|n\/a|not applicable|no contact|no hand)/i;
const ACTION_RE = /拿|取|放|递|交接|抓|握|推|拉|扶|抱|扛|拖|碰|撞|跌|倒|起身|坐下|转身|走|跑|进入|离开|开门|关门|签字|拨打|pick|take|put|place|hand|pass|grab|grip|push|pull|carry|drag|fall|stand|sit|turn|walk|run|enter|exit|open|close|sign/i;

export function collectDenseReviewRanges(part, unit, options = {}) {
  const o = { paddingSeconds: 0.5, ...options };
  const startLimit = finite(unit?.start, 0);
  const endLimit = finite(unit?.end, startLimit);
  const ranges = [];
  for (const shot of Array.isArray(part?.shots) ? part.shots : []) {
    const start = finite(shot?.start ?? shot?.timeRange?.start ?? shot?.timeRange?.startSeconds, NaN);
    const end = finite(shot?.end ?? shot?.timeRange?.end ?? shot?.timeRange?.endSeconds, NaN);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const beats = Array.isArray(shot?.actionSequence?.beats) ? shot.actionSequence.beats : [];
    const hasPhysicalContact = beats.some((beat) => {
      const contact = String(beat?.contact || "").trim();
      const hand = String(beat?.handAction || "").trim();
      return (contact && !NOOP_RE.test(contact)) || (hand && !NOOP_RE.test(hand));
    });
    const hasProp = (Array.isArray(shot?.propLabels) && shot.propLabels.length) || (Array.isArray(shot?.propIds) && shot.propIds.length);
    const uncertainty = String(shot?.uncertainty || "").trim();
    const actionText = `${shot?.visualAction || ""} ${beats.map((beat) => beat?.action || "").join(" ")}`;
    const multipleCharacters = Array.isArray(shot?.characterLabels) && shot.characterLabels.length > 1;
    if (!(hasPhysicalContact || hasProp || uncertainty || multipleCharacters || ACTION_RE.test(actionText))) continue;
    ranges.push({
      start: round(Math.max(startLimit, start - o.paddingSeconds)),
      end: round(Math.min(endLimit, end + o.paddingSeconds)),
      reasons: [hasPhysicalContact && "physical-contact", hasProp && "prop", uncertainty && "uncertainty", multipleCharacters && "multi-character", ACTION_RE.test(actionText) && "action"].filter(Boolean),
    });
  }
  return mergeRanges(ranges, 0.35);
}

export function batchDenseRanges(ranges, maxSeconds = DEFAULT_ANALYSIS_OPTIONS.maxDenseSecondsPerBatch) {
  const limit = Math.max(1, finite(maxSeconds, DEFAULT_ANALYSIS_OPTIONS.maxDenseSecondsPerBatch));
  const splitRanges = [];
  for (const range of ranges || []) {
    let start = finite(range?.start, NaN);
    const end = finite(range?.end, NaN);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    while (end - start > limit) {
      splitRanges.push({ ...range, start: round(start), end: round(start + limit) });
      start += limit;
    }
    if (end > start) splitRanges.push({ ...range, start: round(start), end: round(end) });
  }
  const batches = [];
  let current = [], total = 0;
  for (const range of splitRanges) {
    const duration = Math.max(0, Number(range.end) - Number(range.start));
    if (current.length && total + duration > limit) { batches.push(current); current = []; total = 0; }
    current.push(range); total += duration;
  }
  if (current.length) batches.push(current);
  return batches;
}

export function mergeDenseShotRepairs(basePart, repairs, reviewedRanges) {
  const ranges = reviewedRanges || [];
  const baseShots = Array.isArray(basePart?.shots) ? basePart.shots : [];
  const repairShots = (repairs || []).flatMap((repair) => Array.isArray(repair?.shots) ? repair.shots : []).filter((shot) => {
    const start = finite(shot?.start ?? shot?.timeRange?.start ?? shot?.timeRange?.startSeconds, NaN);
    const end = finite(shot?.end ?? shot?.timeRange?.end ?? shot?.timeRange?.endSeconds, NaN);
    const midpoint = (start + end) / 2;
    return Number.isFinite(midpoint) && ranges.some((range) => midpoint >= range.start && midpoint <= range.end);
  });
  const outside = baseShots.filter((shot) => {
    const start = finite(shot?.start ?? shot?.timeRange?.start ?? shot?.timeRange?.startSeconds, NaN);
    const end = finite(shot?.end ?? shot?.timeRange?.end ?? shot?.timeRange?.endSeconds, NaN);
    const midpoint = (start + end) / 2;
    return !ranges.some((range) => midpoint >= range.start && midpoint <= range.end);
  });
  const shots = [...outside, ...repairShots].sort((a, b) => shotStart(a) - shotStart(b));
  return { ...basePart, shots };
}

function mergeRanges(ranges, maxGap) {
  const sorted = [...ranges].filter((range) => range.end > range.start).sort((a, b) => a.start - b.start);
  const out = [];
  for (const range of sorted) {
    const last = out[out.length - 1];
    if (last && range.start <= last.end + maxGap) {
      last.end = round(Math.max(last.end, range.end));
      last.reasons = [...new Set([...(last.reasons || []), ...(range.reasons || [])])];
    } else out.push({ ...range, reasons: [...new Set(range.reasons || [])] });
  }
  return out;
}

function shotStart(shot) {
  return finite(shot?.start ?? shot?.timeRange?.start ?? shot?.timeRange?.startSeconds, 0);
}
