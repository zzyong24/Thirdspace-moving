#!/usr/bin/env python3
import argparse
import json
import math
import re
import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path("/Users/jason/Documents/shotfun-agent")
BASE = ROOT / "shotfun-output/projects/us-story-season1/final"
DOC_PATH = ROOT / "docs/新大陆的火种_固定家族线与34集标准剧本.md"
FONT = "/System/Library/Fonts/Hiragino Sans GB.ttc"
FPS = 24
WHISPER_CLI = "/opt/homebrew/bin/whisper-cli"
WHISPER_MODEL = ROOT / "shotfun-output/models/ggml-base.bin"

SPEAKER_RE = re.compile(r"^\s*([\u4e00-\u9fffA-Za-z·\-]+)(?:（V\.O\.）)?\s*$")
HEADING_RE = re.compile(r"^\s*\d+\.\s+(?:内景|外景|内/外景|外/内景)\s+")
EFFECT_RE = re.compile(r"^\s*[\[（(].*?(?:声|音效|雷|风|咳|撞|鸟鸣).*?[\]）)]\s*$")
NARRATIVE_RE = re.compile(r"^(?:旁白（V\.O\.）|转场钩子：)")
DROP_PREFIXES = ("时长：", "登场人物：", "转场钩子：")


def run(cmd):
    subprocess.run(cmd, check=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--from-episode", type=int, default=4)
    parser.add_argument("--to-episode", type=int, default=19)
    parser.add_argument("--only-srt", action="store_true")
    parser.add_argument("--no-asr", action="store_true")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    episodes = parse_episodes(DOC_PATH.read_text(encoding="utf-8"))
    manifest = []
    for episode_no in range(args.from_episode, args.to_episode + 1):
        info = episodes.get(episode_no)
        if not info:
            continue
        ep_dir = BASE / f"ep{episode_no:02d}"
        input_mp4 = ep_dir / f"episode-{episode_no:02d}-full.mp4"
        output_mp4 = ep_dir / f"episode-{episode_no:02d}-full.zh-sub.mp4"
        srt_path = ep_dir / f"episode-{episode_no:02d}.script.zh.srt"
        if not input_mp4.exists():
            print(f"skip EP{episode_no:02d}: missing {input_mp4}")
            continue

        duration = probe_duration(input_mp4)
        asr_segments = []
        if not args.no_asr:
            asr_segments = ensure_asr(input_mp4, ep_dir, episode_no, force=args.force)
        if asr_segments:
            cues = build_scene_asr_aligned_cues(info["scenes"], asr_segments, duration)
            method = "asr_timing_script_correction"
        else:
            cues = build_episode_cues(info["scenes"], duration)
            method = "script_dialogue_timed_to_15s_groups"
        write_srt(srt_path, cues)
        debug_path = ep_dir / f"episode-{episode_no:02d}.script-subtitles.json"
        debug_path.write_text(json.dumps({
            "episode": episode_no,
            "title": info["title"],
            "source": str(DOC_PATH),
            "method": method,
            "rules": {
                "stripSpeakerLabels": True,
                "dropSoundEffects": True,
                "onlyDialogueAndNarration": True,
                "startTiming": "backtimed_from_asr_end_by_dialogue_length_when_asr_available",
            },
            "duration": duration,
            "asrSegmentCount": len(asr_segments),
            "srt": str(srt_path),
            "cues": cues,
        }, ensure_ascii=False, indent=2), encoding="utf-8")
        if not args.only_srt:
            burn_subtitles(input_mp4, srt_path, output_mp4, force=args.force)
        manifest.append({
            "episode": episode_no,
            "input": str(input_mp4),
            "srt": str(srt_path),
            "output": str(output_mp4),
            "cueCount": len(cues),
        })
        print(f"EP{episode_no:02d}: {len(cues)} cues -> {output_mp4 if not args.only_srt else srt_path}")

    (BASE / "subtitle-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")


def parse_episodes(text):
    episodes = {}
    pattern = re.compile(r"^### 第(\d+)集《([^》]+)》\n([\s\S]*?)(?=^### 第\d+集《|^## |\Z)", re.M)
    for match in pattern.finditer(text):
        number = int(match.group(1))
        body = match.group(3).strip()
        scenes = parse_scenes(body)
        episodes[number] = {"title": match.group(2), "body": body, "scenes": scenes}
    return episodes


def parse_scenes(body):
    matches = list(re.finditer(r"^\d+\.\s+.+$", body, re.M))
    scenes = []
    for idx, match in enumerate(matches):
        start = match.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(body)
        heading = match.group(0).strip()
        scene_text = body[start:end].strip()
        scenes.append({"heading": heading, "lines": extract_dialogue_lines(scene_text)})
    return scenes


def extract_dialogue_lines(scene_text):
    lines = [line.strip() for line in scene_text.splitlines()]
    entries = []
    pending_speaker = None
    for line in lines:
        if not line or any(line.startswith(prefix) for prefix in DROP_PREFIXES):
            continue
        if HEADING_RE.match(line) or EFFECT_RE.match(line):
            continue
        speaker_match = SPEAKER_RE.match(line)
        if speaker_match:
            pending_speaker = speaker_match.group(1)
            continue
        if NARRATIVE_RE.match(line):
            pending_speaker = "旁白"
            rest = NARRATIVE_RE.sub("", line).strip()
            if rest:
                entries.append(clean_dialogue(rest))
            continue
        text = clean_dialogue(line)
        if not text or pending_speaker is None:
            continue
        entries.append(text)
        pending_speaker = None
    return [entry for entry in entries if entry]


def clean_dialogue(text):
    text = text.strip()
    if not text or EFFECT_RE.match(text):
        return ""
    text = re.sub(r"^\s*[\u4e00-\u9fffA-Za-z·\-]{1,12}(?:（V\.O\.）)?[：:]\s*", "", text)
    text = text.replace("（V.O.）", "")
    if text.startswith("转场钩子："):
        text = text.replace("转场钩子：", "", 1).strip()
    if not text:
        return ""
    text = re.sub(r"\s+", "", text)
    return text


def flatten_script_lines(scenes):
    lines = []
    for scene in scenes:
        lines.extend(scene["lines"])
    return lines


def ensure_asr(input_mp4, ep_dir, episode_no, force=False):
    asr_dir = ep_dir / "asr"
    asr_dir.mkdir(parents=True, exist_ok=True)
    wav = asr_dir / f"episode-{episode_no:02d}.wav"
    out_base = asr_dir / f"episode-{episode_no:02d}.asr"
    json_path = Path(f"{out_base}.json")
    if force or not json_path.exists():
        run([
            "ffmpeg", "-y", "-i", str(input_mp4),
            "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(wav),
        ])
        run([
            WHISPER_CLI,
            "-m", str(WHISPER_MODEL),
            "-f", str(wav),
            "-l", "en",
            "-oj",
            "-osrt",
            "-of", str(out_base),
            "-np",
        ])
    if not json_path.exists():
        return []
    data = json.loads(json_path.read_text(encoding="utf-8"))
    segments = []
    for item in data.get("transcription", []):
        start = item.get("offsets", {}).get("from")
        end = item.get("offsets", {}).get("to")
        if start is None or end is None:
            ts = item.get("timestamps", {})
            start = parse_ts(ts.get("from", "00:00:00,000")) * 1000
            end = parse_ts(ts.get("to", "00:00:00,000")) * 1000
        start_s = float(start) / 1000
        end_s = float(end) / 1000
        if end_s - start_s >= 0.35 and has_speech_text(item.get("text", "")):
            segments.append({"start": start_s, "end": end_s, "asrText": item.get("text", "").strip()})
    return segments


def has_speech_text(text):
    text = text.strip()
    if not text:
        return False
    lowered = text.lower()
    junk = (
        "thank you for watching",
        "subscribe",
        "music",
        "字幕",
        "by ",
    )
    return not any(token in lowered for token in junk)


def build_asr_aligned_cues(script_lines, asr_segments):
    if not script_lines or not asr_segments:
        return []
    cues = []
    line_index = 0
    remaining_lines = len(script_lines)
    remaining_segments = len(asr_segments)
    for segment_index, segment in enumerate(asr_segments):
        if line_index >= len(script_lines):
            break
        remaining_lines = len(script_lines) - line_index
        remaining_segments = len(asr_segments) - segment_index
        take = max(1, round(remaining_lines / remaining_segments))
        take = min(take, remaining_lines)
        group_lines = script_lines[line_index:line_index + take]
        line_index += take
        cues.extend(split_lines_into_segment(group_lines, segment["start"], segment["end"]))
    return merge_tiny_gaps(cues)


def build_scene_asr_aligned_cues(scenes, asr_segments, duration):
    cues = []
    group_duration = duration / 12.0
    for scene_index, scene in enumerate(scenes):
        start_group = scene_index * 4
        end_group = min(12, start_group + 4)
        scene_start = start_group * group_duration
        scene_end = end_group * group_duration
        lines = scene["lines"]
        if not lines:
            continue
        scene_segments = [
            segment for segment in asr_segments
            if scene_start <= (segment["start"] + segment["end"]) / 2 <= scene_end
        ]
        if scene_segments:
            cues.extend(build_asr_aligned_cues(lines, scene_segments))
        else:
            cues.extend(build_scene_fallback_cues(lines, scene_start, scene_end))
    return merge_tiny_gaps(cues)


def merge_tiny_gaps(cues):
    for idx in range(1, len(cues)):
        prev = cues[idx - 1]
        cur = cues[idx]
        if 0 < cur["start"] - prev["end"] < 0.12:
            cur["start"] = prev["end"]
    return cues


def split_lines_into_segment(lines, start, end):
    lines = [line for line in lines if line]
    if not lines:
        return []
    durations = [estimate_duration(line) for line in lines]
    available = max(0.4, end - start)
    total = sum(durations) + max(0, len(lines) - 1) * 0.18
    scale = min(1.0, available / max(0.4, total))
    scaled = [max(0.45, d * scale) for d in durations]
    total_scaled = sum(scaled) + max(0, len(lines) - 1) * 0.18
    cursor = min(end, max(start, end - total_scaled))
    cues = []
    for line, duration in zip(lines, scaled):
        cue_start = cursor
        cue_end = min(end, cue_start + duration)
        if cue_end - cue_start >= 0.35:
            cues.append({
                "start": round(cue_start, 3),
                "end": round(cue_end, 3),
                "text": line,
                "wrapped": wrap_text(line),
            })
        cursor = cue_end + 0.18
    return cues


def build_episode_cues(scenes, duration):
    cues = []
    scene_count = max(1, len(scenes))
    group_duration = duration / 12.0
    for scene_index, scene in enumerate(scenes):
        start_group = scene_index * 4
        end_group = min(12, start_group + 4)
        scene_start = start_group * group_duration
        scene_end = end_group * group_duration
        lines = scene["lines"]
        if not lines:
            continue
        cues.extend(build_scene_fallback_cues(lines, scene_start, scene_end))
    return cues


def build_scene_fallback_cues(lines, scene_start, scene_end):
    cues = []
    total_line_duration = sum(estimate_duration(line) for line in lines)
    available = max(1.0, scene_end - scene_start - 4.0)
    scale = min(1.0, available / max(1.0, total_line_duration))
    gap = min(1.2, max(0.35, (available - total_line_duration * scale) / max(1, len(lines) + 1)))
    cursor = scene_start + gap
    for line in lines:
        cue_duration = max(1.05, estimate_duration(line) * scale)
        cue_end = min(scene_end - 0.4, cursor + cue_duration)
        if cue_end - cursor >= 0.6:
            cues.append({
                "start": round(cursor, 3),
                "end": round(cue_end, 3),
                "text": line,
                "wrapped": wrap_text(line),
            })
        cursor = cue_end + gap
        if cursor >= scene_end - 0.8:
            break
    return cues


def estimate_duration(text):
    compact = re.sub(r"[，。！？；、,.!?;]", "", text)
    return max(1.15, min(5.2, len(compact) * 0.19 + 0.75))


def write_srt(path, cues):
    blocks = []
    for index, cue in enumerate(cues, start=1):
        blocks.append(f"{index}\n{format_ts(cue['start'])} --> {format_ts(cue['end'])}\n{cue['wrapped']}")
    path.write_text("\n\n".join(blocks) + "\n", encoding="utf-8")


def probe_duration(path):
    result = subprocess.run([
        "ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)
    ], check=True, capture_output=True, text=True)
    return float(json.loads(result.stdout)["format"]["duration"])


def burn_subtitles(input_mp4, srt_path, output_mp4, force=False):
    if output_mp4.exists() and not force:
        return
    ep_dir = input_mp4.parent
    tmp = ep_dir / "subtitle-render-script"
    frames_in = tmp / "frames-in"
    frames_out = tmp / "frames-out"
    audio = tmp / "audio.aac"
    shutil.rmtree(tmp, ignore_errors=True)
    frames_in.mkdir(parents=True, exist_ok=True)
    frames_out.mkdir(parents=True, exist_ok=True)

    run(["ffmpeg", "-y", "-i", str(input_mp4), "-q:v", "3", str(frames_in / "frame-%06d.jpg")])
    run(["ffmpeg", "-y", "-i", str(input_mp4), "-vn", "-acodec", "copy", str(audio)])

    subtitles = load_srt(srt_path)
    font = ImageFont.truetype(FONT, 42)
    frames = sorted(frames_in.glob("frame-*.jpg"))
    for index, frame in enumerate(frames, start=1):
        t = (index - 1) / FPS
        draw_subtitle(frame, frames_out / frame.name, active_text(subtitles, t), font)
        if index % 1000 == 0:
            print(f"{input_mp4.parent.name} rendered {index}/{len(frames)}")

    run([
        "ffmpeg", "-y",
        "-framerate", str(FPS),
        "-i", str(frames_out / "frame-%06d.jpg"),
        "-i", str(audio),
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-crf", "20",
        "-preset", "veryfast",
        "-c:a", "copy",
        "-shortest",
        str(output_mp4),
    ])
    shutil.rmtree(tmp, ignore_errors=True)


def load_srt(path):
    text = path.read_text(encoding="utf-8").strip()
    if not text:
        return []
    subtitles = []
    for block in text.split("\n\n"):
        lines = block.splitlines()
        if len(lines) < 3 or "-->" not in lines[1]:
            continue
        start_raw, end_raw = [part.strip() for part in lines[1].split("-->")]
        subtitles.append((parse_ts(start_raw), parse_ts(end_raw), "\n".join(lines[2:])))
    return subtitles


def active_text(subtitles, t):
    for start, end, text in subtitles:
        if start <= t <= end:
            return text
    return None


def draw_subtitle(frame_path, out_path, text, font):
    img = Image.open(frame_path).convert("RGB")
    draw = ImageDraw.Draw(img)
    width, height = img.size
    if text:
        lines = text.split("\n")
        bboxes = [draw.textbbox((0, 0), line, font=font, stroke_width=3) for line in lines]
        line_heights = [box[3] - box[1] for box in bboxes]
        total_h = sum(line_heights) + (len(lines) - 1) * 10
        y = height - total_h - 54
        for line, box, line_h in zip(lines, bboxes, line_heights):
            line_w = box[2] - box[0]
            x = (width - line_w) / 2
            draw.text((x, y), line, font=font, fill=(255, 255, 255), stroke_width=3, stroke_fill=(0, 0, 0))
            y += line_h + 10
    img.save(out_path, quality=92)


def parse_ts(value):
    hms, ms = value.split(",")
    h, m, s = [int(part) for part in hms.split(":")]
    return h * 3600 + m * 60 + s + int(ms) / 1000


def format_ts(seconds):
    whole = int(seconds)
    ms = int(round((seconds - whole) * 1000))
    if ms == 1000:
        whole += 1
        ms = 0
    h = whole // 3600
    m = (whole % 3600) // 60
    s = whole % 60
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def wrap_text(text):
    text = re.sub(r"\s+", "", text)
    if len(text) <= 18:
        return text
    split = len(text) // 2
    punctuation = "，。？！；："
    for offset in range(0, 9):
        for pos in (split + offset, split - offset):
            if 0 < pos < len(text) and text[pos - 1] in punctuation:
                return text[:pos] + "\n" + text[pos:]
    return text[:split] + "\n" + text[split:]


if __name__ == "__main__":
    main()
