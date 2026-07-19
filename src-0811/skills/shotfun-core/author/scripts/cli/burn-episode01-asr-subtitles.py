#!/usr/bin/env python3
from pathlib import Path
import subprocess

from PIL import Image, ImageDraw, ImageFont

ROOT = Path("/Users/jason/Documents/shotfun-agent")
EP_DIR = ROOT / "shotfun-output/projects/us-story-ep1/final/episode-01"
INPUT = EP_DIR / "episode-01-full.mp4"
OUTPUT = EP_DIR / "episode-01-full.asr-zh-sub.mp4"
SRT = EP_DIR / "asr/episode-01.aligned.zh.srt"
TMP = EP_DIR / "subtitle-render-asr"
FRAMES_IN = TMP / "frames-in"
FRAMES_OUT = TMP / "frames-out"
AUDIO = TMP / "audio.aac"
FONT = "/System/Library/Fonts/Hiragino Sans GB.ttc"
FPS = 24


def run(cmd):
    subprocess.run(cmd, check=True)


def main():
    TMP.mkdir(parents=True, exist_ok=True)
    FRAMES_IN.mkdir(parents=True, exist_ok=True)
    FRAMES_OUT.mkdir(parents=True, exist_ok=True)

    if not any(FRAMES_IN.glob("frame-*.jpg")):
        run(["ffmpeg", "-y", "-i", str(INPUT), "-q:v", "2", str(FRAMES_IN / "frame-%06d.jpg")])
    run(["ffmpeg", "-y", "-i", str(INPUT), "-vn", "-acodec", "copy", str(AUDIO)])

    subtitles = load_srt(SRT)
    font = ImageFont.truetype(FONT, 42)
    frames = sorted(FRAMES_IN.glob("frame-*.jpg"))
    for index, frame in enumerate(frames, start=1):
        t = (index - 1) / FPS
        draw_subtitle(frame, FRAMES_OUT / frame.name, active_text(subtitles, t), font)
        if index % 500 == 0:
            print(f"rendered {index}/{len(frames)}")

    run([
        "ffmpeg",
        "-y",
        "-framerate",
        str(FPS),
        "-i",
        str(FRAMES_OUT / "frame-%06d.jpg"),
        "-i",
        str(AUDIO),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "18",
        "-preset",
        "veryfast",
        "-c:a",
        "copy",
        "-shortest",
        str(OUTPUT),
    ])
    print(OUTPUT)


def load_srt(path):
    blocks = path.read_text(encoding="utf-8").strip().split("\n\n")
    subtitles = []
    for block in blocks:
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


def parse_ts(value):
    hms, ms = value.split(",")
    h, m, s = [int(part) for part in hms.split(":")]
    return h * 3600 + m * 60 + s + int(ms) / 1000


def text_bbox(draw, text, font):
    lines = text.split("\n")
    widths, heights = [], []
    for line in lines:
        box = draw.textbbox((0, 0), line, font=font, stroke_width=3)
        widths.append(box[2] - box[0])
        heights.append(box[3] - box[1])
    return max(widths), sum(heights) + (len(lines) - 1) * 10, heights


def draw_subtitle(frame_path, out_path, text, font):
    img = Image.open(frame_path).convert("RGB")
    draw = ImageDraw.Draw(img)
    w, h = img.size
    if text:
        _, total_h, line_heights = text_bbox(draw, text, font)
        y = h - total_h - 54
        for idx, line in enumerate(text.split("\n")):
            box = draw.textbbox((0, 0), line, font=font, stroke_width=3)
            line_w = box[2] - box[0]
            x = (w - line_w) / 2
            draw.text(
                (x, y),
                line,
                font=font,
                fill=(255, 255, 255),
                stroke_width=3,
                stroke_fill=(0, 0, 0),
            )
            y += line_heights[idx] + 10
    img.save(out_path, quality=95)


if __name__ == "__main__":
    main()
