#!/usr/bin/env python3
import argparse
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


DEFAULT_FONT_FILE = "/System/Library/Fonts/Supplemental/Arial.ttf"
DEFAULT_FONT_SIZE = 16
DEFAULT_MARGIN_V = 80


def main():
    parser = argparse.ArgumentParser(description="Write SRT files and burn subtitles into kids talk-show clips.")
    parser.add_argument("--spec-file", required=True, help="JSON spec with clip paths and subtitle cues.")
    parser.add_argument("--output-dir", help="Override subtitle output directory.")
    parser.add_argument("--variant-key", default="default", help="Manifest variant key, for example en or zh-cn.")
    parser.add_argument("--language", default="und", help="BCP-47-ish language tag for the subtitle variant.")
    parser.add_argument("--subtitles-dir-name", default="subtitles")
    parser.add_argument("--subtitled-dir-name", default="subtitled-clips")
    parser.add_argument("--font-file", default=DEFAULT_FONT_FILE)
    parser.add_argument("--font-size", type=int, default=DEFAULT_FONT_SIZE)
    parser.add_argument("--margin-v", type=int, default=DEFAULT_MARGIN_V)
    parser.add_argument("--preset", default="veryfast")
    parser.add_argument("--crf", default="18")
    args = parser.parse_args()

    spec_path = Path(args.spec_file).resolve()
    spec = json.loads(spec_path.read_text(encoding="utf-8"))

    base_dir = Path(args.output_dir).resolve() if args.output_dir else spec_path.parent
    subtitles_dir = base_dir / args.subtitles_dir_name
    subtitled_dir = base_dir / args.subtitled_dir_name
    subtitles_dir.mkdir(parents=True, exist_ok=True)
    subtitled_dir.mkdir(parents=True, exist_ok=True)

    manifest_path = Path(spec.get("manifestPath", base_dir / "manifest.json"))
    manifest = load_manifest(manifest_path)

    outputs = []
    for clip in spec["clips"]:
      clip_id = clip["id"]
      label = clip["label"]
      input_path = Path(clip["videoPath"]).resolve()
      srt_path = subtitles_dir / f"{clip_id}_{label}.srt"
      output_path = subtitled_dir / f"{clip_id}_{label}.subtitled.mp4"

      write_srt(srt_path, clip["cues"])
      burn_subtitles(
          input_path=input_path,
          srt_path=srt_path,
          output_path=output_path,
          font_file=args.font_file,
          font_size=args.font_size,
          margin_v=args.margin_v,
          preset=args.preset,
          crf=args.crf,
          work_dir=base_dir / "subtitle-render" / clip_id,
      )

      update_manifest(
          manifest,
          clip_id,
          srt_path,
          output_path,
          variant_key=args.variant_key,
          language=args.language,
      )
      outputs.append({
          "id": clip_id,
          "srtPath": str(srt_path),
          "subtitledPath": str(output_path),
      })
      print(f"completed {clip_id}: {output_path}")

    if manifest is not None:
      manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    print(json.dumps({
        "ok": True,
        "specFile": str(spec_path),
        "subtitlesDir": str(subtitles_dir),
        "subtitledDir": str(subtitled_dir),
        "outputs": outputs,
    }, ensure_ascii=False, indent=2))


def load_manifest(manifest_path: Path):
    if not manifest_path.exists():
        return None
    return json.loads(manifest_path.read_text(encoding="utf-8"))


def update_manifest(manifest, clip_id: str, srt_path: Path, output_path: Path, *, variant_key: str, language: str):
    if manifest is None:
        return
    clips = manifest.get("clips")
    if not isinstance(clips, list):
        return
    for clip in clips:
        if clip.get("id") == clip_id:
            if variant_key in {"default", "primary"}:
                clip["subtitleSrt"] = str(srt_path)
                clip["subtitledPath"] = str(output_path)
            variants = clip.setdefault("subtitleVariants", {})
            variants[variant_key] = {
                "language": language,
                "srtPath": str(srt_path),
                "subtitledPath": str(output_path),
            }
            break


def write_srt(path: Path, cues):
    blocks = []
    for index, cue in enumerate(cues, start=1):
        blocks.append(
            f"{index}\n{format_ts(float(cue['start']))} --> {format_ts(float(cue['end']))}\n{cue['text']}"
        )
    path.write_text("\n\n".join(blocks) + "\n", encoding="utf-8")


def burn_subtitles(*, input_path: Path, srt_path: Path, output_path: Path, font_file: str, font_size: int, margin_v: int, preset: str, crf: str, work_dir: Path):
    frames_in = work_dir / "frames-in"
    frames_out = work_dir / "frames-out"
    audio_path = work_dir / "audio.m4a"
    frames_in.mkdir(parents=True, exist_ok=True)
    frames_out.mkdir(parents=True, exist_ok=True)

    fps = video_fps(input_path)
    run(["ffmpeg", "-y", "-i", str(input_path), "-q:v", "2", str(frames_in / "frame-%06d.jpg")])
    run(["ffmpeg", "-y", "-i", str(input_path), "-vn", "-c:a", "copy", str(audio_path)])

    subtitles = load_srt(srt_path)
    font = ImageFont.truetype(font_file, font_size * 2)
    frames = sorted(frames_in.glob("frame-*.jpg"))
    for index, frame in enumerate(frames, start=1):
        current_time = (index - 1) / fps
        draw_subtitle(
            frame_path=frame,
            out_path=frames_out / frame.name,
            text=active_text(subtitles, current_time),
            font=font,
            margin_v=margin_v,
        )

    run([
        "ffmpeg",
        "-y",
        "-framerate",
        str(fps),
        "-i",
        str(frames_out / "frame-%06d.jpg"),
        "-i",
        str(audio_path),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-preset",
        preset,
        "-crf",
        str(crf),
        "-c:a",
        "copy",
        "-shortest",
        str(output_path),
    ])


def load_srt(path: Path):
    blocks = path.read_text(encoding="utf-8").strip().split("\n\n")
    subtitles = []
    for block in blocks:
        lines = block.splitlines()
        if len(lines) < 3 or "-->" not in lines[1]:
            continue
        start_raw, end_raw = [part.strip() for part in lines[1].split("-->")]
        subtitles.append((parse_ts(start_raw), parse_ts(end_raw), "\n".join(lines[2:])))
    return subtitles


def active_text(subtitles, current_time):
    for start, end, text in subtitles:
        if start <= current_time <= end:
            return text
    return None


def draw_subtitle(*, frame_path: Path, out_path: Path, text: str, font, margin_v: int):
    image = Image.open(frame_path).convert("RGB")
    draw = ImageDraw.Draw(image)
    width, height = image.size
    if text:
        lines = wrap_text(text).split("\n")
        boxes = [draw.textbbox((0, 0), line, font=font, stroke_width=3) for line in lines]
        line_heights = [box[3] - box[1] for box in boxes]
        total_height = sum(line_heights) + max(0, len(lines) - 1) * 10
        y = height - total_height - margin_v
        for line, box, line_height in zip(lines, boxes, line_heights):
            line_width = box[2] - box[0]
            x = (width - line_width) / 2
            draw.text(
                (x, y),
                line,
                font=font,
                fill=(255, 255, 255),
                stroke_width=3,
                stroke_fill=(0, 0, 0),
            )
            y += line_height + 10
    image.save(out_path, quality=95)


def wrap_text(text: str) -> str:
    text = " ".join(text.split())
    if len(text) <= 36:
        return text
    split = len(text) // 2
    for offset in range(0, 12):
        for position in (split + offset, split - offset):
            if 0 < position < len(text) and text[position] == " ":
                return text[:position] + "\n" + text[position + 1:]
    return text


def parse_ts(value: str) -> float:
    hms, millis = value.split(",")
    hours, minutes, seconds = [int(part) for part in hms.split(":")]
    return hours * 3600 + minutes * 60 + seconds + int(millis) / 1000


def video_fps(path: Path) -> float:
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=r_frame_rate",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    value = result.stdout.strip()
    if "/" in value:
        numerator, denominator = value.split("/", 1)
        return float(numerator) / float(denominator)
    return float(value)


def format_ts(seconds: float) -> str:
    millis = int(round(seconds * 1000))
    hours = millis // 3_600_000
    millis %= 3_600_000
    minutes = millis // 60_000
    millis %= 60_000
    secs = millis // 1000
    millis %= 1000
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def run(cmd):
    subprocess.run(cmd, check=True)


if __name__ == "__main__":
    main()
