# Scripted Talking Video Task Skill

## Goal

Generate a talking-head video from a presenter image, spoken script, and optional voice reference.

This is the unified task skill for both simple and scripted talking videos:

- `single-shot mode`: for short scripts or fast MVP runs, generate one talking-head style video from one portrait/reference image and one script.
- `multi-shot mode`: for longer scripts or richer storytelling, first design a shot manifest, then generate multiple clips with presenter-on-camera shots and relevant content/B-roll shots.

Use this task skill when the user provides a real-person photo/reference image and a talking script, and expects a talking video or clip package. It does not decide the topic, write the article, or manage a full content publishing pipeline.

Current video models generally generate short clips up to about 15 seconds. If the script exceeds the practical single-clip length, or the user asks for inserted visuals/B-roll, use `multi-shot mode`.

## Inputs

Required:

- `anchorImage`: local image path, remote image URL, or existing `Asset://...` reference for the presenter. Accept `portrait` as an alias.
- `script`: spoken script text or path to a script file.
- `projectCode`: ShotFun project name/code passed to `--project-code`.

Optional:

- `voiceoverAudio`: optional existing voice sample or narration audio URL/path. A short voice sample can be used as a voice reference.
- `sceneImage`: optional scene/background image for presenter shots.
- `contentImages`: optional reference images for B-roll/content shots.
- `targetPlatform`: `wechat-video`, `douyin`, `xiaohongshu`, `bilibili`, course, landing-page, or custom.
- `aspectRatio`: confirm before real generation. Use `9:16` for vertical short video and `16:9` for horizontal explainers.
- `resolution`: confirm before real generation. Recommend `720p` for the first full-flow run; use `1080p` only after user confirms higher cost/latency.
- `durationSeconds`: target duration. Default to estimating from script length when possible.
- `clipMaxSeconds`: default `15`.
- `mode`: `single-shot`, `multi-shot`, or `auto`. Default `auto`.
- `model`: selected video model. Must be confirmed by the user unless they explicitly say to use the recommended default.
- `style`: camera framing, background, wardrobe, lighting, tone, pace, visual identity, and speaking style.

## Atomic Services

- `../shotfun-core/scripts/cli/video-generate.js`
- `../shotfun-core/scripts/services/image-to-video-service.js`
- Optional: `../shotfun-core/scripts/cli/image-generate.js` for B-roll reference images when no content image exists.
- Optional future service: final video stitching/editing when available.
- Optional future service: dedicated strict lip-sync or digital-human generation when registered.

## Mode Selection

Use `single-shot mode` when all are true:

- the script can fit within one practical model clip, usually `clipMaxSeconds <= 15`;
- the user wants a quick talking-head result or a simple one-video MVP;
- no explicit request for content/B-roll inserts, multi-scene structure, or full-script coverage beyond one clip.

Use `multi-shot mode` when any are true:

- the script is longer than one practical clip;
- the user asks for inserted visuals, B-roll, examples, product/workflow shots, or richer pacing;
- the output is intended for publishing and needs reviewable shot planning;
- the user provides `contentImages` or asks to cover the whole script.

In `auto` mode, estimate script duration first, then choose the simplest mode that safely covers the script.

## Model Choice Guidance

Before real generation, present available model choices and ask the user to choose when the choice affects price, quality, or latency.

Available model guidance from the current registry:

- `sd-reference`: recommended for presenter identity/reference consistency and SD2/asset-mode talking-head work.
- `seedance`: lower-cost/default 720p image-to-video. Good for MVP tests, B-roll, and fast iteration.
- `seedance-1080p`: higher-resolution Seedance. Better quality, higher cost tier.
- `wan`: pro 720p video generation. Good when motion quality matters more than cheapest testing.
- `wan-1080p`: pro 1080p generation. Better quality, higher cost tier.
- `sora2`: high-end image-to-video with optional reference image. Use only when the user accepts higher cost/latency.

If the user does not choose a model:

1. Recommend `sd-reference` for presenter shots when identity consistency or voice reference matters.
2. Recommend `seedance` for low-cost B-roll/MVP shots.
3. Ask for confirmation before submitting real paid tasks, unless the user explicitly says to use recommended defaults.

## Script Duration And Shot Planning

Estimate spoken duration before generation:

- Chinese: roughly 240-300 Chinese characters per minute for steady narration.
- English: roughly 130-160 words per minute.
- If the user provides a target duration, use it as the primary constraint.
- For Chinese talking-head/commentary delivery, prefer the calmer end by default. A strong working estimate is about `4.5-5.5` Chinese characters per second for horizontal explanation/commentary pieces, especially when using a real-person presenter style.
- Treat the estimate as a pacing control, not just a rough duration guess. If the prior run felt rushed, slow the next run by about `20-35%` and re-estimate clip count from the new target pace.

Before splitting into clips, normalize the spoken script itself. Do not treat the user's raw article text as directly generation-ready.

Script normalization rules:

- Open with a hook in the first 3-6 seconds. The hook must present either a sharp claim, surprising fact, concrete pain point, strong contrast, or a clear promised payoff.
- State what the viewer will get very early. The first 1-2 lines should make the topic and payoff obvious.
- Do not open with self-introduction, broad industry filler, or background context unless the user explicitly wants a personal-story opening.
- Keep the script conversational and speakable. Prefer short sentences, direct verbs, and everyday wording over written-article phrasing.
- Break long thoughts into short spoken chunks that can be performed in one breath and edited with jump cuts or B-roll.
- Add signposts between sections so the viewer can follow the logic, for example: "先看结论", "关键不在这里", "这里有两个原因", "再看一个例子".
- End with a concrete takeaway or CTA. The ending should tell the viewer what to think, do, or watch next.

Recommended spoken structure:

- `hook`: 1-2 lines, 3-6 seconds.
- `payoff`: say what the viewer will understand or gain.
- `body`: 2-4 points, each built from claim -> explanation -> example.
- `close`: one-line conclusion plus CTA or memorable takeaway.

For `single-shot mode`:

- Keep the selected script segment within one model clip.
- Build one concise video prompt with identity preservation, speaking style, scene, and constraints.
- If the full script is too long, ask whether to shorten it or switch to `multi-shot mode`.

For `multi-shot mode`, split the script into clips:

- Each clip must be `clipMaxSeconds` or shorter, default 15 seconds.
- Prefer cliping by idea unit, not by character count only. A good clip usually contains one hook, one claim, one example, or one transition.
- Use presenter-on-camera shots for thesis, transitions, key claims, and calls to action.
- Use content/B-roll shots for examples, abstract concepts, product/workflow visuals, data/process explanations, and visual variety.
- Alternate shots to avoid a monotonous talking head. A common pattern is:
  - opening presenter shot;
  - B-roll explaining the first concept;
  - presenter shot for interpretation;
  - B-roll for examples;
  - presenter shot for conclusion or question.
- Add a visual pattern interrupt at least every 3-6 seconds when the content is short-form, or every 6-10 seconds for longer explainers. Pattern interrupts can be B-roll, crop/zoom changes, screen recordings, graphics, or scene/layout changes.
- Use B-roll primarily to do one of three jobs: prove a claim, clarify an abstract point, or hide an edit cut. Do not add B-roll that only decorates the script.
- When planning presenter-heavy clips, do not over-pack the lines. If a script segment would force a presenter clip to read substantially faster than about `5.5` Chinese characters per second, split it or shorten it before generation.

## Shot Manifest

Before generating multi-shot video, produce a shot manifest for user confirmation.

Each shot should include:

- `shotId`
- `type`: `presenter` or `content`
- `segmentRole`: `hook`, `payoff`, `claim`, `example`, `transition`, `cta`
- `scriptSegment`
- `estimatedSeconds`
- `referenceSource`: `anchorImage`, `sceneImage`, `contentImages`, generated still, or text-only prompt
- `editingNotes`: suggested crop changes, caption emphasis, B-roll overlay, zoom, or transition use
- `videoPrompt`
- `modelRecommendation`
- `aspectRatio`
- `resolution`
- `needsUserConfirmation`

Example:

```json
{
  "shotId": "shot-01",
  "type": "presenter",
  "segmentRole": "hook",
  "scriptSegment": "AI 下一场竞争，可能不是谁的模型更强。",
  "estimatedSeconds": 6,
  "referenceSource": "anchorImage",
  "editingNotes": "open cold; subtitle emphasis on '下一场竞争'; slight push-in by cut point",
  "videoPrompt": "Presenter faces camera in a futuristic studio, calm professional delivery...",
  "modelRecommendation": "sd-reference",
  "aspectRatio": "9:16",
  "resolution": "720p",
  "needsUserConfirmation": true
}
```

## Execution Pattern

1. Confirm `SHOTFUN_API_KEY`, `projectCode`, `anchorImage`, and `script`.
2. Confirm the presenter image exists or the remote URL/reference is usable.
3. Confirm output format before paid generation:
   - 横屏 `16:9` or 竖屏 `9:16`.
   - `720p` or `1080p`.
   - Suggested default for personal IP short videos: `9:16 + 720p`.
4. Read the script and estimate duration.
5. Preserve a user-supplied final spoken script exactly. Rewrite or normalize only when the source is rough notes, an article, or the user explicitly asks for polishing/shortening/optimization.
6. Select mode:
   - `single-shot mode` for short/simple talking-head generation.
   - `multi-shot mode` for long scripts or presenter + B-roll structure.
7. For multi-shot mode, design a shot manifest that alternates presenter shots and content/B-roll shots.
8. Show model options with price/effect guidance and ask the user to choose when needed:
   - one model for all shots; or
   - `sd-reference` for presenter shots plus cheaper/default model for B-roll.
9. Add `editingNotes` for each multi-shot entry so downstream assembly knows where to place captions, zooms, and B-roll.
10. Run `--dry-run` for ambiguous, representative, high-cost, or multi-shot requests.
11. After user confirms, generate with `--wait --agent-output`.
12. Return clickable local paths and remote URLs for final videos/clips, plus task numbers and manifest/output directory when available.

## SD2 Asset Submission Notes

When using `sd2.0-*` / `sd-reference` style models with presenter photo and voice reference, do not pass local files directly into video generation. First create SD2 Volengine assets:

- Submit local/remote presenter image as an Image asset before video generation.
- Submit local/remote voice sample as an Audio asset before video generation.
- Use SD2 Volengine task codes:
  - group: `agent_sd2_volengine_asset_group_create`
  - asset: `agent_sd2_volengine_asset_create`
- Pass the Image asset with `--image-ref "Asset://..."`.
- Pass the Audio asset through `--input '{"audioUrls":["Asset://..."],"voiceReference":"Asset://..."}'`.
- If the user's voice sample is `.m4a` and asset creation fails because only `mp3`/`wav` is supported, transcode it first.
- A short voice sample can be a voice reference; it does not need to match the target video duration unless the user requests exact narration audio.

## Exact Script Handling

When the user gives a concrete script and asks to generate a video, the script is not a draft by default.

Rules:

- Do not summarize, compress, rewrite, reorder, or add/remove claims unless the user explicitly asks.
- Split only by semantic units and model clip limits.
- Store the full original in `script/original-script.md` and each shot segment in `script/shot-XX.txt`.
- Each shot manifest entry must include the exact `scriptSegment`.
- The ordered shot segments must reconstruct the original script after whitespace normalization.
- When invoking `video-generate.js`, include the exact segment in the prompt and also pass it through `--input` using best-effort text fields:

```json
{
  "audioUrls": ["Asset://..."],
  "voiceReference": "Asset://...",
  "text": "<exact segment>",
  "script": "<exact segment>",
  "speechText": "<exact segment>",
  "narrationText": "<exact segment>",
  "subtitleText": "<exact segment>"
}
```

Do not submit presenter clips with only a style/motion prompt. If the backend ignores some text keys, keeping the segment in both prompt and input still preserves traceability and reduces accidental content drift.

## User Confirmation Rules

Ask for confirmation when:

- the user has not selected horizontal/vertical format or resolution;
- the user has not selected a model and model choice affects cost/quality;
- the script requires multiple clips;
- the request uses 1080p, `sora2`, or other high-cost/high-latency choices;
- the generated output will be used for publishing;
- there is no clear split between presenter shots and content shots.

Do not ask again when:

- the user explicitly says to use recommended defaults;
- the run is only a `--dry-run`;
- the next step is regenerating a failed shot with the same confirmed settings.

## Quality Checks

- The first 3-6 seconds should contain a real hook, not just topic setup.
- The first screen should already answer "why keep watching?".
- The spoken script should sound natural when read aloud and should not read like article prose.
- When the user supplied final copy, every script segment should preserve the user's wording exactly except whitespace and segment boundaries.
- Every generated shot should have the corresponding script segment in its task input, not only in a local manifest.
- Every script segment should map to one shot or be intentionally summarized.
- The presenter image should show one clear person unless the user explicitly wants otherwise.
- The script should fit the selected mode and requested duration.
- Every multi-shot script segment should map to one shot or be intentionally summarized.
- Presenter shots should preserve the anchor identity as much as the selected model supports.
- Content/B-roll shots should visually explain the nearby script content.
- Avoid clips longer than the model's practical limit.
- Avoid claiming strict lip sync unless a dedicated lip-sync/digital-human service exists.
- If the result is not a true lip-sync video, describe it as "talking-head style" rather than "strict mouth-sync digital human".
- Keep shot prompts short enough to be controllable, but specific about subject, camera, motion, background, and style.
- Editing notes should create consistent visual motion through cuts, zooms, captions, or B-roll, rather than leaving long static presenter footage.

## Output

For `single-shot mode`, return:

- final video clickable local path and remote URL;
- task number;
- model choice used;
- manifest/output directory if available.

For `multi-shot mode`, return:

- normalized spoken script path or inline summary when a rewrite was needed;
- shot manifest path or inline summary;
- generated clip clickable local paths and remote URLs grouped by shot ID;
- task numbers;
- model choices used;
- unresolved shots and retry suggestions.

If final stitching is not available, clearly say the output is a clip package ready for editing, not a single final edited video.

## Fallbacks

- If no `contentImages` are provided in multi-shot mode, create B-roll prompts from script context.
- If reference identity is critical, use more presenter shots with `sd-reference`; otherwise use B-roll to reduce identity drift risk.
- If the script is too long for `single-shot mode`, offer to shorten the script or switch to `multi-shot mode`.
- If the script is too long for a full run, offer to generate only the first section as a pilot.
- If the user wants one single final video, explain that clip generation can proceed now and final assembly requires an editing step/service.
