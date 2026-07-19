#!/usr/bin/env python3
"""Create an enriched talking-head edit with HyperFrames-style inserts.

This script is intentionally local/offline:
- it reads an existing sange-selfuse-koubo run folder;
- generates lightweight information-motion inserts for selected shots;
- overlays those inserts plus tags/icons on the talking-head clips;
- concatenates the processed clips into a final MP4.
"""

from __future__ import annotations

import argparse
import html
import json
import math
import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


WIDTH = 1280
HEIGHT = 720
FPS = 30
DEFAULT_FONT = Path(
    "/System/Library/AssetsV2/com_apple_MobileAsset_Font8/"
    "53fe5be564086fefc7523ccd0a31200acf92e0e5.asset/AssetData/STHEITI.ttf"
)


def main() -> None:
    args = parse_args()
    run_dir = args.run_dir.resolve()
    output_dir = (args.output_dir or run_dir / "enriched").resolve()
    final_path = (args.final or output_dir / "final-enriched.mp4").resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "clips").mkdir(parents=True, exist_ok=True)
    (output_dir / "hyperframes").mkdir(parents=True, exist_ok=True)
    (output_dir / "overlays").mkdir(parents=True, exist_ok=True)

    font_path = args.font_file or DEFAULT_FONT
    shot_indexes = discover_shot_indexes(run_dir)
    shots = [load_shot(run_dir, index) for index in shot_indexes]
    mixed_indexes = {int(item) for item in args.mix_shots.split(",") if item.strip()}
    hyperframes: dict[int, Path] = {}
    processed: list[Path] = []

    for shot in shots:
        if shot["index"] not in mixed_indexes:
            continue
        insert_path = output_dir / "hyperframes" / f"shot-{shot['index']:02d}-hyperframe.mp4"
        render_hyperframe_insert(
            shot,
            insert_path,
            font_path,
            output_dir / "hyperframes",
            renderer=args.insert_renderer,
        )
        hyperframes[shot["index"]] = insert_path

    for shot in shots:
        overlay_path = output_dir / "overlays" / f"shot-{shot['index']:02d}-overlay.png"
        render_overlay(shot, overlay_path, font_path, mixed=shot["index"] in mixed_indexes)
        clip_path = output_dir / "clips" / f"shot-{shot['index']:02d}-processed.mp4"
        if shot["index"] in mixed_indexes:
            compose_mixed_clip(shot["video"], hyperframes[shot["index"]], overlay_path, clip_path)
        else:
            compose_tagged_clip(shot["video"], overlay_path, clip_path)
        processed.append(clip_path)

    concat_list = output_dir / "concat-list.txt"
    concat_list.write_text("".join(f"file '{escape_concat_path(path)}'\n" for path in processed), encoding="utf-8")
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_list), "-c", "copy", str(final_path)])

    manifest = {
        "ok": True,
        "runDir": str(run_dir),
        "outputDir": str(output_dir),
        "finalVideo": str(final_path),
        "mixedShots": sorted(mixed_indexes),
        "hyperframes": {f"shot-{index:02d}": str(path) for index, path in hyperframes.items()},
        "processedClips": [str(path) for path in processed],
    }
    (output_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(manifest, ensure_ascii=False, indent=2))


def load_shot(run_dir: Path, index: int) -> dict:
    shot_id = f"shot-{index:02d}"
    result_path = run_dir / "video" / f"{shot_id}.json"
    script_path = run_dir / "script" / f"{shot_id}.txt"
    if not result_path.exists():
        raise FileNotFoundError(result_path)
    data = json.loads(result_path.read_text(encoding="utf-8"))
    video_path = None
    for item in data.get("localFiles", []):
        if item.get("kind") == "video":
            video_path = item.get("path")
            break
    if not video_path:
        for item in data.get("artifacts", []):
            if item.get("kind") == "video":
                video_path = item.get("localPath")
                break
    if not video_path or not Path(video_path).exists():
        raise FileNotFoundError(f"Missing local video for {shot_id}: {video_path}")
    return {
        "index": index,
        "id": shot_id,
        "video": Path(video_path),
        "script": script_path.read_text(encoding="utf-8").strip() if script_path.exists() else "",
        "duration": probe_duration(Path(video_path)),
        "label": shot_label(index),
    }


def discover_shot_indexes(run_dir: Path) -> list[int]:
    video_dir = run_dir / "video"
    indexes: list[int] = []
    for path in sorted(video_dir.glob("shot-*.json")):
        try:
            indexes.append(int(path.stem.split("-")[-1]))
        except ValueError:
            continue
    if not indexes:
        raise FileNotFoundError(f"No shot JSON files found under {video_dir}")
    return indexes


def render_hyperframe_insert(shot: dict, output_path: Path, font_path: Path, work_dir: Path, renderer: str) -> None:
    if renderer in {"auto", "hyperframes"} and shutil.which("npx"):
        try:
            render_hyperframes_project(shot, output_path, work_dir)
            return
        except subprocess.CalledProcessError:
            if renderer == "hyperframes":
                raise

    render_pillow_insert(shot, output_path, font_path, work_dir)


def render_hyperframes_project(shot: dict, output_path: Path, work_dir: Path) -> None:
    spec = hyperframe_spec(shot["index"])
    project_dir = work_dir / f"shot-{shot['index']:02d}-hf-project"
    renders_dir = project_dir / "renders"
    project_dir.mkdir(parents=True, exist_ok=True)
    renders_dir.mkdir(parents=True, exist_ok=True)
    duration = max(0.2, float(shot["duration"]))

    (project_dir / "hyperframes.json").write_text(
        json.dumps(
            {
                "$schema": "https://hyperframes.heygen.com/schema/hyperframes.json",
                "registry": "https://raw.githubusercontent.com/heygen-com/hyperframes/main/registry",
                "paths": {
                    "blocks": "compositions",
                    "components": "compositions/components",
                    "assets": "assets",
                },
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    (project_dir / "meta.json").write_text(
        json.dumps(
            {
                "id": f"koubo-shot-{shot['index']:02d}",
                "name": f"Koubo shot {shot['index']:02d} HyperFrames insert",
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    (project_dir / "package.json").write_text(
        json.dumps(
            {
                "name": f"koubo-shot-{shot['index']:02d}-hyperframe",
                "private": True,
                "type": "module",
                "scripts": {
                    "render": "npx --yes hyperframes@0.6.30 render",
                    "check": "npx --yes hyperframes@0.6.30 lint && npx --yes hyperframes@0.6.30 inspect",
                },
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    (project_dir / "index.html").write_text(render_hyperframes_index(spec, duration), encoding="utf-8")

    run(
        [
            "npx",
            "--yes",
            "hyperframes@0.6.30",
            "render",
            "--quality",
            "draft",
            "--fps",
            str(FPS),
            "--workers",
            "1",
            "--output",
            str(output_path),
            str(project_dir),
        ],
        cwd=project_dir,
    )


def render_hyperframes_index(spec: dict, duration: float) -> str:
    cards = "\n".join(
        f"""
        <div id="card-{index}" class="clip card card-{index}" data-start="0" data-duration="{duration:.3f}" data-track-index="{index + 9}">
          <span></span>
          <strong>{html.escape(label)}</strong>
          <i></i>
        </div>"""
        for index, label in enumerate(spec["cards"], start=1)
    )
    return f"""<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1280, height=720" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
    <style>
      * {{ box-sizing: border-box; }}
      html, body {{
        margin: 0;
        width: 1280px;
        height: 720px;
        overflow: hidden;
        background: #f6f2e8;
        color: #17202a;
        font-family: "Noto Sans JP", "Inter", sans-serif;
      }}
      #root {{
        position: relative;
        width: 1280px;
        height: 720px;
        background:
          linear-gradient(110deg, rgba(46, 90, 172, 0.09), transparent 38%, rgba(24, 161, 118, 0.07)),
          linear-gradient(rgba(23, 32, 42, 0.055) 1px, transparent 1px),
          linear-gradient(90deg, rgba(23, 32, 42, 0.045) 1px, transparent 1px),
          #f6f2e8;
        background-size: auto, 52px 52px, 52px 52px, auto;
        overflow: hidden;
      }}
      .frame {{
        position: absolute;
        left: 46px;
        top: 46px;
        width: 1188px;
        height: 628px;
        border: 3px solid #d7d0c2;
        background: #fffdf7;
      }}
      .bar {{
        position: absolute;
        left: 72px;
        top: 72px;
        width: 14px;
        height: 576px;
        background: #ffcc45;
      }}
      .title {{
        position: absolute;
        left: 118px;
        top: 94px;
        font-size: 58px;
        line-height: 1;
        font-weight: 700;
        letter-spacing: 0;
      }}
      .kicker {{
        position: absolute;
        left: 122px;
        top: 172px;
        font-size: 27px;
        color: #416071;
        letter-spacing: 0;
      }}
      .card {{
        position: absolute;
        top: 248px;
        width: 296px;
        height: 176px;
        border: 4px solid #2e5aac;
        background: #fff;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 34px;
        font-weight: 650;
      }}
      .card span {{
        position: absolute;
        left: 20px;
        top: 28px;
        width: 34px;
        height: 34px;
        background: currentColor;
      }}
      .card i {{
        position: absolute;
        left: 84px;
        bottom: 38px;
        width: 160px;
        height: 4px;
        background: #d8dee8;
      }}
      .card-1 {{ left: 124px; color: #2e5aac; }}
      .card-2 {{ left: 492px; color: #18a176; border-color: #18a176; }}
      .card-3 {{ left: 860px; color: #f0aa22; border-color: #f0aa22; }}
      .card strong {{ color: #17202a; font-style: normal; }}
      .line {{
        position: absolute;
        left: 226px;
        top: 456px;
        width: 828px;
        height: 4px;
        background: #d8dee8;
      }}
      .marker {{
        position: absolute;
        left: 226px;
        top: 448px;
        width: 72px;
        height: 16px;
        background: #ffcc45;
      }}
      .footer {{
        position: absolute;
        left: 122px;
        top: 528px;
        font-size: 30px;
        font-weight: 560;
        letter-spacing: 0;
      }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{duration:.3f}" data-width="1280" data-height="720">
      <div id="frame" class="clip frame" data-start="0" data-duration="{duration:.3f}" data-track-index="0"></div>
      <div id="bar" class="clip bar" data-start="0" data-duration="{duration:.3f}" data-track-index="1"></div>
      <div id="title" class="clip title" data-start="0" data-duration="{duration:.3f}" data-track-index="2">{html.escape(spec["title"])}</div>
      <div id="kicker" class="clip kicker" data-start="0" data-duration="{duration:.3f}" data-track-index="3">{html.escape(spec["kicker"])}</div>
      {cards}
      <div id="line" class="clip line" data-start="0" data-duration="{duration:.3f}" data-track-index="6"></div>
      <div id="marker" class="clip marker" data-start="0" data-duration="{duration:.3f}" data-track-index="7"></div>
      <div id="footer" class="clip footer" data-start="0" data-duration="{duration:.3f}" data-track-index="8">{html.escape(spec["footer"])}</div>
    </div>
    <script>
      window.__timelines = window.__timelines || {{}};
      const duration = {duration:.3f};
      const tl = gsap.timeline({{ paused: true }});
      tl.from("#title", {{ opacity: 0, y: 24, duration: 0.45, ease: "power2.out" }}, 0.05)
        .from("#kicker", {{ opacity: 0, y: 14, duration: 0.45, ease: "power2.out" }}, 0.18)
        .from(".card", {{ opacity: 0, y: 34, stagger: 0.16, duration: 0.55, ease: "back.out(1.5)" }}, 0.38)
        .to("#card-1", {{ y: -10, duration: 0.8, yoyo: true, repeat: Math.max(1, Math.floor(duration / 1.6)), ease: "sine.inOut" }}, 0.9)
        .to("#card-2", {{ y: 10, duration: 0.82, yoyo: true, repeat: Math.max(1, Math.floor(duration / 1.64)), ease: "sine.inOut" }}, 0.96)
        .to("#card-3", {{ y: -8, duration: 0.78, yoyo: true, repeat: Math.max(1, Math.floor(duration / 1.56)), ease: "sine.inOut" }}, 1.02)
        .to("#marker", {{ x: 828, duration: Math.max(0.1, duration - 0.8), ease: "none" }}, 0.4)
        .from("#footer", {{ opacity: 0, x: -20, duration: 0.5, ease: "power2.out" }}, 0.7);
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
"""


def render_pillow_insert(shot: dict, output_path: Path, font_path: Path, work_dir: Path) -> None:
    spec = hyperframe_spec(shot["index"])
    frame_dir = work_dir / f"shot-{shot['index']:02d}-frames"
    frame_dir.mkdir(parents=True, exist_ok=True)
    title_font = ImageFont.truetype(str(font_path), 58)
    kicker_font = ImageFont.truetype(str(font_path), 27)
    card_font = ImageFont.truetype(str(font_path), 34)
    footer_font = ImageFont.truetype(str(font_path), 30)
    total_frames = max(1, math.ceil(shot["duration"] * FPS))

    for frame_index in range(total_frames):
        t = frame_index / FPS
        image = Image.new("RGB", (WIDTH, HEIGHT), "#f6f2e8")
        draw = ImageDraw.Draw(image)
        draw.rectangle((46, 46, 1234, 674), outline="#d7d0c2", width=3)
        draw.rectangle((72, 72, 1208, 648), fill="#fffdf7")
        draw.rectangle((72, 72, 86, 648), fill="#ffcc45")
        draw.text((118, 104), spec["title"], font=title_font, fill="#17202a")
        draw.text((122, 172), spec["kicker"], font=kicker_font, fill="#416071")

        colors = ["#2e5aac", "#18a176", "#f0aa22"]
        xs = [124, 492, 860]
        for card_index, (x, label) in enumerate(zip(xs, spec["cards"])):
            pulse = int(10 * math.sin(t * 2.2 + card_index))
            draw.rectangle((x, 248 + pulse, x + 296, 424 + pulse), fill="#ffffff", outline=colors[card_index], width=4)
            draw.rectangle((x + 20, 276 + pulse, x + 54, 310 + pulse), fill=colors[card_index])
            draw.text((x + 34, 324 + pulse), label, font=card_font, fill="#17202a", anchor="mm")
            draw.line((x + 84, 382 + pulse, x + 244, 382 + pulse), fill="#d8dee8", width=4)

        draw.line((226, 456, 1054, 456), fill="#d8dee8", width=4)
        marker_x = 226 + int((t * 120) % 828)
        draw.rectangle((marker_x, 448, marker_x + 72, 464), fill="#ffcc45")
        draw.text((122, 528), spec["footer"], font=footer_font, fill="#17202a")
        image.save(frame_dir / f"frame-{frame_index:04d}.png")

    run([
        "ffmpeg",
        "-y",
        "-framerate",
        str(FPS),
        "-i",
        str(frame_dir / "frame-%04d.png"),
        "-t",
        f"{shot['duration']:.3f}",
        "-an",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-r",
        str(FPS),
        str(output_path),
    ])


def render_overlay(shot: dict, output_path: Path, font_path: Path, mixed: bool) -> None:
    image = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    small = ImageFont.truetype(str(font_path), 21)
    tag = ImageFont.truetype(str(font_path), 23)
    lower = ImageFont.truetype(str(font_path), 27)

    draw.rounded_rectangle((36, 32, 346, 80), radius=8, fill=(16, 24, 32, 174))
    draw.text((58, 43), "内容生产 Skill 框架", font=tag, fill=(255, 255, 255, 255))
    draw.rounded_rectangle((994, 34, 1244, 72), radius=6, fill=(255, 204, 69, 235))
    draw.text((1010, 43), "Agent Workflow", font=small, fill=(16, 24, 32, 255))
    for x, color in [(116, "#ffcc45"), (140, "#18a176"), (164, "#2e5aac")]:
        draw.rounded_rectangle((x, 98, x + 16, 114), radius=3, fill=color)

    draw.rounded_rectangle((36, 604, 506, 660), radius=8, fill=(255, 255, 255, 200))
    draw.rectangle((36, 604, 44, 660), fill=(255, 204, 69, 255))
    draw.text((58, 618), shot["label"], font=lower, fill=(17, 24, 39, 255))

    if mixed:
        draw.rounded_rectangle((672, 96, 1244, 534), radius=12, fill=(16, 24, 32, 126))
        draw.rounded_rectangle((684, 106, 1232, 150), radius=8, fill=(255, 204, 69, 242))
        draw.text((704, 117), "HyperFrame 混剪段", font=small, fill=(16, 24, 32, 255))
    image.save(output_path)


def compose_tagged_clip(video: Path, overlay: Path, output: Path) -> None:
    run([
        "ffmpeg",
        "-y",
        "-i",
        str(video),
        "-loop",
        "1",
        "-i",
        str(overlay),
        "-filter_complex",
        "[0:v]scale=1280:720,setsar=1[base];[base][1:v]overlay=0:0:shortest=1[v]",
        "-map",
        "[v]",
        "-map",
        "0:a?",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-r",
        str(FPS),
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-shortest",
        str(output),
    ])


def compose_mixed_clip(video: Path, insert: Path, overlay: Path, output: Path) -> None:
    run([
        "ffmpeg",
        "-y",
        "-i",
        str(video),
        "-i",
        str(insert),
        "-loop",
        "1",
        "-i",
        str(overlay),
        "-filter_complex",
        "[0:v]scale=1280:720,setsar=1,boxblur=10:3,eq=brightness=-0.09:saturation=0.72[bg];"
        "[0:v]scale=960:720,setsar=1,crop=704:720:128:0[speaker];"
        "[1:v]scale=548:308,setsar=1[insert];"
        "[bg][speaker]overlay=0:0[split];"
        "[split][insert]overlay=684:166[tmp];"
        "[tmp][2:v]overlay=0:0:shortest=1[v]",
        "-map",
        "[v]",
        "-map",
        "0:a?",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-r",
        str(FPS),
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-shortest",
        str(output),
    ])


def hyperframe_spec(index: int) -> dict:
    if index == 2:
        return {
            "title": "工作流案例",
            "kicker": "从口播到产品宣传，内容链路可以模块化复用",
            "cards": ["口播视频", "产品宣传", "视频号案例"],
            "footer": "一套 skill 框架，多种内容生产入口",
        }
    return {
        "title": "Agent 短剧流程",
        "kicker": "从脚本到分镜，再到完整成片的自动化链路",
        "cards": ["剧本拆解", "角色分镜", "视频成片"],
        "footer": "复杂流程交给 agent 串起来，人负责判断和修改",
    }


def shot_label(index: int) -> str:
    return {
        1: "框架即将开源",
        2: "案例能力展示",
        3: "AI 短剧正在推进",
        4: "Agent 生成整部剧",
        5: "客户端与 Agent 结合",
    }.get(index, f"Shot {index}")


def probe_duration(file: Path) -> float:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(file)],
        text=True,
        capture_output=True,
        check=True,
    )
    return float(result.stdout.strip())


def run(command: list[str], cwd: Path | None = None) -> None:
    subprocess.run(command, check=True, cwd=cwd)


def escape_concat_path(path_value: Path) -> str:
    return str(path_value).replace("'", "'\\''")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path)
    parser.add_argument("--final", type=Path)
    parser.add_argument("--mix-shots", default="2,4")
    parser.add_argument("--font-file", type=Path, default=DEFAULT_FONT)
    parser.add_argument("--insert-renderer", choices=["auto", "hyperframes", "pillow"], default="auto")
    return parser.parse_args()


if __name__ == "__main__":
    main()
