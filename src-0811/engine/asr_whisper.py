# -*- coding: utf-8 -*-
# 本地 faster-whisper 转写助手(被 asr-audio.mjs 调用)。只往 stdout 打印一行 JSON,进度走 stderr。
import sys, json, argparse

def log(*a): print(*a, file=sys.stderr, flush=True)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--audio", required=True)
    ap.add_argument("--model-dir", required=True)   # 本地 CT2 模型目录(snapshots/<hash>)或 faster-whisper 模型名
    ap.add_argument("--language", default="zh")
    ap.add_argument("--device", default="cpu")
    ap.add_argument("--compute-type", default="int8")
    ap.add_argument("--initial-prompt", default="")
    a = ap.parse_args()

    from faster_whisper import WhisperModel
    log(f"[asr] 加载模型 {a.model_dir} ({a.device}/{a.compute_type})…")
    model = WhisperModel(a.model_dir, device=a.device, compute_type=a.compute_type)
    log("[asr] 转写中…")
    segments, info = model.transcribe(
        a.audio, language=(a.language or None), beam_size=5,
        vad_filter=True, vad_parameters={"min_silence_duration_ms": 500},
        condition_on_previous_text=False,
        initial_prompt=(a.initial_prompt or None),
    )
    segs = []
    for s in segments:
        t = (s.text or "").strip()
        if t:
            segs.append({"start": round(s.start, 2), "end": round(s.end, 2), "text": t})
            log(f"  [{s.start:.1f}-{s.end:.1f}s] {t}")
    print(json.dumps({"language": info.language, "prob": round(info.language_probability, 3), "segments": segs}, ensure_ascii=False))

if __name__ == "__main__":
    main()
