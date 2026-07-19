#!/usr/bin/env python3
import json
import re
from pathlib import Path

ROOT = Path("/Users/jason/Documents/shotfun-agent")
BASE = ROOT / "shotfun-output/projects/us-story-ep2-3/final"
ASR_DIR = BASE / "asr"

CORRECTIONS = {
    "ep2": [
        ("[雷声翻涌]", "00:00:00,000", "00:00:10,000"),
        ("船长：抓稳！", "00:00:10,000", "00:00:13,000"),
        ("船长：所有人都抓稳！", "00:00:13,000", "00:00:15,000"),
        ("船长：我们偏离了航线。", "00:00:15,000", "00:00:18,000"),
        ("托马斯：那谁来决定我们的命运？", "00:00:18,000", "00:00:22,000"),
        ("爱德华：那就写下我们自己的约定。", "00:00:22,000", "00:00:27,000"),
        ("[雷声]", "00:00:31,000", "00:00:34,000"),
        ("玛莎：冬天不会只冻主人。", "00:00:34,000", "00:00:41,000"),
        ("长老：我们把自己连在一起，", "00:00:41,000", "00:00:57,000"),
        ("在上帝和彼此面前。", "00:00:57,000", "00:00:59,000"),
        ("[雷声]", "00:01:01,000", "00:01:04,000"),
        ("托马斯：先建住所，", "00:01:04,000", "00:01:18,000"),
        ("不然今晚就会冻死。", "00:01:18,000", "00:01:20,000"),
        ("补给也必须有人看守，爱德华。", "00:01:20,000", "00:01:23,000"),
        ("你知道的。", "00:01:23,000", "00:01:24,000"),
        ("长老：命令必须被服从。", "00:01:24,000", "00:01:26,000"),
        ("否则我们什么都没有。", "00:01:26,000", "00:01:28,000"),
        ("长老：多数人同意。", "00:01:31,000", "00:01:33,000"),
        ("我们将按共同的同意治理自己。", "00:01:33,000", "00:01:37,000"),
        ("托马斯：穷仆人的声音也一样算数吗？", "00:01:37,000", "00:01:40,000"),
        ("爱德华：冬天会检验每一个承诺。", "00:01:40,000", "00:01:43,000"),
        ("[咳嗽声]", "00:01:43,000", "00:01:50,000"),
        ("[远处雷声]", "00:02:01,000", "00:02:03,000"),
        ("[咳嗽声]", "00:02:31,000", "00:02:33,000"),
        ("长老：明天，我们正式上岸。", "00:02:33,000", "00:02:56,000"),
        ("[船身撞击声]", "00:03:00,000", "00:03:02,000"),
    ],
    "ep3": [
        ("萨莫：把鱼埋在玉米下面，土地会同时养活它们。", "00:00:00,000", "00:00:25,120"),
        ("玛莎：谢谢你的智慧，塔霍。", "00:00:25,120", "00:00:37,960"),
        ("威廉：我们会一直做朋友吗？\n塔霍：朋友知道什么时候停下。", "00:00:37,960", "00:01:07,480"),
        ("玛莎：不要开枪。\n塔霍：这片土地记得。", "00:01:07,960", "00:01:37,240"),
        ("玛莎：今年，玉米种子会活下来。", "00:01:37,240", "00:02:02,040"),
        ("爱德华：我们很感激。", "00:02:02,040", "00:02:26,280"),
        ("萨莫：他们现在饥饿，\n但以后也许会想要更多。", "00:02:26,280", "00:02:34,280"),
        ("威廉：我们会一直做朋友吗？\n塔霍：朋友知道什么时候停下。", "00:02:34,280", "00:02:49,320"),
        ("[鸟鸣声]", "00:02:57,240", "00:03:02,040"),
    ],
}


SPEAKER_RE = re.compile(r"^\s*[\u4e00-\u9fffA-Za-z·\-\s]{1,12}[：:]\s*")
EFFECT_RE = re.compile(r"^\s*[\[（(].*?[\]）)]\s*$")
VOCATIVE_NAMES = ("爱德华", "塔霍", "威廉", "玛莎", "托马斯", "萨莫", "船长", "长老")


def main():
    ASR_DIR.mkdir(parents=True, exist_ok=True)
    for ep, entries in CORRECTIONS.items():
        asr_json = ASR_DIR / f"episode-{ep[-1].zfill(2)}.asr.json"
        corrected = ASR_DIR / f"episode-{ep[-1].zfill(2)}.aligned.zh.srt"
        debug = ASR_DIR / f"episode-{ep[-1].zfill(2)}.alignment.json"
        cues = build_cues(entries)
        blocks = []
        for index, cue in enumerate(cues, start=1):
            blocks.append(
                f"{index}\n{format_ts(cue['start'])} --> {format_ts(cue['end'])}\n{wrap_text(cue['text'])}"
            )
        corrected.write_text("\n\n".join(blocks) + "\n", encoding="utf-8")
        debug.write_text(json.dumps({
            "episode": ep,
            "method": "asr_timing_script_correction",
            "asrSource": str(asr_json),
            "srt": str(corrected),
            "rules": {
                "stripSpeakerLabels": True,
                "dropSoundEffects": True,
                "startTiming": "backtimed_from_asr_end_by_dialogue_length",
            },
            "entries": cues,
        }, ensure_ascii=False, indent=2), encoding="utf-8")
        print(corrected)


def build_cues(entries):
    cues = []
    for text, start_raw, end_raw in entries:
        start = parse_ts(start_raw)
        end = parse_ts(end_raw)
        lines = [clean_dialogue(line) for line in text.splitlines()]
        lines = [line for line in lines if line]
        if not lines:
            continue

        line_durations = [estimate_duration(line, end - start) for line in lines]
        total = sum(line_durations) + max(0, len(lines) - 1) * 0.25
        cursor = min(end, max(start, end - total))
        for line, duration in zip(lines, line_durations):
            cue_start = cursor
            cue_end = min(end, cue_start + duration)
            if cue_end - cue_start >= 0.35:
                cues.append({"start": cue_start, "end": cue_end, "text": line})
            cursor = cue_end + 0.25

    return merge_tiny_gaps(cues)


def clean_dialogue(text):
    text = text.strip()
    if not text or EFFECT_RE.match(text):
        return ""
    text = SPEAKER_RE.sub("", text).strip()
    if EFFECT_RE.match(text):
        return ""
    for name in VOCATIVE_NAMES:
        text = re.sub(rf"[，,]\s*{re.escape(name)}(?=[。！？?!]|$)", "", text)
    return re.sub(r"\s+", "", text)


def estimate_duration(text, max_duration):
    compact = re.sub(r"[，。！？；、,.!?;]", "", text)
    char_count = max(1, len(compact))
    duration = char_count * 0.22 + 0.85
    duration = max(1.15, duration)
    return min(max_duration, duration)


def merge_tiny_gaps(cues):
    for idx in range(1, len(cues)):
        prev = cues[idx - 1]
        cur = cues[idx]
        if 0 < cur["start"] - prev["end"] < 0.12:
            cur["start"] = prev["end"]
    return cues


def parse_ts(value):
    hms, ms = value.split(",")
    h, m, s = [int(part) for part in hms.split(":")]
    return h * 3600 + m * 60 + s + int(ms) / 1000


def format_ts(seconds):
    ms = int(round((seconds - int(seconds)) * 1000))
    whole = int(seconds)
    if ms == 1000:
        whole += 1
        ms = 0
    h = whole // 3600
    m = (whole % 3600) // 60
    s = whole % 60
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def wrap_text(text: str) -> str:
    if "\n" in text:
        return text
    text = re.sub(r"\s+", "", text)
    if len(text) <= 18:
        return text
    split = len(text) // 2
    punctuation = "，。？！；："
    for offset in range(0, 8):
        for pos in (split + offset, split - offset):
            if 0 < pos < len(text) and text[pos - 1] in punctuation:
                return text[:pos] + "\n" + text[pos:]
    return text[:split] + "\n" + text[split:]


if __name__ == "__main__":
    main()
