# Seedance 2.0 Video Generation Rules

Use this reference after final Seedance prompts are written and the user has explicitly asked to generate videos or run the full ecommerce video flow.

## Generation Trigger

Enter generation mode when the user says they want to:

- generate the videos
- call Seedance 2.0
- use 即梦 / Seedance to render
- continue after prompt generation
- run the complete ecommerce video workflow

Do not submit paid or credit-consuming jobs for prompt-only requests.

## Preferred Local Workflow

In ShotFunClaw, prefer the bundled helper script in this skill package over searching for an external local app or Flask service. The selected ShotFun API key is exposed to the Codex turn as `SHOTFUN_API_KEY`; check that environment variable before telling the user that credentials are missing.

Only use the older local Flask workflow if the user explicitly asks for it or the bundled helper script is unavailable. Known legacy implementation:

- App entry: `/Users/edy/Documents/工作/电商带货/ecommerce-video-agent/app.py`
- Route: `POST /api/videos/generate`
- Service: `services/ad_video_service.py`
- Provider wrapper: `utils/shotfun_openapi_service.py`
- Task code: `agent_r2v_sd2_volcengine_720p`

For direct agent-side execution, use the bundled helper script resolved relative to this `SKILL.md`:

```bash
python3 <this-skill-dir>/scripts/generate_seedance_videos.py \
  --prompt-file prompts.json \
  --image /path/to/product.png \
  --aspect-ratio 9:16 \
  --duration 15 \
  --poll \
  --concurrency 10 \
  --product-name "<recognized product name>" \
  --output-dir seedance_outputs
```

The prompt file may be a JSON array of strings or a JSON array of objects with `title` and `prompt`.

Default ShotFun payload shape:

```json
{
  "taskCode": "agent_r2v_sd2_volcengine_720p",
  "inputParams": {
    "prompt": "...",
    "imageUrls": ["..."],
    "aspectRatio": "9:16",
    "duration": 15,
    "durationSeconds": 15,
    "resolution": "720p",
    "generateAudio": true
  }
}
```

## Required Inputs

Before submitting jobs, verify:

- `SHOTFUN_API_KEY` is configured.
- Product image references are available as public URLs, uploaded through the provider file upload endpoint, OSS, S3, CDN, or another provider-supported upload path.
- Each prompt variation is final enough to submit.
- Aspect ratio and duration match the user's request.

If public image URLs cannot be created, stop and explain that Seedance needs provider-accessible image URLs. Local file paths alone are not enough for remote generation.

Do not report "Seedance service not found", "missing video-generation key", or similar until both are true:

- `SHOTFUN_API_KEY` is absent or empty.
- The bundled helper script path cannot be resolved from the current skill directory.

## Job Submission

For each confirmed prompt variation:

1. Use the same original product reference image(s).
2. Submit exactly one Seedance job for that prompt.
3. Preserve a mapping of prompt number -> provider task id -> status -> video URL.
4. Poll provider status when available.
5. Persist completed videos to local/OSS storage if the available workflow supports it, because provider result links may expire.
6. Name every user-facing local video as `<recognized product name>-01.mp4`, `<recognized product name>-02.mp4`, etc. The product name must come from the product analysis or confirmed product identity, not from the ShotFunClaw project name. This is mandatory for initial generations and revision jobs, whether the bundled helper script or a manual download path is used. Do not use provider task ids, raw Seedance filenames, prompt ids, product slugs, batch folder names, or project names for the final `.mp4` filename shown to the user. If a name already exists in the same output directory, append a small duplicate suffix instead of overwriting.
7. When writing `seedance_tasks.json`, `.shotfun/artifacts.json`, agent context notes, or Markdown links, use the renamed local video path. Keep provider task ids and remote URLs only in metadata fields such as `task_no`, `taskNo`, `remoteUrl`, or `video_url`.

The bundled helper prints a normalized result with `ok`, `status` (`succeeded` / `partial_failed` / `failed`), `summary`, `tasks[]`, `userArtifacts`, `failures`, `records`, and `metadata`. `records` preserves the raw per-job metadata written to `seedance_tasks.json`; `tasks[]` is the response contract the Agent should read first. A partial failure exits non-zero after printing this JSON, so parse stdout before deciding what to tell the user.
If this skill later calls ShotFun core for paid image or audio generation, apply the same ShotFun core failure contract and preserve successful artifacts/task numbers from the existing manifest or sidecar before reporting failures.

Default generation settings:

- Aspect ratio: `9:16`
- Duration: `15`
- Resolution: `720p`
- Audio: `generateAudio: true`
- Batch size: match confirmed prompt count; default 1, never more than 6 without explicit confirmation.
- Concurrency: when generating multiple videos with the bundled helper script, submit/poll up to 10 jobs concurrently by default (`--concurrency 10`) unless provider limits or user instructions require a lower value.

## Output Format

After submission, respond in Chinese with:

- Batch summary: number of videos submitted/generated, duration, aspect ratio, provider/task code.
- If `status=partial_failed`, first list successful videos or submitted task ids from `tasks[]`, then list failed jobs from `failures[]`; do not answer only with "积分不足" or another single failure reason.
- One item per video:
  - Video number
  - Provider task id
  - Status
  - Video URL or pending status
  - Local video path as a Markdown link when downloaded, using the renamed `<recognized product name>-编号.mp4` path so the ShotFunClaw client can open it in the right-side preview panel
  - Prompt summary
  - Any error or retry note

End completed batches with one short note: generated file links in the conversation can be clicked to preview the video on the right side of ShotFunClaw.

If generation is still processing, give the task ids and say that status can be refreshed/polled. If completed URLs are available, include direct links.

## Failure Handling

- If API credentials are missing, say which environment variable or app config is missing.
- If image upload fails, try the configured storage/upload fallback once if available.
- If a job fails, preserve the prompt and task response details, then recommend a retry or revision.
- If later jobs fail because credits are insufficient, preserve and report earlier successful videos, local links, remote URLs, and `taskNo`; the failed jobs may legitimately have no task id if task creation did not happen.
- Do not silently regenerate with different claims, duration, aspect ratio, or product references.
- Do not claim completion unless a video URL or completed provider status is available.
