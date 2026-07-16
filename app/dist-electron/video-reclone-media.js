export function buildSceneDetectArgs(inputPath, threshold) {
    const safeThreshold = Number.isFinite(threshold) && threshold > 0 && threshold < 1 ? threshold : 0.35;
    return [
        '-hide_banner',
        '-i', inputPath,
        '-vf', `select='gt(scene,${safeThreshold})',showinfo`,
        '-an',
        '-f', 'null',
        'NUL',
    ];
}
export function parseSceneDetectOutput(stderr, minShotDurationSec) {
    const durationSec = parseDuration(stderr);
    const minDuration = Number.isFinite(minShotDurationSec) && minShotDurationSec > 0 ? minShotDurationSec : 1;
    const rawCuts = [...stderr.matchAll(/pts_time\s*:\s*([0-9]+(?:\.[0-9]+)?)/g)]
        .map((match) => Number(match[1]))
        .filter((value) => Number.isFinite(value) && value > 0 && (durationSec <= 0 || value < durationSec));
    const cutTimesSec = [];
    for (const raw of rawCuts.sort((a, b) => a - b)) {
        const value = round(raw);
        const previous = cutTimesSec.at(-1) ?? 0;
        if (value - previous < minDuration)
            continue;
        if (durationSec > 0 && durationSec - value < minDuration)
            continue;
        cutTimesSec.push(value);
    }
    return { durationSec, cutTimesSec };
}
export function buildClipArgs(inputPath, outputPath, startSeconds, durationSeconds) {
    assertClipRange(startSeconds, durationSeconds);
    return [
        '-y',
        '-ss', String(startSeconds),
        '-i', inputPath,
        '-t', String(durationSeconds),
        '-c', 'copy',
        '-movflags', '+faststart',
        outputPath,
    ];
}
export function buildFrameArgs(inputPath, outputPath, timeSeconds) {
    if (!Number.isFinite(timeSeconds) || timeSeconds < 0)
        throw new Error('视频抽帧时间无效');
    return ['-y', '-ss', String(timeSeconds), '-i', inputPath, '-frames:v', '1', '-q:v', '2', outputPath];
}
export function buildTranscodeClipArgs(inputPath, outputPath, startSeconds, durationSeconds) {
    assertClipRange(startSeconds, durationSeconds);
    return [
        '-y',
        '-ss', String(startSeconds),
        '-i', inputPath,
        '-t', String(durationSeconds),
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '20',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-movflags', '+faststart',
        outputPath,
    ];
}
export function assertClipRange(startSeconds, durationSeconds, sourceDurationSec) {
    if (!Number.isFinite(startSeconds) || startSeconds < 0)
        throw new Error('视频裁剪开始时间无效');
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0)
        throw new Error('视频裁剪时长无效');
    if (sourceDurationSec != null && startSeconds + durationSeconds > sourceDurationSec + 0.05) {
        throw new Error('视频裁剪范围超过源视频时长');
    }
}
function parseDuration(text) {
    const match = text.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/i);
    if (!match)
        return 0;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3]);
    return Number.isFinite(hours) && Number.isFinite(minutes) && Number.isFinite(seconds)
        ? round(hours * 3600 + minutes * 60 + seconds)
        : 0;
}
function round(value) {
    return Math.round(value * 1000) / 1000;
}
