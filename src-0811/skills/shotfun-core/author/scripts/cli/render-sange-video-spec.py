#!/usr/bin/env python3
"""Render a timestamp-driven Sange Video Spec as a HyperFrames project."""

from __future__ import annotations

import argparse
import html
import json
import math
import re
import shutil
import subprocess
from pathlib import Path


WIDTH = 1280
HEIGHT = 720
FPS = 30


def main() -> None:
    args = parse_args()
    output_dir = args.output_dir.resolve()
    project_dir = output_dir / "project"
    assets_dir = project_dir / "assets"
    for directory in (output_dir, project_dir, assets_dir):
        directory.mkdir(parents=True, exist_ok=True)

    spec = build_spec(args.transcript.read_text(encoding="utf-8"))
    duration = args.duration or infer_duration(spec["segments"])
    if args.audio:
        audio_name = "narration" + args.audio.suffix
        shutil.copy2(args.audio, assets_dir / audio_name)
    else:
        audio_name = "silent.m4a"
        create_silent_audio(assets_dir / audio_name, duration)

    write_json(output_dir / "storyboard.json", spec)
    (output_dir / "sange-video-spec.md").write_text(render_spec_markdown(spec, duration), encoding="utf-8")
    write_project_files(project_dir, spec, audio_name, duration)

    final_path = (args.final or output_dir / "sange-video-spec-hyperframes.mp4").resolve()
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
        "outputDir": str(output_dir),
        "projectDir": str(project_dir),
        "spec": str(output_dir / "sange-video-spec.md"),
        "storyboard": str(output_dir / "storyboard.json"),
        "finalVideo": str(final_path) if final_path.exists() else None,
        "duration": duration,
        "segmentCount": len(spec["segments"]),
        "audio": str(args.audio) if args.audio else "generated-silence",
    }
    write_json(output_dir / "manifest.json", manifest)
    print(json.dumps(manifest, ensure_ascii=False, indent=2))


def build_spec(raw: str) -> dict:
    chapters: list[dict] = []
    segments: list[dict] = []
    current_chapter = ""
    chapter_index = 0

    for line in raw.splitlines():
        line = line.strip()
        if not line:
            continue
        chapter_match = re.match(r"^第\s*(\d+)\s*章[:：]\s*(.+)$", line)
        if chapter_match:
            chapter_index = int(chapter_match.group(1))
            current_chapter = chapter_match.group(2).strip()
            chapters.append({"index": chapter_index, "title": current_chapter})
            continue
        segment_match = re.match(r"^(\d+):(\d{2})(.*)$", line)
        if not segment_match:
            continue
        minute = int(segment_match.group(1))
        second = int(segment_match.group(2))
        start = minute * 60 + second
        text = cleanup_segment_text(segment_match.group(3).strip())
        if not text:
            continue
        segments.append(
            {
                "index": len(segments) + 1,
                "chapterIndex": chapter_index,
                "chapter": current_chapter,
                "start": start,
                "text": text,
            }
        )

    for index, segment in enumerate(segments):
        if index + 1 < len(segments):
            segment["duration"] = max(1.0, segments[index + 1]["start"] - segment["start"])
        else:
            segment["duration"] = estimate_tail_duration(segment["text"])
        segment.update(build_visual_plan(segment))

    return {
        "title": "用 AI 剪视频，真正花时间的不是剪辑",
        "subtitle": "HyperFrames + Video Spec Builder 完整流程",
        "platform": "视频号 / B站横版",
        "aspectRatio": "16:9",
        "durationTarget": infer_duration(segments),
        "visualTheme": "dense-tech-editorial",
        "chapters": chapters,
        "segments": segments,
    }


def cleanup_segment_text(text: str) -> str:
    text = re.sub(r"^\d+秒钟", "", text)
    text = re.sub(r"^\d+分钟\d+秒钟", "", text)
    text = re.sub(r"^\d+分钟", "", text)
    return text.strip()


def estimate_tail_duration(text: str) -> float:
    return max(6.0, min(10.0, len(text) / 5.2))


def infer_duration(segments: list[dict]) -> float:
    if not segments:
        return 10.0
    last = segments[-1]
    return float(last["start"] + last.get("duration", estimate_tail_duration(last["text"])) + 1.0)


def build_visual_plan(segment: dict) -> dict:
    text = segment["text"]
    if segment["index"] == 1:
        return {
            "layout": "hero",
            "headline": "AI 剪视频",
            "kicker": "真正花时间的不是剪辑",
            "visual": "timeline-question",
            "keywords": ["HyperFrames", "前期准备", "完整流程"],
        }
    if "原理" in segment["chapter"] or "HTML" in text or "浏览器" in text or "代码" in text:
        return {
            "layout": "code-render",
            "headline": "HTML 渲染成视频",
            "kicker": "网页画面逐帧截图，最后拼成 MP4",
            "visual": "browser-stack",
            "keywords": ["HTML", "CSS", "JS", "Frame", "MP4"],
        }
    if "做不到" in text or "实拍" in text or "素材" in text:
        return {
            "layout": "asset-gap",
            "headline": "AI 不能凭空变出所有素材",
            "kicker": "图片、视频、配音、设计文件要提前准备",
            "visual": "asset-board",
            "keywords": ["图片", "视频", "配音", "设计文件"],
        }
    if "Kokoro" in text or "whisper" in text or "字幕" in text:
        return {
            "layout": "tool-chain",
            "headline": "配音 字幕 音效",
            "kicker": "语音、字幕和音效都可以进入同一条工程链路",
            "visual": "audio-subtitle-chain",
            "keywords": ["Kokoro", "Whisper", "字幕", "音效"],
        }
    if "Video Spec Builder" in text or "追问" in text or "五个阶段" in text:
        return {
            "layout": "five-stage",
            "headline": "Video Spec Builder",
            "kicker": "动手之前，把关键决策逼出来",
            "visual": "five-stage-funnel",
            "keywords": ["目的", "素材", "表达", "主题", "参考"],
        }
    if "第一个阶段" in text or "第二个阶段" in text or "第三个阶段" in text or "第四个阶段" in text or "第五个阶段" in text:
        return {
            "layout": "stage-detail",
            "headline": pick_stage_title(text),
            "kicker": "把模糊需求变成可执行约束",
            "visual": "stage-card",
            "keywords": pick_stage_keywords(text),
        }
    if "69个" in text or "组件" in text:
        return {
            "layout": "component-grid",
            "headline": "69 个预设画面组件",
            "kicker": "让每个镜头都有合适的表达形式",
            "visual": "component-matrix",
            "keywords": ["图表", "流程图", "UI模拟", "大字海报"],
        }
    return {
        "layout": "explainer",
        "headline": summarize_headline(text),
        "kicker": "前期越清楚，后期越少返工",
        "visual": "workflow-lane",
        "keywords": extract_keywords(text),
    }


def pick_stage_title(text: str) -> str:
    if "第一个阶段" in text:
        return "阶段一：锁定基本盘"
    if "第二个阶段" in text:
        return "阶段二：盘点素材"
    if "第三个阶段" in text:
        return "阶段三：激发表达手段"
    if "第四个阶段" in text:
        return "阶段四：定视觉主题"
    if "第五个阶段" in text:
        return "阶段五：参考和反例"
    return "五阶段追问"


def pick_stage_keywords(text: str) -> list[str]:
    if "第一个阶段" in text:
        return ["目的", "受众", "平台", "时长", "调性"]
    if "第二个阶段" in text:
        return ["文案", "配音", "真人", "实拍", "Logo"]
    if "第三个阶段" in text:
        return ["动效", "转场", "字幕", "3D", "图表"]
    if "第四个阶段" in text:
        return ["主题", "风格", "色彩", "字体"]
    if "第五个阶段" in text:
        return ["参考", "反例", "边界", "原则"]
    return extract_keywords(text)


def summarize_headline(text: str) -> str:
    if "所以这一期" in text:
        return "非常干的一期"
    if "完整的工作流" in text:
        return "完整工作流"
    if "SpaceX" in text:
        return "别让 AI 瞎猜"
    if "返工" in text:
        return "少返工的关键"
    return text[:16]


def extract_keywords(text: str) -> list[str]:
    candidates = ["脚本", "素材", "节奏", "返工", "代码", "网页", "浏览器", "转场", "字幕", "动画", "3D", "质量检查", "预览", "渲染"]
    found = [word for word in candidates if word in text]
    if found:
        return found[:5]
    chunks = re.split(r"[，,。 ]+", text)
    return [chunk[:6] for chunk in chunks if len(chunk) >= 2][:4] or ["AI剪辑"]


def render_spec_markdown(spec: dict, duration: float) -> str:
    lines = [
        f"# {spec['title']}",
        "",
        "## Summary",
        "",
        f"- 输出形态：横版 16:9 HyperFrames 科普视频",
        f"- 目标时长：{duration:.1f}s",
        "- 核心主线：AI 剪视频不是直接丢一句话给工具，而是先把脚本、素材、节奏和表达方式做成可执行 spec。",
        "- 视觉方向：深色科技编辑风，左侧叙事标题，右侧流程/代码/素材/组件可视化。",
        "- 制作原则：按时间戳推进，每 7-9 秒一个信息镜头，重点内容用大字、流程图、组件矩阵和浏览器渲染隐喻表达。",
        "",
        "## Chapters",
        "",
    ]
    for chapter in spec["chapters"]:
        lines.append(f"- 第 {chapter['index']} 章：{chapter['title']}")
    lines.extend(["", "## Storyboard", ""])
    for segment in spec["segments"]:
        lines.extend(
            [
                f"### {segment['index']:02d}. {format_time(segment['start'])} {segment['headline']}",
                "",
                f"- 章节：{segment['chapter']}",
                f"- 时长：{segment['duration']:.1f}s",
                f"- 画面类型：{segment['layout']}",
                f"- 画面要点：{segment['kicker']}",
                f"- 关键词：{' / '.join(segment['keywords'])}",
                f"- 口播文本：{segment['text']}",
                "",
            ]
        )
    return "\n".join(lines)


def write_project_files(project_dir: Path, spec: dict, audio_name: str, duration: float) -> None:
    write_json(
        project_dir / "hyperframes.json",
        {
            "$schema": "https://hyperframes.heygen.com/schema/hyperframes.json",
            "registry": "https://raw.githubusercontent.com/heygen-com/hyperframes/main/registry",
            "paths": {"blocks": "compositions", "components": "compositions/components", "assets": "assets"},
        },
    )
    write_json(project_dir / "meta.json", {"id": "sange-video-spec", "name": spec["title"]})
    write_json(
        project_dir / "package.json",
        {
            "name": "sange-video-spec",
            "private": True,
            "type": "module",
            "scripts": {
                "check": "npx --yes hyperframes@0.6.30 lint && npx --yes hyperframes@0.6.30 inspect",
                "render": "npx --yes hyperframes@0.6.30 render",
            },
        },
    )
    write_json(project_dir / "storyboard.json", spec)
    (project_dir / "DESIGN.md").write_text(render_spec_markdown(spec, duration), encoding="utf-8")
    (project_dir / "script.txt").write_text("\n".join(segment["text"] for segment in spec["segments"]) + "\n", encoding="utf-8")
    (project_dir / "index.html").write_text(render_index(spec, audio_name, duration), encoding="utf-8")


def render_index(spec: dict, audio_name: str, duration: float) -> str:
    clips: list[str] = []
    timeline_entries: list[str] = []
    track = 0
    for segment in spec["segments"]:
        scene_id = f"scene-{segment['index']:02d}"
        timeline_entries.append(
            f'{{ id: "{scene_id}", start: {segment["start"]:.3f}, duration: {segment["duration"]:.3f}, layout: "{segment["layout"]}" }}'
        )
        scene_html, track = render_scene(segment, scene_id, track)
        clips.append(scene_html)

    return f"""<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width={WIDTH}, height={HEIGHT}" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
    <title>{escape(spec['title'])}</title>
    <style>
      * {{ box-sizing: border-box; }}
      html, body {{
        margin: 0;
        width: {WIDTH}px;
        height: {HEIGHT}px;
        overflow: hidden;
        background: #0c1218;
        color: #f8fafc;
        font-family: "Noto Sans SC", "Noto Sans JP", "Inter", sans-serif;
      }}
      #root {{
        position: relative;
        width: {WIDTH}px;
        height: {HEIGHT}px;
        overflow: hidden;
        background: #0c1218;
      }}
      .scene {{
        position: absolute;
        inset: 0;
        overflow: hidden;
      }}
      .bg {{
        position: absolute;
        inset: 0;
        background:
          radial-gradient(circle at 72% 28%, rgba(255, 204, 69, 0.17), transparent 30%),
          linear-gradient(115deg, rgba(24, 161, 118, 0.18), transparent 38%, rgba(46, 90, 172, 0.22)),
          linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px),
          linear-gradient(90deg, rgba(255,255,255,0.028) 1px, transparent 1px),
          #0c1218;
        background-size: auto, auto, 52px 52px, 52px 52px, auto;
      }}
      .chapter {{
        position: absolute;
        left: 54px;
        top: 42px;
        padding: 9px 15px;
        border-radius: 6px;
        background: #ffcc45;
        color: #111827;
        font-size: 22px;
        font-weight: 850;
      }}
      .timecode {{
        position: absolute;
        right: 58px;
        top: 42px;
        font-size: 28px;
        font-weight: 850;
        color: rgba(248, 250, 252, 0.52);
      }}
      .title {{
        position: absolute;
        left: 58px;
        top: 108px;
        width: 690px;
        font-size: 60px;
        line-height: 1.08;
        font-weight: 900;
      }}
      .kicker {{
        position: absolute;
        left: 62px;
        top: 252px;
        width: 650px;
        color: #dce7ef;
        font-size: 28px;
        line-height: 1.42;
        font-weight: 650;
      }}
      .chips {{
        position: absolute;
        left: 60px;
        top: 378px;
        display: flex;
        flex-wrap: wrap;
        width: 690px;
        gap: 13px;
      }}
      .chip {{
        height: 44px;
        padding: 8px 15px;
        border-radius: 999px;
        color: #111827;
        background: #f8fafc;
        font-size: 21px;
        font-weight: 800;
      }}
      .chip:nth-child(2) {{ background: #bbf7d0; }}
      .chip:nth-child(3) {{ background: #bfdbfe; }}
      .chip:nth-child(4) {{ background: #fde68a; }}
      .chip:nth-child(5) {{ background: #fecaca; }}
      .caption {{
        position: absolute;
        left: 58px;
        right: 58px;
        bottom: 42px;
        min-height: 88px;
        padding: 20px 30px;
        border-radius: 8px;
        background: rgba(4, 8, 14, 0.72);
        border: 1px solid rgba(255,255,255,0.12);
        color: #f8fafc;
        font-size: 25px;
        line-height: 1.36;
        font-weight: 650;
      }}
      .panel {{
        position: absolute;
        right: 54px;
        top: 112px;
        width: 438px;
        height: 430px;
        border-radius: 8px;
        background: rgba(248, 250, 252, 0.95);
        color: #111827;
        box-shadow: 0 30px 86px rgba(0,0,0,0.35);
        overflow: hidden;
      }}
      .panel-header {{
        position: absolute;
        right: 76px;
        top: 134px;
        width: 390px;
        font-size: 28px;
        font-weight: 900;
      }}
      .panel-sub {{
        position: absolute;
        right: 76px;
        top: 174px;
        width: 390px;
        color: #475569;
        font-size: 18px;
        line-height: 1.3;
        font-weight: 650;
      }}
      .diagram {{
        position: absolute;
        right: 76px;
        top: 232px;
        width: 394px;
        height: 286px;
      }}
      .lane, .card, .browser, .frame, .component {{
        position: absolute;
        border-radius: 8px;
        background: #ffffff;
        border: 2px solid rgba(17, 24, 39, 0.1);
        box-shadow: 0 12px 28px rgba(15, 23, 42, 0.12);
      }}
      .lane {{
        height: 54px;
        left: 0;
        right: 0;
        display: flex;
        align-items: center;
        padding: 0 18px;
        color: #111827;
        font-size: 21px;
        font-weight: 850;
      }}
      .lane.one {{ top: 0; border-color: rgba(46, 90, 172, 0.35); }}
      .lane.two {{ top: 82px; border-color: rgba(24, 161, 118, 0.35); }}
      .lane.three {{ top: 164px; border-color: rgba(255, 204, 69, 0.55); }}
      .arrow {{
        position: absolute;
        left: 178px;
        width: 42px;
        height: 4px;
        border-radius: 99px;
        background: #ffcc45;
      }}
      .arrow.a {{ top: 68px; }}
      .arrow.b {{ top: 150px; }}
      .browser {{
        left: 10px;
        top: 8px;
        width: 374px;
        height: 230px;
        background: #0f172a;
        border-color: rgba(46, 90, 172, 0.55);
      }}
      .browser-bar {{
        position: absolute;
        left: 0;
        top: 0;
        right: 0;
        height: 32px;
        background: #e2e8f0;
      }}
      .code-line {{
        position: absolute;
        left: 24px;
        height: 13px;
        border-radius: 99px;
        background: #5eead4;
      }}
      .code-line.l1 {{ top: 62px; width: 250px; }}
      .code-line.l2 {{ top: 96px; width: 310px; background: #93c5fd; }}
      .code-line.l3 {{ top: 130px; width: 210px; background: #fde68a; }}
      .code-line.l4 {{ top: 164px; width: 280px; background: #fca5a5; }}
      .frame {{
        right: 6px;
        bottom: 2px;
        width: 154px;
        height: 88px;
        background: #f8fafc;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #2e5aac;
        font-size: 34px;
        font-weight: 950;
      }}
      .stage {{
        position: absolute;
        width: 118px;
        height: 88px;
        border-radius: 8px;
        background: white;
        color: #111827;
        border: 2px solid rgba(46, 90, 172, 0.18);
        display: flex;
        align-items: center;
        justify-content: center;
        text-align: center;
        padding: 8px;
        font-size: 20px;
        font-weight: 850;
        line-height: 1.12;
      }}
      .component {{
        width: 110px;
        height: 72px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #111827;
        font-size: 18px;
        font-weight: 850;
      }}
      .big-index {{
        position: absolute;
        right: 70px;
        bottom: 118px;
        font-size: 108px;
        line-height: 1;
        color: rgba(255,255,255,0.14);
        font-weight: 950;
      }}
      .progress {{
        position: absolute;
        left: 58px;
        right: 58px;
        bottom: 22px;
        height: 6px;
        border-radius: 99px;
        background: rgba(255,255,255,0.13);
        overflow: hidden;
      }}
      .bar {{
        width: 100%;
        height: 100%;
        transform-origin: left center;
        transform: scaleX(0);
        background: #ffcc45;
      }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{duration:.3f}" data-width="{WIDTH}" data-height="{HEIGHT}">
      {chr(10).join(clips)}
      <audio id="narration" class="clip" data-start="0" data-duration="{duration:.3f}" data-track-index="{track + 1}" src="assets/{escape(audio_name)}" data-volume="1"></audio>
    </div>
    <script>
      window.__timelines = window.__timelines || {{}};
      const scenes = [{",".join(timeline_entries)}];
      const tl = gsap.timeline({{ paused: true }});
      for (const scene of scenes) {{
        const root = "#" + scene.id;
        tl.fromTo(root + " .enter", {{ opacity: 0, y: 24 }}, {{ opacity: 1, y: 0, duration: 0.52, stagger: 0.04, ease: "power2.out" }}, scene.start + 0.08);
        tl.fromTo(root + " .panel", {{ opacity: 0, x: 42, scale: 0.98 }}, {{ opacity: 1, x: 0, scale: 1, duration: 0.62, ease: "power3.out" }}, scene.start + 0.22);
        tl.fromTo(root + " .diagram-anim", {{ opacity: 0, y: 18, scale: 0.96 }}, {{ opacity: 1, y: 0, scale: 1, duration: 0.46, stagger: 0.055, ease: "back.out(1.35)" }}, scene.start + 0.46);
        tl.to(root + " .bar", {{ scaleX: 1, duration: scene.duration, ease: "none" }}, scene.start);
        tl.to(root + " .bg", {{ scale: 1.045, duration: scene.duration, ease: "none" }}, scene.start);
        if (scene.duration > 1.0) {{
          tl.to(root + " .enter", {{ opacity: 0, y: -16, duration: 0.28, stagger: 0.018, ease: "power2.in" }}, scene.start + scene.duration - 0.34);
        }}
      }}
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
"""


def render_scene(segment: dict, scene_id: str, track: int) -> tuple[str, int]:
    start = segment["start"]
    duration = segment["duration"]
    parts: list[str] = []
    base = [
        ("bg", "", ""),
        ("chapter enter", f"第 {segment['chapterIndex']} 章 {escape(segment['chapter'])}", ""),
        ("timecode enter", format_time(segment["start"]), ""),
        ("title enter", escape(segment["headline"]), ""),
        ("kicker enter", escape(segment["kicker"]), ""),
        ("chips enter", "".join(f'<span class="chip">{escape(word)}</span>' for word in segment["keywords"][:5]), ""),
        ("caption enter", escape(segment["text"]), ""),
        ("panel", "", ""),
        ("panel-header enter", escape(panel_title(segment)), ""),
        ("panel-sub enter", escape(panel_subtitle(segment)), ""),
        ("big-index", f"{segment['index']:02d}", ""),
        ("progress", '<div class="bar"></div>', ""),
    ]
    for class_name, content, style in base:
        track += 1
        parts.append(timed(f"{scene_id}-{track}", class_name, start, duration, track, content, style))
    track += 1
    parts.append(timed(f"{scene_id}-diagram", "diagram", start, duration, track, render_diagram(segment), ""))
    return f'<section id="{scene_id}" class="scene">\n' + "\n".join(parts) + "\n</section>", track


def panel_title(segment: dict) -> str:
    layout = segment["layout"]
    if layout == "code-render":
        return "浏览器渲染"
    if layout == "five-stage":
        return "五阶段追问"
    if layout == "component-grid":
        return "组件矩阵"
    if layout == "asset-gap":
        return "素材缺口"
    if layout == "tool-chain":
        return "音频链路"
    return "执行流程"


def panel_subtitle(segment: dict) -> str:
    if segment["layout"] == "code-render":
        return "HTML / CSS / JS 生成画面，再逐帧输出"
    if segment["layout"] == "five-stage":
        return "先把决策变成文档，再让 AI 执行"
    if segment["layout"] == "component-grid":
        return "根据内容自动匹配画面表达"
    return "把口播里的抽象概念变成可见结构"


def render_diagram(segment: dict) -> str:
    layout = segment["layout"]
    if layout == "code-render":
        return """
        <div class="browser diagram-anim">
          <div class="browser-bar"></div>
          <div class="code-line l1"></div>
          <div class="code-line l2"></div>
          <div class="code-line l3"></div>
          <div class="code-line l4"></div>
          <div class="frame">MP4</div>
        </div>
        """
    if layout in {"five-stage", "stage-detail"}:
        items = segment["keywords"][:5]
        return "".join(
            f'<div class="stage diagram-anim" style="left:{(i % 3) * 136}px;top:{(i // 3) * 112}px;">{escape(item)}</div>'
            for i, item in enumerate(items)
        )
    if layout == "component-grid":
        items = segment["keywords"][:6]
        return "".join(
            f'<div class="component diagram-anim" style="left:{(i % 3) * 130}px;top:{(i // 3) * 94}px;">{escape(item)}</div>'
            for i, item in enumerate(items)
        )
    items = segment["keywords"][:3] or ["脚本", "素材", "成片"]
    labels = (items + ["成片", "校验"])[:3]
    html_parts = []
    for i, label in enumerate(labels):
        html_parts.append(f'<div class="lane {"one two three".split()[i]} diagram-anim">{escape(label)}</div>')
    html_parts.append('<div class="arrow a diagram-anim"></div><div class="arrow b diagram-anim"></div>')
    return "".join(html_parts)


def timed(element_id: str, class_name: str, start: float, duration: float, track: int, content: str, style: str = "") -> str:
    style_attr = f' style="{style}"' if style else ""
    return (
        f'<div id="{element_id}" class="clip {class_name}" data-start="{start:.3f}" '
        f'data-duration="{duration:.3f}" data-track-index="{track}"{style_attr}>{content}</div>'
    )


def create_silent_audio(path: Path, duration: float) -> None:
    run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "anullsrc=channel_layout=stereo:sample_rate=48000",
            "-t",
            f"{duration:.3f}",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            str(path),
        ]
    )


def write_json(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run(command: list[str], cwd: Path | None = None) -> None:
    subprocess.run(command, check=True, cwd=cwd)


def format_time(seconds: float) -> str:
    seconds = int(math.floor(seconds))
    return f"{seconds // 60}:{seconds % 60:02d}"


def escape(value: object) -> str:
    return html.escape(str(value), quote=True)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--transcript", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--final", type=Path)
    parser.add_argument("--audio", type=Path)
    parser.add_argument("--duration", type=float)
    parser.add_argument("--render", action="store_true")
    parser.add_argument("--quality", choices=["draft", "standard", "high"], default="draft")
    parser.add_argument("--workers", default="1")
    return parser.parse_args()


if __name__ == "__main__":
    if not shutil.which("npx"):
        raise SystemExit("npx is required to render HyperFrames projects")
    main()
