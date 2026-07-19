#!/usr/bin/env python3
"""Generate a complete HyperFrames visual video from a koubo run script.

This is different from the enrichment pass: it does not use the talking-head
video as the base image. HyperFrames owns the whole visual surface, while the
existing talking-head final video only provides narration audio.
"""

from __future__ import annotations

import argparse
import html
import json
import shutil
import subprocess
from pathlib import Path


WIDTH = 1280
HEIGHT = 720
FPS = 30


def main() -> None:
    args = parse_args()
    run_dir = args.run_dir.resolve()
    output_dir = (args.output_dir or run_dir / "hyperframes-full-video").resolve()
    project_dir = output_dir / "project"
    assets_dir = project_dir / "assets"
    renders_dir = project_dir / "renders"
    final_path = (args.final or output_dir / "final-hyperframes-full.mp4").resolve()
    for directory in (output_dir, project_dir, assets_dir, renders_dir):
        directory.mkdir(parents=True, exist_ok=True)

    shots = load_shots(run_dir)
    audio_source = args.audio_source or run_dir / "video" / "final.mp4"
    narration_path = assets_dir / "narration.m4a"
    extract_audio(audio_source, narration_path)
    audio_duration = probe_duration(narration_path)

    # Preserve shot proportions but make the visual timeline cover the exact audio.
    total_shot_duration = sum(shot["duration"] for shot in shots)
    if total_shot_duration <= 0:
        raise ValueError("Shot durations must be positive")
    scale = audio_duration / total_shot_duration
    start = 0.0
    for index, shot in enumerate(shots):
        if index == len(shots) - 1:
            shot["start"] = start
            shot["duration"] = max(0.2, audio_duration - start)
        else:
            shot["start"] = start
            shot["duration"] = shot["duration"] * scale
            start += shot["duration"]

    visual_assets = copy_visual_assets(args.visual_assets_dir, assets_dir) if args.visual_assets_dir else {}
    storyboard = build_storyboard(shots, audio_duration, visual_assets)
    write_project_files(project_dir, storyboard, narration_path.name, audio_duration)

    if args.render:
        run(
            [
                "npx",
                "--yes",
                "hyperframes@0.6.30",
                "render",
                "--quality",
                args.quality,
                "--fps",
                str(FPS),
                "--workers",
                str(args.workers),
                "--output",
                str(final_path),
                str(project_dir),
            ],
            cwd=project_dir,
        )

    manifest = {
        "ok": True,
        "runDir": str(run_dir),
        "outputDir": str(output_dir),
        "projectDir": str(project_dir),
        "finalVideo": str(final_path) if final_path.exists() else None,
        "audioSource": str(audio_source),
        "audioDuration": audio_duration,
        "visualAssets": visual_assets,
        "shots": shots,
    }
    (output_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(manifest, ensure_ascii=False, indent=2))


def load_shots(run_dir: Path) -> list[dict]:
    shots: list[dict] = []
    for script_path in sorted((run_dir / "script").glob("shot-*.txt")):
        index = int(script_path.stem.split("-")[-1])
        duration = load_shot_duration(run_dir, index)
        shots.append(
            {
                "index": index,
                "id": f"shot-{index:02d}",
                "script": script_path.read_text(encoding="utf-8").strip(),
                "duration": duration,
            }
        )
    if not shots:
        raise FileNotFoundError(f"No shot scripts found under {run_dir / 'script'}")
    return shots


def load_shot_duration(run_dir: Path, index: int) -> float:
    result_path = run_dir / "video" / f"shot-{index:02d}.json"
    if not result_path.exists():
        return 10.0
    data = json.loads(result_path.read_text(encoding="utf-8"))
    for item in data.get("localFiles", []):
        if item.get("kind") == "video" and item.get("path"):
            path = Path(item["path"])
            if path.exists():
                return probe_duration(path)
    return 10.0


def copy_visual_assets(source_dir: Path, assets_dir: Path) -> dict[int, str]:
    source_dir = source_dir.resolve()
    if not source_dir.exists():
        raise FileNotFoundError(source_dir)
    visual_assets: dict[int, str] = {}
    for index in range(1, 100):
        candidates = [
            source_dir / f"scene-{index:02d}.png",
            source_dir / f"visual-{index:02d}.png",
            source_dir / f"shot-{index:02d}.png",
        ]
        candidates.extend(sorted(source_dir.glob(f"scene-{index:02d}-*.png")))
        source = next((candidate for candidate in candidates if candidate.exists()), None)
        if not source:
            continue
        dest_name = f"scene-{index:02d}-generated.png"
        shutil.copy2(source, assets_dir / dest_name)
        visual_assets[index] = dest_name
    return visual_assets


def build_storyboard(shots: list[dict], duration: float, visual_assets: dict[int, str] | None = None) -> dict:
    visual_assets = visual_assets or {}
    specs = [
        {
            "eyebrow": "OPEN SOURCE",
            "title": "内容生产 Skill 框架",
            "subtitle": "明天开源，每个人都能搭自己的工作流",
            "mode": "opening",
            "nodes": ["口播视频", "产品宣传", "AI 短剧", "行业动态"],
            "note": "把内容生产从一次性工具操作，变成可复用流程资产。",
        },
        {
            "eyebrow": "WORKFLOWS",
            "title": "一套框架，多种内容入口",
            "subtitle": "口播、宣传片、视频号案例可以复用同一套编排",
            "mode": "cards",
            "nodes": ["口播视频", "产品宣传", "视频号案例"],
            "note": "用 skill 描述流程，用 agent 跑完整链路。",
        },
        {
            "eyebrow": "SHORT DRAMA",
            "title": "AI 短剧正在变成流程工程",
            "subtitle": "从剧本到角色，再到分镜和视频成片",
            "mode": "pipeline",
            "nodes": ["故事", "剧本", "角色", "分镜", "视频"],
            "note": "复杂不是障碍，复杂正适合交给 agent 编排。",
        },
        {
            "eyebrow": "AGENT FIRST",
            "title": "从头到尾生成一整部剧",
            "subtitle": "Agent 的优势不是某个按钮，而是完整串起链路",
            "mode": "system",
            "nodes": ["目标", "计划", "执行", "检查", "重试", "成片"],
            "note": "人负责判断和修改，agent 负责把流程跑完。",
        },
        {
            "eyebrow": "NEXT PRODUCT",
            "title": "客户端工具与 Agent 结合",
            "subtitle": "新的产品形态会在未来一个月内发布",
            "mode": "closing",
            "nodes": ["可视化修改", "流程自动化", "经验固化"],
            "note": "不是回到手工工具，而是把好用的编辑体验和 agent 串起来。",
        },
    ]
    scenes = []
    for shot, spec in zip(shots, specs):
        visual_asset = visual_assets.get(shot["index"])
        scenes.append({**spec, **shot, **({"visualAsset": visual_asset} if visual_asset else {})})
    return {
        "meta": {
            "title": "我决定明天把我的 skill 框架开源",
            "duration": duration,
            "width": WIDTH,
            "height": HEIGHT,
            "fps": FPS,
        },
        "scenes": scenes,
    }


def write_project_files(project_dir: Path, storyboard: dict, narration_name: str, duration: float) -> None:
    (project_dir / "hyperframes.json").write_text(
        json.dumps(
            {
                "$schema": "https://hyperframes.heygen.com/schema/hyperframes.json",
                "registry": "https://raw.githubusercontent.com/heygen-com/hyperframes/main/registry",
                "paths": {"blocks": "compositions", "components": "compositions/components", "assets": "assets"},
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    (project_dir / "meta.json").write_text(
        json.dumps({"id": "koubo-full-hyperframes", "name": storyboard["meta"]["title"]}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (project_dir / "package.json").write_text(
        json.dumps(
            {
                "name": "koubo-full-hyperframes",
                "private": True,
                "type": "module",
                "scripts": {
                    "check": "npx --yes hyperframes@0.6.30 lint && npx --yes hyperframes@0.6.30 inspect",
                    "render": "npx --yes hyperframes@0.6.30 render",
                },
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    (project_dir / "storyboard.json").write_text(json.dumps(storyboard, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (project_dir / "script.txt").write_text("\n".join(scene["script"] for scene in storyboard["scenes"]) + "\n", encoding="utf-8")
    (project_dir / "DESIGN.md").write_text(render_design(storyboard), encoding="utf-8")
    (project_dir / "index.html").write_text(render_index(storyboard, narration_name, duration), encoding="utf-8")


def render_design(storyboard: dict) -> str:
    return f"""# {storyboard['meta']['title']}

This is a full HyperFrames visual video generated from the koubo script.

- Canvas: {WIDTH}x{HEIGHT}, 16:9
- Visual style: editorial product explainer, dense but readable
- Audio: extracted from the existing talking-head final video
- Scene logic: one visual scene per spoken segment
- Editing language: full-frame motion graphics, using generated PNG visual assets instead of default icon libraries or SVG-drawn elements when visual assets are provided
"""


def render_index(storyboard: dict, narration_name: str, duration: float) -> str:
    clips: list[str] = []
    timeline_entries: list[str] = []
    track = 0
    for scene in storyboard["scenes"]:
        scene_id = f"scene-{scene['index']:02d}"
        start = scene["start"]
        scene_duration = scene["duration"]
        timeline_entries.append(
            f'{{ id: "{scene_id}", start: {start:.3f}, duration: {scene_duration:.3f}, mode: "{scene["mode"]}" }}'
        )
        scene_clips, track = render_scene(scene, scene_id, track)
        clips.extend(scene_clips)

    return f"""<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width={WIDTH}, height={HEIGHT}" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
    <title>{escape(storyboard['meta']['title'])}</title>
    <style>
      * {{ box-sizing: border-box; }}
      html, body {{
        margin: 0;
        width: {WIDTH}px;
        height: {HEIGHT}px;
        overflow: hidden;
        background: #0f1720;
        color: #f8fafc;
        font-family: "Noto Sans JP", "Inter", sans-serif;
      }}
      #root {{
        position: relative;
        width: {WIDTH}px;
        height: {HEIGHT}px;
        overflow: hidden;
        background: #0f1720;
      }}
      .scene {{
        position: absolute;
        inset: 0;
        overflow: hidden;
      }}
      .scene-bg {{
        position: absolute;
        inset: 0;
        background:
          linear-gradient(115deg, rgba(255, 204, 69, 0.18), transparent 30%, rgba(24, 161, 118, 0.14) 58%, rgba(46, 90, 172, 0.2)),
          linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px),
          linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px),
          #101923;
        background-size: auto, 56px 56px, 56px 56px, auto;
      }}
      .band {{
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 152px;
        background: rgba(4, 8, 14, 0.74);
        border-top: 1px solid rgba(255,255,255,0.14);
      }}
      .eyebrow {{
        position: absolute;
        left: 56px;
        top: 46px;
        padding: 10px 18px;
        border-radius: 8px;
        background: #ffcc45;
        color: #111827;
        font-size: 22px;
        font-weight: 750;
        letter-spacing: 0;
      }}
      .title {{
        position: absolute;
        left: 56px;
        top: 112px;
        width: 720px;
        font-size: 64px;
        line-height: 1.08;
        font-weight: 850;
        letter-spacing: 0;
      }}
      .subtitle {{
        position: absolute;
        left: 60px;
        top: 274px;
        width: 680px;
        font-size: 29px;
        line-height: 1.45;
        color: #dbe4ef;
        letter-spacing: 0;
      }}
      .note {{
        position: absolute;
        left: 64px;
        bottom: 50px;
        width: 760px;
        font-size: 27px;
        line-height: 1.35;
        color: #f8fafc;
        letter-spacing: 0;
      }}
      .side-panel {{
        position: absolute;
        right: 52px;
        top: 84px;
        width: 440px;
        height: 470px;
        border-radius: 8px;
        background: rgba(248, 250, 252, 0.93);
        color: #111827;
        box-shadow: 0 28px 80px rgba(0,0,0,0.34);
        border: 1px solid rgba(255,255,255,0.5);
      }}
      .panel-title {{
        position: absolute;
        right: 82px;
        top: 112px;
        width: 380px;
        font-size: 31px;
        font-weight: 800;
        color: #111827;
      }}
      .visual-asset {{
        position: absolute;
        right: 74px;
        top: 152px;
        width: 390px;
        height: 386px;
        object-fit: contain;
        filter: drop-shadow(0 22px 28px rgba(15, 23, 42, 0.28));
        transform-origin: 50% 55%;
      }}
      .node {{
        position: absolute;
        min-width: 132px;
        height: 54px;
        border-radius: 6px;
        border: 2px solid currentColor;
        background: white;
        color: #2e5aac;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 0 16px;
        font-size: 23px;
        font-weight: 750;
      }}
      .node.green {{ color: #18a176; }}
      .node.gold {{ color: #d79a17; }}
      .node.red {{ color: #d5533f; }}
      .rail {{
        position: absolute;
        height: 4px;
        background: rgba(17, 24, 39, 0.18);
        border-radius: 99px;
      }}
      .cursor {{
        position: absolute;
        width: 76px;
        height: 10px;
        border-radius: 99px;
        background: #ffcc45;
      }}
      .chip-row {{
        position: absolute;
        left: 60px;
        top: 394px;
        display: flex;
        gap: 14px;
      }}
      .chip {{
        padding: 13px 18px;
        border-radius: 999px;
        color: #111827;
        background: #f8fafc;
        font-size: 23px;
        font-weight: 700;
      }}
      .chip:nth-child(2) {{ background: #bbf7d0; }}
      .chip:nth-child(3) {{ background: #bfdbfe; }}
      .chip:nth-child(4) {{ background: #fde68a; }}
      .big-number {{
        position: absolute;
        right: 72px;
        bottom: 40px;
        font-size: 118px;
        line-height: 1;
        font-weight: 900;
        color: rgba(255,255,255,0.17);
      }}
      .divider {{
        position: absolute;
        top: 0;
        bottom: 0;
        left: 818px;
        width: 1px;
        background: rgba(255,255,255,0.2);
      }}
      .script-line {{
        position: absolute;
        right: 78px;
        bottom: 52px;
        width: 394px;
        color: #cbd5e1;
        font-size: 20px;
        line-height: 1.45;
      }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{duration:.3f}" data-width="{WIDTH}" data-height="{HEIGHT}">
      {chr(10).join(clips)}
      <audio id="narration" class="clip" data-start="0" data-duration="{duration:.3f}" data-track-index="{track + 1}" src="assets/{escape(narration_name)}" data-volume="1"></audio>
    </div>
    <script>
      window.__timelines = window.__timelines || {{}};
      const scenes = [{",".join(timeline_entries)}];
      const tl = gsap.timeline({{ paused: true }});
      for (const scene of scenes) {{
        const root = `#${{scene.id}}`;
        const sceneElement = document.getElementById(scene.id);
        tl.fromTo(`${{root}} .anim`, {{ opacity: 0, y: 26 }}, {{ opacity: 1, y: 0, duration: 0.55, stagger: 0.055, ease: "power2.out" }}, scene.start + 0.08);
        tl.fromTo(`${{root}} .side-panel`, {{ opacity: 0, x: 40, scale: 0.98 }}, {{ opacity: 1, x: 0, scale: 1, duration: 0.7, ease: "power3.out" }}, scene.start + 0.22);
        tl.fromTo(`${{root}} .visual-asset`, {{ opacity: 0, y: 22, scale: 0.92, rotate: -2 }}, {{ opacity: 1, y: 0, scale: 1, rotate: 0, duration: 0.72, ease: "back.out(1.35)" }}, scene.start + 0.38);
        tl.to(`${{root}} .visual-asset`, {{ y: -10, scale: 1.035, duration: Math.max(0.8, scene.duration - 1.1), ease: "sine.inOut", yoyo: true, repeat: 1 }}, scene.start + 0.95);
        if (sceneElement && sceneElement.querySelector(".node")) {{
          tl.fromTo(`${{root}} .node`, {{ opacity: 0, y: 18 }}, {{ opacity: 1, y: 0, duration: 0.45, stagger: 0.09, ease: "back.out(1.5)" }}, scene.start + 0.5);
        }}
        if (sceneElement && sceneElement.querySelector(".cursor")) {{
          tl.to(`${{root}} .cursor`, {{ x: 230, duration: Math.max(0.2, scene.duration - 1.2), ease: "none" }}, scene.start + 0.65);
        }}
        tl.to(`${{root}} .scene-bg`, {{ scale: 1.06, duration: scene.duration, ease: "none" }}, scene.start);
        if (scene.duration > 1.2) {{
          tl.to(`${{root}} .anim`, {{ opacity: 0, y: -18, duration: 0.35, stagger: 0.025, ease: "power2.in" }}, scene.start + scene.duration - 0.42);
        }}
      }}
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
"""


def render_scene(scene: dict, scene_id: str, track: int) -> tuple[list[str], int]:
    start = scene["start"]
    duration = scene["duration"]
    colors = ["", "green", "gold", "red", ""]
    positions = [(774, 222), (950, 222), (774, 316), (950, 316), (774, 410), (950, 410)]
    node_html = []
    if not scene.get("visualAsset"):
        for i, node in enumerate(scene["nodes"][:6]):
            x, y = positions[i]
            cls = colors[i % len(colors)]
            track += 1
            node_html.append(
                timed(
                    f"{scene_id}-node-{i}",
                    f"node {cls}".strip(),
                    start,
                    duration,
                    track,
                    escape(node),
                    style=f"left:{x}px;top:{y}px;",
                )
            )
    chips = "".join(f'<span class="chip">{escape(node)}</span>' for node in scene["nodes"][:4])
    pieces = []
    for element_id, class_name, content, style in [
        (f"{scene_id}-bg", "scene-bg", "", ""),
        (f"{scene_id}-band", "band", "", ""),
        (f"{scene_id}-eyebrow", "eyebrow anim", escape(scene["eyebrow"]), ""),
        (f"{scene_id}-title", "title anim", escape(scene["title"]), ""),
        (f"{scene_id}-subtitle", "subtitle anim", escape(scene["subtitle"]), ""),
        (f"{scene_id}-note", "note anim", escape(scene["note"]), ""),
        (f"{scene_id}-divider", "divider", "", ""),
        (f"{scene_id}-panel", "side-panel", "", ""),
        (f"{scene_id}-panel-title", "panel-title anim", "生成资产", ""),
        (f"{scene_id}-chips", "chip-row anim", chips, ""),
        (f"{scene_id}-number", "big-number", f"0{scene['index']}", ""),
        (f"{scene_id}-script", "script-line anim", escape(scene["script"]), ""),
    ]:
        track += 1
        pieces.append(timed(element_id, class_name, start, duration, track, content, style=style))
    if scene.get("visualAsset"):
        track += 1
        pieces.append(
            timed_img(
                f"{scene_id}-visual-asset",
                "visual-asset",
                start,
                duration,
                track,
                f"assets/{escape(scene['visualAsset'])}",
                f"{escape(scene['title'])} visual",
            )
        )
    else:
        for element_id, class_name, content, style in [
            (f"{scene_id}-rail", "rail", "", "left: 774px; top: 496px; width: 316px;"),
            (f"{scene_id}-cursor", "cursor", "", "left: 774px; top: 493px;"),
        ]:
            track += 1
            pieces.append(timed(element_id, class_name, start, duration, track, content, style=style))
    pieces.extend(node_html)
    return [f'<section id="{scene_id}" class="scene">\n' + "\n".join(pieces) + "\n</section>"], track


def timed(element_id: str, class_name: str, start: float, duration: float, track: int, content: str, style: str = "") -> str:
    style_attr = f' style="{style}"' if style else ""
    return (
        f'<div id="{element_id}" class="clip {class_name}" data-start="{start:.3f}" '
        f'data-duration="{duration:.3f}" data-track-index="{track}"{style_attr}>{content}</div>'
    )


def timed_img(element_id: str, class_name: str, start: float, duration: float, track: int, src: str, alt: str) -> str:
    return (
        f'<img id="{element_id}" class="clip {class_name}" data-start="{start:.3f}" '
        f'data-duration="{duration:.3f}" data-track-index="{track}" src="{src}" alt="{alt}" />'
    )


def extract_audio(source: Path, output: Path) -> None:
    if not source.exists():
        raise FileNotFoundError(source)
    run(["ffmpeg", "-y", "-i", str(source), "-vn", "-c:a", "aac", "-b:a", "192k", str(output)])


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


def escape(value: str) -> str:
    return html.escape(str(value), quote=True)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path)
    parser.add_argument("--final", type=Path)
    parser.add_argument("--audio-source", type=Path)
    parser.add_argument("--visual-assets-dir", type=Path)
    parser.add_argument("--render", action="store_true")
    parser.add_argument("--quality", choices=["draft", "standard", "high"], default="draft")
    parser.add_argument("--workers", default="1")
    return parser.parse_args()


if __name__ == "__main__":
    if not shutil.which("npx"):
        raise SystemExit("npx is required to render HyperFrames projects")
    main()
