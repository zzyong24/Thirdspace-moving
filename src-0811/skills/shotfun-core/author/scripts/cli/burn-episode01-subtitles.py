#!/usr/bin/env python3
import math
import os
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path("/Users/jason/Documents/shotfun-agent")
EP_DIR = ROOT / "shotfun-output/projects/us-story-ep1/final/episode-01"
INPUT = EP_DIR / "episode-01-full.mp4"
OUTPUT = EP_DIR / "episode-01-full.zh-sub.mp4"
TMP = EP_DIR / "subtitle-render"
FRAMES_IN = TMP / "frames-in"
FRAMES_OUT = TMP / "frames-out"
AUDIO = TMP / "audio.aac"
FONT = "/System/Library/Fonts/Hiragino Sans GB.ttc"
FPS = 24

SUBTITLES = [
    (1.00, 6.60, "他们不是为了建立一个国家而出发。"),
    (6.60, 14.60, "他们只是想逃离一个\\n不允许他们按良心生活的世界。"),
    (15.60, 21.80, "夜里的脚步声，让祷告突然停住。"),
    (22.00, 30.00, "英国官员：未经许可的聚会。\\n国王和教会已经警告过你们。"),
    (31.00, 37.80, "爱德华：我们没有谋反。\\n我们只是祷告。"),
    (38.00, 45.00, "英国官员：在英格兰，\\n祷告也必须服从秩序。"),
    (46.20, 53.20, "有些决定，不是在热血里做出的。"),
    (53.20, 60.20, "而是在一夜无眠之后。"),
    (61.20, 68.30, "爱德华带走信仰，\\n玛莎带走能让一家人活下去的东西。"),
    (68.40, 75.40, "威廉：海那边真的有自由吗？\\n爱德华：我不知道，但这里已经没有了。"),
    (76.40, 83.80, "玛莎：自由也要吃饭。\\n到了那边，你们都得学会种地。"),
    (84.00, 90.50, "他们没有拥抱，\\n只用一次停顿完成告别。"),
    (91.80, 99.00, "他们以为自己是在离开旧世界。"),
    (99.00, 105.70, "可旧世界的一部分，\\n已经住进了他们心里。"),
    (107.00, 114.20, "港口不是终点，\\n是一个人把过去交出去的地方。"),
    (114.30, 120.90, "玛莎握紧那袋种子，\\n像握住一家人的明天。"),
    (122.40, 129.40, "威廉：父亲，我们还会回来吗？"),
    (129.40, 136.00, "爱德华：不会了。"),
    (137.50, 144.20, "玛莎：看前面，别只看后面。"),
    (144.20, 151.10, "新大陆不是空白纸，\\n它会照出每个人真正相信什么。"),
    (153.00, 160.70, "他们带走了信仰，\\n也带走了旧世界的恐惧、偏见和秩序。"),
    (160.80, 166.40, "他们逃离旧世界，\\n却不知道旧世界会跟着他们一起上船。"),
    (168.00, 175.60, "海上的考验，才刚刚开始。"),
    (175.80, 181.40, "下一集：五月花号。"),
]


def run(cmd):
    subprocess.run(cmd, check=True)


def active_text(t):
    for start, end, text in SUBTITLES:
        if start <= t <= end:
            return text
    return None


def text_bbox(draw, text, font):
    lines = text.split("\\n")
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
        max_w, total_h, line_heights = text_bbox(draw, text, font)
        y = h - total_h - 54
        for idx, line in enumerate(text.split("\\n")):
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


def main():
    TMP.mkdir(parents=True, exist_ok=True)
    FRAMES_IN.mkdir(parents=True, exist_ok=True)
    FRAMES_OUT.mkdir(parents=True, exist_ok=True)

    if not any(FRAMES_IN.glob("frame-*.jpg")):
        run(["ffmpeg", "-y", "-i", str(INPUT), "-q:v", "2", str(FRAMES_IN / "frame-%06d.jpg")])
    run(["ffmpeg", "-y", "-i", str(INPUT), "-vn", "-acodec", "copy", str(AUDIO)])

    font = ImageFont.truetype(FONT, 42)
    frames = sorted(FRAMES_IN.glob("frame-*.jpg"))
    for index, frame in enumerate(frames, start=1):
        t = (index - 1) / FPS
        draw_subtitle(frame, FRAMES_OUT / frame.name, active_text(t), font)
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


if __name__ == "__main__":
    main()
