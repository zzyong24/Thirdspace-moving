#!/usr/bin/env python3
import json
import re
from pathlib import Path

ROOT = Path("/Users/jason/Documents/shotfun-agent")
EP_DIR = ROOT / "shotfun-output/projects/us-story-ep1/final/episode-01"
ASR_DIR = EP_DIR / "asr"

CORRECTIONS = [
    ("主啊，请让我们藏在你的目光中。", "00:00:00,000", "00:00:27,640"),
    ("国王和教会已经警告过你们。", "00:00:27,640", "00:00:34,500"),
    ("我们没有谋反，我们只是祷告。", "00:00:34,500", "00:00:40,440"),
    ("在英格兰，祷告也必须服从秩序。", "00:00:40,440", "00:01:05,600"),
    ("海那边真的有自由吗？", "00:01:05,600", "00:01:10,280"),
    ("我不知道，但这里已经没有了。", "00:01:10,280", "00:01:18,560"),
    ("自由也要吃饭。", "00:01:18,560", "00:01:21,880"),
    ("到了那边，你们都得学会种地。", "00:01:21,880", "00:01:47,240"),
    ("父亲，我们还会回来吗？", "00:01:47,240", "00:02:08,880"),
    ("不会了。", "00:02:08,880", "00:02:23,920"),
    ("看前面，别只看后面。", "00:02:23,920", "00:02:38,540"),
]


def main():
    ASR_DIR.mkdir(parents=True, exist_ok=True)
    cues = build_cues(CORRECTIONS)
    srt = ASR_DIR / "episode-01.aligned.zh.srt"
    debug = ASR_DIR / "episode-01.alignment.json"
    blocks = []
    for index, cue in enumerate(cues, start=1):
        blocks.append(f"{index}\n{format_ts(cue['start'])} --> {format_ts(cue['end'])}\n{wrap_text(cue['text'])}")
    srt.write_text("\n\n".join(blocks) + "\n", encoding="utf-8")
    debug.write_text(json.dumps({
        "episode": "ep1",
        "method": "asr_timing_script_correction",
        "asrSource": str(ASR_DIR / "episode-01.asr.json"),
        "srt": str(srt),
        "rules": {
            "stripSpeakerLabels": True,
            "dropSoundEffects": True,
            "dropNarrationNotInAudio": True,
            "startTiming": "backtimed_from_asr_end_by_dialogue_length",
        },
        "entries": cues,
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    print(srt)


def build_cues(entries):
    cues = []
    for text, start_raw, end_raw in entries:
        start = parse_ts(start_raw)
        end = parse_ts(end_raw)
        duration = estimate_duration(text, end - start)
        cue_start = min(end, max(start, end - duration))
        if end - cue_start >= 0.35:
            cues.append({"start": cue_start, "end": end, "text": text})
    return cues


def estimate_duration(text, max_duration):
    compact = re.sub(r"[，。！？；、,.!?;]", "", text)
    char_count = max(1, len(compact))
    duration = max(1.15, char_count * 0.22 + 0.85)
    return min(max_duration, duration)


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


def wrap_text(text):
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
