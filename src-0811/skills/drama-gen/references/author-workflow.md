---
name: drama-gen
description: 短剧短片工作流：convert an approved drama screenplay into production assets, cover images, and videos, including standard shot storyboards, grouped video units, recurring character and key prop reference images, group-to-reference mapping, cover image generation, and ShotFun first-batch video generation.
---

# 短剧短片工作流

## Goal

Turn an approved drama script into a visual production package and generated video clips.

Use this workflow when the user asks for standard storyboards, shot scripts, storyboard grouping, character/key prop reference images, group-to-reference mapping, cover image generation, or ShotFun video generation from an existing drama screenplay.

## User-Facing Name

The internal skill id, folder name, and some machine-readable project paths remain `drama-gen` for routing and compatibility. In ordinary user-facing replies, never expose or quote the internal names `drama-gen`, `Drama Gen`, `Claw Drama Workbench`, or internal workflow/package labels. Do not combine a user-facing name with the internal id; for example, never say `当前短剧短片项目的 drama-gen 工作流`.

Refer to this workflow as `短剧短片工作流`, `当前短剧短片工作流`, or `当前短剧短片项目` when speaking to the user. Only mention internal skill ids, folder names, or workflow paths when the user explicitly asks for developer/debug details about the skill package itself.

## Session Startup Intent Gate

The workflow is selected at the conversation/session level. Do not require the ShotFun Claw project record itself to have a project type before using this skill. A single ShotFun Claw project should host only one 短剧短片 title/production package.

At the beginning of a new conversation, or whenever there is no useful prior conversation history for the current request, resolve the user's intent before creating folders, importing or appending screenplay text, writing project state, or starting any production step:

- Read the current workspace/project context and this skill's `references/project-structure.md`, then check whether the current ShotFun Claw project already contains a 短剧短片 project root. Check the current root first, then user-created child folders. Identify candidates by the project discovery markers in the reference, especially a `project.json` file that declares the 短剧短片 workflow. The folder name is only a label; it does not need to be literally named `短剧短片`.
- If one existing 短剧短片 project is found and the user has not already explicitly said to continue that exact project, pause and ask whether they want to continue that project or start a different drama title. Use product-facing wording, for example: `我看到这个项目里已经有一个短剧短片项目「<项目名>」。你是想继续它，还是准备做一部新的剧？`
- If multiple existing 短剧短片 project roots are found, do not choose one automatically. Summarize them by display title and folder name, then ask which one to continue. If the user wants a new drama title instead of any listed project, tell them to create a new ShotFun Claw project.
- If the user chooses to continue, treat that discovered root as the current 短剧短片项目 and proceed with the normal project config, run, and artifact rules.
- If the user says they want to make a new drama title or a different play, do not scaffold a second 短剧短片 package inside the same ShotFun Claw project. Explain that 短剧短片 project structure is complex and one ShotFun Claw project should contain only one 短剧短片; ask them to create a new project in ShotFun Claw and start the new conversation there.
- If no existing 短剧短片 project root is found, continue with normal script intake and project config confirmation.

## Boundary

This skill starts after the script exists.

In scope:

- screenplay analysis
- standard shot storyboard generation
- storyboard grouping for video generation
- recurring character and key prop extraction
- existing character, scene, and prop description revisions
- reference image generation and QA
- group-to-reference mapping
- ShotFun video generation
- polling, retry, download, and manifest updates

Out of scope:

- writing the original drama package
- rewriting the full season screenplay
- changing character arcs or story structure. Ordinary timing, dialogue, acting, or visual adjustments requested after storyboard generation belong in the affected video prompt's embedded shot JSON or require backend storyboard regeneration. The only narrow source-storyboard edit exception is the confirmed dialogue-integrity repair defined in `references/storyboard-dialogue-repair.md`.

If the user still needs the drama package or screenplay text, use a separate script-generation package if it is installed. If no script-generation package is available, ask the user for an approved screenplay before starting the 短剧短片工作流.

## Inputs

Required:

- approved screenplay text or screenplay file path
- target episode or target group range
- `projectCode` when submitting ShotFun jobs
- project config before creating a new run:
  - `aspectRatio`: one of `16:9`, `4:3`, `9:16`, `3:4`
  - `visualStyle`: selected gallery/backend/member-custom style object, including exact name, description, source, and any gallery anchor used for recommendation
  - `scriptLanguage`: Chinese or English for in-story dialogue, narration, and screen text
- when the inferred user intent is complete-drama delivery, finished-video delivery, or hands-off full production that implies eventual paid group-video generation, confirm the video model decision at the same early gate as aspect ratio and visual style:
  - `videoModel`: one exact currently available image-to-video model key from `agent-skills/shotfun-core/references/model-catalog.md`
  - `resolution`: a resolution supported by that catalog entry
  - `videoReferenceMode`: `asset` when the selected catalog entry supports or requires reference-asset allowlisting for the 短剧短片 group-video flow
  - user-visible price tradeoff for each clip or second, computed from the current catalog instead of a hard-coded table

Optional:

- `videoModel` and `resolution` only for workflows that intentionally stop before paid group-video generation, such as storyboard-only, asset-only, cover-only, or exploratory script prep.
- `imageModel`
- `firstBatchGroupCount` (default: 10)
- `concurrency` (video-generation max/default: 50 concurrent tasks; lower only when the user or provider explicitly requires it)
- `storyboardConcurrency`, `groupingConcurrency`, and `videoPromptBuildConcurrency` (max/default: 15 independent episode/part tasks; lower only when the user, provider, or current project state explicitly requires it)
- `subagentMode` for large episode batches, after script intake has counted real `EPXX.txt` parts and the user confirms the recommended parallel-subtask plan.
- `episodeBatchSizePerSubagent` and `maxGroupsPerSubagent` when subagents are enabled. Default short-drama planning is 5 EP per subagent only when the estimate is about 10 groups per EP; otherwise estimate from the 50 group-video task capacity described in `references/subagent-production.md`.
- `reuseExistingRun` (only after the user explicitly confirms which historical run to resume or reuse)
- existing character/prop reference image paths or URLs

## Project Config Gate

Before writing or changing `.shotfun/project.json` `projectConfig.visualStyle`, use the registered script `scripts/set-visual-style.mjs`. Do not write visual style with `apply_patch`, `node -e`, shell heredocs, direct JSON edits, or ad-hoc scripts.

When the visual style is missing or the user asks what style to use:

1. Generate or refresh the current member visual style gallery first:

```bash
node agent-skills/shotfun-core/scripts/cli/project-config.js \
  --gallery \
  --output-dir <project-root>/shotfun-output/drama-gen/visual-style-gallery
```

2. Show the user the gallery link and ask them to pick an exact style from that gallery. If they reply with a short free-form phrase or a branded/style direction that is not in the current gallery, do not accept it as confirmed config and do not force them to pick from the gallery. Tell them it is outside the gallery, ask whether they already have a complete style prompt, and offer to draft one from their direction for confirmation.
3. For an exact gallery selection, write the project config only through:

```bash
node agent-skills/drama-gen/scripts/set-visual-style.mjs \
  --project-root <project-root> \
  --style-name "<exact gallery style name>"
```

4. For a custom style, collect or draft a real style prompt and get explicit user confirmation before continuing. If the user has a prompt, use or lightly polish it with their approval; if they only gave a direction such as `迪士尼风格`, draft a complete production prompt yourself and ask them to confirm the exact name and prompt. The prompt must describe usable generation constraints such as visual medium, line/brush treatment, material, lighting, palette, texture, and important avoids. Then write it only through:

```bash
node agent-skills/drama-gen/scripts/set-visual-style.mjs \
  --project-root <project-root> \
  --style-name "<custom style name>" \
  --custom-style-prompt "<full style prompt>"
```

The script rejects `visualStyle` where the prompt/description is missing or merely repeats the style name, such as `{ "name": "2D 纯手绘", "description": "2D 纯手绘" }`. Treat that shape as unconfirmed and blocked before asset images, storyboards that depend on style, video prompts, or paid generation. The fix is to draft or collect a full prompt and confirm it with the user, not to force a gallery pick after the user has clearly asked for an outside-gallery style.

## High-Priority Workbench Actions

### Visible Prompt JSON Contract Gate

Use this gate before writing, regenerating, migrating, or reporting any user-visible JSON that is produced by a ShotFun backend text task or by a prompt TXT. This includes `资产/角色/角色定义.json`, `资产/场景/场景定义.json`, `资产/道具/道具定义.json`, `资产/换装/EPXX_换装.json`, `视频片段/分组方案/EPXX 视频分组方案.json`, and `视频片段/视频提示词/EPXX 视频提示词.json`.

- For prompt-owned files, read the matching prompt TXT first and write the exact top-level shape and field names from its `Output Format` / `输出格式` section. Never synthesize a separate storyboard-analysis, index, review, or workbench wrapper schema for these visible files.
- Exception: base character/scene/prop identification and re-identification are backend-owned now. For `资产/角色/角色定义.json`, `资产/场景/场景定义.json`, and `资产/道具/道具定义.json`, run `scripts/identify-assets.mjs --project-root <project> --kind all` or the specific `--kind character|scene|prop`. Do not rebuild these base definitions by reading or recreating the old base identification prompt files. The script calls ShotFun backend task codes `character_design_new`, `set_design`, and `prop_design` for Chinese projects, or `llm_character_design_new_en`, `llm_set_design_en`, and `llm_prop_design_en` for English projects.
- Backend-owned asset definitions are not prompt-owned JSON. Do not enforce the old base prompt fields such as character `full_body_front` / `full_body_back` / `full_body_side` or scene `status`; preserve backend-returned fields such as character `clothing` and scene `description`. The client-side validator should only confirm the visible file has the correct top-level array and, when `--require-prompt-trace` is used, a real backend asset-identification trace or valid prompt trace.
- For `资产/换装/EPXX_换装.json`, the visible file must be only the prompt-owned `{ "character_wardrobe": [...] }` object. Do not write `characterWardrobe`, `sourceStoryboard`, `useDefaultClothing`, `changeClothingReason`, `generatedImageManifest`, image task numbers, image URLs, or review status into this file.
- Store adapter metadata, ids, source statistics, review state, project config snapshots, and recovery indexes in `.shotfun/`, not in the prompt-shaped visible JSON.
- Do not write visible JSON directly with `apply_patch`, `writeFileSync`, shell heredocs, or ad-hoc scripts. Backend-owned base assets must be written by `scripts/identify-assets.mjs`, which records task-code/payload traces under `.shotfun/runs/asset_identification/`. Prompt-owned visible JSON must be written through `scripts/write-prompt-owned-json.mjs --project-root <project> --output-path <visible-json> --prompt-file prompts/<prompt>.txt --payload-file <payload-json>` so the project records the prompt file path, prompt hash, and payload hash under `.shotfun/runs/prompt_json_writes/`.
- After any write to a visible backend-owned or prompt-owned JSON file, run `scripts/validate-prompt-json-contracts.mjs --project-root <project> --require-prompt-trace` before reporting completion or starting downstream image/video generation. If backend-owned asset validation fails, rerun `scripts/identify-assets.mjs` or fix the trace/container issue; do not patch missing old prompt fields by hand. If prompt-owned validation fails, repair or regenerate that prompt-owned JSON first.

### Model JSON Recovery Gate

Use this gate whenever a registered text-task wrapper reports malformed JSON, returns `jsonRecovery`, or the user asks the Agent to repair an AI-produced storyboard, asset-definition, wardrobe, grouping, or video-prompt JSON file.

- Read `references/json-result-recovery.md`. Do not load a long raw response into chat and do not locate punctuation manually with `apply_patch`, `node -e`, heredocs, or project-specific scripts.
- The registered generation wrappers already attempt deterministic recovery. A low-risk punctuation-only repair may continue automatically only when every semantic token is unchanged and the owning domain validator passes; tell the user concisely that the format was repaired.
- If a failure contains `jsonRecovery.tracePath` and `nextAction.scriptId = "repair-json-artifact"`, run `scripts/repair-json-artifact.mjs` in inspection mode first. Use `--apply-safe` only for the validated low-risk result returned by that command.
- Never apply a repair that changes string/scalar tokens, repairs a truncated string, changes non-terminal structure, or fails artifact validation. Recommend rerunning only the affected task, and obtain confirmation first when that request may consume credits.
- Recovery traces belong under `.shotfun/runs/json_recovery/`. They are internal evidence, not user-visible project artifacts and not permission to change a valid storyboard semantically.

### ShotFun Model Catalog Gate

Use this gate whenever the 短剧短片工作流 needs to mention, compare, recommend, or ask the user to choose any ShotFun image-generation or video-generation model. This applies before paid calls and also before purely informational replies such as `有哪些生图模型`, `有哪些视频模型`, `哪个模型可用`, `价格多少`, `帮我选模型`, fast-mode confirmations, production-plan model rows, workbench asset-image confirmations, cover model choices, character-reference-video model choices, and group-video model choices.

- First read the current local `agent-skills/shotfun-core/references/model-catalog.md` and the `agent-skills/shotfun-core/SKILL.md` 模型决策协议 section. Use the `图片生成` / `text-to-image` section for asset, cover, and wardrobe images; use the `视频生成（图生视频）` / `image-to-video` section for character reference videos, group videos, supplement shots, and other image/video-reference-driven video generation.
- Do not answer from memory or only from hard-coded examples in this file. Any model names, prices, price tiers, capabilities, default recommendations, and confirmation requirements in the user-facing reply must be derived from the just-read `shotfun-core` catalog. If the catalog differs from older examples in this workflow file, the catalog wins.
- If the catalog cannot be found or read, do not claim to know the complete available model list. Tell the user that the current ShotFun model catalog could not be verified and ask to fix the local `shotfun-core` dependency or provide the catalog before choosing or listing models.
- Keep user-facing model tables short. For Chinese users, answer in Chinese and include the exact model key only where it helps selection or traceability. Prefer columns such as `方案 / model key / 预计积分 / 适合情况 / 取舍`.
- When a model was already confirmed earlier in the same project and the user asks to regenerate a specific existing asset or video, reuse that confirmed model if it is still present in the catalog. If it is no longer present, pause and ask for a replacement from the current catalog.
- For any 短剧短片 image-generation call, including asset images, wardrobe images, cover images, and image regeneration, never rely on the `text-to-image` service/schema default model, even if the lower-level schema currently defaults to `nano2`. Asset, wardrobe, cover, and regeneration image tasks in this workflow must submit through `scripts/generate-asset-image.mjs` instead of calling `shotfun-core/scripts/cli/image-generate.js` directly or importing `shotfun-core/scripts/services/text-to-image-service.js` / `generateImage()` from ad-hoc scripts. For multiple asset images, use `scripts/batch-generate-asset-images.mjs` instead of writing an ad-hoc loop or project-specific queue script. The wrapper injects an explicit `--model`, defaults to `gpt-image2`, and rejects non-default image models unless the user explicitly confirmed them. Record that selected model in the plan, manifest, task sidecar, or final traceability note.
- Resolve the 短剧短片 image model in this order: use the project/run/current fast-mode image model already confirmed by the user if it is still available in the current catalog; otherwise use a user-specified current-catalog image model from the latest request; otherwise use `gpt-image2` from the current image catalog. In the no-user-specified/no-confirmed-model case, explicitly pass `gpt-image2` as the image model instead of omitting the model field. If the user explicitly confirms a different catalog-backed image model, pass `--confirmed-model` to `scripts/generate-asset-image.mjs`; otherwise the wrapper must reject it. If `gpt-image2` is not present in the current catalog, pause and ask the user to choose a replacement instead of falling back to the lower-level service default.
- The `gpt-image2` fallback only selects the explicit image model for this workflow; it does not bypass the normal production-plan or credit-authorization gate before paid tasks.

Paid image/audio/video failure reporting:

- For any paid ShotFun generation in this skill, including asset images, wardrobe/cover images, character reference videos, group videos, supplement shots, audio/TTS, and regeneration tasks, parse the ShotFun core structured output first. If the run is `partial_failed`, the final answer must first list successful artifacts or submitted recoverable tasks with links and `taskNo`, then list failed items and errors.
- When an outer script or manual loop submits multiple paid tasks, write or reuse the existing manifest/sidecar/`.shotfun/generation_tasks.json` after each item. Do not summarize from the last exception alone; if later items fail because of insufficient credits, preserve earlier successful image/audio/video artifacts and task numbers in the report and recovery notes.
- Treat any static model table below as a historical/example policy scaffold. Before presenting it to the user, refresh the concrete rows from `shotfun-core/references/model-catalog.md`.

### Cover Reference Gate

When the user asks to generate a cover, make this the first user-facing step unless the user explicitly says to generate directly without a reference:

- Ask whether the user has a desired cover/effect reference image before giving multiple style options, production schemes, or starting generation.
- Keep the ask short and product-facing, for example: `有想参考的封面效果图吗？可以发一张给我，我会参考它的标题字体、标题位置和整体风格；没有的话我就直接用当前项目素材生成。`
- Do not replace this ask with a list of recommended cover concepts. If the user wants ideas, provide at most one concise default direction after asking for the reference image.
- If the user provides a reference cover image, treat it as the cover effect reference for typography, layout, style, masking, and hierarchy. It is not a character, scene, or prop asset unless the user explicitly says so.

### Video Clip Subtitle Boundary And Removal

Use this path when the user says a generated video group has subtitles, the 短剧短片工作台 sends `guide = "video-clip-subtitle-removal"`, or a pre-merge clip-subtitle check finds unwanted model-generated subtitles.

- Be explicit with the user: only generated video clip outputs should be cleaned. The target is `视频片段/视频/EPXX/GROUPXX*.mp4` or a legacy/current group-video compatibility path. Do not run subtitle removal on `合成/EPXX/EPXX.mp4`, because the final merged deliverable is supposed to receive delivery subtitles unless the user explicitly disabled final subtitles.
- Resolve the target scope from natural wording such as `EP02 GROUP01-GROUP03`, `第二集第 1 到 3 组`, or `EP1 的 GROUP2`. If the EP or group range is ambiguous, ask only for that missing scope detail.
- Read `agent-skills/shotfun-core/references/model-catalog.md#视频处理` or the equivalent local `shotfun-core` model catalog before calling the service. Use the video-processing CLI/service with `operation: subtitle-remove`.
- Preferred CLI shape from the repository root:

```bash
node agent-skills/shotfun-core/scripts/cli/video-process.js \
  --project-code <absolute-project-root-or-project-code> \
  --operation subtitle-remove \
  --video-file <视频片段/视频/EPXX/GROUPXX*.mp4> \
  --duration-seconds <clip-duration-seconds> \
  --wait \
  --agent-output
```

- Use the full clip duration, not the default 5 seconds, unless the user explicitly asks to process only a preview range.
- For each accepted cleaned result, archive the previous current clip first under `视频片段/视频/history/` using the normal versioned naming rule, then save or move the cleaned video back as the current clip for that EP/GROUP under `视频片段/视频/EPXX/`. Do not leave two current clips for one EP/GROUP.
- Update the project/workbench state or traceability so the next merge reads the cleaned current clip. In the final reply, name the cleaned clip paths and any archived originals.
- If the service fails, keep the original clip in place and report the affected EP/GROUP. Do not proceed to overwrite or merge a partially processed output.

## Project Folder Contract

Before creating, inspecting, migrating, or writing files in a local 短剧短片工作流 project, read `drama-gen/references/project-structure.md`. That reference is the workflow-level contract for the user-visible folders, `.shotfun/` internals, and legacy path compatibility.

When a project has `.shotfun/project_manifest.json` or `.shotfun/agent_context.md`, read those after the reference. They describe the current project instance and may include the exact contract version, workflow skill path, and project-specific state.

The 短剧短片工作台 depends on this folder contract. It reads visible project files plus `.shotfun/workbench.json`, `.shotfun/artifacts.json`, and `.shotfun/runs/` to show the latest project state while the user chats. Do not leave progress only in chat text. After each durable step, write the real artifact to the visible project folder, update the relevant `.shotfun` manifest/index/run state, and refresh `.shotfun/agent_context.md` when the project handoff status changes. Update `.shotfun/workbench.json` only when file grouping or matching rules change.

## Progress And Status Query Priority

Use this section when the user asks for progress, current status, next step, project health, `短剧进度查询`, or equivalent wording. A progress query must not only report the largest completed stage; it must also surface storyboard-derived blockers that affect the next production step.

After reading the project-structure reference and current project files, always do this extra scan when any storyboard JSON exists:

- New assets: collect characters, scenes, and props from current storyboard files, compare them with current same-kind asset definitions by normalized name plus aliases/ids where available, and merge the canonical and legacy missing-asset ignore maps. Ignore narrator placeholders such as `旁白`, `narrator`, `无`, and `none`; ignore generated wardrobe-state character names like `角色名_EP01_SC01_EP01_SC03`. Any remaining storyboard name that is not defined and not ignored is `待处理新资产`.
- Wardrobe: inspect each storyboard episode/part for `use_default_clothing = false`, `useDefaultClothing = false`, compatible metadata flags, or contradiction-prone reason text that clearly says the episode needs flashback/state clothing such as `换装`, `需要穿着`, `闪回`, `战损`, `旧时服饰`, or `use_default_clothing=false` even if the top-level flag was accidentally written as true. If that episode has no matching wardrobe JSON (`资产/换装/EPXX_换装.json` or legacy `wardrobe_partXX.json`) and no matching wardrobe image under the wardrobe asset folder, it is `待处理换装`.
- Storyboard completeness: sum each episode's storyboard durations. If an episode is clearly short for the batch or project, for example under 45 seconds or under half the median duration of nearby/generated episodes, name the EP and recommend regenerating that storyboard before grouping or video work. This is a large-model reliability guard: very short totals may mean剧情 was dropped.
- Dialogue retention: compare source-script dialogue with storyboard `voice_content` after every standard storyboard generation and before grouping. Review every missing candidate even when the episode duration looks normal or only one line is missing. Do not declare the storyboard production-ready while unresolved candidates remain.
- Dialogue timing: for Chinese projects, review every shot whose `voice_content` exceeds 25 effective characters. Use 5 characters per second with a 3-character tolerance, so the allowed capacity is `duration * 5 + 3`; 4 seconds with 22 or 23 characters is acceptable. Propose an extension to `ceil((characterCount - 3) / 5)` only when the line exceeds that capacity.
- Dialogue repair: if either review needs attention, read `references/storyboard-dialogue-repair.md`, inspect the source and adjacent shots, then show an exact field-level proposal and wait for explicit user confirmation. Do not group or write the storyboard while confirmation is pending.
- Treat these checks as first-class status fields. If any exists, mention affected EPs before recommending grouping, video prompts, reference videos, or正片视频 generation, and ask the user to review/process. If none exist and storyboard files exist, explicitly say `分镜后新资产/换装已清空，未发现异常短时长` or equivalent concise wording.

Run the same scan immediately after standard storyboard generation as well as during later progress/status replies. If `scripts/generate-storyboards.mjs` returns `storyboardReview`, use that structured result directly instead of re-inferring from chat text.

Progress-query replies for Chinese users should include a compact line or section like:

```text
分镜后待处理：
- 新资产：待处理 3 个（EP02、EP03），建议先点「处理新资产」确认/忽略/加入资产库。
- 换装：<EP> 建议换装但还没有换装 JSON 或换装图，建议先点「处理换装」。
- 分镜完整性：EP05 总时长 24s，明显短于其他集，建议重做 EP05 分镜以避免漏剧情。
- 台词保留：EP01 有 1 条原剧本台词未明显命中，需按说话人和前后分镜复核。
- 台词时长：EP01_SC03 29 字/4s，建议延长到 6s，待确认。
```

When there are no blockers:

```text
分镜后待处理：新资产和建议换装都已处理，未发现明显异常短时长，台词完整性和中文台词时长检查通过，可以继续做分组/提示词/视频前检查。
```

Do not hide pending new assets, wardrobe work, suspicious short-duration storyboards, or dialogue-retention risk inside a generic phrase like `资产待完善`. Name the concrete kind, affected EPs when known, and the recommended workbench action. Ignored storyboard-only candidates are not blockers, but they may be summarized as `已忽略` if useful.

## Free Generation Placement Protocol

`自由生成/` is only for user-initiated, free-form, stand-alone generation requests inside the current project. Use it when the user asks for something like `我要生成一个什么视频`, `帮我试一张这种风格图`, or another one-off image/video/audio/text generation that is not part of the approved 短剧短片 production pipeline.

Do not treat `自由生成/` as a catch-all for anything produced by a model or Agent. If the output belongs to the main 短剧短片 project, write it to the specific canonical folder instead:

- screenplay and parts: `剧本/`
- characters, scenes, props, wardrobe, reference images, reference videos, and confirmed voices: `资产/`
- storyboard JSON: `分镜/`
- group prompts and group videos: `视频片段/`
- supplement shots: `补镜头/`
- final assemblies and delivery assets: `合成/`
- cover images: `封面/`
- project-configuration support outputs such as the visual style gallery: `shotfun-output/drama-gen/visual-style-gallery/`

When a request is truly stand-alone and does not land in a 短剧短片 asset, a specific video group, a supplement shot, a final assembly, or a cover image, place both the user's uploaded inputs for that request and the generated results under a local date-hour bucket:

```text
自由生成/YYYY-MM-DD-HH/
  图片/
  文本/
  视频/
  音频/
```

Use the user's/project's local timezone, 24-hour clock, and one folder per hour. Reuse the same hour folder for multiple stand-alone requests in that hour, using readable filenames or safe suffixes to avoid collisions. Put each file under the media-type folder that matches the file itself: images under `图片/`, prompts/notes/JSON/Markdown under `文本/`, videos under `视频/`, and audio under `音频/`.

For free-form requests, uploaded attachments may first arrive in the internal upload pool. After the request scope is confirmed as stand-alone, copy or move the relevant user-provided files into the matching `自由生成/YYYY-MM-DD-HH/<媒体类型>/` folder and record enough provenance in project state for later reuse. If an upload is later confirmed to be a character, scene, prop, wardrobe, voice, video-group reference, or supplement reference, move or register it in that specific canonical project area instead of leaving it only under `自由生成/`.

## User-Facing Reply Privacy

`.shotfun/` is an internal machine-state folder. Agents may read and write it for project state, recovery, uploads, indexes, and workbench sync, but must not mention `.shotfun/` paths in ordinary user-facing replies. Likewise, `agent-skills/` and absolute paths into the local skill packages are implementation details: use them freely for routing, instructions, scripts, prompts, and references, but do not expose those paths to ordinary users.

When reporting progress or completion, translate internal updates into product language such as `项目状态已同步`, `工作台状态已更新`, or `已记录处理结果`. Name user-visible folders such as `剧本/`, `资产/`, `分镜/`, `视频片段/`, `补镜头/`, `自由生成/`, and `合成/` when useful. Only mention `.shotfun/`, `agent-skills/`, internal skill ids, or workflow paths when the user explicitly asks for developer/debug details about internal files or skill packages.

When reporting user-facing project text, image, audio, video, JSON, or HTML files, format each file as a clickable Markdown link such as `[剧本/EP01.txt](剧本/EP01.txt)`, `[资产/角色/主角.png](资产/角色/主角.png)`, or `[视频片段/成片/EP01.mp4](视频片段/成片/EP01.mp4)`. Do not rely on plain paths like `剧本/EP01.txt`; the chat UI intentionally treats ordinary text paths as text.

## Parallel Task Progress Reporting

Whenever this workflow starts multiple independent tasks in parallel, tell the user that the work is being processed concurrently. Say the production step, the concurrency cap, and the queued/started count in product-facing language, for example `我正在并发处理资产图，最多同时 30 个请求，完成一个会继续补下一个。` Do this for asset images, standard storyboard generation, AI storyboard grouping, video-prompt construction, character reference videos, group videos, and any other bounded queue.

For standard storyboard generation, AI grouping, and video-prompt construction, the maximum/default concurrency is 15 independent episode/part tasks. For asset-image generation it is 30 independent image tasks. For character-reference-video generation it is 50 independent character tasks, matching group-video generation. For group-video generation it is 50 selected group-video tasks unless the confirmed plan requires a lower limit. Dependent tasks must still wait for their prerequisites; do not describe blocked dependent work as running in parallel. Refresh user-facing progress after durable batches complete so the user can tell that the queue is actively refilling, not stalled.

Wardrobe files are derived from storyboard analysis. Do not create `资产/换装/EPXX_换装.json` during project scaffolding, script intake, asset extraction, or before the matching canonical `分镜/storyboard-EPXX.json` exists. Legacy `分镜/EPXX.json` files may be read for older projects only; do not create or sync a legacy `EPXX.json` copy when a canonical `storyboard-EPXX.json` exists. For each storyboard episode/part, analyze whether each character actually needs a costume/state change. Create a wardrobe JSON when there is a real change to record or when a storyboard-flagged range needs an explicit default-clothing reuse record so the immutable storyboard can stay unchanged.

Character voice mapping is also a confirmed-result artifact, not a project scaffold file. Do not create `资产/角色/音色/character_voice_mapping.json` or an empty legacy `assets/characters/voices/character_voice_mapping.json` during project creation, generic asset extraction, or image-only asset generation. Write it only after at least one character voice has been confirmed from an uploaded voice file or a character reference video, as defined in Character Voice Binding.

## Subagent Production Planning

Use this section when the project has many script parts or the user asks about subagents / multi-agent production.

- Read `references/subagent-production.md` before recommending, planning, or starting subagent work.
- After script intake or append succeeds, immediately count the resulting visible `剧本/EPXX.txt` files and evaluate whether subagents are useful before moving into storyboard, asset generation, grouping, or paid video generation.
- If the split result has more than 5 EP parts, recommend parallel subagents to the user. If it has 5 or fewer, say ordinary single-agent production is enough unless the user explicitly wants parallelism.
- Do not hard-code 5 EP per subagent for every project. The parent agent must estimate from `maxGroupsPerSubagent = 50`: use real grouping counts when available, storyboard duration when available, target episode duration when known, or the default short-drama estimate of about 10 groups per 1-minute EP. Then compute `episodesPerSubagent = max(1, floor(50 / estimatedGroupsPerEp))`.
- For common 1-minute short-drama episodes, 5 EP per subagent is the default recommendation because 5 EP usually means about 30-50 group-video tasks.
- Initial base asset recognition may be split by kind (characters, scenes, props) across subagents, but official shared asset definition files are parent-agent-only writes. Subagents return candidates or staged outputs; the parent deduplicates, names, confirms, and writes official definitions.
- EP subagents may output storyboard-derived missing-asset candidates and wardrobe candidates for their assigned EP range. The parent must merge missing assets across subagents before updating official asset definitions. Wardrobe is by EP, but the parent still promotes accepted wardrobe files to the official `资产/换装/EPXX_换装.json` paths.
- Each video subagent may submit/poll up to 50 group-video tasks for its assigned EP range. This is a per-subagent cap, not a single global 50 shared by all subagents. Runtime safety checks for credit balance, API rate limits, retries, downloads, and file promotion still apply.
- Do not let subagents directly overwrite user-visible current video files, final assemblies, or shared asset definitions. They must stage results or use controlled promotion paths so old clips can be archived and workbench state can be updated.

## Asset Extraction Source Rules

Use these rules for initial asset extraction and asset re-identification of base characters, reusable scenes, and plot-bearing props.

- The approved source screenplay files are the primary input for base asset recognition. Read every user-provided source script under `剧本/原剧本/` in filename/order of import and treat the combined text as the full screenplay context. If the project is legacy and only has a root-level source file under `剧本/` or `assets/source_scripts/` / `assets/pre_clipped/*_origin.txt`, read that source. If only visible script parts exist, read `剧本/EPXX.txt` first, then legacy `EPXX_partXX.txt` / `*_partNN.txt`, in episode order and treat the combined text as the screenplay context.
- Do not block base character, scene, or prop recognition just because `分镜/` does not exist yet. Standard storyboard JSON is optional supporting context for base assets, not a prerequisite.
- If storyboard JSON already exists, use it to improve occurrence notes, scene/shot references, and later video binding, while keeping the screenplay text as the authority for names, relationships, recurring scenes, and plot-bearing props.
- Only storyboard-derived workflows require storyboard JSON: character state/costume planning, wardrobe files, storyboard missing-asset review, video grouping, clip reference binding, and supplement-shot work.
- For base character, scene, and prop identification, run `scripts/identify-assets.mjs`. It submits the full screenplay text to ShotFun backend asset-recognition task codes and writes backend-owned visible definitions plus `.shotfun/runs/asset_identification/` traces. Use `prompts/角色状态服装生成提示词.txt` only after the target storyboard JSON exists.
- Do not hand-build a minimal JSON payload and then attach a prompt trace. The visible asset definitions must be the backend response or a faithful merge of existing records plus newly generated backend records. Do not inspect or repair the response against old base prompt requirements such as character multi-view fields, scene `status`, or prop photography-label formatting.

## Asset Re-identification

Use this path when the user clicks the 短剧短片工作台 action `重新识别资产` / `Re-identify assets`, or when the user asks to identify assets again for an existing 短剧短片项目.

This is incremental by default. It mirrors the premium-pipeline `保留已识别主体` behavior: keep the current same-kind assets as the preserved set, run backend recognition again from the script, then append only newly recognized subjects that are not already in the current definitions.

Rules:

- Read the project-structure reference and project instance files first, then run `scripts/identify-assets.mjs --project-root <project> --kind all`. For one category only, pass `--kind character`, `--kind scene`, or `--kind prop`.
- Do not hand-build the model request, do not attach a fake prompt trace, and do not write `资产/角色/角色定义.json`, `资产/场景/场景定义.json`, or `资产/道具/道具定义.json` directly. The script reads canonical and legacy definitions, reads the best available source screenplay text, submits the backend task, converts legacy top-level `sets` / `prop_assets` responses to canonical top-level `scenes` / `props`, preserves backend record fields, merges by same-kind identity, writes the visible file, and records the trace.
- By default the script preserves existing character, scene, and prop records exactly unless the user explicitly asks for replacement. Keep ids, names, aliases, descriptions, image paths, video/reference paths, voice references, provenance, ordering, and unknown fields already present in existing records.
- The backend task codes are fixed: Chinese projects use `character_design_new`, `set_design`, and `prop_design`; English projects use `llm_character_design_new_en`, `llm_set_design_en`, and `llm_prop_design_en`. Do not replace these calls with local prompt files or ordinary chat completion output.
- The user-visible base asset definition files must keep the canonical top-level arrays `characters`, `scenes`, and `props`, with no `schemaVersion`, `episode`, old top-level `prop_assets`, top-level `sets`, or review wrappers introduced by the agent. Do not reject or rewrite backend record fields merely because they differ from the old prompt files.
- Do not generate images, videos, voices, wardrobe files, storyboards, or ignore maps during re-identification unless the user separately requests that follow-up.
- After the script finishes, run `scripts/validate-prompt-json-contracts.mjs --project-root <project> --require-prompt-trace`. If the project already maintains `.shotfun/artifacts.json`, run state, or `.shotfun/agent_context.md` entries for asset-definition changes, update those lightweight records after the definition write.
- User-facing replies should say what happened in product language: how many existing characters/scenes/props were kept, which new assets were appended, and which recognized candidates were skipped because they were already present. Do not say the result was judged by a large model.

## New Asset Additions

Use this path when the user asks to add a single character, scene, or prop asset, including short workbench drafts such as `我想在当前短剧短片项目里增加一个资产：` or `I want to add a new asset to the current drama project:`.

This is a user-confirmed project-maintenance step, not full asset re-extraction and not image/video generation. The Claw flow should feel like a guided asset insert: the user names the asset they want, chooses the relevant script part, and the Agent reads the script text before asking the model to design the asset in context.

Rules:

- Read the project-structure reference and project instance files first. The target definition files are `资产/角色/角色定义.json`, `资产/场景/场景定义.json`, and `资产/道具/道具定义.json`, with legacy files used only for compatibility when the visible project does not yet have the new paths.
- First confirm the asset kind with the user: character, scene, or prop. If the text after the colon already makes the kind unambiguous, restate the inferred kind and ask only for missing details.
- Collect or confirm the asset name, target script part, user intent, and reference image status before writing. A reference image is optional, but if the user has uploaded one, inspect `.shotfun/uploads/index.json` and the matching file under `.shotfun/uploads/`.
- If the user did not specify a script part, list the available visible script parts from `剧本/` in plain language and ask which part should anchor the asset. Prefer files named like `EP01.txt`, while still accepting legacy `EP01_part01.txt`, `*_partNN.txt`, and `partNN.txt`; if no split parts exist, offer the source script files under `剧本/原剧本/`. When the workbench guide includes a selected part, file, or scene context, use that as the default and only ask if it conflicts with the user message.
- Read the chosen script part's original text and use it as the primary context for AI-assisted design. If standard storyboard files already exist, also gather the matching episode/part records or up to 12 records where the same asset name appears; treat storyboard records as supporting context, not a replacement for the script original.
- If an asset with the same name, alias, id, or clearly equivalent description already exists, ask whether to modify the existing asset or create a distinct new one before writing.
- For AI-assisted additions, use `scripts/process-new-assets.mjs` with the confirmed kind, name, source script part, and user intent. The script builds the model request from the fixed add-asset prompt, the current project visual style, the user-confirmed asset kind/name/intent, the selected script part path and full original text, any matched storyboard records, and the existing same-kind definitions. It uses `prompts/添加角色提示词.txt` for characters, `prompts/添加场景提示词.txt` for scenes, and `prompts/添加道具提示词.txt` for props.
- Scene and prop additions must follow the new prompt files rather than the batch extraction prompts. Scene additions return one scene JSON object from `添加场景提示词.txt`; prop additions return one prop JSON object from `添加道具提示词.txt`. Keep the user-confirmed asset name unless the user explicitly accepts a generated rename.
- After the kind, name, target script part, and generated or user-provided description are confirmed, update only the matching prompt-shaped definition file through `scripts/process-new-assets.mjs`: characters in `资产/角色/角色定义.json`, scenes in `资产/场景/场景定义.json`, or props in `资产/道具/道具定义.json`. Preserve prompt-owned ordering and field names. Store legacy ids, path links, provenance, and unknown adapter fields in `.shotfun` state instead of injecting them into the visible JSON.
- Do not use `scripts/identify-assets.mjs` for user-specified additions or storyboard new-asset processing. `identify-assets.mjs` is only for initial/base asset recognition and explicit re-identification.
- When linking a reference image from `.shotfun/uploads`, follow the project's existing asset-reference pattern. Prefer recording the upload path or copying/moving it into the relevant `资产/角色`, `资产/场景`, or `资产/道具` asset area only when the current project already uses that convention. Update `.shotfun/uploads/index.json` metadata if it tracks entity or classification fields.
- Do not generate new images, three-views, videos, voices, wardrobe files, storyboards, or full asset batches as part of a new-asset definition request unless the user explicitly asks for that follow-up.
- If the project maintains `.shotfun/artifacts.json` or `.shotfun/agent_context.md` entries for asset-definition changes, update those lightweight records. Do not change `.shotfun/workbench.json` unless file grouping rules changed.
- User-facing replies should stay product-level: confirm the created asset's kind/name, whether a reference image was linked, and which project definition was updated. Do not ask the user to repeat internal paths, schemas, or workflow instructions that can be read from this skill.

Recommended Chinese guidance when details are missing:

```text
可以，我需要先把这个资产放回剧本语境里设计。你想把它加到哪个分片？
我会按你选的分片读取剧本原文，再结合项目视觉风格生成资产定义；这一步只更新资产定义，不会自动生图或消耗图片/视频积分。
```

When enough information is already present, avoid extra questions. Example: `给第 3 分片添加道具「青铜罗盘」` means prop asset `青铜罗盘`, target `part03`, AI-assisted definition from that script part, no image generation unless separately requested.

## Asset Reference Image Uploads

Use this path when the 短剧短片工作台 has appended an assistant guide with metadata such as `guide = "asset-reference-image-upload"` or `guide = "character-reference-image-upload"`, or when the user says they uploaded reference images for existing drama assets.

This is an upload-placement workflow. The workbench should say only a short user-facing request such as `把参考图发给我吧`; the 短剧短片工作流 owns the detailed handling below.

Rules:

- Wait until the user has actually attached or uploaded one or more image files. Do not create, move, or edit files just because the guide was shown.
- Read the project-structure reference and project instance files first, then inspect `.shotfun/uploads/index.json` and the matching files under `.shotfun/uploads/`. For legacy projects, also read `inputs/uploads/index.json` and `inputs/uploads/` when present.
- Read current asset definitions from `资产/角色/角色定义.json`, `资产/场景/场景定义.json`, and `资产/道具/道具定义.json`, with legacy definitions used only for compatibility. If the guide names a character, treat that character as the default target unless the user's upload note clearly says otherwise.
- Match each uploaded image to an existing character, scene, prop, or wardrobe record using the guide metadata, file name, upload note, user message, current conversation context, and asset definition aliases/ids/names. Do not create a new asset in this workflow unless the user explicitly changes the request to add an asset.
- If every image has a clear target, place or record it immediately according to the project's existing reference-image convention. Prefer user-visible asset folders: `资产/角色/`, `资产/场景/`, `资产/道具/`, or `资产/换装/` for wardrobe references. For legacy projects, read old folders but write new references to the canonical folders unless the project instance says otherwise.
- If any image is ambiguous, present a compact confirmation table with columns like `图片`, `可能资产`, `类型`, and `建议动作`, then wait for the user's choice before moving/copying or updating definitions.
- Do not overwrite existing reference images without explicit confirmation. If a file name collides, use a non-destructive suffixed name or ask which image should be primary.
- Update `.shotfun/uploads/index.json` metadata when it tracks classification fields such as `usageKind`, `entity`, `status`, or `notes`. Keep legacy `inputs/uploads/index.json` consistent only when that is the active upload index for the project.
- Update the matched asset definition's reference-image fields only if the current schema already has a suitable field or the project uses that pattern. Preserve unknown fields and ordering. Otherwise, record the placement in `.shotfun/artifacts.json` or `.shotfun/agent_context.md`.
- Do not generate images, videos, voices, storyboards, wardrobe definitions, or character voice mappings as part of reference-image upload placement.
- Final replies should be concise: list where each image was placed or which matches still need confirmation. Do not expose the full internal matching prompt or path-scanning rules.

## Workbench New Asset And Wardrobe Processing Quick Actions

Use this path when the 短剧短片工作台 has appended an assistant guide with metadata such as `guide = "new-asset-processing"` or `guide = "wardrobe-processing"`, and the user replies in natural language. These are confirmation-driven maintenance actions: inspect the real project files first, then write only the confirmed durable artifacts.

### Process New Assets

This mirrors the premium-pipeline "处理新资产" review flow, but the Claw implementation is conversational: first present a review table and available actions, then execute the user's confirmed natural-language command. This is not the initial asset-recognition path; it only reviews storyboard references that are missing from existing asset definitions after storyboard files exist.

- Read the project-structure reference, project instance files, all available storyboard JSON files under `分镜/` and legacy `assets/script/`, current character/scene/prop definitions, current asset images, and the missing-asset ignore map before presenting or writing anything.
- Compare storyboard characters, scenes, and props against existing definitions by exact name plus aliases/ids where present. For character candidates, include explicit storyboard character fields and any narrator-instruction/voice-speaker names only when the storyboard voice type is not `none` or `无`, matching the legacy process-new-assets helper. Ignore narrator-like placeholders such as `旁白`, `narrator`, `无`, and `none`.
- Exclude generated wardrobe character names such as `角色名_EP01_SC01_EP01_SC03` from the new-asset table; those belong to wardrobe processing, not base asset definitions.
- If the workbench guide already listed candidate assets, treat that list as the user's current review context, but verify it against the current files before writing. If project files changed, refresh the table and say what changed.
- Present candidates as a Markdown table before any write. Use columns like `EP`, `类型`, `名称`, `出现分镜`, `出现次数`, `状态`, and `可选动作`. Status should distinguish `待处理`, `已忽略`, `已添加未设计`, `已添加待补图`, and `已有图片` when the information is available.
- After the table, explicitly tell the user what they can do: filter by EP, ignore assets that appear in only one shot, batch add and let AI design, batch ignore, add only without AI design, or batch generate images for added/designed assets. A good Chinese shape is: `你可以按 EP 筛选；也可以说“忽略只出现一次的资产”、“选中的都忽略”、“这些仅添加不 AI 设计”、“这些批量添加并让 AI 设计”或“给已添加的新资产批量生成图片”。`
- Treat user replies like `只看 EP02`, `筛 EP2`, or `EP2 的给我看看` as a filter-only action. Do not write files; re-present the filtered table and the same available actions.
- Treat `忽略只出现一次的`, `一键忽略只出现在一个分镜的资产`, or equivalent wording as a batch ignore for candidates whose unique storyboard `scene_id` count is exactly 1 within the current review scope. If the user has filtered to an EP, apply it only to that EP unless they clearly say all EPs.
- Treat `选中的都忽略`, `批量忽略`, or named asset ignore requests as durable ignores, not deletes. Persist ignored candidates to `.shotfun/runs/storyboard_missing_reference_ignores.json` using this shape:

```json
{
  "character": ["资产名"],
  "scene": ["资产名"],
  "prop": ["资产名"]
}
```

Read the legacy `assets/script/storyboard_missing_reference_ignores.json` when present and merge it into the canonical map before writing. Ignored assets remain in storyboard JSON but should be excluded from future missing-asset warnings unless the user clears the ignore. They are also non-blocking for group prompt construction, reference-image QA, character-reference-video QA, and video generation: do not stop a video task just because an ignored candidate still appears in storyboard text but has no asset definition, image, or character reference video.

- Treat `仅添加`, `只添加`, `加入但不要 AI 设计`, or equivalent wording as add-only. Run `scripts/process-new-assets.mjs --project-root <project> --add-only` with the selected `--kind`, `--episode`/`--episodes`, and one or more `--name` arguments. Do not call a model and do not add review/status/schema metadata to the visible JSON. Store storyboard context and EP/scene provenance in `.shotfun` state when it does not fit the prompt shape.
- Treat `添加并设计`, `让 AI 设计`, `批量添加并让 AI 设计`, or equivalent wording as AI-assisted design. Run `scripts/process-new-assets.mjs --project-root <project> --design` with the selected `--kind`, `--episode`/`--episodes`, and one or more `--name` arguments. The script builds one design request per selected asset from the matching prompt file, the asset name/kind, all relevant storyboard rows, current project visual style, existing same-kind definitions, and user wording, then merges the returned object into the matching prompt-shaped definition file.
- Do not use `scripts/identify-assets.mjs` while processing storyboard new assets unless the user explicitly asks to re-identify the project assets. Do not write `资产/角色/角色定义.json`, `资产/场景/场景定义.json`, or `资产/道具/道具定义.json` with ad-hoc Node/Python, here-docs, `cat`, `tee`, or manual JSON editing.
- When adding or designing assets, remove those assets from the missing-asset ignore map if they were previously ignored.
- Treat `生成图`, `批量生图`, `生成资产图`, `生角色主图`, `生角色三视图`, `生场景图`, or `生道具图` as a follow-up asset-image action for selected assets that already exist in definitions. Follow Workbench Asset Image Generation Quick Action: ask for model confirmation when needed, batch image tasks with maximum concurrency 30, generate character main images before dependent turnarounds, and write outputs to `资产/角色`, `资产/角色/多视图`, `资产/场景`, and `资产/道具`.
- Asset images triggered from `处理新资产` must use the same prompt builders as ordinary identified assets. Run `scripts/build-character-main-image-prompts.mjs --project-root <project> --character <name>` for character main images, and run `scripts/build-asset-image-prompts.mjs --project-root <project> --asset-type character-turnaround|scene-image|prop-image|wardrobe-image --name <name>` for character turnarounds, scene images, prop images, and wardrobe images. Use the returned `prompt` exactly; do not hand-write shorter storyboard-added prompts such as `请生成角色...`.
- Do not generate images, videos, voices, storyboards, or wardrobe files as part of the review step unless the user explicitly asks for that follow-up. Do not create or update `资产/角色/音色/character_voice_mapping.json` while processing new assets.
- Keep progress durable. After any write, update the relevant definition file, the ignore map when used, `.shotfun/artifacts.json` or run state when the project already maintains it, and `.shotfun/agent_context.md` when the project handoff status changes. Do not change `.shotfun/workbench.json` unless file grouping rules changed.
- In the final reply, list the assets added, designed, ignored, skipped, or queued for image generation and name the definition or state files updated. Keep the wording product-level; do not expose internal scoring or model-judgment language.

### Process Wardrobe

- Read all storyboard JSON files before generating wardrobe files. Storyboard-level `use_default_clothing = false` means that EP is suggested for wardrobe processing; `change_clothing_reason` contains the user-facing reason. Also accept camelCase variants when reading older files.
- When presenting the scan to the user, say only phrases such as `<EP 列表> 建议换装`; do not say the suggestion came from a large model.
- If the user names target EPs, process only those EPs. If the user says to process all suggested EPs, use only the EPs whose storyboard has `use_default_clothing = false`. If an EP is not suggested but the user explicitly asks for it, confirm before writing.
- Process wardrobe JSON serially in ascending episode order. Later episodes depend on all earlier same-character wardrobe records, so do not process target episodes in parallel, do not hand different EP wardrobe JSON files to independent subagents for direct writes, and do not generate a later EP before every selected earlier EP has written its wardrobe JSON, including explicit default-clothing reuse records where applicable. After each EP is processed, immediately refresh the existing clothing context before processing the next EP.
- Use `prompts/角色状态服装生成提示词.txt` together with the target storyboard JSON, current character definitions, visual style, existing clothing context, and any user wording from the reply. Existing clothing context is mandatory for every target episode: include each relevant character's default clothing from `资产/角色/角色定义.json` and all earlier same-character wardrobe records from `资产/换装/EP01_换装.json` through the episode immediately before the target EP, including `from_sc`, `to_sc`, `redesign_reason`, `clothing`, view-specific fields, and image path fields when present. Always compare against the complete earlier-episode wardrobe history plus the default clothing before designing anything new.
- Split wardrobe ranges by the character's actual per-shot visual state. The episode-level `change_clothing_reason` is only a hint that the episode may contain wardrobe work; it must not become a broad catch-all range. Scene-level fields such as `scene_title`, `voice_content`, `spatial_anchor`, `scene_description`, `characters`, `set`, and props decide the real range. A single `from_sc` / `to_sc` entry must not cover mutually incompatible states such as `受封斗战胜佛` → `当年斜月三星洞顽皮小猴` → `花果山齐天大圣`; split them and reuse default or historical wardrobe records for each state when they fit.
- Treat wardrobe processing as a reuse-first decision, but keep the source storyboard JSON read-only. If the default clothing already fits a target range that the storyboard marked for wardrobe work, do not flip `use_default_clothing`, erase `change_clothing_reason`, or patch any other storyboard field. Instead, write an explicit current-episode default-clothing reuse entry to `资产/换装/EPXX_换装.json` for that `from_sc` / `to_sc`: copy the resolved default clothing, set `reuse_existing = true`, set `reuse_source` to a clear default/base-clothing label, and point `image_path` to the character multi-view image or main image when available. If every suggested range resolves to default clothing, keep those non-empty reuse entries as the durable resolution. If the storyboard decision itself is wrong and must change for future downstream derivation, regenerate the scoped storyboard through `scripts/generate-storyboards.mjs`; never patch it locally.
- If an earlier wardrobe record fits the target storyboard range, reuse it instead of redesigning. Write a current-episode wardrobe entry for the current `from_sc` / `to_sc`, copy the existing `clothing` and view-specific fields, set `reuse_existing = true`, set `reuse_source` to the source wardrobe range from the earlier episode, and set `image_path` / the project's existing image-path field to the existing wardrobe image path when available. Reused entries with a valid image path do not need new wardrobe image generation.
- In existing projects, a wardrobe JSON may contain an explicit default-clothing reuse entry, usually `reuse_existing = true` with `reuse_source` mentioning default/base clothing or `image_path` pointing into `资产/角色/`. Treat that as a default-clothing state, not as a new wardrobe image request. Video prompts should bind the character's multi-view/three-view image first, then the character main image as fallback, while preserving the wardrobe `from_sc` / `to_sc` metadata for the affected shots.
- Only when neither default clothing nor earlier same-character wardrobe records fit should the model design a new wardrobe entry. Generate wardrobe definitions first, not images.
- Write one JSON per processed episode under `资产/换装/EPXX_换装.json`. Keep this shape:

```json
{
  "character_wardrobe": [
    {
      "name": "角色名",
      "from_sc": "EP01_SC01",
      "to_sc": "EP01_SC03",
      "redesign_reason": "换装原因",
      "clothing": "服装描述",
      "reuse_existing": false,
      "reuse_source": "",
      "image_path": ""
    }
  ]
}
```

- Include `full_body_front`, `full_body_back`, and `full_body_side` when the prompt returns view-specific details; keep unknown existing fields if updating an existing wardrobe file. Do not create empty placeholder wardrobe JSON files.
- The workbench asset panel reads `资产/换装/EPXX_换装.json` as the wardrobe list and groups records by EP. Optional generated image paths can be recorded on each wardrobe item after image generation, but image generation is a separate confirmed asset-image step.
- In a full production run or 短剧短片快速模式, wardrobe processing is not complete after writing the JSON. Immediately continue to wardrobe image generation for every applicable new wardrobe entry that lacks a valid reused image path, using Workbench Asset Image Generation Quick Action rules, unless the user explicitly cancels the wardrobe change and the wardrobe JSON records a valid default-clothing reuse resolution.
- A wardrobe JSON entry that overlaps the selected storyboard/video scope must resolve to the correct visual source before group video prompts or group videos are built. For a newly designed wardrobe (`reuse_existing = false`), require a generated/linked wardrobe image under `资产/换装/` or a compatible explicit image-path field. For a reused earlier wardrobe (`reuse_existing = true` with an earlier EP/SC `reuse_source`), use the explicit `image_path` when present, otherwise resolve the earlier episode/range image from `reuse_source`; do not use a stale current-episode image just because its filename overlaps the current range. For an explicit default-clothing reuse, use the character multi-view/three-view image first and the character main image only as fallback. If the required source cannot be resolved, block video prompt construction and video submission until it is generated or linked, then rebuild `视频片段/视频提示词/EPXX 视频提示词.json`.

## Existing Asset Description Revisions

Use this path when the user asks to modify an existing character, scene, or prop, including quick workbench drafts such as `我想要修改角色「孙斌」的描述`, `我想让 AI 辅助我把角色「孙斌」变得：穿粉衣服变成穿绿衣服`, `修改场景`, or `修改道具`.

This is a no-cost project-maintenance step, not asset re-extraction and not image/video generation.

Rules:

- Read the project-structure reference and project instance files first, then locate the current definition file for the named asset. Prefer an explicit path from the workbench draft or user message; otherwise use `资产/角色/角色定义.json`, `资产/场景/场景定义.json`, or `资产/道具/道具定义.json`, reading legacy definition files only for compatibility.
- Identify the target by asset kind plus exact name, alias, id, or scene reference. If multiple records match, ask the user which one to modify before writing.
- For AI-assisted character drafts like `我想让 AI 辅助我把角色「X」变得：...`, treat the text after the colon as the user's change request for that named character.
- If the user only says they want to modify an asset but does not provide the new requirement, ask what should change. Do not invent a new description.
- Update only the matched existing prompt-shaped record's descriptive fields. Preserve `name` and any prompt-owned fields that are not part of the requested change. Stable ids, asset paths, scene-number indexes, voice links, generated video references, and other adapter fields belong in `.shotfun` state, not in visible prompt output.
- For characters, description fields may include `description`, `background`, `full_body_front`, `full_body_back`, and `full_body_side`. For scenes, update `type`, `status`, and `description`. For props, update the prompt-owned prop description fields `background` and `description`.
- Do not create a new character, scene, or prop as part of a modification request unless the user explicitly asks to add a new asset.
- Do not regenerate, overwrite, delete, or move existing images, three-views, references, voices, or videos during a description-only edit. If the requested description conflicts with existing images or would require visual replacement, first update the text only, then ask whether the user wants to regenerate the affected asset images.
- Preserve the prompt TXT JSON shape and ordering as much as practical. After writing, summarize the old-vs-new description change and name the file that was updated.
- If the project maintains `.shotfun/artifacts.json` or `.shotfun/agent_context.md` entries for asset-definition changes, update those lightweight records. Do not change `.shotfun/workbench.json` unless file grouping rules changed.

## Script Intake And Append Rules

The user-visible `剧本/` folder in a premium drama project is the screenplay inspection area.

- Keep user-provided source screenplay files under `剧本/原剧本/`, preserving the user's original `.txt`, `.doc`, or `.docx` file format when possible. Multiple source files are allowed and should match the files or append batches the user provided. Do not convert uploaded text or document files to Markdown just to fit this workflow.
- Store every production script part as a separate visible `.txt` file directly in `剧本/`, not under `output/` and not as Markdown. Source files under `剧本/原剧本/` remain the full-script truth source for asset recognition; the part files are the truth source for every later per-episode step.
- Count script length using the legacy premium-pipeline method: Chinese length is the number of `\u4e00-\u9fff` characters, English length is tokens matching `[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*`, and count mode is English word mode when Chinese characters are under 10% of visible non-whitespace characters. A script is over the split threshold when it exceeds 1500 Chinese characters or 1000 English words.
- Split priority:
  1. First look for explicit episode/chapter markers, including `第1集`, `第一集`, `第 1 章`, `Ep 1`, `EP01`, `Episode 1`, and `Chapter 1`. If these markers exist, split by them immediately.
  2. If no explicit marker exists and the script is over the threshold, ask the user whether to split by length before writing production parts.
  3. If the script is under the threshold, still create a single part file so downstream work starts from `EP01.txt`.
- Name part files as `剧本/EP01.txt`, `剧本/EP02.txt`, and so on. Do not put a space between `EP` and the number in stored filenames, workbench labels, agent prompts, or user-facing episode labels.
- Use `scripts/prepare-script-parts.mjs --project-root <project> --source-file <file>` whenever practical. If the user is appending new script material to an existing project, pass `--mode append` so the source file is added under `剧本/原剧本/` and part numbering continues from the current max EP. If it reports `needs_length_split_confirmation`, ask the user for length-split confirmation; after confirmation rerun it with `--split-by-length`. For `.doc` / `.docx` sources, keep the original document as the source file and pass extracted plain text through `--text-file`; do not create a Markdown copy.
- After script intake, update the project state so each `source_script:*` artifact points to one source file under `剧本/原剧本/` and each `script_part:EPNN` points to its `.txt` part. Do not leave only an `episodeCount` on the source artifact.
- After script intake or append has created/updated the visible `EPXX.txt` parts, immediately count all current script parts and run the Subagent Production Planning assessment. If more than 5 EP parts exist, recommend parallel subagents and show the estimated assignment before starting storyboard, asset generation, grouping, or paid generation. If the user only asked to import/store the script, still report the assessment as the next-step recommendation without starting production.
- Later workflow sources are strict: storyboard generation, storyboard grouping, video prompts, video generation, supplements, and merge work from the completed part `.txt` files (`EP01.txt`, `EP02.txt`, ...). Asset extraction and asset re-identification use all original source screenplay files under `剧本/原剧本/` so recurring characters, scenes, and props can be seen across the whole story.
- When appending script text to an existing project, do not overwrite earlier source files. Add the new source file under `剧本/原剧本/`, continue production part numbering from the largest existing EP plus one, and preserve existing parts unless the user explicitly asked to replace/rebuild the project.
- When reading legacy Tauri premium-pipeline projects, treat `assets/pre_clipped/*_origin.txt`, root-level non-part source files under `剧本/`, and `assets/source_scripts/` as compatibility source files; treat `assets/pre_clipped/*_partNN.txt`, `剧本/EPXX_partXX.txt`, and other `*_partNN.txt` files as compatibility part files. New writes should use the canonical `剧本/原剧本/<source>` and `剧本/EPNN.txt` naming.

## Core Rules

- If any likely related historical 短剧短片工作流 run is discovered, pause before reuse or continuation and ask the user whether to resume that exact run or start a new run.
- The confirmation prompt must show the candidate `project/runId`, status, updated time, why it appears related, and the main reusable artifacts such as screenplay, storyboard, references, videos, or final outputs.
- Do not silently reuse a historical final video, reference image, storyboard, manifest, input screenplay, or `latest.json` match as the answer to the current request.
- Only use `reuseExistingRun`, `--resume`, or a historical manifest after the user explicitly confirms with wording such as `继续`, `接着这个`, `复用`, `用这个 run`, or a specific run id.
- Before creating a new 短剧短片工作流 run, resolve the Project Config Gate: aspect ratio, visual style, and script language must be confirmed by the user or loaded from an explicitly confirmed existing project config.
- If the user's intent, inferred from the current message and conversation context, is to produce a complete finished drama/episode/video or to let the Agent carry the full production forward with minimal intermediate approvals, expand the same early Project Config Gate to also ask for the正片 video model family and resolution. Before naming choices or prices, pass the ShotFun Model Catalog Gate above. This is a semantic intent gate, not a keyword or exact-phrase detector; judge intent from the requested outcome, requested autonomy, target artifact, and current project state. Ask for the video model when asking for aspect ratio and visual style, not later at the first actual video-generation step.
- When the project has more than 5 visible EP script parts, or the selected scope is estimated to exceed 50 group-video tasks, run the Subagent Production Planning assessment and recommend a subagent plan before starting large-scale storyboard, grouping, asset generation, or paid group-video work. Record any accepted subagent assumptions in the production plan.
- When the user asks about visual style choices, recommendations, or how to write a style, treat it as part of the Project Config Gate. First show or use the current visual style gallery and recommend existing styles; do not lead by inventing a new style, asking the user to write a free-form style, or treating an unstructured style sentence as production-ready.
- The screenplay is not a visual-style source. Use script premise, genre, era, locale, and platform needs only to rank existing gallery styles. Never recommend a project visual style by copying a style phrase from the screenplay, inferring a style from the script's prose, or accepting a script-provided `visual style` field as final unless that exact style already exists in the current gallery or confirmed member-custom style list.
- Do not infer script language from the chat language. A Chinese-speaking user may request an English drama, and an English-speaking user may request a Chinese drama.
- Do not generate production videos directly from screenplay prose.
- If the user provides an approved screenplay and the inferred goal is to go from script to final finished video with minimal intermediate approvals, use 短剧短片快速模式. Do not start paid generation or ask piecemeal follow-up questions; first present the one-shot fast-mode confirmation described below and wait for explicit approval.
- Create or verify standard storyboards before grouping.
- Run `scripts/identify-assets.mjs --kind prop` or `--kind all` to identify plot-bearing props before generating or binding prop reference assets.
- Group storyboards before reference mapping.
- Generate and check reference images before video generation.
- Before any group video generation, scan the selected source storyboard scope for unprocessed storyboard-derived work. If a character, scene, or prop appears in the selected storyboard shots but is absent from the current same-kind asset definitions and absent from the missing-asset ignore map, stop and run the Process New Assets review first. If a selected storyboard episode has `use_default_clothing = false` / `useDefaultClothing = false`, first ensure the matching wardrobe JSON exists; then ensure every wardrobe JSON entry that overlaps the selected shots has a matching generated or linked wardrobe image. Missing wardrobe JSON routes to Process Wardrobe; missing wardrobe images route to wardrobe image generation. Do this check from the real storyboard files, not from existing video prompt files, because old prompts may omit missing assets silently.
- In ordinary non-fast-mode progression, treat character reference videos as a formal forward-production step, not a keyword-triggered helper and not a late video-generation preflight detail. Whenever the workflow advances normally and the required character main/turnaround or accepted reference images exist for the current target range, move into the character-reference-video stage to lock voice/timbre before moving toward group video generation.
- Before group video generation, use generated or accepted character reference videos with usable audio whenever they exist, saved as character assets and reflected in the character voice mapping. If the user skips this step or generation fails, do not block group-video submission solely because a character reference video, extracted audio, or three-view image is missing; continue with the available references in the video prompt.
- Before telling the user there are no asset blockers, before building video prompts, before presenting a production-plan continuation, and before submitting group-video tasks, mirror the workbench asset-media warning in chat. Inspect the selected scope's actual files and definitions, then classify missing media:
  - Hard blockers: any in-scope character used by prompts lacks a main/reference image; any in-scope scene or prop lacks a usable image; any real wardrobe state in scope lacks a generated or linked wardrobe image.
  - Non-blocking warnings: in-scope characters missing turnaround / multi-view / 三视图, character reference video, or extracted voice mapping/audio. These do not block video generation after the user skips them or confirms continuing, but they must be mentioned before continuing because they affect character consistency and voice/timbre stability.
- Do not summarize a `batch-generate-asset-images --asset-type base` dry run or result as `all assets are ready`; `base` only covers character main images, scene images, and prop images. For formal forward production toward video, use `--asset-type production-base` for image assets when appropriate, or explicitly say which preferred media remains missing.
- User-facing warning shape for Chinese users:

```text
必需图片没有阻塞：角色主图、场景图、道具图都已存在。
但工作台仍会标红这些非阻塞缺项：<角色列表> 缺三视图 / 参考视频 / 音色。
这不强制阻止继续生成视频；如果你确认继续，我会用现有主图和可用参考继续，但角色一致性和声音稳定性会弱一些。也可以先补这些参考资产。
```
- Before any group video generation, check the selected video groups against the source storyboard and verify that every non-ignored character, scene, and prop the video depends on already has a usable reference image in the project asset library. Missing reference images block video submission until generated, linked, or explicitly ignored through the missing-reference review flow.
- If the storyboard contains a narrator placeholder such as `旁白`, `narrator`, `voiceover`, or `vo` with real `voice_content`, treat it as a voice-only narrator asset. It is not a character, must not require character image or character reference video, and must have one confirmed narrator audio file before group video prompt construction or video generation.
- Before submitting any ShotFun task that can spend credits, present a production plan confirmation gate to the user and wait for explicit confirmation.
- Treat the 短剧短片工作流 as a client-facing production workflow by default. Unless the user explicitly asks for a draft, cheap preview, or lowest-cost run, select quality-first models as the main plan.
- For client-facing production, choose the default reference-image model and default group-video model from the current `shotfun-core` model catalog. For image tasks, the short-drama default is the user-confirmed image model, or current-catalog `gpt-image2` when no image model has been confirmed; submit those image tasks through `scripts/generate-asset-image.mjs` so the model policy is enforced before the lower-level image CLI runs. Any historical defaults in this file are examples only until verified against the catalog.
- Use low-cost or draft models only as budget/draft comparison rows unless the user explicitly requests them, and only after confirming those models exist in the current `shotfun-core` catalog.
- When the selected SD/Seedance video model can generate audio with the video and the screenplay audio can be handled in-video, the user-facing main production plan must not include any separate audio, TTS, or voice step, not even a 0-credit placeholder row. Explain inside the video-generation step that sound is generated together with the video. Add paid TTS only as an optional add-on or confirmed separate step when the user explicitly requests separate voice assets, replacement narration, exact VO timing, or the selected video model cannot produce usable audio.
- After the production plan is confirmed and reference images are generated and checked, immediately continue into character reference video generation for the current target range when any in-scope character is missing that preferred video/voice source. If the user skips it or generation fails, proceed to the requested video batch with available references, defaulting to the first 10 groups when the user asks for 10 groups.
- Every video group must use only the relevant character and prop references for that group.
- After the user confirms continuing a specific historical run, reuse successful references and video outputs from that run's manifest instead of regenerating them.
- Persist project config, every image task, video task, reference mapping, status, output URL, and local path in a run-level `manifest.json`.

## 短剧短片快速模式

Use 短剧短片快速模式 when the user provides or points to an approved screenplay and the conversation context shows they want a finished video produced end-to-end with minimal intermediate approval loops. Judge this by semantic intent, not by matching exact phrases. Infer the mode from the requested outcome, requested autonomy, target artifact, and current project state; if the wording is different but the intent is still one-click/end-to-end finished-video production, use this mode.

This mode is a bundled confirmation flow, not permission to skip production quality gates. It must still create the same durable artifacts, run the same QA checks, and stop on true blockers. The difference is that the user authorizes the planned downstream paid work once at the beginning.

Before doing any paid ShotFun task in this mode, send one concise user-facing confirmation and wait for an explicit yes. The confirmation must ask whether to enable `短剧短片快速模式` and must collect or confirm all of these items:

- 画幅比例: one of the supported project aspect ratios such as `16:9`, `4:3`, `9:16`, or `3:4`.
- 画风/视觉风格: an exact current gallery or confirmed member-custom visual style. If no exact style is already confirmed, use the Visual Style Gallery flow first and recommend exact selectable style names instead of accepting vague prose or screenplay-derived style wording as final.
- 视频模型和分辨率: explicitly confirm both the model family and resolution before any paid group-video generation. Before presenting choices, read the current `shotfun-core` model catalog and list only currently available image-to-video choices that fit the 短剧短片 group-video/reference-video workflow. Do not collapse this into a vague `视频清晰度` field.
- 价格差异: in the same confirmation message, clearly state the current per-clip or per-second credit differences from the `shotfun-core` model catalog. Explain high-resolution or premium-cost tradeoffs using the current catalog values instead of hard-coded historical prices.
- 资产图生图模型: the model used for character, scene, prop, and wardrobe reference images. Choose and present it from the current `shotfun-core` image-generation catalog; if the user has not already confirmed an image model, set this to current-catalog `gpt-image2` and explicitly show it in the confirmation instead of relying on the lower-level image-service default. After confirmation, submit image tasks through `scripts/generate-asset-image.mjs`.
- 角色参考视频: state plainly that every non-ignored in-scope character will need a short reference video before final group video generation so the workflow can lock character voice/timbre. This consumes video credits and is separate from still reference images.
- 积分授权: ask whether the user authorizes all downstream credit consumption required by the confirmed plan, including asset images, character reference videos, narrator voice reference when needed, group videos, and cover image generation.
- 剧中语言 if it is not already confirmed by project config. Keep this requirement because it controls dialogue, narration, screen text, and subtitle language.
- 片段自带字幕检查: ask whether to automatically inspect generated group video clips for unwanted model-generated subtitles before final assembly. Explain that this inspection consumes tokens from the user's `模型配置`, not ShotFun credits, and can be skipped for the fastest run. Keep this separate from final delivery subtitles, which are added during local assembly by default.

The confirmation must explain the full fast-mode chain up front in the same message:

1. 导入并保存剧本，按集/场次/长度做分片。
2. 从剧本识别基础角色、可复用场景和关键道具，并生成所需资产图。
3. 为出镜角色生成角色参考视频并抽取音色，用于后续锁定音色。
4. 生成标准分镜并做台词保真检查。
5. 分镜完成后补充分镜中新出现的资产，处理需要换装的角色状态，并生成对应新资产图/换装图。
6. 生成分镜分组和每组视频提示词，完成引用资产绑定。
7. 按分镜组生成正片视频片段，提示词仍必须避免模型生成字幕。
8. 如果用户启用了片段字幕检查，先检查并必要时只清理视频片段的自带字幕。
9. 下载片段后合成最终带字幕视频：先按顺序合并片段，再生成/校对字幕并烧录进交付版成片，同时保留字幕文件和合成记录。
10. 生成带标题的精美封面。

Recommended Chinese shape:

```text
可以走“短剧短片快速模式”。我会按下面链路从剧本直接跑到最终成片：分片 -> 识别并生成资产图 -> 角色参考视频锁定音色 -> 生成分镜 -> 补齐分镜新资产和换装 -> 生成视频片段 -> 按你的选择检查片段字幕 -> 合成并加字幕 -> 生成封面。

开始前需要你一次性确认：

| 项目 | 当前选择/推荐 |
| ---- | ------------- |
| 画幅 | <aspectRatio> |
| 画风 | <visualStyleName> |
| 视频模型 | <从当前 shotfun-core catalog 读取并推荐的可用图生视频模型> |
| 视频分辨率 | <该模型在当前 catalog 支持的分辨率> |
| 视频价格差异 | <按当前 catalog 的 credits/秒或 credits/clip 估算，并说明高成本取舍> |
| 资产图模型 | <用户已确认的图片模型；若尚未确认，则用当前 catalog 中的 gpt-image2> |
| 角色参考视频 | 为每个出镜角色生成短参考视频，用来锁定音色 |
| 片段字幕检查 | 是否在合成前自动检查视频片段自带字幕；会消耗“模型配置”里的 token，不消耗 ShotFun 积分 |
| 积分授权 | 是否授权后续按该方案消耗所有必要积分 |

如果这些都 OK，请回复“启用短剧短片快速模式，并授权后续所有必要积分消耗”。如果你想省积分或要更高画质/清晰度，可以直接说偏好；我会基于刚读取的 shotfun-core catalog 给出当前可用选项和积分取舍。我确认后会直接开始跑完整链路；只有模型、分辨率、画幅、风格、目标范围或积分范围发生明显变化，才会再停下来让你确认。
```

After the user confirms:

- Treat the fast-mode confirmation as satisfying the Production Plan Confirmation Gate for the listed scope, models, resolution, and credit authorization. Still write or update `steps/production-plan.json` / `manifest.json` with `mode: "短剧短片快速模式"`, the confirmed fields, estimated or analysis-derived counts, total estimated credits when available, and the user's authorization text.
- If the fast-mode reply does not explicitly choose a catalog-backed video model key or user-facing option plus a supported resolution, ask for those missing choices before any paid video task. Do not infer a premium/high-resolution model from "高清" or a low-cost model from "便宜"; present the current catalog-derived options and wait for confirmation.
- Continue through the full chain without asking for another per-stage confirmation while the confirmed configuration, model choices, target range, and credit authorization still apply.
- If exact asset/group counts are discovered only after splitting, asset extraction, or storyboard generation, update the production plan and manifest with the real counts and continue under the same blanket authorization.
- After storyboard generation in fast mode, actively scan every target EP for `use_default_clothing = false`, `useDefaultClothing = false`, or a non-empty/non-`无` `change_clothing_reason`. For any suggested EP, generate or update the wardrobe JSON with default-clothing and earlier-wardrobe reuse checks, generate only the matching wardrobe images that are still missing, record their paths on the wardrobe entries when possible, then rebuild video prompts so the selected video groups reference those wardrobe images. The initial blanket authorization covers this wardrobe completion work when wardrobe images were listed in the fast-mode chain.
- After selected group videos are downloaded in fast mode, if the user opted into automatic clip-subtitle checking, inspect the current group clips for unwanted model-generated subtitles before final assembly. This inspection consumes `模型配置` tokens and no ShotFun credits. If unwanted subtitles are found, use the Video Clip Subtitle Boundary And Removal path above before merging. If the user opted out, do not run the token-consuming inspection; continue to final assembly and clearly distinguish that final delivery subtitles will still be added.
- After all selected group videos are downloaded in fast mode, immediately run the Final Assembly And Subtitle Gate below. Do not stop at raw group clips or a no-subtitle concat when the user asked for a complete drama/video.
- Stop and ask again only if the workflow needs a materially different model, resolution, aspect ratio, visual style, target range, paid stage, replacement of existing assets/voices, or an unusually larger credit scope than the user authorized.
- Report progress in product language after durable milestones, but do not ask the user to approve every intermediate asset, storyboard, group, video prompt, or clip unless a QA failure requires a creative or cost decision.

## 普通模式正式推进规则

Use this whenever the user is not in 短剧短片快速模式 and the Agent is advancing the current 短剧短片项目 through the normal production chain. This applies whether the user asks a broad production request, confirms a stage, clicks a workbench action, asks what to do next, or simply expects the workflow to keep moving after a durable step completes.

Do not treat this as a phrase detector for `下一步` or similar wording. Inspect the real project state first, then choose and execute or propose the appropriate production stage. For voice stability, the normal forward path must include character reference videos as a first-class step after character image assets exist.

Default production order:

1. If script parts are missing, guide script intake/splitting first.
2. If project config is missing, confirm aspect ratio, visual style, and script language. If the inferred user goal includes complete-drama or final-video delivery, pass the ShotFun Model Catalog Gate and confirm the正片 video model, resolution, and catalog-derived credit differences in this same early question.
3. If base character/scene/prop definitions are missing, identify assets from the screenplay.
4. If required character main images are missing, guide the user to generate/check character image assets first. Explain that main/reference images are required before character reference videos or group-video prompts can be reliable.
5. If required character main images exist but any non-ignored in-scope character is missing a turnaround / multi-view / 三视图, character reference video, or extracted voice mapping, enter `补角色三视图和角色参考视频` / `生成角色参考视频锁定音色` as the next recommended production stage. Do this before storyboard generation, group-video preparation, grouping, or video-prompt construction whenever the character images are already available, even if the user did not ask what the next step is. If the user confirms skipping or continuing without them, do not hard-block later stages; carry the missing-media warning forward.
6. If storyboard is missing, generate or repair standard storyboards. After generation, use the returned `storyboardReview` to report new assets, suggested wardrobe, suspicious short duration, missing-dialogue candidates, and Chinese per-shot dialogue timing. Apply the confirmation gate in `references/storyboard-dialogue-repair.md` before any allowed dialogue-integrity repair.
7. If storyboard-derived wardrobe/new assets are missing, any storyboard EP is suspiciously short, or a dialogue repair is unresolved or awaiting confirmation, stop before grouping/video prompts. Ask the user to process new assets/wardrobe, confirm the bounded dialogue repair, or regenerate the affected storyboard first; for wardrobe, both the wardrobe JSON and the matching wardrobe image are required before video-prompt construction or group-video generation can continue.
8. If grouping or group prompts are missing, generate grouping and group video prompts.
9. If all hard-blocking reference images are ready and the user has either completed or explicitly skipped any missing character turnarounds/reference videos/voice mapping, proceed to group-video generation under the confirmed production plan while mentioning any remaining non-blocking warning.
10. After group videos exist, assemble the final episode/video with burned-in subtitles, then cover generation if not done.

## Final Assembly And Subtitle Gate

Use this gate whenever the user asks for a complete episode, a full drama, final delivery, `一键生成精品剧`, `直接生成全篇`, 短剧短片快速模式, or any wording that means the output should be a watchable finished video.

This is a required local post step, not an optional suggestion:

- Do not mark the production complete and do not present a no-subtitle concat as the final deliverable unless the user explicitly says they want no subtitles. `不要字幕` inside video-generation prompts only prevents the video model from inventing subtitles; it does not remove the local-post subtitle requirement.
- Before concatenating source clips for a complete episode/full drama/direct final delivery, handle the clip-subtitle preference. If the user has not already answered in fast-mode or merge settings, ask whether to automatically check whether the generated video clips already contain model-generated subtitles. Explain that this inspection consumes tokens from `模型配置`, not ShotFun credits, and can be skipped for speed.
- If the user opts into the check, inspect only the current source clips under `视频片段/视频/EPXX/` and accepted supplement clips under `补镜头/EPXX/` when they are part of the merge. If unwanted subtitles are detected in group clips, run Video Clip Subtitle Boundary And Removal on those `视频片段/视频` clips before concatenation. Do not remove subtitles from the final `合成/` deliverable; final subtitles are intentionally added after raw concat.
- If the user opts out of the check, proceed without the model-token inspection, but continue to generate and burn the final delivery subtitles unless the user explicitly disabled final subtitles.
- For each target EP, first concatenate the generated group videos in source/storyboard order into an internal raw concat file under `.shotfun/runs/` or another non-visible scratch path. Do not use this raw concat as `合成/EPXX/EPXX.mp4`.
- Generate a real subtitle file before writing the visible final MP4. Preferred path: use ShotFun Core subtitle workflow after raw concat, passing the matching storyboard or episode script context:
- Choose the subtitle burn-in font size from the final video aspect ratio and pass it explicitly to the subtitle tool. If `height > width`, use `--font-size 12`; otherwise use `--font-size 24`. Do not rely on ShotFun Core `video-subtitle`'s schema default (`18`), because it is larger than the premium-pipeline portrait default.

```bash
node agent-skills/shotfun-core/scripts/cli/run-workflow.js \
  --workflow video-subtitle \
  --video-file <raw_concat.mp4> \
  --storyboard-file <分镜/storyboard-EPXX.json 或 剧本/EPXX.txt> \
  --burn-subtitles \
  --font-size <12 for portrait, 24 for landscape> \
  --wait \
  --project-code <projectCode>
```

- If the local skill path differs, resolve the equivalent `shotfun-core/scripts/cli/run-workflow.js` in the active agent runtime. Read `shotfun-core/references/model-catalog.md#字幕生成` when using this workflow.
- The subtitle source should follow the actual episode language and story text. Include spoken dialogue, narration, and meaningful voice-over/inner-voice lines from storyboard fields such as `dialogue`, `voice_content`, `voiceContent`, `台词`, `旁白`, or the source episode script. Do not subtitle pure sound effects, ambient sounds, camera directions, or already-visible in-world signs unless they are meant to be read by the audience.
- If the subtitle workflow cannot be used but ffmpeg is available, create a deterministic `.srt` from storyboard/dialogue/voice_content timing and then burn it with ffmpeg. Do not silently skip subtitles just because ASR/SRT automation failed.
- Write the final visible deliverables as:
  - subtitle file: `合成/字幕/EPXX.srt` (and optional `EPXX.ass` if styled subtitles are generated);
  - final subtitled video: `合成/EPXX/EPXX.mp4`;
  - optional traceability sidecar: `合成/EPXX/EPXX_合成记录.json` with clip order, raw concat path, subtitle path, final video path, model/tool used, and `subtitlesBurned: true`.
- If ShotFun Core writes the burned video and SRT under `shotfun-output/`, copy or move the accepted burned video and SRT into the visible `合成/` paths above before reporting completion.
- For multiple episodes, repeat this per EP. A full-series merged file may be added only after each EP has its own subtitled deliverable.
- QA is mandatory before final reply: confirm the final MP4 exists, is playable, has video and audio streams via `ffprobe`, the SRT is non-empty, the visible MP4 is the subtitle-burned output rather than the raw concat, and project/workbench state records the final/subtitle paths.
- If subtitle generation or burn-in fails, stop and report the blocker with the raw concat path and SRT/ASR state. Do not call the project complete and do not tell the user only the group clips are ready.

When recommending character reference videos:

- Say plainly that the goal is to lock each character's voice/timbre for later正片视频 generation.
- Mention that the step depends on existing character images; if the image is missing, the correct next step is image generation, not reference video.
- Treat it as a paid video-generation step. If the current production plan already includes confirmed `角色参考视频` for the same target range/model/count, proceed with the queued generation. If not, update the production plan with this stage and ask for confirmation before spending credits.
- Use the current target EP/group range when known. If no target range is known, propose the smallest practical scope, such as the current EP or the first pending EP, rather than asking the user to reason about internal manifests.

Recommended Chinese shape after character images are ready:

```text
角色图资产已经能作为输入了，我现在会进入角色参考视频阶段。参考视频会让每个角色短暂开口并抽取音色，后面正片视频就能尽量保持角色声音一致。

我建议先处理本集出镜角色：<角色列表>。这是付费视频步骤；如果你确认，我就按当前方案生成这些角色参考视频并写入音色映射。
```

Recommended Chinese shape when images are not ready:

```text
当前先补角色图资产。角色参考视频必须基于角色主图或三视图生成，不能只靠文字直接做；等角色图过了检核，我会继续进入参考视频阶段来锁音色。
```

## Project Config Gate

Before creating a new run or writing storyboard artifacts, confirm the project config. If a related historical run exists, first ask whether to continue that run or start a new one; when the user chooses a new run, ask for missing config before creating it.

Script intake alone does not confirm project config. When the user only provides or imports screenplay text, store the screenplay and leave aspect ratio, visual style, and script language unset until the user explicitly chooses them or explicitly confirms an existing project/run config. Do not infer these fields from the screenplay language, chat language, project type, platform defaults, common short-drama formats, or any style label/description embedded in the screenplay.

When the user's intent is not just script intake but a complete generated drama, finished episode/video, or hands-off forward production, the early config question must also include the正片 video model and resolution. Infer this intent from the whole conversation, target artifact, requested autonomy, and current project state; do not rely on keyword matching. This applies even in ordinary non-fast-mode progression. Do not say `到需要真正生成素材或视频时，再单独让你确认一次` for the video model in this situation; ask for it together with aspect ratio and visual style so downstream estimates, production plan, and user expectations are aligned from the beginning.

If the user has already confirmed aspect ratio, visual style, and script language but has not confirmed a video model for a complete-video goal, pause before advancing from config/storyboard prep into production planning and ask only for the missing video model/resolution choice. Before asking, pass the ShotFun Model Catalog Gate. Do not treat a generic phrase like `SD`, `高清`, `省钱`, or `画质好点` as a confirmed exact model; map it to the current catalog-derived options and wait for the user's choice.

Visual style has an extra viewing gate. Before writing, replacing, or first setting `projectConfig.visualStyle` in any project file, the Agent must generate or refresh the current Visual Style Gallery, provide the user with the local `visual-style-gallery.html` path/link, and ask the user to choose or confirm either an exact style name from that gallery or an outside-gallery custom direction. Do not write a visual style just because the user described a mood, pasted a style phrase, uploaded a screenplay with a style line, or accepted an agent recommendation in text before the gallery was shown. If the user chooses an outside-gallery direction after seeing the gallery, collect their complete prompt or draft one for them and get explicit confirmation before writing. The only time this gate can be skipped is when preserving an already-written, user-confirmed project/run config without changing its visual style.

User-facing config choices for Chinese users:

| 配置             | 需要确认的选项                                                                                                    |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| 画幅比例         | 横屏 16:9、横屏 4:3、竖屏 9:16、竖屏 3:4                                                                          |
| 视觉风格         | 优先从视觉风格库里的已有风格推荐并选择；用户明确需要库外风格时，询问是否已有提示词，没有则由 agent 起草并确认     |
| 剧中语言         | 中文或英文，指对白、旁白和屏幕文字的主要语言                                                                      |
| 正片视频模型     | 当对话语义可判断用户目标是完整生成或成片交付时必须一起确认；选项必须来自刚读取的 `shotfun-core` 图生视频 catalog  |
| 视频分辨率和价格 | 同一条消息说明当前 catalog 中候选模型支持的分辨率和预计积分；高分辨率或 premium/high priceTier 要明确说明成本取舍 |

Correct Chinese shape when the user says they want the whole drama generated and asks what they still need to confirm:

```text
现在还差这些前置确认，我就能继续往完整成片方向推进：

| 配置 | 需要你确认 |
| --- | --- |
| 画幅 | 16:9 / 4:3 / 9:16 / 3:4 |
| 画风 | 从我给你的视觉风格库里选一个准确名称；如果你要库外方向，我可以帮你起草完整风格提示词后再确认 |
| 剧中语言 | 中文 / 英文 |
| 正片视频模型 | 从当前 shotfun-core catalog 读取后推荐的可用图生视频模型 |

价格差异按当前 shotfun-core catalog 估算；我会列出候选模型的 model key、支持分辨率、预计积分和主要取舍，只有你明确确认后才进入付费视频生成。
```

Invalid shape for complete-video goals:

```text
现在离正式往下做，还差 3 个你拍板的项目配置：画幅比例、视觉风格、剧本语言。到需要真正生成素材或视频时，再单独让你确认一次。
```

Configuration source priority:

1. Existing `project_config.json` from a user-confirmed ShotFun project.
2. Existing run `manifest.projectConfig` after the user confirms resuming that run.
3. Local ShotFun Studio enums for aspect ratio and script language.
4. Current visual style gallery generated by `shotfun-core/scripts/services/project-config-service.js`, using only `/member/style/list` with the active member login token. Member custom styles must come back through that member list after `/member/style/custom` saves them.
5. Newly created member custom visual style via `/member/style/custom`, only after the user confirms they need a style outside the existing gallery.
6. Direct user free-form visual style description only as a last-resort local note when member style creation is unavailable or the user refuses to create a reusable style. This path applies only to explicit user instructions outside the screenplay; style text embedded in a script must not become `projectConfig.visualStyle`.

Use `node shotfun-core/scripts/cli/project-config.js` from the vendor root when you need to list current local aspect ratios, local script languages, and member visual styles. If your current directory is `shotfun-core`, use `node scripts/cli/project-config.js`. Aspect ratio and script language should not depend on member style availability.

### Visual Style Recommendation Policy

The visual style is injected into all downstream image and video prompts. A weak, vague, or newly invented style causes unstable character rendering, inconsistent scene materials, and more regeneration cost. For this reason, the 短剧短片工作流 must recommend stable existing styles before accepting custom prose.

Treat the screenplay as ranking context, not as a style source. Story analysis may explain why a gallery style fits the premise, but it must not generate the final style name or description. If the script itself contains a label such as `视觉风格：黑金赛博电影感`, map that label to the closest exact current gallery/member style and ask for confirmation; do not store the label directly.

This policy applies even when the user proactively names a style. If `projectConfig.visualStyle` is about to be written or changed, first show the Visual Style Gallery and confirm that the named style exists there, or that the user wants to create a member custom style after seeing the gallery options.

When the user asks `有什么视觉风格`, `帮我推荐视觉风格`, `视觉风格怎么写`, `这个剧适合什么风格`, or any equivalent question:

1. Use the current visual style gallery as the first source of truth. Generate or refresh it with the CLI in the Visual Style Gallery section below.
2. Read the generated `styles.json` or the HTML cards before recommending. A style is selectable only when its exact `name` exists in the current gallery data or the confirmed project config.
3. Ask the user to choose one exact gallery style name before creating storyboards, reference images, or videos.
4. Do not invent a new style name unless the user explicitly rejects the existing gallery choices.
5. Do not ask the user to write their own style as the default path. If the user wants to write one anyway, first explain the stability risks listed in Custom Visual Style Creation.
6. If the user gives only a broad mood such as `赛博`, `高级感`, `电影质感`, or `像某某作品`, map it to the closest existing gallery style and ask for confirmation instead of using the vague phrase directly.
7. If the only style clue appears inside the screenplay or script metadata, treat it the same way as a broad mood: use it to search/rank the gallery, then recommend exact existing style names. Do not present the screenplay's wording as the production style.

Required response flow for recommendations:

1. Show the gallery as a clickable Markdown link, preferably `[visual-style-gallery.html](<local html path or file URL>)`, or state that the current gallery data was read.
2. Recommend 2-4 existing gallery styles by exact `name`.
3. For each recommendation, explain why it matches the story, what visual risk it reduces, and any obvious tradeoff.
4. If none of the existing styles is a good match, or the user explicitly wants a style outside the gallery, say so, then ask whether they already have a complete custom style prompt. If they do not, offer to draft one and confirm it before saving. Do not present the custom draft as an exact gallery recommendation.

Hard rejection rules:

- A response is invalid if it recommends any newly written style name or branded/style direction that is not present in current gallery data, unless the user has already rejected gallery styles or explicitly asked for an outside-gallery style, and you are entering the custom-style flow.
- A response is invalid if it says `可保存为这个视觉风格描述` before collecting or drafting the custom-style fields in Custom Visual Style Creation and getting the user's confirmation.
- A response is invalid if it tells the user to replace an existing selected style, such as `3D国漫仙侠`, with a new free-form style. First recommend exact existing gallery options; if the current style is already the closest gallery style, recommend keeping it and optionally note a separate custom-style draft.
- A response is invalid if it uses only story analysis to invent the final style. Story analysis may rank gallery styles, but it must not create the production style by itself.
- A response is invalid if it extracts the final style from screenplay metadata, prose, genre labels, or visual descriptions, including lines like `视觉风格：...`, unless the extracted text is an exact style name in the current gallery or confirmed member-custom list.
- If the member gallery cannot be loaded, report that the current style gallery could not be verified and do not recommend or list fallback styles. Ask the user to confirm login/member access or retry the gallery refresh.

Correct shape when a custom idea seems useful:

```text
我先不把它当作正式推荐，因为它不在当前视觉风格库里。
当前库里更稳的是：`<exact gallery style name>`。
如果你仍想要“<用户提出的库外风格名或方向>”这种新方向，我可以按会员自定义风格流程创建。你有写好的完整风格提示词吗？如果没有，我可以先按这个方向起草一版，再让你确认名称、详细描述、预览图、卡片背景色和关联的已有风格。
```

For recommendation language, you may also inspect the built-in visual grammar gallery at `other-skills/examples/visual-grammar-gallery/index.html`. These built-in grammar examples are useful for describing composition and motion anchors, but they are not a replacement for choosing a `/member/style/list` `visualStyle` for project config. If you use one, store it as an optional `galleryAnchor` or `visualGrammar` field inside the chosen visual style object.

Recommended user-facing shape for Chinese users:

| 推荐               | 适合原因                         | 稳定性收益                         | 取舍                 |
| ------------------ | -------------------------------- | ---------------------------------- | -------------------- |
| `exact style name` | 说明适合的题材、年代、人物或场景 | 说明如何帮助角色/场景/材质保持一致 | 说明可能不适合的方向 |

The selected visual style object should be specific enough to reuse in every prompt:

```json
{
  "name": "电影质感",
  "description": "冷色调、电影级光影、真实材质、低饱和环境、自然皮肤质感",
  "source": "member-style-list",
  "sourceType": "MEMBER",
  "galleryAnchor": {
    "id": "cinematic_anchor",
    "name": "Cinematic Anchor",
    "reason": "Use one strong inspectable scene or object as the visual continuity anchor."
  }
}
```

### Visual Style Gallery

When the user asks what visual styles the 短剧短片工作流 supports, asks to see style images, or needs to choose a style before the Project Config Gate, do not rely on a plain Markdown image table as the primary presentation. Remote style images may fail to render in chat and text-only lists make it hard to match each image to its style name.

This gallery flow is mandatory before any new write to `projectConfig.visualStyle`. Treat "showed the gallery path/link to the user" as a durable precondition of selecting or changing the project visual style, not as an optional recommendation aid.

Instead:

1. Query the current style options for the user's region with `node shotfun-core/scripts/cli/project-config.js --gallery --region <CN|EN>` from the vendor root.
2. If the user's region is unknown, omit `--region` so the CLI uses the Tauri member region and then falls back to `CN`.
3. The CLI writes a local HTML gallery to `shotfun-output/drama-gen/visual-style-gallery/visual-style-gallery.html` and the matching data snapshot to `styles.json`.
   Do not redirect this gallery into a 短剧短片项目的 `自由生成/` folder; users read that folder as free image/video generation output, while the gallery is project-configuration support output.
4. Show the user the local gallery as a clickable Markdown link, preferably `[visual-style-gallery.html](<local html path or file URL>)`, and summarize the count, region, source, and any warnings.
5. Treat a gallery as current only when `styles.json.source` starts with `member-style-list` and `count` / `styles.length` is greater than 0. If an existing snapshot has `source` containing `backend-config`, `select_style`, or `local-fallback`, it is stale; refresh it with the CLI before answering.
6. Use the member gallery as the authoritative visual chooser for that turn. The user should pick a style by the exact `name` shown in the card.
7. If the CLI returns `count: 0`, a `member-style-list:no-token`, or `member-style-list:unavailable` source, do not list old cached styles. Tell the user the member style list was not available and retry after login/connectivity is fixed.
8. If the user asks for a recommendation, read the script premise, genre, era, target platform, and aspect ratio if available, then recommend existing member gallery styles before asking for any new style text. Script visual descriptions may justify the ranking, but they are not selectable style names unless they exactly match the gallery data.
9. If the user asks for a quick text summary too, group names by broad category in chat, but keep the HTML gallery as the main visual reference.

The gallery must be generated from the current `/member/style/list` data, not from `/client/config/select_style`, a hard-coded list, local fallback styles, or an old `styles.json` snapshot. The customer-facing HTML must show only each preview image and exact style name; keep detailed style descriptions in `styles.json` and the saved project config for later image/video generation. Do not commit generated gallery output under this package; generated galleries belong under `shotfun-output/` or a user-specified output directory.

### Custom Visual Style Creation

The 短剧短片工作流 must allow a client to create a member custom visual style before choosing the Project Config visual style, but this is not the default recommendation path. This mirrors the Tauri client flow and uses `shotfun-core/scripts/services/project-config-service.js`.

Before collecting or drafting custom-style fields, tell the user the risk in plain language:

- 自己写的风格如果没有预览图和结构化描述，后续角色图、场景图、参考图和视频提示词会反复解释同一件事，容易漂移。
- 太抽象的词会让不同模型各自理解，人物年龄、材质、时代、光影和色彩可能不稳定。
- 如果自定义风格没有保存成会员个人风格，后续项目或续跑很难复用同一个视觉锚点。
- 因为风格会进入所有生图、生视频提示词，描述越模糊，返工和重生成成本越高。

If the user still wants their own style, do not require them to choose from the gallery. First try to anchor the custom direction to the closest existing gallery style, then ask whether they already have a complete style prompt. If they do, use or polish it with confirmation; if they do not, draft a detailed prompt yourself from their direction and ask them to approve it before writing config or creating a member style. Also ask whether the custom style is:

- based on an existing gallery style with local modifications; or
- a completely new reusable member custom style.

When the user says they want their own style, wants to add a style, or provides a free-form style that should become reusable, collect these fields:

| 字段           | 要求                                                                                                                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 风格名称       | Short unique display name, e.g. `Simpsons style` or `黑金赛博法庭`                                                                                                                                                             |
| 风格描述       | User-provided or agent-drafted detailed visual prompt text, confirmed by the user: medium, era/genre, character rendering, environment, color palette, lighting, material/detail level, camera/finish, and important negative constraints |
| 预览图         | A public image URL or local image file path. If the user gives a local file, pass it as `--image-file` so the CLI uploads it before saving the style                                                                           |
| 卡片背景色     | Hex color such as `#F3E5F5`; if the user has no preference, suggest one restrained color that matches the preview                                                                                                              |
| 关联的已有风格 | The closest existing gallery style name, or `none` only if the style is truly outside the gallery. Use this as a stability anchor in project config                                                                            |
| 适用边界       | What this style should apply to: whole drama, only a spin-off/free-generation test, or a named future project. 短剧短片工作流 production runs should use one whole-project style unless the user explicitly confirms otherwise |

Do not call the style creation endpoint until the user has confirmed the exact name, description, preview image, and background color. After confirmation, run:

```bash
node shotfun-core/scripts/cli/project-config.js \
  --create-style \
  --name "<style name>" \
  --description "<style description>" \
  --image-url "<preview image URL>" \
  --bg-color "#F3E5F5"
```

Use `--image-file <path>` instead of `--image-url` for a local preview image. The CLI posts to the Tauri member-style endpoint `POST /member/style/custom`, then refreshes the local gallery unless `--no-gallery` is passed.

After creation:

1. Report the saved style name and preview URL.
2. Show the refreshed gallery path.
3. Ask the user to confirm whether this new style should be used as `projectConfig.visualStyle` for the 短剧短片工作流 run.
4. Store the resulting style object with `source: "member-custom"` or the returned `sourceType/source_type`.
5. Store the closest existing gallery style as `galleryAnchor` when one was used.

If backend style creation is unavailable and the user insists on using free-form text anyway, store it only as a local, non-reusable style note with `source: "user-local-note"` and a warning in the manifest. Do not present that as equivalent to a saved member custom style.

Store the chosen config in:

- `.shotfun/project.json.projectConfig` for the project-level current config. If an existing project already uses `.shotfun/project_config.json` or `.shotfun/project-config.json`, update the existing alias consistently instead of creating a conflicting second config file.
- `manifest.projectConfig`
- `steps/production-plan.json.project_config`
- all storyboard and group JSON files where useful, using `aspect_ratio`, `visual_style`, and `script_language`

Recommended JSON shape:

```json
{
  "projectConfig": {
    "aspectRatio": "9:16",
    "resolution": {
      "width": 720,
      "height": 1280,
      "description": "竖屏 9:16"
    },
    "visualStyle": {
      "name": "电影质感",
      "description": "冷色调、电影级光影、真实材质",
      "source": "member-style-list",
      "sourceType": "MEMBER",
      "galleryAnchor": {
        "id": "cinematic_anchor",
        "name": "Cinematic Anchor"
      }
    },
    "scriptLanguage": "中文剧本"
  }
}
```

Prompt propagation rules:

- Every image and video prompt must include the confirmed aspect ratio and visual style.
- The visual style propagated into prompts must be the confirmed project style object from the gallery/member-custom/fallback config. Prompt files may use the screenplay only for era, region, identity, props, setting logic, and story function; they must not derive, rewrite, or override the project visual style from screenplay prose.
- If `scriptLanguage` is Chinese, dialogue, narration, and screen text should be Chinese unless the script itself contains quoted foreign words.
- If `scriptLanguage` is English, dialogue, narration, and screen text should be English; add explicit negative constraints such as `不要中文对白` / `No Chinese speech` when helpful.
- Still avoid model-generated subtitles or screen text unless the text is intentionally part of the visible scene. Planned overlays should remain in the local post stage.
- If the user changes any project config after the production plan is written, rebuild affected group/video prompts and ask for plan confirmation again before paid generation. If an authoritative storyboard must also change, regenerate it through `scripts/generate-storyboards.mjs`; never patch the existing storyboard JSON.

## Production Plan Confirmation Gate

After storyboard grouping, asset extraction, reference mapping, and model selection are complete, but before any real ShotFun task is submitted, write a production plan and show a concise summary to the user. Do not treat dry-run planning as confirmation.

当用户用中文沟通时，面向用户的生产计划必须使用清楚的中文步骤名。不要在聊天里的步骤名称中暴露 `reference_images`、`group_videos`、`audio_or_tts`、`local_post`、`paidStages`、`optionalPaidStages` 这类内部字段。内部 JSON 可以继续保留稳定字段名，但聊天中的表格必须使用小白能看懂的中文名称。

常用步骤名如下：

| 内部字段                     | 用户看到的步骤名 | 给用户的解释                                                                                        |
| ---------------------------- | ---------------- | --------------------------------------------------------------------------------------------------- |
| `script_storyboard`          | 剧本和分镜整理   | 把剧本整理成标准分镜、视频分组和生成提示词；通常不消耗积分。                                        |
| `reference_images`           | 画面参考图       | 生成角色、场景、关键道具参考图，给后续视频保持画面一致；这是付费生成步骤。                          |
| `character_reference_videos` | 角色参考视频     | 为本次视频范围内每个角色生成短参考视频并抽取音色，给正片视频锁定角色声音；这是付费生成步骤。        |
| `group_videos`               | 正片视频生成     | 按每个视频分组生成真正的视频片段；当所选 catalog 视频模型支持随视频生成声音时，声音随视频一起生成。 |
| `local_post`                 | 加字和合成成片   | 本地添加标题、字幕、屏幕文字、音效微调，并合成为最终视频；不消耗 ShotFun 积分。                     |
| `separate_tts`               | 单独配音         | 只有用户明确要求精确旁白、指定音色、替换原声，或视频模型不能生成可用声音时才出现。                  |

计划必须把生产步骤拆清楚，让用户知道每一步会产出什么：

- 画面参考图：生成角色、服装状态、场景、关键道具图片，作为后续视频生成的视觉参照；除非明确说明，否则它们不是最终成片。
- 角色参考视频：为本次视频范围内会出镜的每个角色生成短参考视频，并从视频中抽取角色音色；这是正片视频生成前的必备资产，不等同于单独配音或 TTS。
- 旁白音色：只有当剧本存在独立旁白持续推动剧情时才需要。用户可上传一个旁白声音文件；如果没有合适上传文件，让用户从现有 MiniMax 音色目录中选择一个音色，默认推荐 `温润男声 / Chinese (Mandarin)_Gentleman`，生成并保存一段旁白参考音频。
- 正片视频生成：按每个已确认的视频分组提交一次视频生成任务，这是最终动态画面的主要来源；分组本身应先按剧情连贯性确定，再校验时长范围。
- 加字和合成成片：本地添加标题、字幕、屏幕文字、音效微调，并合成为最终视频；这一步不调用 ShotFun。
- 单独配音：只有确实需要单独生成声音时才出现。当所选 catalog 视频模型能处理声音且不需要单独配音时，不要把它放进主方案。

### SD/Seedance 视频声音策略

当正片视频生成选择当前 catalog 中支持随视频生成声音的图生视频模型时：

- 默认把声音视为“正片视频生成”的一部分。
- 不要因为剧本里有对白、旁白或解说，就在主方案里额外创建 `single`、`clone`、`clone-direct` 这类付费配音任务。
- 如果用户在意逐字精准、指定品牌音色或替换旁白，才把 TTS 放到可选增强里；除非用户明确确认，否则不要放进主方案。
- 用户可见的表格不要出现单独音频 / TTS 行；只在“正片视频生成”这一行或一句短说明里写“声音随正片视频一起生成”。
- TTS 备选必须放在主方案之外，标为 `可选增强` 或 `仅在用户指定时使用`，中文用户看到的步骤名统一写 `单独配音`。
- run manifest 内部要记录最终决策，例如 `selectedModels.separate_tts = "not_needed_sd2_audio"`，或在 `productionPlan.optionalPaidStages[]` 里记录可选 TTS 对比。

面向用户的确认消息必须直接在聊天中展示 Markdown 表格。不要只给 `production-plan.json` 链接，也不要把 JSON 当作主要说明形式。JSON 用于记录和续跑；聊天里的确认表用于让用户快速判断是否继续。

给用户看的摘要必须包含：

1. 一张简洁的主方案表，覆盖真实计划中的步骤，包括“加字和合成成片”。如果 SD/Seedance 的随视频声音已经够用，就完全省略单独音频 / TTS 行。
2. 每个付费步骤都要有一张简洁的模型选择表，帮助用户选择模型。
3. 一段项目配置摘要，写清楚已确认的画幅比例、视觉风格和剧中语言。
4. 表格后要写清楚总预计积分。

在短剧短片快速模式中，这张确认表还必须明确写出 `短剧短片快速模式`、角色参考视频、封面生成、合成加字幕，以及用户是否授权后续所有必要积分消耗。用户确认后，同一份确认可以覆盖后续列明的付费阶段；不要在每个资产图、角色参考视频或视频片段前重复打断用户。

不要只展示最便宜的方案再用一段话带过其他选择。每个付费步骤都要按效果和价格对比可选模型；除非用户明确要求草稿或低价版本，否则主方案选择正式交付优先的模型。模型选择表的标题已经说明这是哪个步骤，因此表格内部不要重复“步骤”列，也不要重复主方案表里已有的“数量”“产物”等列。

中文用户的主方案表必须使用这些列名：

| 步骤 | 这一步做什么 | 使用模型/方式 | 数量 | 产物 | 预计积分 | 状态 |
| ---- | ------------ | ------------- | ---- | ---- | -------- | ---- |

中文用户的模型选择表必须简洁，建议使用这些列名：

| 方案 | 建议 | 预计积分 | 适合情况 | 取舍 |
| ---- | ---- | -------- | -------- | ---- |

每个模型选择行必须包含：

- 候选模型或任务类型；
- 推荐状态，例如 `主方案`、`高质量备选`、`预算/草稿`、`仅在用户指定时使用`；
- 该方案的预计总积分；如果价格表未完全验证，要明确标注为预计；
- 这个方案最适合什么情况；
- 用户需要知道的主要取舍或风险。

不要在模型选择表里展示内部字段、任务数量、产物类型、单价、小计等审计字段；这些信息应保留在 `steps/production-plan.json` 或 `manifest.json` 中。只有当不同候选方案的数量或产物确实不同，且会影响用户决策时，才可在“适合情况”或“取舍”里用一句话说明。

### SD 视频模型和分辨率选择

For 正片视频生成, always let the user choose from the currently available catalog-backed video models before paid generation unless the choice is already confirmed in the current production plan. Present the choice in product language, but record the exact model key in `steps/production-plan.json` / `manifest.json`.

Before showing concrete options or prices, pass the ShotFun Model Catalog Gate. The table below is only the user-facing shape; fill every concrete row from `shotfun-core/references/model-catalog.md` at response time.

| 用户选项                    | 模型 key              | 分辨率                        | 预计积分                   | 适合情况                            | 主要取舍                        |
| --------------------------- | --------------------- | ----------------------------- | -------------------------- | ----------------------------------- | ------------------------------- |
| <按当前 catalog 命名的方案> | `<catalog model key>` | <catalog resolution/defaults> | <catalog credits estimate> | <从 catalog 适用场景和当前项目推导> | <从 catalog 能力/约束/取舍推导> |

Rules after reading the current catalog:

- If the user asks for `sd mini`, `mini`, `性价比`, or `省积分` for 正片视频生成, map it to the current catalog's matching low-cost SD/mini option if one exists, and state its resolution and cost from the catalog.
- If the user asks for 1080p, offer only currently available 1080p-capable options from the catalog with the high-cost warning.
- If the user says only `SD` without resolution, ask which catalog-backed SD option they want and show the current price difference before paid generation.
- If the user says only `720p`, still ask whether they prefer the current lower-cost 720p option or the standard-quality 720p option when both exist, unless a model family was already confirmed.
- When the selected model supports or requires reference-asset allowlisting, keep the normal group-video reference-asset allowlisting path. Record `videoReferenceMode: "asset"` in the manifest/production plan and pass `--asset-mode asset` when using the CLI, unless the user explicitly asks for a low-level direct-url experiment and the catalog/service supports that mode.

生产计划默认模型选择必须先经过 ShotFun Model Catalog Gate。下面的表只说明用户可见步骤如何映射到模型决策；具体默认主方案、备选方案、价格和能力约束必须从当前 `shotfun-core` catalog 填入。

| 用户看到的步骤 | 内部字段                     | 默认主方案                                                           | 原因                                                                           | 预算/草稿备选                                                             |
| -------------- | ---------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| 画面参考图     | `reference_images`           | 用户已确认的图片模型；若尚未确认，则用当前 catalog 中的 `gpt-image2` | 正式交付参考图需要更强的提示词理解和画面稳定性，且短剧图片任务必须显式传模型。 | 当前 catalog 中适合快速低价草稿的图片模型。                               |
| 角色参考视频   | `character_reference_videos` | 当前 catalog 中适合图生视频、可生成可用声音的短视频模型              | 正片视频前先为每个角色锁定动态形象和音色，减少后续角色声音漂移。               | 预算不足时优先减少本批视频范围，不要发明 catalog 外模型。                 |
| 正片视频生成   | `group_videos`               | 从当前 catalog 的可用视频模型中让用户确认；未确认前不提交            | 低成本、速度、稳定性、高清分辨率之间的取舍以 catalog 当前价格和能力为准。      | 仅列当前 catalog 支持且适合草稿/预览的模型。                              |
| 单独配音       | `separate_tts`               | 视频模型能处理声音时默认不列入主方案                                 | 避免重复生成声音，并尽量让声音和画面同步。                                     | 当前 catalog 中适合精确旁白、替换声音、预览配音或模型声音不可用时的方案。 |
| 加字和合成成片 | `local_post`                 | 本地剪辑 / 合成流程                                                  | 添加清晰标题、字幕、屏幕文字、音效微调，并合成最终视频；不消耗 ShotFun 积分。  | 不是付费模型步骤。                                                        |

完整模型对比要写入 `steps/production-plan.json` 或 `manifest.json`，不能只记录最后选中的模型。推荐 JSON 结构：

```json
{
  "paidStages": [
    {
      "stageName": "reference_images",
      "selectedModel": "<catalog-verified-model-key>",
      "modelComparison": [
        {
          "modelOrKind": "<catalog-verified-model-key>",
          "recommendation": "主方案",
          "effect": "基于当前 shotfun-core catalog 的推荐理由",
          "estimatedCreditsPerItem": 0,
          "count": 3,
          "subtotalCredits": 150,
          "tradeoff": "成本高于当前 catalog 中的预算模型，但更适合正式生产"
        }
      ]
    }
  ]
}
```

在向用户确认前，必须先把同一份计划写入 `steps/production-plan.json` 或 `manifest.json`。manifest 必须记录 `productionPlan.confirmedAt`、用户确认原文（如果有）和最终模型选择。

只有用户明确回复 `继续`、`确认`、`可以`、`用这个`、`按这个方案`，或其他等价直接确认后，才可以进入付费生成。如果用户修改模型、预算、分组范围、分辨率或步骤数量，必须更新计划并重新确认。

## Standard Storyboard Format

Every shot must include:

- `分镜编号`
- `所属场次`
- `人物`
- `场景`
- `时长`
- `画面内容`
- `表演/动作`
- `运镜`
- `景别`
- `特效`
- `光影`
- `声音/对白/旁白`
- `AI视频提示词`

Storyboard quality rules:

- Every shot must be a distinct dramatic beat.
- Same-scene shots may share location but cannot repeat the same action in different wording.
- The camera must be specific: push, pull, pan, tilt, track, orbit, handheld, locked, crane, macro, rack focus, or POV.
- Lighting must be specific: source, direction, contrast, color temperature, atmosphere, shadow behavior.
- Effects must be explicit even when none are needed: write `无额外特效，仅真实物理运动` if appropriate.
- Prompts must be self-contained and should not request subtitles, captions, speaker labels, watermarks, or on-screen text unless the story requires an in-world sign.

## Prompt Assets

- Storyboard generation has a hard request gate. For every new, missing, regenerated, revised, scoped, or partially requested storyboard, use `scripts/generate-storyboards.mjs`. It submits ShotFun storyboard chat tasks with Tauri premium-pipeline task codes (`scene_breakdown_cn_ref2v` for Chinese script language, `llm_scene_breakdown_ref2v_en` for English script language). Full episode/part jobs write only `分镜/storyboard-EPXX.json`; user-scoped jobs can write scoped files such as `分镜/storyboard-EP01_前1分钟.json` through `--scope-label` or `--output-path`. Do not also copy, mirror, or save the same content as `分镜/EPXX.json`; that filename is a read-only legacy fallback for older projects.
- Never synthesize, draft, or fill a storyboard shot list from local agent reasoning, ordinary chat output, prompt-only reasoning, `apply_patch`, ad-hoc scripts, or manual JSON writing. The agent may prepare source text and route parameters, then persist the ShotFun storyboard task response through `generate-storyboards.mjs`; it must not create the shot list itself. Existing storyboard repair is also prohibited except for the explicitly confirmed dialogue-integrity exception in the next bullet.
- After a storyboard file has been generated, treat every canonical, scoped, and legacy storyboard JSON as read-only source material for ordinary Agent edits. A user request to change one shot's duration, dialogue, action, camera, sound, position, or generation constraint does not authorize editing `分镜/storyboard-EPXX*.json`, `分镜/EPXX.json`, or legacy storyboard files. Tell the user that ordinary production adjustments belong in the matching `视频片段/视频提示词/EPXX 视频提示词.json` instead.
- The only Agent-editable exception is a post-generation screenplay-dialogue integrity repair governed by `references/storyboard-dialogue-repair.md`. First inspect the source screenplay and adjacent shots, show the exact proposed field changes, and wait for explicit user confirmation. After confirmation, change only `voice_content`, necessary speaker/delivery metadata (`narrator_instructions`, and only when required `voice_type` or `emotion`), and a numeric `duration` extension. Preserve every visual, camera, action, sound, asset, ordering, and unrelated field. If the repair cannot be placed reliably within that allowlist, regenerate the affected storyboard scope instead.
- If the user truly needs the authoritative storyboard changed for regrouping or future derivation, explain that it must be regenerated through `scripts/generate-storyboards.mjs` with an explicit scope/instruction. Do not patch the existing storyboard before, during, or after that regeneration request.
- If the ShotFun storyboard task cannot be submitted, returns no valid storyboard JSON, times out, or cannot be verified, stop and report the blocker. Do not create a local fallback storyboard, placeholder storyboard, abbreviated storyboard, or "temporary" storyboard file.
- Treat a storyboard generation as complete only when the canonical visible output exists and the matching `.shotfun/runs/storyboard_generation/EPXX*.json` sidecar records the task route (`taskCode`, `outputPath`, and, for non-dry-run requests, `taskNo` when the service returns one).
- User-scoped storyboard generation is still a ShotFun storyboard task. When the user asks for a loose range such as `前一分钟`, `这一段`, `从 X 到 Y`, `某个场景`, or `按某种方向生成这段分镜`, first anchor the request to the relevant screenplay text or script part, then run `scripts/generate-storyboards.mjs --project-root <project> --script-file <source-or-scoped-text-file> --episode <n> --scope-label <user-facing-scope>`. Use `--scope-instruction` for user wording that changes emphasis or boundaries, and `--output-path` when the visible filename must be explicit. Do not hand-write storyboard JSON locally just because the requested scope is not a full episode.
- Storyboard grouping: `prompts/分镜分组提示词.txt`
- Base character/scene/prop identification: `scripts/identify-assets.mjs`
- Character turnaround from main image: `prompts/角色三视图生成提示词.txt`
- Character state and costume planning: `prompts/角色状态服装生成提示词.txt` (use only after storyboard JSON exists for the target episode/part)
- User-specified or storyboard-discovered new asset additions: `scripts/process-new-assets.mjs` using `prompts/添加角色提示词.txt`, `prompts/添加场景提示词.txt`, or `prompts/添加道具提示词.txt`
- Cover image generation: `prompts/封面生成提示词.txt`

## Prompt Output Contract

For every 短剧短片工作流 JSON artifact produced by an LLM prompt, the prompt TXT is the schema authority. For base character, scene, and prop definitions produced by backend asset identification, `scripts/identify-assets.mjs` is the only allowed writer and its backend task response is the generation source.

- Read the relevant prompt TXT before generation, and write the user-visible JSON in the exact top-level shape and field names required by that prompt's `Output Format` / `输出格式` section.
- Exception: do not read or reconstruct old base character/scene/prop recognition prompts. Run `scripts/identify-assets.mjs` for those definitions.
- Do not wrap prompt-shaped output in agent metadata such as `schemaVersion`, `episode`, `status`, `audit`, `projectConfig`, `sourcePath`, `runId`, or `generatedAt`.
- Do not convert prompt output into a separate "project schema" unless the prompt itself explicitly asks for that schema. If the prompt requires `characters`, the visible file uses `characters`; if it requires `character_wardrobe`, the visible file uses `character_wardrobe`; if it requires the pure grouping object, the visible file is that object.
- If a prompt output needs project-specific metadata, paths, indexes, or recovery state, store those in `.shotfun/artifacts.json`, `.shotfun/agent_context.md`, or `.shotfun/runs/`, not inside the prompt-shaped visible JSON.
- Existing visible files with older schemas may be read for compatibility, but new or regenerated visible JSON must follow the current prompt TXT. When migrating an old file, preserve a backup or internal mirror only if useful; do not preserve old fields in the new prompt-shaped file.

Use the workflow scripts when possible instead of hand-writing adapter JSON:

- `scripts/identify-assets.mjs --project-root <project> --kind all` is the required writer for backend-owned base asset definitions. It accepts optional `--kind character|scene|prop`, submits ShotFun backend recognition task codes, writes `资产/角色/角色定义.json`, `资产/场景/场景定义.json`, and/or `资产/道具/道具定义.json`, and records payload/task traces under `.shotfun/runs/asset_identification/`.
- `scripts/build-asset-image-prompts.mjs --project-root <project> --asset-type character-main|character-turnaround|scene-image|prop-image|wardrobe-image --name <asset>` is the required prompt builder for asset-image tasks that are not already covered by the legacy `build-character-main-image-prompts.mjs` entrypoint. It keeps asset-image prompts identical for initially identified assets, wardrobe states, and storyboard-added assets.
- `scripts/batch-generate-asset-images.mjs --project-root <project> --asset-type base --missing-only --concurrency 30` is the required wrapper for the confirmation-first forward batch asset-image phase. It builds prompts with the registered prompt builders, submits each task through `scripts/generate-asset-image.mjs`, records plan/result files under `.shotfun/runs/asset_image_batches/`, and marks an item completed only when the expected local asset image file exists. Use `--asset-type base|character-main|scene-image|prop-image|character-turnaround|wardrobe-image|all` or typed flags such as `--character <name>`, `--scene <name>`, and `--prop <name>` for scoped batches. Use `--asset-type production-base` only when the user has explicitly approved skipping the character main-image confirmation pause. Do not write an inline Node loop to batch asset images.
- `scripts/continue-character-production-assets.mjs --project-root <project> --confirm-all-existing-main-images` is the required continuation wrapper after the user confirms character main images. It writes `资产/角色/角色主图确认记录.json`, registers its path and usage in `.shotfun/project_manifest.json`, generates turnarounds for confirmed characters, then runs `scripts/generate-character-reference-videos.mjs` for those confirmed characters. Use `--confirm <角色A,角色B>` when the user confirms only some main images, `--skip <角色>` for explicit skips, and `--no-run` only when the user asked to record confirmation without continuing.
- `scripts/write-prompt-owned-json.mjs --project-root <project> --output-path <visible-json> --prompt-file prompts/<prompt>.txt --payload-file <payload-json>` is the required writer for prompt-owned visible JSON. It accepts only prompt files mapped to that visible JSON contract, validates the payload, writes the visible file, and records prompt/payload hashes under `.shotfun/runs/prompt_json_writes/`.
- `scripts/validate-prompt-json-contracts.mjs --project-root <project> --require-prompt-trace` checks user-visible backend/prompt-generated JSON against the visible output contracts, rejects common agent wrapper fields, and rejects files that lack either a matching asset-identification trace or a matching prompt trace.
- `scripts/migrate-visible-json-to-prompt-contract.mjs --project-root <project> --episode <n>` backs up old visible wrapper JSON into `.shotfun/runs/prompt_contract_migration/` and rewrites visible asset/grouping files into prompt-shaped JSON.
- `scripts/generate-storyboard-groups.mjs --project-root <project> --episode <n>` is the required wrapper for generating video grouping plans from existing storyboard JSON. It applies `prompts/分镜分组提示词.txt`, validates shot coverage and 4-15s group durations, writes `视频片段/分组方案/EPXX 视频分组方案.json`, records prompt trace, updates grouping confirmation state, and mirrors `.shotfun/runs/scene_groups/video_group_partXX.json`.
- `scripts/build-video-group-prompts.mjs --project-root <project> --episode <n>` builds one `视频片段/视频提示词/EPXX 视频提示词.json` using the legacy premium-pipeline `prompt + reference_asset_infos + updated_at` semantics and current Claw whitelist rules. For true concurrent batch construction, use the same script with `--episodes <list-or-range>` or `--all-existing` plus `--concurrency <n>`; it runs one worker process per episode with maximum/default concurrency 15, one writer per episode file. Tell the user the prompt files are being built concurrently.
- `scripts/generate-video-groups.mjs --project-root <project> --episode <n> --groups <list-or-range> --attempt <R> --wait` is the required wrapper for submitting selected 正片分组视频 tasks from `视频片段/视频提示词/EPXX 视频提示词.json`. It resolves the delivery ratio from an explicit `--aspect-ratio`, then canonical `projectConfig.delivery.videoAspectRatio`, then legacy compatibility fields; if none is present or valid, it stops before any paid task instead of defaulting to `16:9`. It reads each group's `prompt` and `reference_asset_infos`, enforces the platform limits of at most 9 images, 3 videos, 3 audios, and 15 seconds total video+audio references, rewrites the submitted prompt's reference line to match only the actually submitted references, keeps `--asset-mode asset`, submits one task per group with bounded concurrency up to 50, waits for terminal task results, verifies each downloaded clip's actual dimensions against the requested ratio, saves valid clips under `视频片段/视频/EPXX/`, archives replaced or invalid-ratio clips, and records task/status/artifact state. A ratio mismatch is a failed group and must not trigger an automatic paid resubmission. This can take several minutes with quiet output; a `PENDING` response or quiet terminal is not completion and must not trigger a second submission. If the wrapper returns partial failure, read its per-group results before replying: report saved clip paths and `taskNo` for successful groups first, then failed groups and errors. Do not call `shotfun-core/scripts/cli/video-generate.js` directly, do not import `shotfun-core/scripts/services/image-to-video-service.js`, and do not call `generateVideo()` from an ad-hoc script for short-drama group videos. If this wrapper is missing, broken, times out, or cannot be verified, stop and report the blocker instead of writing a fallback submitter.

Long-running generation wait contract:

- Asset-image and group-video tasks are paid, long-running jobs. When using `scripts/generate-asset-image.mjs`, `scripts/batch-generate-asset-images.mjs`, `scripts/generate-character-reference-videos.mjs`, or `scripts/generate-video-groups.mjs`, wait until the wrapper returns a terminal success/failure and the expected local file exists before reporting completion or moving to the next dependent stage.
- Do not resubmit just because the first response is `PENDING`, terminal output is quiet, or the local file has not appeared yet while the wrapper process is still running. Keep polling/waiting through the registered wrapper. Only submit again when the wrapper returned an explicit failure, timed out with no recoverable task, or the user explicitly asks for a retry after seeing the status.

## Grouping Prompt Contract

`prompts/分镜分组提示词.txt` is the single source of truth for how storyboard shots should be grouped. Do not restate or reinterpret its grouping logic in this skill; `scripts/generate-storyboard-groups.mjs` applies that prompt whenever creating new grouping plans.

Storyboard grouping must run through `scripts/generate-storyboard-groups.mjs`, not through ad-hoc Agent-written JSON. The wrapper applies the grouping TXT prompt, reads the target storyboard JSON, validates the pure grouping JSON payload, writes the visible grouping plan, records prompt trace, updates confirmation state, and mirrors internal run state. Do not search for a separate grouping CLI or write a temporary grouping script; if the wrapper is unavailable or fails validation, stop and report the blocker.

The skill only owns artifact placement and validation:

- Write the primary grouping result to `视频片段/分组方案/EPXX 视频分组方案.json` using the exact pure JSON object shape required by `prompts/分镜分组提示词.txt`, such as `{ "第一组": { "group": [...], "reason": "..." } }`.
- When grouping multiple target episodes or parts from existing storyboard JSON, run `scripts/generate-storyboard-groups.mjs --project-root <project> --episodes <list-or-range> --concurrency 15` and let the wrapper refill the queue as each part finishes. Tell the user that grouping is being processed concurrently, including the number of target parts and the cap.
- Do not put run-state fields like `schemaVersion`, `status`, `groupId`, or `groupingAudit` into that prompt-shaped file.
- New grouping payloads should be written by `scripts/generate-storyboard-groups.mjs`; use `scripts/write-prompt-owned-json.mjs` only for explicit manual regroup edits after the user has described the intended grouping.
- Write the user-visible confirmation state to `视频片段/分组方案/分组确认记录.json`.
- Write the per-episode group video prompts to `视频片段/视频提示词/EPXX 视频提示词.json`; include all groups for that EP in the same file.
- Keep `.shotfun/runs/scene_groups/video_group_partXX.json`, `.shotfun/runs/video_groups/video_group_prompt_partXX.json`, and `.shotfun/runs/video_group_confirmation.json` in sync as internal/recoverable mirrors when the project already uses them, but never make `.shotfun/runs` or legacy `video_group_*` names the only location for user-facing grouping artifacts.
- Validate that every referenced shot exists in the source storyboard and that group durations can be recalculated from source storyboard fields such as `duration`, `时长`, or `duration_seconds`. If validation fails, do not write final grouping files; report the exact group and reason.

For episode numbers, use a user-readable compact label in visible file names: `EP01 视频分组方案.json`, `EP02 视频分组方案.json`, `EP01 视频提示词.json`, `EP02 视频提示词.json`. Legacy files named `video_group_part01.json` and `video_group_prompt_part01.json` may be read and mirrored for compatibility only.

### Group Video Prompt Construction

Use the legacy `shotfun-tauri-client` premium-pipeline prompt builder semantics for `视频片段/视频提示词/EPXX 视频提示词.json`.

When building or refreshing video-prompt files for multiple episodes or parts, use `scripts/build-video-group-prompts.mjs --project-root <project> --episodes <list-or-range> --concurrency 15` or `--all-existing --concurrency 15`. The batch mode runs independent worker processes with maximum concurrency 15 and refills the queue as each episode completes. Each worker writes one complete `EPXX 视频提示词.json`; do not split one episode's output across competing writers. Tell the user that video prompts are being built concurrently and report the target count and concurrency cap before or as the queue starts.

The visible video-prompt JSON for one episode must be an object keyed by the same group keys as the grouping plan. Each group value must be:

```json
{
  "prompt": "参考信息说明：图1是（角色：角色名）；图2是（场景：场景名）\n不要字幕，不要背景音乐，人物说话音色与参考音频视频完全一致，但台词严格以分镜中的为准，不要重复参考音频视频中的台词。视频全程禁止出现外形、着装、配饰完全一致的人物，禁止生成同款分身、双胞胎效果，同一画面中仅保留单个对应人物，不出现人物重复复刻。\n画面风格：项目视觉风格\n要求：注意透视关系，人物、场景、道具比列协调。增加必要的音效和对白。依据需要演绎场景和道具的大小方位和方向，人物要完全一致。人物的心理 OS 要有声音，但是嘴不要动。场景参考图中有多个视角，请你灵活理解。不要让台词结束在最后一秒。要把台词完整说完，之后还有 至少0.5s时间。\n[...]",
  "reference_asset_infos": [
    {
      "kind": "character/scene/prop/other",
      "name": "资产名",
      "path": "用户可见或项目内相对路径",
      "reference_type": "",
      "reference_subtype": "角色三视图/角色主图/角色参考视频/角色说话声音/旁白说话声音/场景参考图/道具参考图/换装后/上一个视频的尾帧",
      "media_type": "image/video/audio",
      "reference_media_type": "image/video/audio",
      "image_token": "image_1",
      "requires_asset": true,
      "voice_role_name": "",
      "voice_source": "",
      "wardrobe_base_role_name": "",
      "wardrobe_from_sc": "",
      "wardrobe_to_sc": ""
    }
  ],
  "updated_at": 0
}
```

Build each `prompt` in this order:

1. A reference line starting with `参考信息说明：`, enumerating the selected resources as `图1`, `视频1`, `音频1`, etc. The line must explain what every reference resource is.
2. Fixed prefix: `不要字幕，不要背景音乐`.
3. If any audio or role-reference-video voice is used, include: `人物说话音色与参考音频视频完全一致，但台词严格以分镜中的为准，不要重复参考音频视频中的台词。视频全程禁止出现外形、着装、配饰完全一致的人物，禁止生成同款分身、双胞胎效果，同一画面中仅保留单个对应人物，不出现人物重复复刻。`
4. `画面风格：` plus the current project visual style description.
5. Fixed requirement text: `要求：注意透视关系，人物、场景、道具比列协调。增加必要的音效和对白。依据需要演绎场景和道具的大小方位和方向，人物要完全一致。人物的心理 OS 要有声音，但是嘴不要动。场景参考图中有多个视角，请你灵活理解。不要让台词结束在最后一秒。要把台词完整说完，之后还有 至少0.5s时间。`
6. A JSON payload containing the grouped storyboard shot objects, preserving the ShotFun storyboard fields produced by `scripts/generate-storyboards.mjs`. For multi-shot groups, use an array of shot objects; for single-shot groups, either a single object or one-item array is acceptable if existing project convention already uses it.

Reference selection rules:

- Include only assets used by that group: characters in the grouped shots, their applicable wardrobe entry, the scene/set, props, character voice references, and optional previous-tail-frame continuity image.
- When a character has an applicable `资产/换装/EPXX_换装.json` entry, bind the visual reference from that entry before considering the character reference video or normal character image. There are three valid wardrobe binding modes: newly designed wardrobe uses the entry's own wardrobe image; default-clothing reuse uses the character multi-view/three-view image first and main character image as fallback; earlier-wardrobe reuse uses the previous EP/range image specified by `image_path` or resolvable from `reuse_source`. Keep the current entry's `wardrobe_base_role_name`, `wardrobe_from_sc`, and `wardrobe_to_sc` in `reference_asset_infos` even when the image path points to a default character image or an earlier episode wardrobe image.
- Do not select loose or stale current-episode wardrobe images when the active `EPXX_换装.json` says the range should reuse default clothing or a previous EP/range. If an old image remains under `资产/换装/`, it is ignored unless the active wardrobe entry explicitly points to it or it matches a newly designed current-episode wardrobe entry.
- Read `.shotfun/runs/storyboard_missing_reference_ignores.json` and legacy `assets/script/storyboard_missing_reference_ignores.json` before treating storyboard-only characters, scenes, or props as missing references. Ignored names stay in the storyboard payload for story context, but they must not be added to `reference_asset_infos`, queued for asset-image generation, or used to block prompt construction.
- In the forward production flow, proactively generate or accept character reference videos for non-ignored characters after their images exist, extract audio, and write the voice mapping. If the user skips this step or generation fails, do not hard-block video-prompt construction or group-video submission solely because the character reference video, extracted audio, or three-view image is missing; continue with the usable references that are actually present in `reference_asset_infos`.
- A character reference video does not remove the visual-image preference. For each non-ignored group character, use the best available character image source in this order when present: wardrobe image, three-view, main/reference image, then handdraw/reference image. If a source is missing, do not fabricate it or stop only for that optional reference; unresolved storyboard new-asset and wardrobe-processing gates still apply.
- If any selected storyboard shot uses `旁白`, `narrator`, `voiceover`, or `vo` as the speaker with non-empty `voice_content`, attach the confirmed narrator audio as `kind: "narrator"`, `reference_subtype: "旁白说话声音"`, `media_type: "audio"`, and `voice_role_name: "旁白"` (or the explicit narrator label). If that audio is missing, stop and ask the user to upload a narrator voice or choose a MiniMax catalog voice before rebuilding prompts.
- Prefer the character reference video as the primary character/video voice reference once it exists, but respect the selected model's current media limits from `shotfun-core/references/model-catalog.md` and the service schema.
- If more characters in one group have character reference videos than the selected model can accept, rank those characters by how many source storyboard shots they appear in within that group. Keep reference videos for the highest-frequency characters within the model's video-reference limit. For the lower-frequency characters, remove their reference video from `reference_asset_infos`, replace it with their best still image reference in this order when still-image slots remain: wardrobe image, character three-view, main/reference image, then handdraw/reference image; also attach the extracted character voice audio as `media_type: "audio"` when audio slots remain. For ties, keep the character whose first appearance/order in the group is earlier.
- If a character has an uploaded voice or extracted reference-video voice, include it as `media_type: "audio"` when the group contains that character speaking.
- Include scene and prop references from `资产/场景` and `资产/道具` when available.
- For Claw Client, default `requires_asset` to `true` for every image or video reference, including scenes and props. This intentionally differs from older Tauri behavior because prop or scene photos may contain people. Audio references use `requires_asset: false`.
- Keep image, video, and audio references within the selected model's current limits from `shotfun-core/references/model-catalog.md` and the service schema, including total video/audio reference duration. If a narrator audio reference is required, reserve an audio slot for it before ranking optional character audio. If audio references still exceed the model's limit after video demotion, rank character audio by the same in-group storyboard-shot count and keep the highest-frequency roles first.

### Workbench Video Prompt Adjustment Guide

Use this path when the 短剧短片工作台 has appended an assistant guide with metadata such as `guide = "video-prompt-adjustment"`, or when the user asks to adjust existing group video prompts from the video clip area.

The workbench guide should only ask what groups or storyboard shots the user wants to adjust and what direction they want. The skill owns the detailed file lookup, proposed rewrite, confirmation, and write-back behavior below.

After the user states the desired adjustment:

- Read the project-structure reference and project instance files first.
- Resolve the target group or storyboard shots from the user's wording. Support group names like `第一组`, `GROUP01`, `第 1 组`, episode labels like `EP01`, storyboard ids like `EP01_SC03`, and natural ranges such as `3-5 镜`.
- Locate the current video-prompt data for the resolved targets. Prefer `视频片段/视频提示词/EPXX 视频提示词.json`; read the matching `视频片段/分组方案/EPXX 视频分组方案.json` and `分镜/storyboard-EPXX.json` or legacy `分镜/EPXX.json` so the prompt can be checked against source shots. For older projects, fall back to `video_group_prompt_partXX.json` and `.shotfun/runs/video_groups/video_group_prompt_partXX.json`, then preserve the active storage convention when writing.
- Keep the located source storyboard JSON read-only. Even when the user says `修改分镜`, interpret an ordinary generation adjustment as a video-prompt edit and say so before proposing the change. The confirmed post-generation dialogue-integrity protocol in `references/storyboard-dialogue-repair.md` is the only bounded exception; otherwise route to backend storyboard regeneration when the user explicitly needs the authoritative storyboard replaced for regrouping or downstream derivation.
- Parse the outer episode prompt file as JSON, then parse each affected group's `prompt` into its reference/prefix/style/requirement text and trailing embedded storyboard JSON object or array. Use structured JSON parsing and serialization for the outer file and embedded payload; do not use regex-only replacement, unescaped string splicing, comments, or trailing commas.
- Decide the edit destination before drafting. A request tied to one or more named shots should update the matching object(s) in the video prompt's embedded JSON whenever an existing field can express it. A request that applies to the whole selected group, every embedded shot, or the generation protocol should update the prompt header instead. Do not duplicate a shot-specific fact into the overall requirement text when a structured field already carries it.
- Treat an explicit shot id/title, a named moment, or wording such as `这一镜` / `第 2 镜` as shot-specific. Treat wording such as `整组` / `全程` / `所有镜头` / `整体风格` as group-wide. If the wording could reasonably mean either scope, ask one compact scope question before proposing or writing; never spread an ambiguous change across every embedded shot by default.

Use this field mapping for shot-specific edits:

| User intent | Preferred embedded shot field |
|---|---|
| Length, pacing, or speaking time | `duration` as a finite number, never a numeric string |
| Sound effects or ambient sound | `sound_effects` |
| Dialogue, narration, or psychological OS text | `voice_content`; keep `voice_type`, `emotion`, and `narrator_instructions` consistent when the request changes delivery or speaker behavior |
| Character/object position, direction, scale, or spatial relationship | `spatial_anchor` |
| Performance, action, expression, or visible event | `scene_description` |
| Required final pose, final frame, or continuity handoff | `end_state_action` |
| Shot size, camera movement, composition, lens, lighting, or shot-local visual treatment | `video_description` |
| Participating characters, set choice, new-set flag, or props | `characters`, `set`, `use_new_set`, or `props`, preserving their existing JSON types |
| Shot title or scene category | `scene_title` or `scene_type`, only when the user explicitly requests that semantic change |

- Preserve `scene_number` as the stable identifier, preserve unrelated and unknown compatible fields, and keep the existing single-object-versus-array convention. Do not invent a new embedded JSON key merely to hold prose that does not fit the current schema.
- For whole-group changes, keep the existing header order. Put visual-style changes in `画面风格：`; put subtitle/BGM and other fixed generation prohibitions beside the existing fixed prefix when semantically compatible; put shared behavior, continuity, speaking, camera, or rendering constraints in `要求：`.
- Only when a requested constraint cannot be represented faithfully by an existing shot field or an existing header section, add one concise `补充要求：` line before the embedded JSON. Scope it explicitly when necessary, for example `补充要求：仅 EP01_SC02 ...`. Do not use `补充要求` as a dumping ground for duration, dialogue, sound, action, camera, characters, set, or props that already have structured fields.
- When `duration` or `voice_content` changes, verify that the affected group's total embedded duration still stays within the current 4-15 second group boundary and that spoken content can finish with the required tail time. If it cannot, propose a compatible duration or separate regrouping request; do not alter the source storyboard or grouping plan implicitly.
- Modify only the requested groups' `prompt` and, when the request requires reference changes, the matching `reference_asset_infos`. Preserve unrelated groups, group keys, grouping structure, and unknown compatible fields.
- Before writing files, reply with the proposed revised video prompt for each affected group and identify where each change will land, such as `EP01_SC02.voice_content` or `整组要求`. Include a concise note about any reference changes. Ask the user to confirm. Do not write the prompt file on the first adjustment pass unless the user has already given explicit write confirmation in the same message.
- After the user confirms, write the revised data back using the same video-prompt storage shape: keep the per-episode object keyed by group, keep each group value's `prompt`, `reference_asset_infos`, and `updated_at`, and update `updated_at` for changed groups. If the project keeps legacy or `.shotfun/runs` mirrors for the same prompts, sync those mirrors as internal recovery state.
- Run prompt-contract validation when practical before reporting completion. Do not rerun `scripts/build-video-group-prompts.mjs` after a prompt-only edit because it may overwrite the user's confirmed wording; run it only if grouping or source assets changed and then re-apply or reconfirm the requested prompt edits.
- Do not generate videos as part of prompt adjustment unless the user separately confirms video generation and the production plan gate has already passed.

### Workbench Video Generation Guide

Use this path when the 短剧短片工作台 has appended an assistant guide with metadata such as `guide = "video-generation"`, or when the user asks to generate videos from existing video groups.

The first assistant guide should only ask which episode or which groups to generate. After the user states the target:

- Read the project-structure reference and project instance files first.
- Resolve natural episode requests. For example, `我要给第二集生成视频` means generate every confirmed group in EP02, using `视频片段/视频提示词/EP02 视频提示词.json` and `视频片段/分组方案/EP02 视频分组方案.json`.
- Resolve natural group ranges. For example, `我要给第三集的第 10~20 组生成视频` means EP03 groups 10 through 20 inclusive. Support `第10-20组`, `10~20组`, `GROUP10-GROUP20`, and similar spacing variants. Do not generate groups outside the requested range.
- If the target EP, group range, or confirmation state is ambiguous, ask only for the missing scope detail.
- Use each selected group's `prompt` and `reference_asset_infos` from `视频片段/视频提示词/EPXX 视频提示词.json`. If that visible prompt file is missing, fall back to legacy `video_group_prompt_partXX.json` and `.shotfun/runs/video_groups/video_group_prompt_partXX.json`, then rebuild the visible prompt file before submitting video tasks.
- If the selected episode has `资产/换装/EPXX_换装.json`, verify the selected groups' `reference_asset_infos` still match that active wardrobe JSON before submitting video tasks. When the wardrobe JSON was recently changed, when it contains `reuse_existing`, or when any selected group references a wardrobe image whose EP/SC range conflicts with the active JSON, rebuild the prompt file with `scripts/build-video-group-prompts.mjs` before submitting. Existing prompt files are not authoritative for wardrobe after reuse/default decisions change.
- Before blocking on missing definitions or reference images, read `.shotfun/runs/storyboard_missing_reference_ignores.json` and legacy `assets/script/storyboard_missing_reference_ignores.json`. If a missing storyboard-only character, scene, or prop is listed there, treat it as intentionally skipped: do not add it, do not generate an image for it, do not include it in `reference_asset_infos`, and do not block the selected video group task because of it.
- Before submitting or rebuilding video prompts for the selected scope, run the same storyboard-derived readiness gate used by the workbench buttons:
  - For new assets, collect characters, scenes, and props from the selected storyboard shots. Compare them with current same-kind definitions by normalized name plus aliases/ids where available. Ignore narrator placeholders (`旁白`, `narrator`, `无`, `none`) and generated wardrobe-state character names like `角色名_EP01_SC01_EP01_SC03`. Any remaining name that is neither defined nor ignored is an unprocessed new asset and blocks video generation until the user processes or ignores it.
  - For wardrobe, inspect each selected storyboard episode/part for `use_default_clothing = false`, `useDefaultClothing = false`, or compatible metadata flags. If that episode has no matching wardrobe JSON (`资产/换装/EPXX_换装.json` or legacy `wardrobe_partXX.json`), it is unprocessed wardrobe work and blocks video generation until Process Wardrobe is completed or the user explicitly decides that episode no longer needs wardrobe processing. If a matching wardrobe JSON exists, verify every selected-shot wardrobe entry resolves by one of the three supported modes: new wardrobe image, default character multi-view/main image, or previous EP/range wardrobe image. Missing or conflicting wardrobe sources block video generation and must be fixed before rebuilding prompts.
  - If either blocker exists, present a compact list grouped by EP and route the user to `处理新资产` or `处理换装`; do not spend video credits and do not silently omit those storyboard references.
- Run a video-readiness preflight from the source storyboard/grouping plan, not only from the current `reference_asset_infos`, because an earlier prompt file may have silently omitted missing assets. For every selected group, collect the non-ignored characters, scenes, and props used by its storyboard shots.
- The preflight should use any usable character reference image, character reference video, and extracted voice audio already reflected in `reference_asset_infos`. Missing character three-view images, character reference videos, or extracted character audio are not hard blockers when the user skipped them or the generation step failed; the prompt and wrapper should proceed with the available references.
- The preflight must still confirm that unresolved storyboard new assets and wardrobe work have been processed, ignored, or explicitly skipped. For scenes and props, use available project reference images when present; if a scene/prop is still an unprocessed storyboard-only asset, route it through the new-asset gate instead of silently inventing or omitting it.
- Before submitting the group video request, enforce the selected model's current attachment limits from `shotfun-core/references/model-catalog.md` and the service schema. Platform limits for the SD/Seedance group-video path are at most 3 reference videos, 3 audio references, 9 image references, and no more than 15 seconds total duration across all submitted video and audio references. If the group has more role reference videos than the selected model allows, demote the lowest-frequency role reference videos using the in-group storyboard-shot count, replacing each removed video with that role's best still image reference plus extracted voice audio when still-image/audio slots and the 15-second media-duration budget remain available.
- After generating any missing character reference videos, extracted audio, or reference images in the forward flow, rebuild or update the affected `视频片段/视频提示词/EPXX 视频提示词.json` so the submitted prompt and `reference_asset_infos` reflect the real assets being used. If the user skipped those optional character references, do not rebuild only to enforce them.
- Submit selected group videos through `scripts/generate-video-groups.mjs --wait`. This route is mandatory for 正片 EP/GROUP videos; do not use local reasoning, temporary scripts, the lower-level video CLI, or a direct `generateVideo()` import as a fallback. If the wrapper cannot submit or verify the request, stop and report the blocker. Do not leave `reference_asset_infos` as prompt text only: the wrapper splits the selected references by `media_type`, passes image references as image inputs, role reference videos as video inputs, and narrator/character voice audio as audio inputs, then rewrites the submitted prompt's `参考信息说明` line so omitted references are not still described in the prompt. Group video generation may run quietly for several minutes; keep waiting for the wrapper and do not submit a duplicate task while it is still running.
- For group-video models whose current catalog entry supports or requires asset mode, keep `--asset-mode asset` so image and video references are auto-whitelisted. Only use direct-url mode when the user explicitly asks for a low-level experiment, the current catalog/service supports it, and the production plan records that exception.
- Reuse whitelisted reference assets across groups for models that support asset mode. The local video CLI stores content-hash based Asset URI cache under the project cache area when `--project-code` is an absolute project root; the same character reference video used by multiple groups should therefore reuse the existing `Asset://...` value instead of uploading and creating a new Video Asset for every group.
- Generate one video task per selected group. Multiple selected groups may be submitted as a batch when the current confirmed production plan and model limits allow it.
- Submit and poll selected group video tasks with a maximum concurrency of 50 unless the user, provider, or current production plan explicitly requires a lower limit. Treat a selected group as complete only after the wrapper has saved the local `视频片段/视频/EPXX/GROUPXX_*.mp4` file or returned an explicit terminal failure.
- Before saving a newly generated clip for an EP/group that already has a current video under `视频片段/视频/EPXX/`, archive the old current clip first. Move the old MP4 to `视频片段/视频/history/` and rename it with the next unused version stem `EPXX_GROUPY_vN`, preserving the video extension, for example `视频片段/视频/history/EP02_GROUP3_v1.mp4`; if `v1` already exists, use `v2`, then `v3`, and so on. Do not overwrite history versions, and do not leave two current clips for the same EP/group in `视频片段/视频/EPXX/` after regeneration.
- Save every downloaded/generated group video under `视频片段/视频/EPXX/` with compact episode folder names and no spaces, for example `视频片段/视频/EP02/GROUP01_12s.mp4` or `视频片段/视频/EP03/GROUP10_8s.mp4`. For a 50-episode project, generated clips should naturally live under folders like `视频片段/视频/EP01/` through `视频片段/视频/EP50/` as those episodes are generated.
- Keep `.shotfun/runs/video_index.json`, failure indexes, retry state, and legacy mirrors as internal recovery state, but the user-visible clip file must be the path under `视频片段/视频/EPXX/`.
- If the model-generated clip visibly contains unintended subtitles/captions despite the `不要字幕` prompt requirement, do not treat that as final delivery subtitles. Tell the user the clip can be cleaned with the video subtitle-removal service, or run Video Clip Subtitle Boundary And Removal when the user requested/confirmed the target clips.
- After each successful clip save, refresh or report the workbench state so the 视频片段 area can show the generated video card for that EP/group. In the final reply, name the saved visible paths and task ids for successful clips even when later clips failed because of credits or provider errors.

### Workbench Supplement Shot Guide

Use this path when the 短剧短片工作台 has appended an assistant guide with metadata such as `guide = "supplement-shots"`, or when the user asks to 补镜头 / supplement / revise shots from an existing generated video group.

The first assistant guide should only ask which EP, group, or storyboard shot needs supplementing. After the user states the target:

- Read the project-structure reference and project instance files first.
- Resolve natural target wording. Support explicit shot ids such as `EP01_SC03`, `SC03`, and ranges such as `EP01_SC03-EP01_SC05`. Also support EP/group wording such as `EP01 第三组 第2镜`, `EP01 第三组 第2-4镜`, `EP01 group 3 shot 2`, and similar spacing variants.
- When the user identifies a video group plus an in-group ordinal, load the matching grouping plan first, such as `视频片段/分组方案/EP01 视频分组方案.json`; resolve `第三组` / `GROUP03` / `group 3` to that group's `group` array; then map the requested ordinal or ordinal range to the corresponding storyboard shot ids inside that group.
- If the EP, group, or in-group shot ordinal is ambiguous, ask only for the missing scope detail. Do not generate a video before the user has confirmed the target and prompt.
- Locate the source storyboard and prompt context. Prefer `分镜/storyboard-EPXX.json` or `分镜/EPXX.json`, `视频片段/分组方案/EPXX 视频分组方案.json`, `视频片段/视频提示词/EPXX 视频提示词.json`, and `视频片段/分组方案/分组确认记录.json`. For older projects, fall back to `assets/script/voice_scenes_out_partXX.json`, `video_group_partXX.json`, `video_group_prompt_partXX.json`, and `output/videos/reference_to_video_clip_index.json`.
- Build the supplement prompt using the same semantics as `/Users/yijiaxu/shotfun-tauri-client/src/features/projects/premium-pipeline/PremiumPipelineSceneGroupSupplementTab.tsx`:
  1. Start with `不要字幕，不要背景音乐，人物说话音色与参考音频视频完全一致，但台词严格以分镜中的为准，不要重复参考音频视频中的台词。视频全程禁止出现外形、着装、配饰完全一致的人物，禁止生成同款分身、双胞胎效果，同一画面中仅保留单个对应人物，不出现人物重复复刻。`
  2. If the project has a visual style, append `画面风格：<style>`.
  3. Append the fixed requirement text: `要求：注意透视关系，人物、场景、道具比列协调。增加必要的音效和对白。依据需要演绎场景和道具的大小方位和方向，人物要完全一致。人物的心理 OS 要有声音，但是嘴不要动。场景参考图中有多个视角，请你灵活理解。不要让台词结束在最后一秒。要把台词完整说完，之后还有 至少0.5s时间。`
  4. Append the selected storyboard payload. Preserve source order. For one shot, a single object is acceptable; for consecutive shots, use an array of the selected shot objects or key fields.
  5. Prepend a `参考信息说明：` line following `composePromptReferenceLine` semantics: enumerate image, video, and audio references separately as `图片 1`, `视频 1`, `音频 1`, etc., and describe each resource's role, name, and file name.
- Select supplement references from the real project state. Include target-shot characters, scenes, props, wardrobe state, character reference videos, character audio, the source group video, and adjacent context videos when available. For characters, prefer wardrobe turnaround or wardrobe handdraw, then character reference video when `voice_source` is `参考视频音色`, then character turnaround, main image, and handdraw. Use scene and prop asset images from `资产/场景` and `资产/道具`. Audio is reference-only and is not whitelisted.
- Keep references within the selected supplement-video model's current image/video/audio limits from `shotfun-core/references/model-catalog.md` and the service schema. If limits are exceeded, prioritize speaking/appearing characters, then the current source group video, then scene, props, and adjacent context.
- Reply in markdown with a `补镜头提示词` code block and a `参考资产` list. Clearly mark which image/video references should be whitelisted and which audio/source/context videos are reference-only. Ask whether the user wants adjustments.
- Generate the supplement video only after the user confirms the prompt and references, and only after the production plan / paid-task gate is satisfied.
- New 短剧短片 workflow outputs must be saved under the canonical visible episode folder: `补镜头/EPXX/补镜头N.mp4`, with no space between `补镜头` and the sequence number. Determine `N` by scanning that EP folder for existing files named `补镜头<number>.*`; also treat older files named `补镜头 <number>.*` as occupied so numbering does not collide. Use one plus the highest number, or `1` if none exist. Example: if `补镜头/EP01/` already contains `补镜头1.mp4` through `补镜头5.mp4`, the next successful result is `补镜头/EP01/补镜头6.mp4`.
- If the ShotFun service or a legacy helper first writes a generated file under `output/videos/reference_video_clips/EPXX/supplement` or another temporary path, move or copy only the final playable video to the canonical `补镜头/EPXX/补镜头N.mp4` path before reporting completion. Legacy paths may be read for compatibility, but they are not the final visible path for new writes.
- Record traceability next to the video or in the supplement index: EP, group key/number, original shot id range, prompt, selected references, model/task code, task number or result URL, output path, and generated time. A same-number JSON sidecar such as `补镜头/EPXX/补镜头N.json` is acceptable and useful for inspecting the prompt. Do not place source group videos, adjacent context videos, reference-only media, request drafts, or temporary generation files in the visible `补镜头/EPXX/` folder; keep them in internal run state or their original asset/source locations. Preview artifacts may be retained when needed for video preview.
- After each successful supplement save, refresh or report the workbench state so the 补镜头 area can show the new item under the matching EP. In the final reply, name the saved visible path and the original shot range.

### Workbench Merge Video Guide

Use this path when the 短剧短片工作台 has appended an assistant guide with metadata such as `guide = "merge-video"`, or when the user asks to 合成视频 / merge final episode video from generated group clips and supplement shots.

The first assistant guide should only ask for merge settings and wait for the user's answer. Do not start merging immediately. Ask for:

1. Which EP to merge.
2. State that subtitles are enabled by default for finished delivery. Ask only if the user wants to explicitly disable subtitles.
3. Explain the subtitle default instead of asking the user to type font/size: subtitles stay at the bottom of the frame, use the media helper's default subtitle font, and choose a common font size from the project aspect ratio. If `height > width`, use portrait defaults: 12px by default, with 10-20px as the common range. Otherwise use landscape defaults: 24px by default, with 15-30px as the common range. When burning subtitles, pass the chosen size explicitly (`--font-size 12` for portrait, `--font-size 24` for landscape) and do not rely on the ShotFun Core `video-subtitle` default of 18.
4. Ask whether to automatically inspect source clips for unwanted built-in subtitles before merge. Explain that this uses tokens from `模型配置`, not ShotFun credits, and can be skipped for speed. Make clear this is about `视频片段` source clips only; the final `合成` video still receives delivery subtitles by default.
5. Ask in natural language: `除了字幕之外，还需要在画面上添加什么文字？` Treat text such as `纯属虚构` or `故事纯属虚构 无不良引导` as separate on-screen copy / a top-left label, not as subtitle placement. Only ask for copy position if the user wants text beyond subtitles and the position is unclear.

After the user confirms the target EP and settings:

- Read the project-structure reference and current project files first. Prefer canonical group videos under `视频片段/视频/EPXX/`, supplement videos under `补镜头/EPXX/`, and any approved captions/audio/cover inputs in the visible project folders. Legacy `output/videos/`, `output/merged_videos/`, and similar paths may be read only for compatibility.
- If required group clips or supplement clips are missing, list the gaps before doing any merge work.
- Run the Final Assembly And Subtitle Gate unless the user explicitly disabled subtitles. New merge outputs must be saved under the canonical visible episode folder: `合成/EPXX/EPXX.mp4`, and by default that file must be the subtitle-burned final video. If a helper or local command first writes to `output/merged_videos/` or another temporary path, copy or move the accepted final playable file to `合成/EPXX/EPXX.mp4` before reporting completion. Keep intermediate concat lists, raw concat videos, scratch renders, and preview-only videos out of the user-visible `合成/EPXX/` folder; store them under `.shotfun/runs/` or another internal temporary path when they must be retained.
- Store subtitles and audio under `合成/字幕/` and `合成/音频/` when those assets are produced. Store covers in the top-level sibling folder `封面/`; do not write new covers under `合成/封面/`. The old `合成/封面/` path may be read only for compatibility. Store merge settings and traceability beside the episode output or in an index, including EP, source clip paths, supplement paths, subtitle path, `subtitlesBurned`, subtitle settings (including aspect ratio and chosen default font size), on-screen copy settings, cover path, command/tool used, output path, and generated time.
- After each successful merge save, refresh or report the workbench state so the 合成 area can show the new result. In the final reply, name the saved visible video path, subtitle path when enabled, and any on-screen-copy choices applied.

### Workbench Cover Image Guide

Use this path when the 短剧短片工作台 button fills the composer with `为这部剧生成一个好看的封面`, or when the user asks to 生成封面 / make a cover for the current 短剧短片项目.

- Read the project-structure reference and current project files first. Use the project name from `.shotfun/project.json` or the active project metadata as the cover title. Do not invent a new title unless the user explicitly asks for one.
- Read and apply `prompts/封面生成提示词.txt`; it mirrors the legacy premium-pipeline cover prompt contract from `/Users/yijiaxu/shotfun-tauri-client/src/features/projects/premium-pipeline/PremiumPipelineCoverImageGenerationTab.tsx`.
- Align with the legacy client upload model: cover generation can use both a base image and a reference cover image. The base image controls the underlying scene/character visual; the reference cover image controls the cover's overall style, title typography, title placement, masking, hierarchy, and texture.
- High-priority gate: if the user has not attached or identified a reference cover image and they have not explicitly said to generate directly, first ask whether they have a desired cover/effect reference image. This ask comes before recommending multiple cover styles, drafting many schemes, choosing models, or starting generation. Keep it short and product-facing, for example: `有想参考的封面效果图吗？可以发一张给我，我会参考它的标题字体、标题位置和整体风格；没有的话我就直接用当前项目素材生成。` Do not expose internal upload paths in this ask.
- If the user uploads a cover reference image, classify/register it as a cover style reference for this request. Do not move it into character/scene/prop assets. Use it only to guide the cover style/title unless the user says it is also the base image.
- Choose a visual base image before generating. Prefer a user-provided base image if the user attached one; otherwise use a current-project visual source such as the latest merged-video frame, a representative generated video frame, or a key character/scene image. If there is no usable visual base, ask the user to provide one or confirm text-only image generation before spending a paid image task. If the user provides only a reference cover image and no base image, ask for a base image or confirm which current-project visual should be used as image 1.
- If the user provides a reference cover image, use it as the style/layout reference. Follow the prompt-file reference mode: image 1 is the base image, image 2 is the reference cover for typography, title placement, masking, and texture. Do not copy the reference image's original title text, brand marks, or unrelated content.
- If the user does not provide a reference cover image, the first titled-cover attempt must still use the image generation / image-to-image model to render the project title into the poster. Do not default to a local-font overlay merely because no cover reference image is available. Local deterministic text compositing is only a fallback after the model-rendered title fails the typography gate, or when the user explicitly asks for local layout.
- Generate a titled primary cover image using the current project aspect ratio when known; otherwise default to `16:9`. The cover title must be the project name. Do not treat an untitled visual as the final cover result.
- If the generation strategy needs an untitled base image first, treat it as an internal intermediate or companion asset and immediately continue to generate the titled cover in the same user request. Do not stop to ask the user to confirm the untitled image before adding the title, unless the user explicitly asks to review each step, the next task would overwrite an existing canonical cover, or the model/cost/scope changes materially.
- When keeping both versions is useful, save the titled version as the primary cover and the untitled version with a suffix, for example `封面/AAA.png` and `封面/AAA_无标题.png`. The workbench-facing primary result is the titled cover.
- Title typography is a hard acceptance criterion, not a nice-to-have. After generation, inspect the titled cover before reporting completion. Reject and fix covers where the title looks like a default font, cheap sticker text, WordArt/PPT styling, unreadable or malformed Chinese, rough outlines, mismatched color, poor kerning, or text pasted on top without lighting/material integration.
- If model-rendered Chinese typography is unattractive, do not keep asking the user whether to accept it. Prefer regenerating with a stricter typography prompt first; use a deterministic post-process with real fonts/layout on the untitled base image only as a fallback repair or when the user requested local layout. The final primary cover must have a readable, intentional, poster-grade title.
- New cover outputs must be saved under the top-level sibling folder `封面/`, not under `合成/封面/` or `output/images/cover_images/`. Name the primary output with the project name, for example project `AAA` becomes `封面/AAA.png`. Sanitize only filesystem-unsafe characters; do not translate or pinyin-convert the project name. If a helper first writes `output/images/cover_images/cover_*.png`, copy or move the final image to the canonical `封面/<项目名>.png` path before reporting completion.
- Record traceability next to the cover or in a cover index when practical: title/project name, prompt mode, base image, reference cover image if any, model/task code, task number or result URL, output path, and generated time.
- After a successful cover save, refresh or report the workbench state so the 封面 area can show the new clickable cover result. In the final reply, name the saved visible path.

### Workbench AI Grouping Guide

Use this path when the 短剧短片工作台 has appended an assistant guide with metadata such as `guide = "video-grouping"`, or when the user asks the Agent to help with AI grouping from the video clip area.

The first assistant guide is only an explanation and a choice prompt. After it appears, wait for the user to say whether they want to modify an existing grouping result or group a new script part. Do not immediately generate groups just because the guide appeared.

If the user wants to group a new part:

- Read the project-structure reference and project instance files first, then locate the target storyboard JSON under `分镜/storyboard-EPXX.json` or the legacy `分镜/EPXX.json`.
- If the target part is ambiguous, ask which part or episode should be grouped.
- If the user requests multiple parts or episodes, run `scripts/generate-storyboard-groups.mjs --project-root <project> --episodes <list-or-range> --concurrency 15` and tell the user the grouping queue is running concurrently.
- Run `scripts/generate-storyboard-groups.mjs --project-root <project> --episode <n>` for a single part. Do not open the TXT prompt and hand-write the grouping JSON in the Agent turn; the wrapper is the executable contract for grouping.
- After writing or adjusting a valid grouping plan, run `scripts/build-video-group-prompts.mjs --project-root <project> --episode <n>` so `视频片段/视频提示词/EPXX 视频提示词.json` is refreshed from the confirmed grouping and real assets.
- Run `scripts/validate-prompt-json-contracts.mjs --project-root <project>` before reporting completion.
- After writing, show the updated grouping result in chat in a compact table, including group id, shot range, included shots, total duration, and a short reason.

If the user wants to modify an existing grouping result:

- Read the current visible group JSON first, usually `视频片段/分组方案/EPXX 视频分组方案.json`, plus the matching storyboard JSON so durations can be recalculated from the source shots. If the visible file is missing in an older project, fall back to legacy `video_group_partXX.json` files or `.shotfun/runs/scene_groups/video_group_partXX.json`, then write the prompt-shaped visible copy before reporting completion.
- Let the user describe the desired change naturally, such as `1、2、3 号一组，4、5、6 号一组，8、9、10 号一组`.
- Convert the requested change into the prompt-shaped JSON from the Grouping Prompt Contract.
- Validate against the source storyboard before writing. If any group fails validation, do not write final grouping files; tell the user which group failed and why.
- After a valid write, show the adjusted grouping result in chat, not only the file path. The user should be able to see the new groups directly, for example `1、2、3` / `4、5、6` / `8、9、10`.
- Update `视频片段/分组方案/分组确认记录.json` and any related lightweight run state, marking the affected part as needing confirmation or regroup review if that is the existing convention. Keep `.shotfun/runs/video_group_confirmation.json` mirrored only as internal state.
- Refresh the matching video prompt file with `scripts/build-video-group-prompts.mjs --project-root <project> --episode <n>` after the group JSON changes.
- Do not generate videos as part of grouping or regrouping unless the user separately confirms video generation and the production plan gate has already passed.

## Character Voice Binding

Uploaded voice files and separate TTS work are optional unless the user explicitly asks to lock voices, upload voice assets, replace narration, or use a video model/flow that requires separate voice references. Do not add a separate paid TTS or voice step to the main production plan just because the script contains dialogue; the SD 2.0 sound strategy above still applies.

Character reference videos are the preferred voice-stability source in the normal forward 短剧短片 flow. Generate them after the character's main/three-view image exists, extract the audio, and write the voice mapping before rebuilding group video prompts when the user wants the full production chain. If the user skips this step or generation fails, missing character reference videos, extracted audio, or three-view images must not by themselves block character-body construction, video-prompt construction, or submission of already prepared group video tasks.

The 短剧短片工作流 supports two user-confirmed ways to fix a character voice, matching the legacy Tauri premium-pipeline asset flow:

1. Uploaded character voice file.
   - Ask which character the file belongs to before writing anything.
   - If the workbench has just appended an assistant guide from the "上传参考音色" character-card action, treat the named character in that guide as the target character. Do not create files, generate voices, or update mappings until the user actually uploads an audio file.
   - When the user uploads an audio file immediately after that assistant guide, bind the uploaded file to the named character without asking again, unless there are multiple audio files or the attachment is ambiguous.
   - Accept role voice uploads as `wav` or `mp3`.
   - Validate that duration is 2-15 seconds and the single file is no larger than 15 MB before treating it as a usable voice reference.
   - Store the file under `资产/角色/音色/<角色名>.<ext>` for new 短剧短片工作流 projects. When migrating legacy projects, read `assets/characters/voices/<角色名>.<ext>`.
   - Update `资产/角色/音色/character_voice_mapping.json` with `character_voice_mapping[角色名].voice_source = "音色文件"` only after the file is copied and validated.

2. Character reference video voice.
   - Use this whenever the forward workflow is filling the preferred voice-stability source for a character, or when the user separately chooses to lock a character through a short reference video instead of uploading audio.
   - The workbench quick action may send only a short user-facing request such as "为角色 X 生成角色参考视频". Treat that as the full character-reference-video workflow. Do not ask the user to repeat internal model names, task codes, legacy client names, CLI flags, or output-path details.
   - When the user asks to generate the reference video for a specified existing character, run the internal character-reference-video asset flow: find that character in `资产/角色/角色定义.json` or the legacy `assets/script/step1_out.json`, use the character description plus existing portrait/main image and three-view image as the source, and do not create a new character record.
   - Source image rule: prefer both the character three-view and portrait/main image; at least one of them is required. If both are missing, stop and explain that the character portrait or three-view must be generated first. Do not generate a character reference video from text only.
   - Format rule: character reference videos are always landscape `16:9`, even when the project delivery aspect ratio is vertical (`9:16`) or another format. Do not inherit `projectConfig.aspectRatio` for this asset.
   - Reference asset whitelist rule: role portrait/main images and three-view images must be submitted through the same Seedance asset-whitelist flow used by the legacy premium-pipeline role-reference-video step. Do not submit human-looking local character images as ordinary direct URL references or with `--asset-mode none`; otherwise the service may reject them as suspected real-person inputs. When using the CLI, keep `--asset-mode asset` and pass the local source images as repeated `--image-file` entries so they are uploaded/created as whitelisted Image Assets. When using the raw Tauri-style service, the equivalent is `auto_asset_whitelist = true` with `asset_whitelist_file_paths` set to the same absolute portrait/main and three-view paths. Reuse cached or pre-whitelisted `Asset://...` values when available.
   - Read `shotfun-core/references/model-catalog.md` before calling ShotFun video generation. From the vendor root, the matching CLI shape is `node shotfun-core/scripts/cli/video-generate.js --project-code <absolute-project-root> --model <catalog-verified-reference-video-model> --task-code <catalog/service-compatible-task-code-if-needed> --asset-mode asset --duration-seconds 4 --aspect-ratio 16:9 --generate-audio --wait --agent-output --prompt <prompt> --image-file <three-view> --image-file <portrait-or-main>`. Keep `--aspect-ratio 16:9` mandatory for this workflow. Omit a missing image file instead of fabricating one.
   - When multiple characters need reference videos, use the true concurrent wrapper instead of looping manually: `node drama-gen/scripts/generate-character-reference-videos.mjs --project-root <absolute-project-root> --concurrency 50`. Add repeated `--character <name>` or `--characters <list>` when the target scope is narrower than all missing characters. The wrapper runs bounded asynchronous workers, keeps `--asset-mode asset`, uses the same SD reference-video task shape per character, saves videos under `资产/角色/视频参考/`, extracts audio, and writes `character_voice_mapping.json` once after successful jobs. Before starting it, tell the user the character reference videos are being processed concurrently, including the queued count and the 50-task cap.
   - Prompt rule: fully match the legacy premium-pipeline role-reference-video builder. Use project `scriptLanguage` for the voice line: Chinese projects say `我是<角色名>。`, English projects say `I am <character name>.`. The prompt must start with `不要生成字幕，不要增加背景音乐，不要生成音效。`. For human-shaped roles, ask for a full-shot opening, `图片1/图片2` identity consistency, repeated clear speaking from the first frame, mouth movement matching the line, and the exact action arc: facing frame-left, turn front, slow push-in to facial close-up, keep stepping while turning frame-right, then pull back to a full-body back view and end back-facing. For non-human roles (`is_human_shape` / `isHumanShape` false-like), use the non-human branch: full-shot opening of image 1's non-human whole body, repeated clear speaking, mouth movement only if it has a mouth, then frame-left -> front close-up/detail -> frame-right -> back-facing full view. Include `角色描述参考 step1_out 中该角色的 description：...。` when a description exists.
   - The CLI or a legacy helper may first download into a free-generation run folder when `--project-code` is an absolute project root. After success, move or copy the final video into `资产/角色/视频参考/<角色名>.mp4` (or a non-overwriting suffixed filename after user confirmation), and keep the free-generation artifact record only as supporting provenance if it already exists.
   - Generate or accept only a fixed-character reference video: the already-designed character should turn/rotate and repeatedly identify themself, such as `我是<角色名>。`; this line is for voice locking, not story dialogue.
   - The reference video must have an audio stream. For uploaded reference video, accept `mp4` and keep it short (legacy asset upload rejects videos longer than about 4.5 seconds).
   - Store the video under `资产/角色/视频参考/<角色名>.mp4`, optionally store a first-frame thumbnail under `资产/角色/视频参考/thumbnails/`, extract its audio to `资产/角色/音色/<角色名>_from_ref_video.wav`, and write the mapping entry only after extraction succeeds.
   - Update `资产/角色/音色/character_voice_mapping.json` with `character_voice_mapping[角色名].voice_source = "参考视频音色"`.
   - User-facing progress and final replies should stay product-level: say which character was processed, whether a reference image is missing, and where the resulting video/audio/mapping were saved. Avoid echoing `sd_reference_fast_transcode_role_id`, `reference_image`, legacy client names, or CLI commands unless the user explicitly asks for implementation details.

Voice-source replacement is destructive for that character's previous voice reference. If a character already has an uploaded voice and the user wants to use a reference video, or already has a reference-video voice and the user wants to upload a voice file, warn the user and get confirmation before replacing or deleting the old reference files.

The mapping JSON records the final confirmed source so storyboard/video generation can choose the right audio asset. It is not a prompt to invent voices. Valid new entries should be keyed by character name and should not contain empty placeholders. For compatibility, the 短剧短片工作流 may read legacy mappings from `assets/characters/voices/character_voice_mapping.json` and `assets/script/character_voice_mapping.json`, but new writes should use `资产/角色/音色/character_voice_mapping.json`.

### Narrator Voice Binding

A recurring narrator that drives the story is a voice-only asset, not a character. Do not add `旁白`, `narrator`, `voiceover`, or `vo` to `资产/角色/角色定义.json`, do not generate character images for it, and do not require a character reference video. It still needs one explicit narrator audio reference before group video prompt construction and before group video generation.

New narrator voice files belong under `资产/旁白/音色/`. New writes should record the confirmed source in `资产/旁白/音色/narrator_voice_mapping.json`:

```json
{
  "narrator_voice_mapping": {
    "旁白": {
      "voice_source": "用户上传音色文件/音色库生成",
      "audio_path": "资产/旁白/音色/旁白.wav",
      "voice_platform": "minimax",
      "voice_name": "温润男声",
      "voice_id": "Chinese (Mandarin)_Gentleman"
    }
  }
}
```

Accepted narrator sources:

1. Uploaded narrator voice file.
   - Ask the user to upload one `wav` or `mp3` narrator voice file, validate it, then store it under `资产/旁白/音色/`.
   - This file is only a narrator voice reference. Do not use it to create or replace a character voice mapping.

2. Generated narrator voice reference from the voice catalog.
   - If the user has no suitable narrator voice on hand, read the existing MiniMax voice catalog at `agent-skills/shotfun-core/references/voice_minimax.json` and offer a few choices.
   - Default recommendation for Chinese story narration is `温润男声 / Chinese (Mandarin)_Gentleman`; stronger broadcast options include `播报男声` and `新闻女声`.
   - After the user confirms a voice, generate one short narrator reference audio file and save it under `资产/旁白/音色/`; record `voice_platform`, `voice_name`, and `voice_id` in `narrator_voice_mapping.json`.
   - This is not full separate narration by default. Generate only the voice-reference file unless the user explicitly asks for exact full narration timing or replacement voiceover.

When building `视频片段/视频提示词/EPXX 视频提示词.json`, any selected group that contains narrator `voice_content` must include the narrator audio in `reference_asset_infos`. If the audio is missing, stop with a clear blocking message instead of silently letting the video model invent a narrator voice.

## Reference Asset Stage

Before video generation:

1. Extract or reuse base characters, reusable scenes, and plot-bearing props from the approved screenplay or visible script parts. Do not wait for storyboard JSON for these base assets.
   - Run `scripts/identify-assets.mjs --project-root <project> --kind all` for base character, scene, and prop identification.
   - The script uses screenplay or script-part context and ShotFun backend task codes; storyboard records may be used only as a fallback source when no screenplay text exists.
   - Do not generate ordinary background objects as standalone prop references.
2. Use `prompts/角色状态服装生成提示词.txt` for character state/costume changes only after the target storyboard JSON exists; if there is no storyboard yet, generate or request storyboard first instead of creating a wardrobe file from examples.
3. Before any video generation or video-prompt submission, scan the selected storyboard scope for pending new assets and pending wardrobe work. Missing storyboard-derived characters/scenes/props that are not in definitions and not ignored must be processed or ignored first. Storyboard episodes marked `use_default_clothing = false` must have a matching wardrobe JSON or wardrobe image before they are treated as processed.
4. Mark recurring characters, character states, scenes, and plot-bearing props.
5. Generate or reuse reference images for every required item.
6. Check that each image has:
   - correct age, gender, body type, costume, era, and social status;
   - distinct silhouette;
   - no unwanted text, watermark, extra limbs, distorted face, or modern anachronism;
   - usable remote URL and local path.
7. In the forward production flow, generate or accept a character reference video for every non-ignored character that appears in the selected video range after the character image source exists. The video should contain clean spoken audio, be saved under the character reference-video asset area, have its audio extracted, and write `voice_source = "参考视频音色"`. If the user skips this step or generation fails, continue later video-prompt and group-video work with the references that are available.
8. If the selected video range includes narrator `voice_content`, confirm one narrator audio file under `资产/旁白/音色/` before rebuilding video prompts.
9. Create a mapping from each video group to its relevant character, scene, prop, wardrobe, narrator audio, character audio, and video reference assets. When checking completeness, merge `.shotfun/runs/storyboard_missing_reference_ignores.json` with legacy `assets/script/storyboard_missing_reference_ignores.json`; ignored storyboard-only candidates are intentionally skipped and must not make reference-image QA, narrator-voice QA, or character-reference-video QA fail.

The asset-readiness phase is not complete after a partial image pass. In the normal forward flow, keep filling missing character main/reference images, character turnarounds / multi-view images, character reference videos, extracted/confirmed character audio, scene images, prop images, and real wardrobe-state images where applicable. Missing character turnarounds, character reference videos, or extracted character audio are optional enhancement references once the user skips them or generation fails, so they must not hard-block character-body construction, video prompts, or group-video submission. Keep unresolved storyboard new assets and wardrobe work in the asset phase until they are generated/reused, explicitly skipped, ignored, or reported as blocked.

Do not submit any reference image, reference-video, or narrator-audio generation task until the production plan confirmation gate has passed. Do not submit any group video task until unresolved new-asset, wardrobe, reference-image, and narrator-voice QA gates that apply to the selected groups have passed. Character reference videos and extracted audio should be generated in the forward flow when possible, but their absence is not a hard blocker after the user skips them or generation fails. Once the plan is confirmed and all applicable QA gates pass, continue directly into video generation for the requested first batch.

### Workbench Asset Image Generation Quick Action

Use this path when the Claw workbench appends an assistant guide asking which assets should receive asset images, including guide metadata such as `guide = "asset-image-generation"`. This is an asset-maintenance action for existing definitions, not a full storyboard/video production run.

The assistant guide asks the user to confirm the asset scope before paid image tasks:

1. Specific character, scene, prop, or wardrobe-state names; or
2. all assets that are still missing asset images.

The user may optionally name an image model, but they should not need to memorize supported model keys. Before recommending, listing, or accepting image-model choices, pass the ShotFun Model Catalog Gate and use the current image-generation catalog. If the user's reply omits the model, use the 短剧短片 image-model resolution order: reuse the user-confirmed project/run image model when available; otherwise use current-catalog `gpt-image2` explicitly. Do not wait solely for model confirmation when `gpt-image2` is available and the paid image scope/authorization is otherwise clear. If the asset scope is ambiguous, ask only for the missing scope detail. If the user does not name specific assets, treat the scope as all currently missing asset images.

When running the confirmed batch:

- Read the project-structure reference and project instance files first, then read current asset definitions from `资产/角色/角色定义.json`, `资产/场景/场景定义.json`, and `资产/道具/道具定义.json`, with legacy definitions used only for compatibility.
- Build the missing-image queue from real project state. For characters, queue a main reference image when the character has no usable main/reference image; queue a turnaround / multi-view image only when it is missing and the character main image exists or is already queued. For scenes and props, queue only assets with no usable generated/reference image. For wardrobe-state images, use only existing real `资产/换装/EP*_换装.json` records; do not create placeholder wardrobe JSON. If a wardrobe entry reuses an earlier outfit and already has a valid `image_path` / compatible image-path field, treat that image as complete instead of queueing a new generation.
- Treat the default `all missing assets` scope as the full asset-readiness scope, not only the next few convenient images. The batch should keep filling the asset queue until missing character main images, character turnarounds, scene images, prop images, and real wardrobe images are either generated/reused, explicitly skipped by the user, or blocked with a reported reason.
- Before queueing scene or prop image generation, scan `资产/场景/`, `资产/道具/`, and legacy scene/prop image folders for already generated images that belong to the definition. If an existing image can be confidently matched through an explicit definition path, artifact record, alias, id, or previous task metadata but is saved with an English/slug filename or inside an EP folder, move or copy it to the canonical flat path based on the definition `name`, update the definition image path field, and skip regeneration. If the match is ambiguous, ask before moving or regenerating.
- Preserve existing image, audio, video, and voice-mapping files unless the user explicitly confirms replacement.
- Use one explicit image model for every task in this quick-action batch. For multiple asset images, run `scripts/batch-generate-asset-images.mjs` and do not write an inline Node loop or project-specific queue script. For a single asset image, submit through `scripts/generate-asset-image.mjs --output-path <path> --wait`; when an output path is provided, the wrapper must wait for the local file before the task is considered complete. Do not call `shotfun-core/scripts/cli/image-generate.js` directly or import `shotfun-core/scripts/services/text-to-image-service.js` / `generateImage()` from ad-hoc scripts. If the user has not already chosen one, read the current `shotfun-core` image-generation catalog and use `gpt-image2` explicitly when it is available; if it is unavailable, pause and ask for a replacement. If the user explicitly confirms a non-default catalog-backed image model, pass `--confirmed-model`; otherwise the wrapper rejects non-default model keys. Never omit `--model` or otherwise rely on the lower-level `text-to-image` schema default (`nano2`). The lower-level service rejects short-drama asset-image direct calls that bypass the wrapper. The wrapper also locks asset-image geometry; do not bypass it to make project-aspect asset images.
- Match the legacy premium-pipeline reference-asset image geometry for all asset-image tasks: submit `width = 2560`, `height = 1440`, and `aspect_ratio = "16:9"` (landscape 2K). Do not inherit a vertical project delivery ratio for character main images, character turnarounds, scene images, prop images, or wardrobe images. Existing `16:9` asset images are valid in a `9:16` project; do not classify them as inconsistent and do not regenerate them solely to match the final video aspect ratio.
- For character main/reference images, build the final image prompt with `scripts/build-character-main-image-prompts.mjs --project-root <project> --character <name>` instead of hand-writing the prompt in the conversation. Use the returned `prompt` text from the current stdout JSON as the natural-language image prompt; do not read older `.shotfun/runs/asset_image_prompts/*.json` files as the prompt source. Pass the returned `imageModel`, and pass the returned geometry as request-level parameters: `requestParams.aspect_ratio = "16:9"`, `requestParams.width = 2560`, and `requestParams.height = 1440` (or CLI equivalents `--aspect-ratio 16:9 --width 2560 --height 1440`). Do not append these geometry values to the prompt text; this matches the Tauri premium-pipeline reference-asset image path.
- For character turnarounds, scene images, prop images, and wardrobe images, build the final image prompt with `scripts/build-asset-image-prompts.mjs --project-root <project> --asset-type character-turnaround|scene-image|prop-image|wardrobe-image --name <name>` instead of hand-writing the prompt in the conversation. Use the returned `prompt` exactly, pass the returned `imageModel`, and pass the returned geometry as request-level parameters. For character turnarounds and wardrobe images, also honor `referenceRequired` and attach the returned `referencePath` or the current/just-generated character reference image before submitting the image task.
- These exact prompt-builder rules apply equally to assets that were present in initial recognition and assets added later from storyboard missing-asset review. Do not use a shorter or different prompt for storyboard-added characters, scenes, or props.
- Example controlled image call:
  ```bash
  node agent-skills/drama-gen/scripts/generate-asset-image.mjs \
    --project-root "<project>" \
    --prompt "<prompt>" \
    --output-path "资产/角色/<name>.png" \
    --aspect-ratio 16:9 \
    --width 2560 \
    --height 1440 \
    --wait \
    --agent-output
  ```
- Run independent image-generation tasks with a maximum concurrency of 30. Keep the queue full: whenever one task finishes, record its result, download/write the local file, update the relevant manifest/artifact state, and immediately start the next eligible queued task. For the confirmation-first forward path, run `scripts/batch-generate-asset-images.mjs --project-root <project> --asset-type base --missing-only --concurrency 30` first, show the generated character main images to the user, and wait for explicit main-image confirmation before continuing character turnarounds/reference videos. If a user has already approved skipping that confirmation pause, `--asset-type production-base` remains available. If that batch wrapper reports `pendingCount > 0`, `failedCount > 0`, or `ok: false`, report the unfinished items. Scene/prop failures must not block character turnaround or character reference-video work for characters whose main images exist. Do not treat missing character turnarounds as a hard blocker for later video prompts or group-video generation when the user chooses to continue with available references.
- Treat character turnaround generation as dependent work. A turnaround task must wait for that character's main image to exist locally or as a successful generated output URL/path. If the main image is generated in the same batch, start the turnaround only after the main-image task succeeds and pass the new main image as the reference input.
- If a character main-image task fails, do not submit that character's dependent turnaround task. Report the blocked turnaround with the failed main-image reason.
- After the user confirms character main images, do not ask the user how to continue. Immediately run `scripts/continue-character-production-assets.mjs --project-root <project> --confirm-all-existing-main-images` when all visible main images are approved, or `--confirm <角色名列表>` when only some are approved. This script records per-character confirmation, registers itself in `.shotfun/project_manifest.json`, generates confirmed characters' turnarounds, and continues into character reference videos/audio.
- After character main images and turnarounds are complete, the forward flow should offer or run character reference videos for every non-ignored in-scope character that still lacks a reference video and extracted voice mapping. The asset-image completion reply should present `生成角色参考视频锁定音色` as the recommended next enhancement step, while making clear that the user may skip it and continue with available references.
- If character reference video or extracted voice audio is missing after image generation, report image results briefly, then continue or guide into `生成角色参考视频锁定音色` when the user wants the full chain. Do not describe those missing optional character references as a hard blocker for video prompts or group-video generation.
- If an asset-image task fails because the image model reports sensitive content, moderation failure, prompt-safety failure, or a similar input/prompt problem, classify the affected asset type before replying: character main image, character turnaround, scene, prop, or wardrobe-state image. Record the raw service error internally, but give the user a product-level Chinese explanation such as: `生图模型提示这次资产图的描述可能包含敏感信息，可能需要调整对应的角色/场景/道具/换装描述后再试。` Name the affected asset(s) and suggest the smallest next step: let the Agent soften or rewrite the corresponding prompt while preserving story intent, or ask the user to revise the specific asset description. Retry only the failed asset images after the prompt/description is adjusted; do not rerun successful assets.
- For each scene image prompt, use `scripts/build-asset-image-prompts.mjs --asset-type scene-image`; the builder combines the current visual style, scene definition fields (`name`, `type`, optional `status`, `description` / `detail_description` / `detailDescription`), and the fixed legacy premium-pipeline scene instruction. Do not hand-write a separate scene prompt for storyboard-added scenes.
- Save each scene image as a flat, user-readable file directly under `资产/场景/`, using the exact `name` field from the matching scene definition as the basename, for example `资产/场景/医馆后室.png`. Do not save scene images under `资产/场景/EPXX/` because scenes are reusable across episodes and script parts.
- For each prop image prompt, use `scripts/build-asset-image-prompts.mjs --asset-type prop-image`; the builder combines the current visual style, prop definition fields (`name`, `background` / `status`, `description` / `visual_description` / `visualDescription`), and the fixed legacy premium-pipeline prop instruction. Do not hand-write a separate prop prompt for storyboard-added props.
- Save each prop image as a flat, user-readable file directly under `资产/道具/`, using the exact `name` field from the matching prop definition as the basename, for example `资产/道具/铜铃.png`.
- For scene and prop image filenames, do not translate, transliterate, slugify, or replace a Chinese `name` with an English filename. Replace only filesystem-unsafe characters such as `/` with `_`. After saving the image, update the matching definition record using the project's existing image-path field pattern (`imagePath`, `image_path`, `assetPath`, or `asset_path`) so the 短剧短片工作台 can mark the asset image as generated.
- Treat wardrobe-state image generation as dependent work too. A wardrobe image must wait for the matching character's turnaround or main image; prefer the turnaround as the image edit reference, but a usable main image is acceptable when no turnaround exists. Do not submit a text-only wardrobe image task. Skip image generation for reused wardrobe entries that already point to an existing wardrobe image through `image_path`, `imagePath`, `asset_path`, `assetPath`, or compatible fields.
- For each wardrobe image prompt, use `scripts/build-asset-image-prompts.mjs --asset-type wardrobe-image`; the builder combines the wardrobe JSON record, character base appearance, `redesign_reason`, `clothing`, and any `full_body_front` / `full_body_back` / `full_body_side` fields with the fixed legacy premium instruction. Do not hand-write wardrobe prompts or filenames in ad-hoc scripts.
- Store each wardrobe image at the `outputPath` returned by `scripts/build-asset-image-prompts.mjs --asset-type wardrobe-image`, under `资产/换装/EPXX/` with a filename that includes the character name and that exact wardrobe record's `from_sc` / `to_sc` range, such as `资产/换装/EP01/孙斌_EP01_SC01_EP01_SC03.png`. This is mandatory when one character has multiple wardrobe records in the same EP; never reuse a generic filename like `孙斌.png`, an EP-level index filename like `孙斌_EP01_02.png`, or an earlier range image for a later newly designed range. After success, record the unique image path on the corresponding wardrobe JSON item using the project's existing image-path field pattern if one exists.
- Do not create or update `资产/角色/音色/character_voice_mapping.json` as part of asset image generation.
- Keep progress durable: write completed images under the canonical `资产/*` folders, update `.shotfun/artifacts.json` or run/task state when present, and include successes, failures, skipped existing assets, and blocked turnarounds in the final summary.

### Character Turnaround From Main Image

For any character that needs both a main reference image and a turnaround / multi-view reference, generate in this order:

1. Generate or reuse the character main image first. Store it under `资产/角色/<角色名>/<角色名>_主参考.<ext>` when practical, and record the local path and remote URL in the run manifest or `.shotfun/artifacts.json`.
2. Generate the character turnaround only after the main image exists. Do not submit a text-only turnaround task.
3. Submit the turnaround as an image edit / reference-capable image task with the main image attached through `imageFiles`, `imageUrls`, `image_paths`, or the equivalent ShotFun service parameter.
4. Build the turnaround prompt with `scripts/build-asset-image-prompts.mjs --project-root <project> --asset-type character-turnaround --name <角色名>`. The builder uses the same fixed human/non-human variants as `prompts/角色三视图生成提示词.txt`, appends the confirmed visual style, and only appends the character description needed for non-human subjects.
5. If the main image and turnaround are generated in the same batch, make the turnaround depend on the main-image task. After the main image succeeds, use the generated main-image path or URL as the turnaround reference input.
6. Store turnaround outputs under `资产/角色/多视图/<角色名>_多视图.<ext>` for new 短剧短片工作流 projects, and maintain compatibility with legacy `assets/characters/multi-view/<name>_three_view.<ext>`.

Turnaround QA must compare against the main image, not only the text prompt. Check that horns, hairstyle, face, body proportions, costume, color palette, accessories, and non-human anatomy match the main image. If the turnaround changes the character design, regenerate from the main image with a stricter prompt instead of accepting the drift.

For traceability, record the model, prompt source, exact prompt text or prompt file name, reference main-image path or URL, output path, task number, aspect ratio, and resolution in the task record whenever possible.

## ShotFun Video Stage

When the user requests ShotFun generation:

- Read `shotfun-core/references/calling-conventions.md` and `shotfun-core/references/model-catalog.md` before calling services.
- Use the user-specified model and resolution when provided.
- For 正片视频生成, accept user-facing aliases such as `sd mini`, `mini`, `性价比`, or `省积分` only after mapping them to a matching currently available low-cost/mini candidate in the catalog. State that candidate's catalog-backed resolution and cost before submitting paid tasks.
- If the user asks for `SD` without a confirmed model key, ask them to choose among the current catalog-backed SD/image-to-video candidates, using the catalog-derived table shape in SD 视频模型和分辨率选择.
- If the user asks for 720p without confirming the model family, ask which current 720p-capable catalog option they want when multiple options exist. If the user asks for 1080p, offer only currently available 1080p-capable catalog options and warn about the higher credit cost.
- If the user names a legacy model or nickname, use it only if the current catalog still lists that exact model key or a documented alias; otherwise say it is not verified in the current catalog and ask for a replacement from the catalog-backed options.
- If the user does not specify a video model and this is a client-facing production run, select the quality-first default from the current catalog instead of relying on historical family names.
- Do not treat any model family name as permission to skip exact model confirmation. The production plan or fast-mode confirmation must record the exact selected catalog model key before paid group-video generation.
- When the selected model supports or requires asset allowlisting, use the normal asset allowlisting mode by default. If the pipeline already has `Asset://` references, reuse them; otherwise pass the local files/URLs with `--asset-mode asset` so they are created as whitelisted references.
- When SD/Seedance audio-video generation is selected, keep audio generation inside the video task by default and do not submit a separate TTS task unless the confirmed production plan explicitly includes replacement or separate narration audio.
- Treat each confirmed video group as one video-generation task.
- Attach the group-specific reference images, not the entire asset pack.
- Generate the requested first batch, defaulting to 10 groups when the user says `先生成10组`.
- Run with bounded concurrency and resumable polling: submit and poll up to 50 video-generation tasks at a time unless the user, provider, or current production plan explicitly requires a lower limit.
- If a video task fails, inspect the raw service error and classify it before replying. Record the raw error internally, but do not dump provider JSON to the user.
  - Output copyright / generated-content collision: if the error indicates the generated output itself failed copyright, portrait-rights, celebrity-likeness, or similar output review, tell the user in Chinese: `模型生成的人物可能撞脸了名人。根据以往经验，重试几次有一定概率可以通过；如果很多次重试还是不行，可以试试修改一下人物参考图。` Retry only the failed clips/groups first; do not rerun the full episode.
  - Input reference or prompt sensitivity: if the error indicates the input prompt, reference image, reference video, or referenced audio failed sensitivity/moderation review, first verify whether the submitted video task used reference-asset whitelisting/reporting where the current catalog says the selected model supports it (`--asset-mode asset`, cached `Asset://...`, or equivalent `auto_asset_whitelist`). If whitelisting was expected but missing, fix the submission and retry before blaming the content. If whitelisting was present, or the catalog says the selected model cannot use it, tell the user in Chinese: `视频提示词中可能有敏感信息，或者参考资产撞脸名人。可以让我帮忙优化视频提示词，参考资产可能需要重新生成再试试。`
  - Ambiguous moderation/prompt-safety errors: preserve story intent, make the smallest safe prompt cleanup, and retry only failed groups. If the same group fails repeatedly or the error points to a specific reference asset, ask the user whether to optimize the video prompt, regenerate the suspected reference asset, or both.
- Download successful videos locally after polling, and verify local files exist.

## Stages

1. Script intake.
   - Read the approved screenplay and identify target episode/group scope.
   - Do not rewrite story beats unless the user requests revision.
   - Resolve or confirm project config before creating a new run: aspect ratio, visual style, and script language. Visual style must come from the Project Config Gate; do not infer or copy it from screenplay text.
   - Write project config to the manifest and carry it into storyboard/group prompt generation.
   - Immediately after script splitting/appending, count visible `EPXX.txt` parts and evaluate whether subagents should be recommended. For more than 5 EP parts, read `references/subagent-production.md`, estimate groups per EP from the best available source, and present the recommended subagent assignment before advancing production.

2. Base asset extraction and planning.
   - This can run immediately after script intake and does not require storyboard JSON.
   - Extract character base assets, reusable scene assets, and key props by running `scripts/identify-assets.mjs --project-root <project> --kind all`.
   - For props, rely on the backend `prop_design` / `llm_prop_design_en` task and keep only plot-bearing props that need reference consistency.
   - If storyboard JSON already exists, use it only as supporting context for occurrence notes and later binding.
   - Reuse existing assets from the manifest before generating anything new.

3. Storyboard task generation.
   - Convert screenplay scenes or user-specified screenplay ranges to complete shot scripts by running `scripts/generate-storyboards.mjs --project-root <project>`. The script submits ShotFun storyboard chat tasks using the same premium-pipeline request contract as the Tauri client: `inputParams.userMessage` is UTF-8 base64 prompt text and `inputParams.type` is `chat`.
   - This request route is mandatory. Do not locally infer and write storyboard JSON from the script, even for small episodes, simple scenes, failed retries, scoped ranges, or when the desired output shape seems obvious.
   - Treat `standard storyboard` as the output contract and task route, not as a narrow input shape. The input may be a full `EPXX_partXX.txt`, a scoped source text file, or a user-requested slice extracted from a visible script part. If the requested slice does not already exist as its own visible file, create an internal scoped source text file under `.shotfun/runs/storyboard_generation/scopes/` from the relevant screenplay text and pass that file with `--script-file`; do not invent the storyboard directly in chat or through a local patch.
   - If the request fails or cannot be verified, leave the storyboard missing and explain the failed request state. Never replace the missing request output with a local fallback storyboard.
   - For scoped requests, pass `--scope-label` using the user's own readable range label, such as `前1分钟`, `村口相遇`, or `从妈妈交代规矩到狼第一次叫名字`. If the scope should write a specific visible file, pass `--output-path`, for example `分镜/storyboard-EP01_前1分钟.json`.
   - Choose the task code from the confirmed project script language: Chinese uses `scene_breakdown_cn_ref2v`; English uses `llm_scene_breakdown_ref2v_en`. Use `--rhythm-mode fast_short_drama` only when the user explicitly chooses the fast-drama pacing mode, which switches to the matching `_tk` task code.
   - When multiple independent script parts or episodes need storyboard generation, run `scripts/generate-storyboards.mjs` with a maximum concurrency of 15 and refill the queue as each part finishes. Tell the user that storyboard generation is being processed concurrently, including the number of target parts and the cap.
   - Include characters, scene, duration, camera, effects, lighting, sound, and AI prompt for every shot.
   - Follow canonical `projectConfig.delivery.videoAspectRatio`, `projectConfig.visualStyle`, and `projectConfig.scriptLanguage`; read legacy `projectConfig.aspectRatio` only for compatibility. Do not silently default to `16:9`, `9:16`, Chinese, or any local style.
   - Immediately use the returned `storyboardReview` to check source-dialogue retention and Chinese per-shot dialogue timing. If it reports candidates, follow `references/storyboard-dialogue-repair.md` and stop before state planning or grouping until the user confirms a safe field-level repair or chooses regeneration.

4. Storyboard-derived state planning.
   - Use storyboard JSON for character state/costume changes, wardrobe records, storyboard missing-asset review, and group-specific reference binding.
   - Do not create wardrobe JSON from source screenplay alone.

5. Grouping.
   - Group standard storyboards with `scripts/generate-storyboard-groups.mjs --project-root <project> --episode <n>`.
   - When multiple episodes or parts need AI grouping, run `scripts/generate-storyboard-groups.mjs --project-root <project> --episodes <list-or-range> --concurrency 15` and tell the user that grouping is running concurrently.
   - Write grouping plans, confirmation state, and video prompts using the Grouping Prompt Contract paths.
   - When multiple video-prompt files need construction or refresh, run `scripts/build-video-group-prompts.mjs` jobs with a maximum concurrency of 15 and tell the user that video-prompt construction is running concurrently.
   - Build each `group_prompt` from the confirmed group shots plus project config, including aspect ratio, visual style, and script-language constraints.

6. Production plan confirmation.
   - Select image, video, and conditional audio models from `shotfun-core/references/model-catalog.md`, using the confirmed image model or current-catalog `gpt-image2` for image tasks unless the user explicitly requests another catalog-backed image model; submit image tasks through `scripts/generate-asset-image.mjs`, and pass `--confirmed-model` only when the user explicitly confirmed a non-default image model.
   - If the selected group-video model is SD 2.0 and audio can be handled in-video, omit any separate audio/TTS row from the user-facing main plan; do not place `single` TTS inside paid main stages.
   - If TTS may still be useful for exact VO or branded narrator control, list it separately as the optional step `单独配音` and require explicit user confirmation before submitting it.
   - In 短剧短片快速模式, the one-shot fast-mode confirmation may satisfy this gate when it includes the confirmed aspect ratio, visual style, video resolution/model, asset-image model, character reference videos, complete workflow chain, estimated/authorized credit scope, and explicit user authorization.
   - Use the Chinese user-facing step names `画面参考图`, `角色参考视频`, `正片视频生成`, and `加字和合成成片` when presenting the plan to Chinese users.
   - Write `steps/production-plan.json` with stage purpose, selected model, model comparison rows, expected effect, count, estimated credits, cost/quality tradeoffs, and risks.
   - Show the plan summary to the user and wait for explicit confirmation before any paid ShotFun task.

7. Reference assets.
   - Generate and check all recurring character images, character states, scenes, and key props needed by the episode or batch.
   - Treat this as one full asset-readiness stage in the forward flow: character main/reference image, character turnaround / multi-view image, character reference video, extracted/confirmed character audio, scene image, prop image, and any real wardrobe image in scope should all be generated, reused, explicitly skipped, or reported as blocked. Missing character turnarounds, character reference videos, or extracted character audio are not hard blockers after the user skips them or generation fails.
   - Generate or accept character reference videos for characters in the selected video scope when the user wants the full chain, extract clean audio from them, and update the voice mapping before rebuilding video prompts. When multiple characters are missing reference videos, run `scripts/generate-character-reference-videos.mjs --project-root <project> --concurrency 50` and tell the user the role-reference-video queue is running concurrently.
   - Record URLs, local paths, reference-video paths, extracted audio paths, and QA status in the manifest.

8. Video generation.
   - Immediately generate the requested first video batch after reference-image QA and applicable non-optional gates pass; use character reference videos/audio when present, but do not require them after the user skips them or generation fails.
   - Submit one ShotFun task per group with only relevant references.
   - Use a maximum concurrency of 50 for group video task submission and polling unless the confirmed plan says otherwise.
   - Poll, retry safe failures, download outputs, and update the manifest.

9. Final assembly and subtitles.
   - When the requested scope is a finished episode/drama/video, run the Final Assembly And Subtitle Gate after all required group videos are local.
   - Write the subtitle file and final subtitle-burned video under `合成/`, then update the manifest/workbench state with those visible paths.

10. Handoff.
    - Report storyboard files, pending storyboard-derived new assets, pending suggested wardrobe work, visible grouping plan files, visible video prompt files, manifest path, reference image count, character reference video count, group video count, failed groups if any, local video directory, and final subtitle/final video paths when final assembly was requested.

## Artifacts

Expected deliverables:

- standard storyboard files
- grouped storyboard files produced from `prompts/分镜分组提示词.txt`
- `视频片段/分组方案/EPXX 视频分组方案.json` prompt-shaped grouping plans
- `视频片段/分组方案/分组确认记录.json` user-visible confirmation state
- `视频片段/视频提示词/EPXX 视频提示词.json` per-EP group video prompts
- reference image asset pack
- character reference videos and extracted voice mapping
- key prop extraction JSON
- group-to-reference mapping
- video outputs for requested groups
- subtitle files for final assemblies
- final subtitle-burned videos under `合成/EPXX/EPXX.mp4` when finished-video delivery was requested
- run-level `manifest.json`
- QA notes for image checks, storyboard checks, and video status

Recommended run layout:

```text
shotfun-output/projects/<project-slug>/runs/<run-id>/
  manifest.json
  steps/
  logs/
  references/
  storyboards/
  videos/
  final/
```

## Checkpoints

- Ask for the screenplay path/text if none is available.
- If a likely matching historical run exists, ask whether to continue that run or create a new run before using any historical artifact.
- Before a new run, ask for missing project config: aspect ratio, visual style, and script language.
- When the inferred goal is complete-drama or finished-video delivery, pass the ShotFun Model Catalog Gate, then ask for the正片 video model and resolution in that same early config question. Do not defer catalog-backed model selection until video generation is about to start.
- After any script intake or append, count the visible EP parts and give the subagent assessment immediately. If EP count is greater than 5, recommend parallel subagents; if EP count is 5 or fewer, say the ordinary path is sufficient unless the user wants parallelism.
- Ask only for other missing information that affects cost, model, resolution, or target range.
- Always show the production plan confirmation summary before any real ShotFun image, video, or audio generation, even if the user has already said they want video generation.
- If the inferred goal is to go from screenplay directly to final video, ask whether to enable 短剧短片快速模式 and confirm画幅、画风、catalog-backed 视频模型、视频分辨率、视频价格差异、catalog-backed 资产图生图模型（未确认时明确使用当前 catalog 的 `gpt-image2`）、角色参考视频、剧中语言 if missing, and blanket credit authorization before starting.
- In ordinary mode, keep the user in the asset-readiness phase until required character main images, scene images, prop images, and any real wardrobe images in scope are complete, reused, skipped by explicit user choice, ignored, or reported as blocked. After character main images are ready, proactively move into character turnarounds and character reference videos to lock visual identity and voice/timbre as the normal forward chain. Missing character turnarounds, reference videos, or extracted character audio must not hard-block storyboard generation, grouping, video-prompt construction, or group-video generation when the user skips them or generation fails, but the user-facing reply must still list those missing items before continuing.
- Production plan confirmation must include the already-confirmed project config; if the config changes, regenerate affected prompts and reconfirm the plan.
- The production plan must compare model choices per stage by expected effect and estimated price; do not bury the quality-first client model in an alternatives paragraph.
- 中文用户看到的生产计划必须使用中文步骤名和中文列名，不能在聊天中暴露 `audio_or_tts` 或 `local_post` 这类内部字段。
- For ordinary client-facing 短剧短片工作流 work, choose the main reference-image and group-video plan from the current `shotfun-core` catalog using quality-first defaults; for image tasks specifically, use the confirmed image model or current-catalog `gpt-image2`, submit through `scripts/generate-asset-image.mjs`, and never rely on the lower-level service default. Historical examples must be verified in the catalog before they appear in a user-facing plan. Cheaper models belong in budget/draft comparison rows when they are currently available.
- Do not include a separate audio/TTS row in the selected main plan when SD/Seedance audio-video generation is selected and sufficient for the screenplay's audio needs.
- If the user asks to generate video with a premium model or batch cost, include the premium model and alternatives in the production plan and wait for explicit confirmation.
- Before video generation, do a visible checklist: no unprocessed storyboard new assets remain, no unprocessed suggested wardrobe work remains, no selected storyboard EP has suspiciously short total duration or unresolved dialogue-retention risk, required character main/reference images exist when needed by the selected prompts, required scene and prop reference images exist when those assets are not explicitly skipped, required wardrobe-state images exist where real wardrobe records are in scope, available character turnarounds/reference videos/extracted audio have been used, group mapping passes, and per-request media limits pass. If character turnarounds/reference videos/audio are missing, list the affected角色 and state that this is a non-blocking workbench-style warning, not a hard blocker after explicit skip/continue confirmation. If a group has more than 3 character reference videos, note which lower-frequency roles were submitted as still image plus voice audio; if character reference videos/audio are absent because the user skipped them or generation failed, continue with available references.
- After reference-image QA and applicable non-optional gates pass, do not stop for another confirmation if the already-confirmed production plan still matches the actual model, count, resolution, and estimated cost; proceed into video generation. If any paid stage changes, update the plan and ask again.
- When the user requested final finished output, do not stop after group-video generation. Run final assembly with subtitles, store the subtitle file and burned-in final MP4 under `合成/`, and include those paths plus ffprobe/subtitle checks in the completion reply.

## Limitations

- Reference images improve continuity but do not guarantee perfect identity lock across every generated video.
- Video outputs may still need human visual review and selective regeneration.

## Adding Related Skill Packages

`drama-gen/` is the reference layout for a workflow skill folder. Put workflow-owned material directly under the skill root:

```text
agent-skills/<skill-name>/
  SKILL.md
  agents/
  docs/
  prompts/
  references/
    README.md
    project-structure.md
    schemas/
  scripts/
  examples/
```

Keep workflow-level rules in the skill package and project-instance state in the user's project folder. The package should explain the workflow, selection trigger, boundaries, inputs, outputs, confirmation gates, and resume behavior. The project structure reference should explain visible user folders, `.shotfun/` internals, workbench grouping, and legacy compatibility.

For Claw workbench support, define the project file semantics clearly enough that `.shotfun/workbench.json` can group files by stable section ids, `pathPrefixes`, `namePatterns`, or `keywords`. Agents must keep chat progress reflected in project files by updating visible outputs plus `.shotfun/artifacts.json`, `.shotfun/runs/`, `.shotfun/agent_context.md`, and `.shotfun/workbench.json` when the workbench mapping changes.
