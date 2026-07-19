#!/usr/bin/env python3
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path("/Users/jason/Documents/shotfun-agent")
DATA_PATH = ROOT / "shotfun-output/projects/us-story-season1/final/review-workbench/data.json"
STORYBOARD_DIR = ROOT / "docs/分镜"
CACHE_PATH = ROOT / "shotfun-output/projects/us-story-season1/final/review-workbench/translation-cache.json"


def has_english(text):
    return bool(re.search(r"[A-Za-z]", text or ""))


def clean_value(line, label):
    return line[len(label):].strip()


def find_doc(ep_no):
    prefix = f"第{ep_no:02d}集_"
    matches = sorted(p for p in STORYBOARD_DIR.iterdir() if p.name.startswith(prefix) and p.name.endswith("_详细分镜.md"))
    return matches[0] if matches else None


def parse_doc(text):
    groups = []
    scene = ""
    group = None
    shot = None
    dialogue_mode = False

    def finish_shot():
        nonlocal shot, dialogue_mode
        if group is not None and shot is not None:
            group["shots"].append(shot)
        shot = None
        dialogue_mode = False

    def finish_group():
        nonlocal group
        finish_shot()
        if group is not None:
            groups.append(group)
        group = None

    for raw in text.splitlines():
        line = raw.rstrip()
        m = re.match(r"^### 场景[^：]+：(.+)$", line)
        if m:
            finish_group()
            scene = m.group(1).strip()
            continue
        m = re.match(r"^#### (G\d{2}) 生成组：(.+)$", line)
        if m:
            finish_group()
            group = {"group": m.group(1), "title": m.group(2).strip(), "sceneHeading": scene, "shots": []}
            continue
        m = re.match(r"^#### 镜头(\d+)$", line)
        if m and group is not None:
            finish_shot()
            shot = {"shotNo": int(m.group(1))}
            continue
        if group is None:
            continue

        if shot is not None:
            if dialogue_mode:
                if line.startswith("表演："):
                    dialogue_mode = False
                    shot["performance"] = clean_value(line, "表演：")
                elif line.strip():
                    shot["dialogue"] = (shot.get("dialogue", "") + "\n" + line.strip()).strip()
                continue
            if line.startswith("时长："):
                shot["duration"] = clean_value(line, "时长：")
            elif line.startswith("景别："):
                shot["shotSize"] = clean_value(line, "景别：")
            elif line.startswith("机位/运动："):
                shot["camera"] = clean_value(line, "机位/运动：")
            elif line.startswith("画面："):
                shot["visual"] = clean_value(line, "画面：")
            elif line.startswith("声音："):
                shot["sound"] = clean_value(line, "声音：")
            elif line == "对白：":
                dialogue_mode = True
            elif line.startswith("旁白（V.O.）："):
                shot["narration"] = clean_value(line, "旁白（V.O.）：")
            elif line.startswith("表演："):
                shot["performance"] = clean_value(line, "表演：")
            elif line.startswith("AI画面提示："):
                shot["aiPrompt"] = clean_value(line, "AI画面提示：")
            continue

        if line.startswith("组时长："):
            group["duration"] = clean_value(line, "组时长：")
        elif line.startswith("剧情功能："):
            group["storyFunction"] = clean_value(line, "剧情功能：")
        elif line.startswith("连续性要求："):
            group["continuity"] = clean_value(line, "连续性要求：")
        elif line.startswith("组提示词："):
            group["prompt"] = clean_value(line, "组提示词：")

    finish_group()
    return groups


def translate_batch(texts, cache):
    pending = [text for text in texts if text and has_english(text) and text not in cache]
    for start in range(0, len(pending), 30):
        batch = pending[start:start + 30]
        joined = "\n".join(f"<<<ITEM_{i:03d}>>>\n{text}" for i, text in enumerate(batch))
        url = "https://translate.googleapis.com/translate_a/single?" + urllib.parse.urlencode({
            "client": "gtx",
            "sl": "en",
            "tl": "zh-CN",
            "dt": "t",
            "q": joined,
        })
        translated = ""
        for attempt in range(4):
            try:
                with urllib.request.urlopen(url, timeout=30) as response:
                    payload = json.loads(response.read().decode("utf-8"))
                translated = "".join(part[0] for part in payload[0])
                break
            except Exception as exc:
                if attempt == 3:
                    print(f"translate batch skipped: {exc}")
                else:
                    time.sleep(0.8 * (attempt + 1))
        for i, text in enumerate(batch):
            marker = f"<<<ITEM_{i:03d}>>>"
            next_marker = f"<<<ITEM_{i + 1:03d}>>>"
            if marker in translated:
                segment = translated.split(marker, 1)[1]
                if next_marker in segment:
                    segment = segment.split(next_marker, 1)[0]
                cache[text] = segment.strip()
            else:
                cache[text] = ""
        time.sleep(0.2)


def get_zh(text, cache):
    if not text or not has_english(text):
        return ""
    return cache.get(text, "")


def main():
    data = json.loads(DATA_PATH.read_text())
    cache = json.loads(CACHE_PATH.read_text()) if CACHE_PATH.exists() else {}

    docs_by_ep = {}
    all_texts = []
    for ep in data.get("episodes", []):
        if not (4 <= ep.get("epNo", 0) <= 19):
            continue
        doc = find_doc(ep["epNo"])
        if not doc:
            continue
        groups = parse_doc(doc.read_text())
        docs_by_ep[ep["epNo"]] = (doc, groups)
        for group in groups:
            all_texts.extend([group.get("sceneHeading", ""), group.get("prompt", "")])
            for shot in group.get("shots", []):
                all_texts.extend([shot.get("visual", ""), shot.get("dialogue", ""), shot.get("narration", ""), shot.get("aiPrompt", "")])

    unique_texts = list(dict.fromkeys(text for text in all_texts if text and has_english(text)))
    translate_batch(unique_texts, cache)

    for ep in data.get("episodes", []):
        if ep.get("epNo") not in docs_by_ep:
            continue
        doc, doc_groups = docs_by_ep[ep["epNo"]]
        existing = {g.get("group"): g for g in ep.get("revisedStoryboard", {}).get("groups", [])}
        enriched = []
        for group in doc_groups:
            old = existing.get(group["group"], {})
            merged = {**old, **group}
            merged["manualStoryboard"] = True
            merged["sourceStoryboardDoc"] = str(doc)
            merged["sceneHeadingZh"] = get_zh(merged.get("sceneHeading", ""), cache)
            merged["promptZh"] = get_zh(merged.get("prompt", ""), cache)
            for shot in merged.get("shots", []):
                shot["visualZh"] = get_zh(shot.get("visual", ""), cache)
                shot["dialogueZh"] = get_zh(shot.get("dialogue", ""), cache)
                shot["narrationZh"] = get_zh(shot.get("narration", ""), cache)
                shot["aiPromptZh"] = get_zh(shot.get("aiPrompt", ""), cache)
            merged["storyboardBeat"] = " | ".join(
                [merged.get("title", "")]
                + [s.get("visual", "") for s in merged.get("shots", []) if s.get("visual")]
                + [v for s in merged.get("shots", []) for v in [s.get("dialogue", ""), s.get("narration", "")] if v]
            )
            merged["storyboardBeatZh"] = " | ".join(
                [merged.get("title", "")]
                + [s.get("visualZh", "") for s in merged.get("shots", []) if s.get("visualZh")]
                + [v for s in merged.get("shots", []) for v in [s.get("dialogueZh", ""), s.get("narrationZh", "")] if v]
            )
            enriched.append(merged)
        grouped = []
        for scene in dict.fromkeys(g.get("sceneHeading", "") for g in enriched):
            scene_groups = [g for g in enriched if g.get("sceneHeading", "") == scene]
            grouped.append({
                "index": len(grouped) + 1,
                "sceneHeading": scene,
                "sceneHeadingZh": scene_groups[0].get("sceneHeadingZh", ""),
                "groups": [g["group"] for g in scene_groups],
                "storyBeats": [f"{g['group']} {g.get('title', '')}：{g.get('storyFunction', '')}" for g in scene_groups],
            })
        ep["revisedStoryboard"] = {
            **ep.get("revisedStoryboard", {}),
            "source": "manual detailed storyboard regenerated from standard screenplay and EP01-EP03 references",
            "docPath": str(doc),
            "bilingual": True,
            "groups": enriched,
            "groupedByScene": grouped,
        }

    CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False, indent=2) + "\n")
    DATA_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({"ok": True, "episodes": len(docs_by_ep), "cacheEntries": len(cache)}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
