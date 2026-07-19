#!/usr/bin/env python3
import argparse
import difflib
import json
import math
import pathlib
import re
import shutil
import subprocess
from dataclasses import dataclass
from typing import List, Optional, Tuple


ROOT = pathlib.Path("/Users/jason/Documents/shotfun-agent")
DEFAULT_INPUT_DIR = ROOT / "shotfun-output/kids-talkshow-reference-20260616/douyin-skill-youtube"
DEFAULT_OUTPUT_DIR = ROOT / "shotfun-output/kids-talkshow-reference-20260616/ocr-reanalysis"
OCR_SWIFT = ROOT / "scripts/cli/ocr-images.swift"


@dataclass
class VideoEntry:
    source_id: str
    mp4_path: pathlib.Path
    title: str
    info_path: Optional[pathlib.Path]


def run(cmd: List[str]) -> str:
    completed = subprocess.run(cmd, check=True, text=True, capture_output=True)
    return completed.stdout


def ffprobe_json(video_path: pathlib.Path) -> dict:
    stdout = run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration:stream=codec_type,width,height,r_frame_rate",
            "-of",
            "json",
            str(video_path),
        ]
    )
    return json.loads(stdout)


def seconds_to_ts(value: float) -> str:
    total_ms = int(round(value * 1000))
    hours, rem = divmod(total_ms, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    seconds, ms = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d}.{ms:03d}"


def seconds_to_srt_ts(value: float) -> str:
    total_ms = int(round(value * 1000))
    hours, rem = divmod(total_ms, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    seconds, ms = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d},{ms:03d}"


def normalize_text(text: str) -> str:
    text = text.replace("|", "I")
    text = text.replace("—", "-")
    text = re.sub(r"^[0-9]\s+", "", text)
    text = text.replace("..", ".")
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"\s*-\s*", "-", text)
    text = text.strip(" .,'\"")
    return text.strip()


def similar(a: str, b: str) -> float:
    return difflib.SequenceMatcher(None, a.lower(), b.lower()).ratio()


def text_quality(text: str) -> tuple[int, int]:
    alpha_count = sum(1 for ch in text if ch.isalpha())
    return (alpha_count, len(text))


def is_noise(text: str) -> bool:
    if not text:
        return True
    cleaned = re.sub(r"[^A-Za-z0-9?!.', -]", "", text)
    if len(cleaned.strip()) < 2:
        return True
    if cleaned.strip().lower() in {"haha", "ha", "hm", "hmm"}:
        return True
    return False


def pick_mp4(folder: pathlib.Path) -> Optional[pathlib.Path]:
    candidates = sorted(folder.glob("*.mp4"))
    if not candidates:
        return None
    ranked = sorted(
        candidates,
        key=lambda path: (
            0 if any(ch.isalpha() for ch in path.stem) else 1,
            len(path.name),
            path.name,
        ),
    )
    return ranked[0]


def discover_videos(base_dir: pathlib.Path) -> List[VideoEntry]:
    entries: List[VideoEntry] = []
    for folder in sorted(path for path in base_dir.iterdir() if path.is_dir() and path.name[:2].isdigit()):
        mp4_path = pick_mp4(folder)
        if not mp4_path:
            continue
        info_path = next(iter(sorted(folder.glob("*.info.json"))), None)
        title = mp4_path.stem
        if info_path and info_path.exists():
            try:
                info = json.loads(info_path.read_text())
                title = info.get("title") or title
            except Exception:
                pass
        entries.append(VideoEntry(source_id=folder.name[:2], mp4_path=mp4_path, title=title, info_path=info_path))
    return entries


def extract_frames(video: VideoEntry, work_dir: pathlib.Path, interval: float) -> List[Tuple[float, pathlib.Path]]:
    frames_dir = work_dir / "frames"
    crops_dir = work_dir / "subtitle-crops"
    if frames_dir.exists():
        shutil.rmtree(frames_dir)
    if crops_dir.exists():
        shutil.rmtree(crops_dir)
    frames_dir.mkdir(parents=True, exist_ok=True)
    crops_dir.mkdir(parents=True, exist_ok=True)

    fps_expr = f"fps=1/{interval}"
    frame_pattern = str(frames_dir / "frame_%05d.jpg")
    crop_pattern = str(crops_dir / "crop_%05d.jpg")

    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(video.mp4_path),
            "-vf",
            f"{fps_expr},scale=-2:720",
            frame_pattern,
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(video.mp4_path),
            "-vf",
            f"{fps_expr},scale=-2:720,crop=iw:ih*0.32:0:ih*0.68,eq=contrast=1.4:brightness=0.02:saturation=0",
            crop_pattern,
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    crops = sorted(crops_dir.glob("crop_*.jpg"))
    return [(index * interval, crop) for index, crop in enumerate(crops)]


def run_ocr_batch(image_paths: List[pathlib.Path]) -> List[dict]:
    if not image_paths:
        return []
    stdout = run(["swift", str(OCR_SWIFT), *[str(path) for path in image_paths]])
    results = []
    for line in stdout.splitlines():
        if not line.strip():
            continue
        results.append(json.loads(line))
    return results


def extract_subtitle_text(ocr_lines: List[dict], max_min_y: Optional[float] = None) -> str:
    picked = []
    for line in ocr_lines:
        text = normalize_text(line.get("text", ""))
        min_y = float(line.get("minY", 0))
        if max_min_y is not None and min_y > max_min_y:
            continue
        if is_noise(text):
            continue
        picked.append(text)
    if not picked:
        return ""
    merged = " ".join(picked)
    merged = re.sub(r"\s+", " ", merged).strip()
    return merged


def build_segments(ocr_results: List[dict], interval: float, duration: float, max_min_y: Optional[float] = None) -> List[dict]:
    segments = []
    current = None

    for index, result in enumerate(ocr_results):
        start = index * interval
        text = extract_subtitle_text(result.get("lines", []), max_min_y=max_min_y)
        if not text:
            continue
        if current and similar(current["text"], text) >= 0.9:
            current["end"] = min(duration, start + interval)
            if text_quality(text) > text_quality(current["text"]):
                current["text"] = text
            continue
        current = {"start": start, "end": min(duration, start + interval), "text": text}
        segments.append(current)

    merged = []
    for seg in segments:
        if merged and similar(merged[-1]["text"], seg["text"]) >= 0.86 and seg["start"] - merged[-1]["end"] <= interval * 1.5:
            merged[-1]["end"] = seg["end"]
            if text_quality(seg["text"]) > text_quality(merged[-1]["text"]):
                merged[-1]["text"] = seg["text"]
        else:
            merged.append(dict(seg))
    return merged


def write_contact_sheet(video: VideoEntry, work_dir: pathlib.Path, interval: float, duration: float):
    preview_interval = max(interval, duration / 24) if duration > 0 else interval
    columns = 4 if duration <= 30 else 5
    rows = max(1, math.ceil((duration / preview_interval) / columns))
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(video.mp4_path),
            "-vf",
            f"fps=1/{preview_interval},scale=240:-1,tile={columns}x{rows}",
            str(work_dir / "contact.jpg"),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def summarize_video(video: VideoEntry, metadata: dict, segments: List[dict], work_dir: pathlib.Path) -> dict:
    streams = metadata.get("streams", [])
    video_stream = next((stream for stream in streams if stream.get("codec_type") == "video"), {})
    duration = float(metadata.get("format", {}).get("duration", 0))
    summary = {
        "sourceId": video.source_id,
        "title": video.title,
        "videoPath": str(video.mp4_path),
        "durationSeconds": duration,
        "resolution": f'{video_stream.get("width", 0)}x{video_stream.get("height", 0)}',
        "subtitleSegments": segments,
        "contactSheet": str(work_dir / "contact.jpg"),
        "ocrJsonl": str(work_dir / "ocr-results.jsonl"),
    }
    return summary


def write_video_files(work_dir: pathlib.Path, summary: dict, ocr_results: List[dict]):
    (work_dir / "ocr-results.jsonl").write_text("\n".join(json.dumps(item, ensure_ascii=False) for item in ocr_results) + "\n")
    (work_dir / "subtitle-segments.json").write_text(json.dumps(summary["subtitleSegments"], ensure_ascii=False, indent=2))
    lines = []
    srt_blocks = []
    for index, seg in enumerate(summary["subtitleSegments"], start=1):
        srt_blocks.append(
            "\n".join(
                [
                    str(index),
                    f'{seconds_to_srt_ts(seg["start"])} --> {seconds_to_srt_ts(seg["end"])}',
                    seg["text"],
                ]
            )
        )
    for seg in summary["subtitleSegments"]:
        lines.append(f'{seconds_to_ts(seg["start"])} - {seconds_to_ts(seg["end"])}  {seg["text"]}')
    (work_dir / "subtitle-segments.txt").write_text("\n".join(lines) + ("\n" if lines else ""))
    (work_dir / "subtitle-segments.srt").write_text("\n\n".join(srt_blocks) + ("\n" if srt_blocks else ""))


def build_markdown(all_summaries: List[dict]) -> str:
    lines = [
        "# Kids Talk-show OCR Reanalysis",
        "",
        "This pass is rebuilt from extracted video frames and on-screen subtitle OCR, not from the previous ASR output.",
        "",
    ]
    for summary in all_summaries:
        lines.extend(
            [
                f'## Source {summary["sourceId"]}',
                "",
                f'- title: {summary["title"]}',
                f'- video: `{summary["videoPath"]}`',
                f'- duration: {summary["durationSeconds"]:.2f}s',
                f'- resolution: {summary["resolution"]}',
                f'- contact sheet: `{summary["contactSheet"]}`',
                "",
                "### OCR subtitle timeline",
                "",
            ]
        )
        if summary["subtitleSegments"]:
            for seg in summary["subtitleSegments"]:
                lines.append(f'- `{seconds_to_ts(seg["start"])} - {seconds_to_ts(seg["end"])}` {seg["text"]}')
        else:
            lines.append("- No stable subtitle text was detected from sampled frames.")
        lines.append("")
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input-dir", default=str(DEFAULT_INPUT_DIR))
    parser.add_argument("--output-dir", default=str(DEFAULT_OUTPUT_DIR))
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--sources", default="")
    args = parser.parse_args()

    input_dir = pathlib.Path(args.input_dir)
    output_dir = pathlib.Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    videos = discover_videos(input_dir)
    requested_sources = {item.strip() for item in args.sources.split(",") if item.strip()}
    if requested_sources:
        videos = [video for video in videos if video.source_id in requested_sources]
    if args.limit > 0:
        videos = videos[: args.limit]

    all_summaries = []
    for video in videos:
        work_dir = output_dir / video.source_id
        work_dir.mkdir(parents=True, exist_ok=True)
        metadata = ffprobe_json(video.mp4_path)
        duration = float(metadata.get("format", {}).get("duration", 0))
        interval = 0.5 if duration <= 60 else 1.0
        frame_info = extract_frames(video, work_dir, interval)
        image_paths = [path for _, path in frame_info]
        ocr_results = []
        for start in range(0, len(image_paths), 60):
            batch = image_paths[start : start + 60]
            ocr_results.extend(run_ocr_batch(batch))
        segments = build_segments(ocr_results, interval, duration)
        if not segments:
            full_frame_paths = sorted((work_dir / "frames").glob("frame_*.jpg"))
            full_frame_results = []
            for start in range(0, len(full_frame_paths), 60):
                batch = full_frame_paths[start : start + 60]
                full_frame_results.extend(run_ocr_batch(batch))
            fallback_segments = build_segments(full_frame_results, interval, duration, max_min_y=0.35)
            if fallback_segments:
                ocr_results = full_frame_results
                segments = fallback_segments
        write_contact_sheet(video, work_dir, interval, duration)
        summary = summarize_video(video, metadata, segments, work_dir)
        write_video_files(work_dir, summary, ocr_results)
        (work_dir / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2))
        all_summaries.append(summary)

    markdown = build_markdown(all_summaries)
    (output_dir / "kids_talkshow_ocr_reanalysis.md").write_text(markdown)
    (output_dir / "index.json").write_text(json.dumps(all_summaries, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
