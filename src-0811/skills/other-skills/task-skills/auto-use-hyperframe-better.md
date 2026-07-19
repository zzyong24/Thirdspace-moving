# Auto Use HyperFrame Better Task Skill

## Goal

Automatically choose a suitable HyperFrames template stack, then create or edit a polished video composition based on the user's brief, assets, platform, duration, and feedback.

Use this task skill when the user asks to automatically select templates for HyperFrames video generation or editing, mentions `auto-use-hyperframe-better`, asks for HyperFrame/HyperFrames 模版选择, wants a product video, data video, explainer, social short, code demo, lower third, outro, or wants feedback to improve future template choices.

This task skill is seeded from thread `019eb52c-dc90-7d62-8837-fe5c3f87ed76`, which identified useful HyperFrames blocks/components and Remotion templates:

- HyperFrames: `app-showcase`, `data-chart`, `flowchart`, `logo-outro`, `yt-lower-third`, `caption-kinetic-slam`, `whip-pan`, `code-snippet-dark-modern`.
- Remotion references: official starter templates, `template-prompt-to-video`, `template-prompt-to-motion-graphics-saas`, `template-tiktok`, `template-code-hike`, and RVE Remotion component templates.

## Inputs

Required:

- `brief`: user goal, topic, or edit instruction.

Required for editing existing media:

- `sourceVideo` or `projectDir`: existing MP4/assets or an editable HyperFrames project.

Optional:

- `platform`: TikTok/Douyin, YouTube, website hero, internal deck, product launch, etc.
- `aspectRatio`: default `1080x1920` for social shorts, `1920x1080` for landscape/product demos.
- `duration`: target seconds.
- `assets`: logo, screenshots, website URL, data, clips, narration, transcript, BGM, brand guide.
- `style`: SaaS, high-energy social, cinematic, clean editorial, developer, executive, etc.
- `render`: whether to render MP4 after creating or editing the project.
- `feedbackMode`: whether the user wants durable feedback captured in this task skill.
- `voicePlatform`: default `minimax` for generated narration.
- `voiceName` / `voiceId`: optional explicit Minimax voice override.

## Template Selection

Before implementation, produce a compact template stack note:

```text
Template stack: app-showcase base + kinetic-slam captions + whip-pan transition + logo-outro end card.
Why: mobile product promo, 9:16 social target, needs fast proof and branded close.
```

Selection matrix:

| User need | Primary stack | Add-ons | Notes |
| --- | --- | --- | --- |
| App or SaaS product promo | `app-showcase` | `caption-kinetic-slam`, `whip-pan`, `logo-outro` | Best with screenshots, product URL, or dashboard assets. |
| Data story or KPI update | `data-chart` | `flowchart`, restrained captions, `logo-outro` | Keep labels exact and readable; data clarity beats effects. |
| Explainer or process | `flowchart` | kinetic text highlights, light transitions, outro | Best for workflows, agent architecture, product logic, onboarding. |
| Social short | `caption-kinetic-slam` | `yt-lower-third`, `whip-pan`, short outro | Prefer 9:16, fast proof, large captions, few simultaneous elements. |
| Creator or YouTube overlay | `yt-lower-third` | captions, topic card, outro | Use when host/channel identity or subscribe CTA matters. |
| Developer product or API demo | `code-snippet-dark-modern` | `flowchart`, `data-chart`, lower third | Good for CLI, SDK, API, and code walkthrough videos. |
| Brand close or CTA | `logo-outro` | subtle glow/grain only if brand allows it | Use as a closing beat, not the entire video unless asked. |
| Website promo | website capture flow | `app-showcase`, captions, outro | Capture the real site first, then structure the edit with HyperFrames. |
| AI video-generation app | Remotion prompt templates as reference | port patterns only when asked | Use Remotion when user explicitly wants Remotion or app scaffolding. |

Ranking heuristic:

1. Narrative fit.
2. Platform and aspect-ratio fit.
3. Available assets.
4. Editability for future iterations.
5. Motion polish.
6. Render risk.

Default stacks:

- Underspecified product video: `app-showcase + caption-kinetic-slam + logo-outro`.
- Underspecified explainer: `flowchart + concise captions + logo-outro`.
- Underspecified data video: `data-chart`, plus `flowchart` only when causality or process matters.
- Underspecified social short: 9:16, readable captions, fast proof before decorative transitions.

## Atomic Services And Commands

Use HyperFrames CLI directly for new projects, template installs, inspection, and rendering:

```bash
npx --yes hyperframes@0.6.70 init <project-dir>
npx --yes hyperframes@0.6.70 add <template-name> --dir <project-dir> --no-clipboard
npx --yes hyperframes@0.6.70 inspect <project-dir>
npx --yes hyperframes@0.6.70 render --output <output.mp4> <project-dir>
```

When the work is closer to the existing broadcast project flow, reuse `task-skills/hyperframes-project.md` and `../shotfun-core/scripts/cli/run-workflow.js`.

For narration, use ShotFun Minimax TTS by default instead of local system voices:

```bash
node ../shotfun-core/scripts/cli/audio-generate.js \
  --project-code <project-name> \
  --kind single \
  --voice-platform minimax \
  --text "<narration text>" \
  --wait \
  --agent-output
```

Voice selection:

- News, cautious analysis, and knowledge explainers: prefer `新闻女声` with provider id `Chinese (Mandarin)_News_Anchor`.
- General Chinese product/explainer narration: use `--voice-platform minimax` and let `references/voice_minimax.json` recommend the default suitable voice, unless the user specifies a voice.
- Chinese product launch or promotional narration: add an explicit delivery prompt such as `请用兴奋、向上、充满信心的产品发布语气朗读；节奏更有推进感，但不要夸张喊叫。` through `input.prompt` / `input.tone` / `input.emotion` / `input.style` when supported, and keep `speed` around `1.04-1.08`.
- If normal Minimax voice mapping fails with `[2054] voice id not exist`, use the native `voiceId` override pattern from `workflow-skills/sange-script2broadcast-video.md`.
- Record `narrationProvider: shotfun-minimax`, `voicePlatform`, `voiceName`, `voiceId`, task number, downloaded audio path, and measured `ffprobe` duration in the run notes or final trace.

For other media preprocessing, prefer existing local services or HyperFrames media tooling for transcription, background removal, frame extraction, and clip preparation. Do not call paid ShotFun generation unless the user has approved cost-bearing work and `SHOTFUN_API_KEY` is present. If Minimax TTS is unavailable, stop and tell the user what is missing; use local placeholder audio only when the user explicitly accepts a placeholder.

## Execution Pattern

1. Classify mode:
   - `create`: build a new HyperFrames project from a brief and assets.
   - `edit`: modify an existing HyperFrames project or source video.
   - `template-plan`: only recommend the template stack and production plan.
   - `render`: render an already prepared project.
2. Resolve missing inputs with safe defaults when possible. Ask only when missing details materially change cost, format, or output quality.
3. Choose and explain the template stack.
4. Install or author the selected HyperFrames blocks/components.
5. Wire templates into a clean timeline, preserving layout-before-animation discipline.
6. Generate narration with ShotFun Minimax, then set the HyperFrames audio clip to the downloaded MP3 and align the root duration to `ceil(audioDuration + 1)`.
7. Parameterize repeatable content such as title, subtitle, CTA, logo, screenshots, data, captions, and colors.
8. Inspect and preview the project. Render only when requested or needed for validation.
9. Return project paths, rendered MP4 path if any, selected stack, voice metadata, validation result, and any unresolved warnings.

## Quality Checks

- Confirm `hyperframes.json` and `index.html` exist before inspection or rendering.
- Confirm installed block paths and internal `data-composition-id` values match.
- Check aspect ratio, duration, scene start/end timing, and media paths.
- Visually verify important frames for nonblank output, readable text, no accidental overlap, and correct framing.
- For edited videos, confirm the requested cuts/captions/overlays are present and source media is not accidentally overwritten.
- If narration or source audio exists, compare audio duration with final timeline duration when practical.

## Output

Default output contract:

- `status`: `template-planned`, `project-created`, `project-edited`, `rendered`, or `needs-input`.
- `templateStack`: selected primary template and add-ons.
- `projectDir`: editable HyperFrames project directory when created or edited.
- `projectFiles`: key files such as `hyperframes.json`, `index.html`, component files, and assets.
- `renderedVideo`: MP4 path when rendered.
- `voice`: provider, voice name/id, task number, audio path, and duration when narration was generated.
- `validation`: checks run and results.
- `warnings`: missing assets, skipped render, layout risks, duration mismatch, or unsupported template gaps.

## Feedback Update Rule

When the user gives feedback during or after use:

1. Apply one-off feedback to the current project only.
2. If feedback changes a reusable preference or selection rule, update this file under `Feedback Learnings`.
3. If the feedback affects generic Codex behavior outside this repo, also update `/Users/jason/.codex/skills/auto-use-hyperframe-better/references/template-selection.md`.

Durable feedback examples:

- Preferred default aspect ratio or duration for a channel.
- Template combinations that consistently work well.
- Template combinations to avoid.
- Caption style, pacing, transition, outro, or brand treatment preferences.
- Rendering or wiring gotchas discovered through repeated failures.

## Feedback Learnings

Add dated entries here as this task skill is used.

Format:

```markdown
### YYYY-MM-DD - short label

Source: user feedback / project path / thread id
Rule: the new selection or avoidance rule
Reason: why this should affect future work
```

### 2026-06-11 - Use Minimax voices for narration

Source: user feedback in current thread after generating HyperFrames intro/news videos.
Rule: Generated narration for `auto-use-hyperframe-better` should default to ShotFun Minimax TTS with a suitable voice. For news or knowledge-analysis videos, prefer `新闻女声` / `Chinese (Mandarin)_News_Anchor`; otherwise use `references/voice_minimax.json` recommendation. Local system voices are placeholders only when Minimax is unavailable and the user accepts a placeholder.
Reason: Minimax narration quality and voice matching are preferred over local system `say` voices for deliverable videos.

### 2026-06-11 - Stagger page elements by default

Source: user feedback on `shotfun-series-product-intro-20260611`: the overall image was acceptable, but each page had too few element-level animations, especially multi-point/card scenes.
Rule: For product, explainer, and knowledge videos, avoid revealing all elements on a page at once. Stagger repeated cards, bullet points, process nodes, proof points, and CTA elements with short sequential reveal timing, subtle slide/scale, and focus glow while preserving layout stability.
Reason: Sequential reveals make each page feel directed and help viewers follow multi-point information without changing the approved visual style.

### 2026-06-11 - Avoid gloomy executive voice for product launches

Source: user feedback on the ShotFun product intro narration: `沉稳高管` sounded too downbeat for product promotion.
Rule: For Chinese product launch or promotional videos, do not default to `沉稳高管` / `Chinese (Mandarin)_Reliable_Executive`. Prefer `真诚青年` / `Chinese (Mandarin)_Sincere_Adult` for warm, confident product promotion; use `精英青年音色` / `male-qn-jingying` when the brief needs a sharper business tone.
Reason: Product宣发 needs energy, forward motion, and trust without sounding heavy or mournful.

### 2026-06-11 - Add upbeat delivery prompt for product TTS

Source: user feedback after previewing product promo voices: generation should explicitly request an excited and upward tone.
Rule: For product launch or promotional TTS, include a delivery instruction in the TTS input: `请用兴奋、向上、充满信心的产品发布语气朗读；节奏更有推进感，但不要夸张喊叫。` Pass it via `input.prompt`, `input.tone`, `input.emotion`, and/or `input.style` where supported; keep speed slightly above neutral.
Reason: Voice choice alone may still sound flat; an explicit delivery prompt makes the narration feel more like a launch announcement.
