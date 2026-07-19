# 短剧短片工作流 Project Structure Contract

Contract id: `drama-project-structure/v1`

This reference defines the canonical local folder structure for ShotFun 短剧短片工作流 projects. It is workflow-level knowledge: every project instance may point to this contract from `.shotfun/project_manifest.json` and `.shotfun/agent_context.md`, while this file remains the shared source of truth for what each folder means.

User-facing wording rule: the internal skill id and package path may remain `drama-gen` in machine-readable files, but ordinary replies to the user should call this the `短剧短片工作流` or `当前短剧短片项目`. Do not expose `drama-gen`, `Drama Gen`, internal package paths, or mixed wording such as `当前短剧短片项目的 drama-gen 工作流` unless the user explicitly asks for developer/debug details.

## Read Order

When an Agent works inside a 短剧短片工作流 project, use this order:

1. Read the selected workflow skill: `drama-gen/SKILL.md`.
2. Read this reference: `drama-gen/references/project-structure.md`.
3. Read the project instance files if they exist:
   - `.shotfun/project_manifest.json`
   - `.shotfun/agent_context.md`
   - `.shotfun/project.json`

If the project instance files disagree with this reference, do not guess. Treat the project instance as the local state of that project, explain the mismatch, and ask before migrating or rewriting paths.

## Project Discovery Markers

New conversations can be assigned to the 短剧短片工作流 even when the ShotFun Claw project record has no project type. Before starting work in a no-history conversation, decide whether the current app project already contains a 短剧短片 project root by reading project files, not by trusting the app project name.

A directory is a 短剧短片 project root when one of these marker files declares this workflow:

- `.shotfun/project.json`
- `project.json`
- `.shotfun/project_manifest.json`

The marker JSON may declare the workflow through fields such as `workflowSkillPath`, `workflow.skillPath`, `workflow.skill_path`, `skillPath`, `projectType`, `kind`, `type`, `workflow.id`, `workflow.name`, or `workflow.displayName`. Treat values such as `drama-gen`, `short-drama-gen`, `短剧短片`, `短剧短片工作流`, or this contract id (`drama-project-structure/v1`) as positive evidence. Visible folders such as `剧本/`, `资产/`, `分镜/`, or `视频片段/` are useful supporting evidence, but folder names alone are not authoritative.

Discovery order:

1. Check the current workspace/project root first.
2. If no marker is found there, check user-created child folders under the current root. Skip dependency, build, cache, and VCS folders such as `node_modules/`, `.git/`, `dist/`, `build/`, `target/`, `vendor/`, `logs/`, `cache/`, `shotfun-output/`, and raw `output/`.
3. If a child folder contains the marker, that child folder is the 短剧短片 project root; do not silently treat the parent as the production root.
4. If more than one candidate is found, ask the user which existing 短剧短片 to continue before reading, migrating, or writing production artifacts.

One ShotFun Claw project should contain one 短剧短片 title. If discovery finds an existing 短剧短片 project root and the user wants to create a different drama title, do not create another sibling 短剧短片 root in the same app project. Tell the user to create a new ShotFun Claw project for the new drama title.

## User-Visible Folders

These folders are the project structure the user should understand and see in the app's project file sidebar. They should match the folders the user sees in their own computer file browser.

```text
剧本/
  原剧本/
资产/
  角色/
    多视图/
    视频参考/
      thumbnails/
    音色/
  旁白/
    音色/
  场景/
  道具/
  换装/
分镜/
视频片段/
  分组方案/
  视频提示词/
  视频/
    history/
补镜头/
自由生成/
  YYYY-MM-DD-HH/
    图片/
    文本/
    视频/
    音频/
合成/
  字幕/
封面/
```

| Folder            | Meaning                                                                                                                                                              | Write policy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `剧本/`           | Visible production screenplay parts for the 短剧短片工作流 project.                                                                                                  | Store `.txt` split files named `EP01.txt`, `EP02.txt`, etc. directly under this folder. Do not put a space between `EP` and the number in filenames or workbench labels. These files are the per-episode production source for storyboard, grouping, video prompts, video generation, supplements, and merge work.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `剧本/原剧本/`    | User-provided original screenplay files for the project.                                                                                                             | Preserve the user's original `.txt` / `.doc` / `.docx` file format when practical. Multiple source files are allowed and should match the files or append batches the user provided. Do not convert uploaded documents to Markdown just for intake. Asset extraction and re-identification read all source files here as the full screenplay context.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `资产/角色/`      | Character definitions, character reference images, multi-view references, and video references.                                                                      | Store definitions at `资产/角色/角色定义.json`; generated references should stay under the relevant character subfolder when practical. Character reference videos belong under `资产/角色/视频参考/`, with optional thumbnails under `资产/角色/视频参考/thumbnails/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `资产/角色/音色/` | Confirmed character voice files and the optional voice mapping JSON.                                                                                                 | This folder may exist in a new project, but `character_voice_mapping.json` should not. Create the mapping only after at least one character voice is confirmed from an uploaded voice file or a reference video audio track.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `资产/旁白/音色/` | Confirmed voice-only narrator audio for a recurring story narrator.                                                                                                  | Use this only when the source story has an explicit narrator such as `旁白`, `narrator`, `voiceover`, or `vo` with spoken `voice_content`. Store the uploaded or generated narrator voice-reference audio here and record it in `narrator_voice_mapping.json`. Do not put narrator voices in character definitions or require narrator images/videos.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `资产/场景/`      | Scene definitions, environment references, and reusable scene assets.                                                                                                | Store definitions at `资产/场景/场景定义.json`; generated scene images are reusable assets and must be flat files directly under `资产/场景/`, named from the matching definition record's `name`, such as `资产/场景/医馆后室.png`. Do not create `EPXX/` folders for scene images.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `资产/道具/`      | Plot-bearing prop definitions, references, and generated prop assets.                                                                                                | Store definitions at `资产/道具/道具定义.json`; generated prop images are reusable assets and must be flat files directly under `资产/道具/`, named from the matching definition record's `name`, such as `资产/道具/铜铃.png`. Only create references for props that matter visually or narratively.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `资产/换装/`      | Character costume-state changes and wardrobe references.                                                                                                             | This folder starts empty. Create `资产/换装/EP01_换装.json`, `EP02_换装.json`, etc. only after the matching canonical `分镜/storyboard-EPXX.json` exists and the per-episode storyboard analysis finds an actual costume-state change or needs an explicit default-clothing reuse record for a storyboard-flagged range. Legacy `分镜/EPXX.json` files may be read for older projects only; do not create wardrobe files from source scripts alone. Do not create placeholder, empty, or example wardrobe JSON files before storyboard generation. Wardrobe JSON is the definition record; generated wardrobe images belong under the same folder tree but should be written as real image files, not empty JSON stubs.                                                                                                                                                                                             |
| `分镜/`           | Standard storyboard JSON files.                                                                                                                                      | Store one episode per canonical file, such as `分镜/storyboard-EP01.json`. Storyboard JSON files must be produced by the ShotFun storyboard task through `drama-gen/scripts/generate-storyboards.mjs`; do not synthesize or hand-write storyboard shot lists locally from agent reasoning. After generation, keep canonical, scoped, and legacy storyboard JSON read-only for ordinary edits: duration/dialogue/action/camera/sound production adjustments belong in the matching `视频片段/视频提示词/EPXX 视频提示词.json`, and authoritative creative changes require backend storyboard regeneration. The only narrow edit exception is an explicitly confirmed dialogue-integrity repair under `storyboard-dialogue-repair.md`, limited to `voice_content`, necessary speaker/delivery metadata, and extending `duration`; every visual and unrelated field must remain unchanged. If the request cannot be submitted or verified, leave the storyboard missing and report the blocker instead of creating a fallback file. Do not also save the same episode as `分镜/EP01.json`; that filename is a read-only legacy fallback when loading older projects. Do not create `分镜/EP01/` just to hold one JSON file. |
| `视频片段/`       | User-visible video production area, including grouping plans, group prompts, generated clips, subtitle-cleaned clip replacements, and archived group-video versions. | Store grouping plans under `视频片段/分组方案/`, video prompts under `视频片段/视频提示词/`, and generated clips under `视频片段/视频/EPXX/`, such as `视频片段/视频/EP01/GROUP01_12s.mp4`. Use compact episode folders (`EP01`, `EP02`, ...), with no space between `EP` and the number. When regenerating a group or replacing a group clip after subtitle removal, move the old MP4 to `视频片段/视频/history/` before saving the new current clip, using the next unused versioned name such as `EP02_GROUP3_v1.mp4`, then `EP02_GROUP3_v2.mp4`. Legacy `视频片段/EPXX/` and `output/videos/` may be read only for compatibility. Do not store subtitle-removal outputs under `合成/`; they remain source clips for final assembly.                                                                                                                                                |
| `补镜头/`         | Supplemental shots, regeneration attempts, repairs, and their user-meaningful references.                                                                            | Group final supplement videos by compact episode folder, such as `补镜头/EP01/`, `补镜头/EP02/`, etc. Successful new supplement videos must be named with no space between the label and number: `补镜头1.mp4`, `补镜头2.mp4`, etc.; use the next number after existing `补镜头<number>` files. A same-number JSON sidecar such as `补镜头1.json` may stay beside the video to preserve prompt and traceability. Do not place source/reference/context videos or temporary generation files in this visible EP folder; preview artifacts may be retained only when needed for video preview.                                                                                                                                                                                                                                                                                           |
| `自由生成/`       | User-initiated free-form, stand-alone generation requests that do not belong to 短剧短片 assets, a video group, a supplement shot, or final assembly.                | Do not use this as a catch-all for all model or Agent outputs. For each stand-alone request, create or reuse `自由生成/YYYY-MM-DD-HH/` using local project time, then place files by media type under `图片/`, `文本/`, `视频/`, or `音频/`. Include both the user's relevant uploaded inputs and generated results for that stand-alone request.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `合成/`           | Final episode assembly outputs and delivery assets.                                                                                                                  | Group final videos by compact episode folder, such as `合成/EP01/EP01.mp4`. For finished-video delivery, this visible MP4 must be the subtitle-burned final output unless the user explicitly requested no subtitles. Store the matching subtitle file at `合成/字幕/EP01.srt` (and optional styled `EP01.ass`). New merge writes must copy or move the accepted final playable video to this visible path; legacy `output/merged_videos/` may be read only for compatibility. Keep intermediate concat lists, raw no-subtitle concat videos, scratch renders, and preview-only videos out of the user-visible `合成/EPXX/` folder; store them under `.shotfun/runs/` or another internal temporary path when retained. Shared audio may use `合成/音频/`. Store merge settings and traceability beside the episode output or in an index, including whether subtitles were burned in. |
| `封面/`           | Final cover images for episode or project delivery.                                                                                                                  | Store new cover results here as a top-level sibling of `剧本/`, `分镜/`, `视频片段/`, and `合成/`. The primary generated cover must use the project name as its filename, such as `封面/AAA.png` for project `AAA`; sanitize only filesystem-unsafe characters and do not translate or pinyin-convert the project name. Do not write new covers under `合成/封面/`; that old path may be read only for compatibility.                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Free Generation Folder Rules

`自由生成/` is a narrow user-facing bucket for free-form requests, not a general Agent output folder.

Use `自由生成/` only when all of these are true:

1. The user is asking for a stand-alone generation or experiment, such as a one-off video, image, audio, prompt, style test, or reference pack.
2. The request is not an approved 短剧短片 asset, not a character/scene/prop/wardrobe reference, not a storyboard file, not a specific video-group clip, not a supplement shot, and not a final assembly.
3. The uploaded inputs and generated results should stay together as the user's ad hoc request package.

Do not put these under `自由生成/`:

- model-generated screenplay, storyboard, grouping, video prompts, production-plan JSON, or other main workflow files;
- character, scene, prop, wardrobe, voice, or character reference-video assets;
- generated group videos for `视频片段/`;
- supplement-shot videos for `补镜头/`;
- final exports, subtitles, and delivery files for `合成/`;
- cover images for `封面/`;
- project-configuration support outputs such as the visual style gallery.

The canonical free-generation path shape is:

```text
自由生成/YYYY-MM-DD-HH/
  图片/
  文本/
  视频/
  音频/
```

Use the project/user local timezone and a 24-hour clock, for example `自由生成/2026-06-18-14/视频/`. The bucket is date plus hour, not a run id. If multiple stand-alone requests happen in the same hour, reuse the hour folder and distinguish files with readable names, task numbers, or safe suffixes.

Classify by the actual file media type:

- images and still references: `图片/`
- prompts, request notes, Markdown, JSON sidecars, text descriptions, and manifests for the stand-alone request: `文本/`
- generated or uploaded videos: `视频/`
- generated or uploaded audio: `音频/`

User attachments may still arrive first in `.shotfun/uploads/`; that is only the internal staging pool. Once the request is confirmed as stand-alone, copy or move the relevant user-provided files into the matching free-generation hour bucket and update artifact metadata when the project tracks it. If a file later becomes a confirmed 短剧短片 asset or clip reference, move or register it in the target canonical folder instead.

Legacy or helper outputs such as `自由生成/<runId>/images`, `自由生成/<runId>/videos`, `自由生成/image-*/`, and `assets/free_generation/` may be read for compatibility. New stand-alone writes should normalize accepted files into the date-hour media folders above.

## Character Voice Rules

`资产/角色/音色/character_voice_mapping.json` is a confirmed-result record, not a scaffold or placeholder. It answers: for this character, which voice source has the user or workflow actually confirmed?

Allowed new voice sources:

- `音色文件`: the user uploaded a validated `wav` or `mp3` file for that character. Duration must be 2-15 seconds and the single file should be no larger than 15 MB.
- `参考视频音色`: the character has a fixed-character reference video with audio. Extract the audio to `<角色名>_from_ref_video.wav` and write the mapping only after extraction succeeds.

The workbench character-card "上传参考音色" action appends an assistant guide that asks the user to upload a file for the named character. After that guide, wait for the audio attachment, then validate and store it as `音色文件`. Do not generate placeholder audio or create/update `character_voice_mapping.json` before the upload is present and valid.

Do not create empty entries for every role. Do not create the mapping because a folder exists, because asset images were generated, or because the project has no storyboard yet. If no character voice has been confirmed, leave the folder without `character_voice_mapping.json`.

When replacing a character's voice source, warn the user before deleting or invalidating the previous uploaded voice or reference-video voice. New writes should use `资产/角色/音色/character_voice_mapping.json`; legacy projects may be read from `assets/characters/voices/character_voice_mapping.json` or `assets/script/character_voice_mapping.json`.

Generated character reference videos are user-visible character assets, not ordinary free-generation results. A short user request like "为角色 X 生成参考视频" is enough context for the workflow to use the existing role definition, main/reference image, and three-view image, then apply the placement rules below. Character reference videos are always landscape `16:9`; do not inherit a vertical or otherwise different project delivery aspect ratio for this asset. The role main/reference image and three-view image must be submitted through the Seedance asset-whitelist flow, matching the legacy premium-pipeline role-reference-video step; do not submit human-looking local character images as ordinary direct URL references or with asset whitelist disabled. The video-generation prompt must ask for clean spoken voice only, with no subtitles, no BGM, no background music, no soundtrack, no music bed, and no added ambient music or sound effects that would interfere with extracting the character voice. If a ShotFun video task or legacy helper first downloads into a free-generation run folder, move or copy the approved final clip into `资产/角色/视频参考/<角色名>.mp4` before reporting completion. Only write `voice_source = "参考视频音色"` after the video has an audio stream and audio was extracted to `资产/角色/音色/<角色名>_from_ref_video.wav`.

When several characters need reference videos, run `drama-gen/scripts/generate-character-reference-videos.mjs --project-root <project> --concurrency 50` instead of hand-looping single-character commands. The wrapper is the real concurrent path for this stage: it queues independent character tasks with a maximum/default concurrency of 50, keeps Seedance asset whitelist mode for local portrait/turnaround images, saves completed videos under `资产/角色/视频参考/`, extracts audio, and updates `character_voice_mapping.json` after successful jobs. Before starting the queue, tell the user that character reference videos are being processed concurrently and include the queued count and 50-task cap.

Before any group video generation, every non-ignored character in the selected episode/group range must have a character reference video in `资产/角色/视频参考/`, extracted audio in `资产/角色/音色/`, and a confirmed `voice_source = "参考视频音色"` mapping entry. A portrait, three-view, or uploaded standalone voice file can help create the reference video, but does not replace the required character reference video for group-video submission.

## Narrator Voice Rules

A recurring narrator that drives the plot is a voice-only asset. It is not a character and must not be added to `资产/角色/角色定义.json`, generated as a character image, or forced through the character reference-video requirement.

When storyboard shots use `旁白`, `narrator`, `voiceover`, or `vo` as the speaker and contain non-empty `voice_content`, one confirmed narrator audio file is required before group video prompt construction and before group video generation.

Canonical storage:

```text
资产/旁白/音色/
  旁白.wav
  narrator_voice_mapping.json
```

The mapping shape is:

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

If the user uploads a narrator voice file, validate and store that single audio file here. If the user has no voice file, let them choose from the existing MiniMax voice catalog and generate one short narrator reference audio file; do not generate a full separate narration track unless the user explicitly asks for exact voiceover replacement or timing.

## Uploaded Reference Image Placement Rules

User-uploaded reference images should move from the upload pool into user-visible asset folders once the target asset is confirmed. Character references belong under `资产/角色/`, scene references under `资产/场景/`, prop references under `资产/道具/`, and wardrobe references under `资产/换装/`. `.shotfun/uploads/` is a staging area, not the final asset library.

If the current asset definition schema already records reference-image paths, update those fields after placement. If not, keep the definition schema stable and record the placement in `.shotfun/artifacts.json` or `.shotfun/agent_context.md`.

## Prompt-Shaped JSON Rules

For user-visible JSON generated from a 短剧短片工作流 prompt TXT, the prompt TXT owns the JSON structure. The Agent should not invent or preserve a separate visible schema in these files.

- ShotFun storyboard tasks submitted through `scripts/generate-storyboards.mjs` own storyboard JSON shape under `分镜/`.
- `drama-gen/scripts/identify-assets.mjs` owns base character, scene, and prop identification writes under `资产/角色/角色定义.json`, `资产/场景/场景定义.json`, and `资产/道具/道具定义.json`. It submits ShotFun backend task codes and records traces under `.shotfun/runs/asset_identification/`. Use it for initial asset recognition or explicit re-identification only.
- `drama-gen/scripts/process-new-assets.mjs` owns storyboard-discovered and user-specified new asset additions. It reads the relevant `prompts/添加角色提示词.txt`, `prompts/添加场景提示词.txt`, or `prompts/添加道具提示词.txt`, calls the text task, merges the returned object into the matching visible definition file through `write-prompt-owned-json.mjs`, and records run details under `.shotfun/runs/process_new_assets/`.
- `prompts/角色状态服装生成提示词.txt` owns wardrobe JSON shape under `资产/换装/EPXX_换装.json`.
- `prompts/分镜分组提示词.txt` owns the grouping-plan JSON shape under `视频片段/分组方案/`.

Store adapter metadata, legacy compatibility fields, audit details, project config snapshots, indexes, and recovery state in `.shotfun/`, not inside the prompt-shaped user-visible JSON.

Visible asset JSON must not be rewritten as a storyboard-analysis or workbench index. Base character, scene, and prop definitions are backend-owned and must keep the canonical top-level arrays `characters`, `scenes`, and `props`. Preserve backend record fields such as character `clothing` and scene `description`; do not require or synthesize old base-prompt fields such as character `full_body_front` / `full_body_back` / `full_body_side` or scene `status`.

Wardrobe definitions under `资产/换装/EPXX_换装.json` must keep the prompt-owned `character_wardrobe` array from `prompts/角色状态服装生成提示词.txt`. Do not use the legacy `characterWardrobe` wrapper, and do not store source storyboard paths, image generation manifests, task numbers, image URLs, or review status in this visible definition file.

Use the prompt-contract helper scripts when possible:

- `drama-gen/scripts/identify-assets.mjs --project-root <project> --kind all` is the required writer for backend-owned base asset definitions. It accepts optional `--kind character|scene|prop`, uses `character_design_new` / `set_design` / `prop_design` or the English task-code variants, and records task/payload hashes under `.shotfun/runs/asset_identification/`.
- `drama-gen/scripts/process-new-assets.mjs --project-root <project> --design --kind <character|scene|prop> --episode <n> --name <asset>` is the required writer for confirmed new assets found after storyboard generation. Use `--add-only` for confirmed add-only actions and no write flags for scan-only review. Do not use `identify-assets.mjs` for this path unless the user explicitly asks to re-identify assets.
- `drama-gen/scripts/build-asset-image-prompts.mjs --project-root <project> --asset-type character-main|character-turnaround|scene-image|prop-image|wardrobe-image --name <asset>` builds deterministic asset-image prompts from the current asset definitions, wardrobe definitions, and project visual style. Use it for both initially identified assets and storyboard-added assets so prompt text does not diverge by source.
- `drama-gen/scripts/write-prompt-owned-json.mjs --project-root <project> --output-path <visible-json> --prompt-file prompts/<prompt>.txt --payload-file <payload-json>` is the required writer for prompt-owned visible JSON. It accepts only prompt files mapped to the output contract, validates the payload, writes the visible file, and records prompt/payload hashes under `.shotfun/runs/prompt_json_writes/`.
- `drama-gen/scripts/validate-prompt-json-contracts.mjs --project-root <project> --require-prompt-trace` checks visible JSON containers and traces. For backend-owned base asset definitions, it only verifies the canonical top-level array/name shape plus a matching asset-identification trace; backend record fields are owned by the backend. Prompt-owned files such as wardrobe, grouping, and video prompts still use their prompt contracts.
- `drama-gen/scripts/migrate-visible-json-to-prompt-contract.mjs --project-root <project> --episode <n>` migrates old visible wrapper JSON into prompt-shaped visible JSON while backing up legacy fields under `.shotfun/runs/prompt_contract_migration/`.
- `drama-gen/scripts/generate-storyboard-groups.mjs --project-root <project> --episode <n>` generates validated grouping plans from existing storyboard JSON using `prompts/分镜分组提示词.txt`, writes `视频片段/分组方案/EPXX 视频分组方案.json`, records prompt trace, updates confirmation state, and mirrors `.shotfun/runs/scene_groups/video_group_partXX.json`.
- `drama-gen/scripts/build-video-group-prompts.mjs --project-root <project> --episode <n>` rebuilds `视频片段/视频提示词/EPXX 视频提示词.json` from the visible grouping plan, storyboard, project config, asset definitions, and real asset files.
- `drama-gen/scripts/generate-video-groups.mjs --project-root <project> --episode <n> --groups <list-or-range> --attempt <R> --wait` submits selected group-video tasks from the visible prompt file. It requires an explicit or project-configured delivery ratio from `projectConfig.delivery.videoAspectRatio` (legacy `aspectRatio` remains readable), never defaults a missing ratio to `16:9`, keeps asset-mode whitelisting, enforces the 9 image / 3 video / 3 audio / 15-second video+audio media limits, waits for terminal task results, verifies downloaded video dimensions, saves valid group clips under `视频片段/视频/EPXX/`, archives invalid-ratio clips under history, and records run/task/artifact state. A missing or invalid ratio stops before paid submission; a returned dimension mismatch fails that group without automatic paid retry. This wrapper is mandatory for new short-drama EP/GROUP video submissions. Video generation can run quietly for several minutes; do not treat `PENDING` or quiet output as completion, and do not submit a duplicate while the wrapper is still running. If it is unavailable, fails, times out, or cannot be verified, stop and report the blocker; do not call the lower-level ShotFun video CLI directly, and do not write an ad-hoc script that imports `generateVideo()`.

## Video Grouping Placement Rules

Grouping artifacts are user-facing production decisions, so their primary copies belong under `视频片段/`, not only under `.shotfun/runs/`.

- `视频片段/分组方案/EPXX 视频分组方案.json`: the prompt-shaped grouping plan for one EP/part. This file must match `prompts/分镜分组提示词.txt`, for example `{ "第一组": { "group": ["EP01_SC01"], "reason": "..." } }`. Do not add internal run-state fields to this file.
- `视频片段/分组方案/分组确认记录.json`: user-visible confirmation state for grouping plans.
- `视频片段/视频提示词/EPXX 视频提示词.json`: all video-generation prompts for that EP/part's groups. Each group stores the final `prompt`, `reference_asset_infos`, and `updated_at` needed by the video-generation step.
- `视频片段/视频/EPXX/GROUPNN_*.mp4`: generated group video clips for that EP. Create the `视频片段/视频/EPXX/` folder when the first clip for the EP is saved.
- `视频片段/视频/history/EPXX_GROUPY_vN.mp4`: archived current clips replaced during regeneration or subtitle removal. Before saving a new current clip for a group that already has a current MP4, move the old MP4 here using the next unused `vN` version. Preserve the video extension and never overwrite an existing history version.

Use compact episode names for visible files: `EP01 视频分组方案.json`, `EP02 视频分组方案.json`, `EP01 视频提示词.json`, and `EP02 视频提示词.json`.

`.shotfun/runs/scene_groups/`, `.shotfun/runs/video_groups/`, and `.shotfun/runs/video_group_confirmation.json` may keep richer machine-oriented mirrors for recovery, indexes, audits, legacy `video_group_partXX.json` / `video_group_prompt_partXX.json` compatibility, or app state, but they are not the only deliverables and should not be treated as the user's main files.

## Asset Image Generation Rules

The workbench "生成资产图" action appends an assistant guide that asks the user to confirm the target asset scope. The user may name a model, but if they do not, the Agent must use the image model already confirmed for the current project/run, or explicitly use current-catalog `gpt-image2` when no image model has been confirmed. Do not rely on the lower-level `text-to-image` default model, even when the lower-level schema default is `nano2`; submit single asset, wardrobe, cover, and regeneration image tasks through `scripts/generate-asset-image.mjs --output-path <path> --wait` so the workflow-level model policy is enforced in code and the local output file exists before completion. For multiple asset images, use `scripts/batch-generate-asset-images.mjs`; do not bypass the wrapper by importing `shotfun-core/scripts/services/text-to-image-service.js`, calling `generateImage()` from ad-hoc scripts, or writing inline Node loops / project-specific queue scripts. The lower-level service rejects direct short-drama asset-image calls that bypass the wrapper. If the user explicitly confirms a non-default catalog-backed model, pass `--confirmed-model`; otherwise the wrapper rejects non-default model keys. After the scope and paid generation are authorized, generate images for the specified assets, or for all assets that are still missing images when no specific asset is named.

Asset-image generation follows the legacy premium-pipeline reference-asset contract: submit image tasks as landscape `16:9` at `2560 x 1440`, regardless of the project's final video delivery aspect ratio. Existing `16:9` asset images are correct even when the final video is `9:16`; do not mark them as mismatched or regenerate them just to match the delivery aspect ratio. Character main/reference image prompts must be built with `scripts/build-character-main-image-prompts.mjs --project-root <project> --character <name>`; character turnaround, scene image, prop image, and wardrobe image prompts must be built with `scripts/build-asset-image-prompts.mjs --project-root <project> --asset-type character-turnaround|scene-image|prop-image|wardrobe-image --name <name>`. Use the returned prompt text from the current stdout JSON as the natural-language prompt; do not read older `.shotfun/runs/asset_image_prompts/*.json` files as the prompt source. Pass the returned `imageModel`, honor `referencePath` when present, and submit through `scripts/batch-generate-asset-images.mjs` for batches or `scripts/generate-asset-image.mjs --output-path <path> --wait` for a single item. These wrappers enforce the request geometry (`aspect_ratio = "16:9"`, `width = 2560`, `height = 1440`) or CLI equivalents, and single-item output-path submissions must wait for the local file before reporting completion. Do not add the geometry text to the prompt itself.

Write generated asset images into the user-visible asset folders:

- character main/reference images under `资产/角色/`;
- character turnaround / multi-view images under `资产/角色/多视图/`;
- scene images under `资产/场景/<definition.name>.<ext>` as flat files, using the exact user-facing `name` from `资产/场景/场景定义.json` for the basename;
- prop images under `资产/道具/<definition.name>.<ext>` as flat files, using the exact user-facing `name` from `资产/道具/道具定义.json` for the basename;
- wardrobe-state images under `资产/换装/` only for real wardrobe records that already exist.

For scene and prop images, do not transliterate, translate, slugify, or replace the visible Chinese `name` with an English filename. If the name contains a path separator or filesystem-reserved character, replace only that unsafe character with `_` while keeping the readable name. After each generated scene or prop image is saved, update the matching definition record's existing image path field pattern, such as `imagePath`, `image_path`, `assetPath`, or `asset_path`, so the workbench does not have to infer completion from a filename alone.

If an older project already has scene or prop images saved under an EP folder or with an English/slug filename, treat that as a compatibility source, not the canonical location. When the image can be confidently matched to a definition record, move or copy it into the flat canonical path based on the record's `name`, update the definition's image path field, and avoid regenerating the same asset.

Batch asset-image generation should run through `scripts/batch-generate-asset-images.mjs --project-root <project> --asset-type base --missing-only --concurrency 30` for the confirmation-first forward asset phase, unless the user requested a narrower typed scope. The wrapper runs independent image tasks with maximum concurrency 30, records plan/result files under `.shotfun/runs/asset_image_batches/`, and marks an item complete only when the expected local image file exists. If it reports `pendingCount > 0`, `failedCount > 0`, or `ok: false`, report the unfinished items instead of pretending the full batch succeeded. Character turnaround generation is dependent per character: do not submit a character's turnaround task until that character's main image exists locally or the same batch has successfully generated it. Scene/prop failures must not block turnaround or character reference-video work for characters whose main images exist. If a character main image fails, leave only that character's turnaround blocked and report why. Wardrobe images follow the same queue rules, but only for already-confirmed wardrobe JSON records. Use `--asset-type production-base` only when the user has already approved skipping the main-image confirmation pause.

For the confirmation-first forward path, run the base image batch first, show character main images to the user, then continue after explicit confirmation with `scripts/continue-character-production-assets.mjs --project-root <project> --confirm-all-existing-main-images` or `--confirm <角色名列表>`. The continuation wrapper writes `资产/角色/角色主图确认记录.json`, registers its path and usage under `.shotfun/project_manifest.json.scripts["continue-character-production-assets"]`, writes run state under `.shotfun/runs/character_production_assets/`, generates turnarounds for confirmed characters, and then runs character reference videos/audio. If the user says the main images are OK, the Agent must run this continuation wrapper directly; do not ask the user to choose the next command.

The full asset-readiness phase is larger than asset images alone. After image generation, keep the workflow in asset processing until the selected scope has character main images, character turnaround / multi-view images, character reference videos, extracted or confirmed character audio, scene images, prop images, and real wardrobe images when wardrobe records exist. If any required piece is missing, regenerate, link, skip by explicit user choice, or report the blocker before directing the user to group-video work.

Asset image generation must not create placeholder wardrobe JSON, overwrite existing images without confirmation, or create/update `资产/角色/音色/character_voice_mapping.json`.

When image generation is started from "处理新资产", first make sure each selected candidate has been added to the matching definition file. Supported image actions are character main image, character turnaround / multi-view image, scene image, prop image, and wardrobe image. Use the same explicit image-model rule and maximum concurrency 30 queue as the normal "生成资产图" action, and keep the same dependency rule: character turnarounds and wardrobe images must wait for a character reference image, whether the reference already existed or was generated earlier in the same batch. Character main images for storyboard-added characters must be built through `scripts/build-character-main-image-prompts.mjs --project-root <project> --character <name>` exactly like initially identified characters. Character turnarounds, scene images, prop images, and wardrobe images for storyboard-added assets must be built through `scripts/build-asset-image-prompts.mjs --project-root <project> --asset-type character-turnaround|scene-image|prop-image|wardrobe-image --name <name>` exactly like initially identified assets; do not hand-write shorter prompts for storyboard-added assets.

## User-Specified Asset Addition Rules

When the user asks to add a named character, scene, or prop to the project, write only the relevant definition JSON unless the user separately confirms image or video generation. The user-selected script part is part of the durable provenance for the definition: store it in the existing schema if there is a suitable field such as `source_part`, `sourceScriptPart`, `script_part`, `part`, `sceneNumbers`, or notes/provenance metadata. If the current schema has no such field, preserve the schema and record the provenance in `.shotfun/artifacts.json` or `.shotfun/agent_context.md`.

For new writes, prefer these definition paths:

- `资产/角色/角色定义.json`
- `资产/场景/场景定义.json`
- `资产/道具/道具定义.json`

Legacy projects may still read `assets/script/step1_out.json`, `assets/scene/`, `assets/scenes/`, `assets/env/`, `assets/props/`, or `assets/prop/` for compatibility, but user-specified new definitions should be saved into the canonical visible folders unless the user confirms a migration exception.

## Asset Re-identification Behavior

When the workbench or agent asks to `重新识别资产` / `re-identify assets` for an existing project, run `drama-gen/scripts/identify-assets.mjs --project-root <project> --kind all`. Treat the current definitions as the preserved baseline; the script appends only genuinely new same-kind assets found in the script context and writes the required asset-identification trace. Do not overwrite same-name records unless the user explicitly requests replacement or a targeted edit.

## Storyboard New Asset Review State

The "处理新资产" review flow can ignore candidates without deleting them from storyboard JSON. Store durable ignores in `.shotfun/runs/storyboard_missing_reference_ignores.json`:

```json
{
  "character": ["资产名"],
  "scene": ["资产名"],
  "prop": ["资产名"]
}
```

The ignore map is project state, not a user-visible asset definition. It should suppress future missing-asset prompts for the same candidate until the user clears the ignore or adds the asset. It also applies to video prompt construction, reference-image QA, character-reference-video QA, and video generation checks: ignored storyboard-only candidates are intentionally skipped and must not block group video generation because they lack an asset definition, image, or character reference video. If a legacy project already has `assets/script/storyboard_missing_reference_ignores.json`, read and merge it before writing the canonical `.shotfun/runs/` file. Do not treat ignored candidates as deleted storyboard references; keep them in storyboard payloads as story context, but do not queue them for asset images or add them to `reference_asset_infos`.

## Storyboard, Grouping, And Prompt-Build Concurrency

Standard storyboard generation, AI storyboard grouping, and group video-prompt construction are independent by episode/part after their prerequisites are ready. For multi-episode or multi-part work:

- standard storyboard prompt-generation tasks should run with maximum concurrency 15;
- AI grouping prompt tasks should run through `scripts/generate-storyboard-groups.mjs --project-root <project> --episodes <list-or-range> --concurrency 15`;
- `scripts/build-video-group-prompts.mjs --project-root <project> --episodes <list-or-range> --concurrency 15` or `--all-existing --concurrency 15` should be used for true concurrent prompt construction. Batch mode runs one worker process per episode with maximum concurrency 15, with one writer per `EPXX 视频提示词.json` file.
- character reference video tasks should run through `scripts/generate-character-reference-videos.mjs --project-root <project> --concurrency 50`; this is the true concurrent wrapper for the role-reference-video stage and matches the group-video concurrency cap.

Before starting any of these bounded queues, tell the user in product-facing language that the step is being processed concurrently, including the target count and concurrency cap. Keep dependencies strict: grouping waits for the matching storyboard, and video-prompt construction waits for a valid grouping plan plus the matching storyboard and asset state. Durable artifacts must still be written to the canonical visible folders for each completed episode/part.

## Video Generation Readiness Gate

Before submitting any group video task, read the source storyboard and grouping plan for the selected groups and build the dependency set from real shot content, not only from the current video-prompt references. For every non-ignored dependency:

- character: require a usable character main/reference image, a usable character turnaround / multi-view image, plus a character reference video with extracted audio and confirmed mapping as defined in Character Voice Rules;
- wardrobe: when the current shot uses a real wardrobe-state record, require a usable wardrobe image under `资产/换装/` or an explicitly linked/reused wardrobe reference;
- narrator: if the selected storyboard shots contain narrator `voice_content`, require one confirmed narrator audio file under `资产/旁白/音色/` or in `narrator_voice_mapping.json`; do not require a narrator image or character reference video;
- scene: require a usable scene reference image under `资产/场景/` or a clearly linked uploaded scene reference;
- prop: require a usable prop reference image under `资产/道具/` or a clearly linked uploaded prop reference.

If any required reference image or character reference video is missing, stop before group-video submission. Generate, link, or ask the user to process/ignore the missing asset first, then rebuild or update the affected `视频片段/视频提示词/EPXX 视频提示词.json` before submitting videos.

Group video generation must run through `scripts/generate-video-groups.mjs --wait`, which submits independent selected group tasks with maximum concurrency 50, waits for terminal task results, saves the local MP4 files, and refills the queue as each task completes, unless the user, provider, or current confirmed production plan explicitly requires a lower limit. If that wrapper is unavailable, fails, or cannot be verified, stop and report the blocker; do not fall back to `shotfun-core/scripts/cli/video-generate.js` or an ad-hoc script that imports `generateVideo()`.

SD 2.0 / Seedance 2.0 group-video requests may attach at most 3 video references, 3 audio references, and 9 image references, and the submitted video+audio references must not exceed 15 seconds total. This does not remove the requirement that every non-ignored character has a reference video asset; it only limits which reference videos are attached to a single group request. When more than 3 characters in one group have character reference videos, rank those characters by how many source storyboard shots they appear in within that group, keep the highest-frequency character reference videos that fit the attachment and 15-second media-duration budgets, and demote lower-frequency roles to their best still image reference plus extracted character voice audio when still-image/audio slots and media-duration budget remain. The still-image fallback order is wardrobe image, character three-view, main/reference image, then handdraw/reference image. If a narrator audio reference is required, keep it within the 3 audio slots before ranking optional character audio; if more than 3 audio references remain, keep audio for the highest-frequency roles first.

## Support Output Folder

`shotfun-output/` is a standalone support-output area for generated chooser, review, or diagnostic surfaces that help configure the project but are not production materials. It is not part of the main episode pipeline and should not be folded into `自由生成/`.

| Folder                                           | Meaning                                                                                                                  | Write policy                                                                                                                                                                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shotfun-output/drama-gen/visual-style-gallery/` | Local visual style gallery generated for project configuration, including `visual-style-gallery.html` and `styles.json`. | Use this folder, or a user-specified output directory, when the user asks to browse 短剧短片工作流 visual styles. Do not write the visual style gallery under `自由生成/`; users read `自由生成/` as free image/video generation output. |

## Internal Folder

`.shotfun/` is internal. The app's ordinary project file browser should hide it from users unless a developer/debug surface explicitly asks to inspect it.

It is internal machine state, not user-facing project content. Ordinary chat replies, progress summaries, final answers, and workbench guidance should not mention `.shotfun/` paths, internal skill ids, or workflow package paths. When a response needs to describe an internal sync, use product-level wording such as `项目状态已同步`, `工作台状态已更新`, or `已记录处理结果`, or name only user-visible folders.

Recommended internal structure:

```text
.shotfun/
  project.json
  project_config.json
  project_manifest.json
  agent_context.md
  artifacts.json
  workbench.json
  workbench-history/
  uploads/
  runs/
  logs/
  db/
  cache/
  tmp/
```

| Folder or file                                                  | Meaning                                                                                                                                                                                                          |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.shotfun/project.json`                                         | Machine-readable project metadata, path aliases, workflow binding, and canonical current project config, including `projectConfig.delivery.videoAspectRatio`, `projectConfig.assetImage`, `projectConfig.visualStyle`, and `projectConfig.scriptLanguage`. |
| `.shotfun/project_config.json` / `.shotfun/project-config.json` | Legacy or compatibility project-config aliases. Read them when present. For new writes, prefer `.shotfun/project.json.projectConfig` unless one of these files already exists and must be kept in sync.          |
| `.shotfun/project_manifest.json`                                | Machine-readable project contract summary: project type, workflow, contract id, visible folders, and internal folders.                                                                                           |
| `.shotfun/agent_context.md`                                     | Short project-instance note for Agents. It should point back to this reference and record project-specific state, not duplicate the full contract.                                                               |
| `.shotfun/artifacts.json`                                       | Artifact index used by the app and Agent.                                                                                                                                                                        |
| `.shotfun/workbench.json`                                       | Workbench layout and semantic grouping definition.                                                                                                                                                               |
| `.shotfun/workbench-history/`                                   | Backups of previous workbench definitions.                                                                                                                                                                       |
| `.shotfun/uploads/`                                             | User upload pool and upload index.                                                                                                                                                                               |
| `.shotfun/runs/`                                                | Recoverable run state, intermediate confirmations, indexes, and machine-oriented pipeline data.                                                                                                                  |
| `.shotfun/runs/json_recovery/`                                  | Raw malformed model responses, extracted candidates, validated repair candidates, risk/validation reports, and backups created by the registered JSON recovery flow. Never expose these large internal payloads as ordinary project content.                                  |
| `.shotfun/runs/storyboard_missing_reference_ignores.json`       | Durable ignore map for storyboard candidates that the user chose not to add while processing new assets.                                                                                                         |
| `.shotfun/logs/`                                                | Logs.                                                                                                                                                                                                            |
| `.shotfun/db/`                                                  | Local indexes or databases.                                                                                                                                                                                      |
| `.shotfun/cache/`                                               | Cache.                                                                                                                                                                                                           |
| `.shotfun/tmp/`                                                 | Temporary files.                                                                                                                                                                                                 |

## Workbench Contract And Progress Sync

The 短剧短片工作流 workbench is a semantic view over the project folder. It is not a replacement for real files, and it is not a chat-only progress panel. It stays correct only when the Agent writes both user-visible artifacts and machine-readable `.shotfun` state.

Workbench rules:

- `.shotfun/workbench.json` defines the workbench title, built-in sections, custom sections, `pathPrefixes`, `namePatterns`, `keywords`, and `historyDir`.
- Built-in 短剧短片工作流 sections should keep stable ids so the app can reuse the default renderer.
- Visible folders such as `剧本/`, `资产/`, `分镜/`, `视频片段/`, `补镜头/`, `自由生成/`, and `合成/` are the user's project surface. `.shotfun/` stores metadata, run state, indexes, uploads, and workbench definitions.
- When a chat step creates or changes a screenplay, asset, group, video, supplement, free-generation result, or final composition, write the real artifact first, then update the matching `.shotfun` index or run file. Storyboards are the exception: create or regenerate them only through the registered ShotFun storyboard task. The only local update allowed on an existing storyboard is an explicitly confirmed, allowlisted dialogue-integrity repair under `storyboard-dialogue-repair.md`.
- Register generated or imported artifacts in `.shotfun/artifacts.json` when the app or later Agents need to reuse, preview, or resume them.
- Update `.shotfun/agent_context.md` when the durable project status changes, such as selected config, current episode, latest confirmed group range, blocked step, or handoff note.
- Update `.shotfun/workbench.json` only when the workbench grouping, custom sections, or matching rules change. Keep backups under `.shotfun/workbench-history/` when replacing a previous custom definition.
- Do not report a workbench update as complete if the latest progress exists only in chat text.

## Agent Write Rules

- Write new user-facing 短剧短片工作流 outputs to the canonical Chinese folders above.
- Write project-configuration support outputs such as the visual style gallery to `shotfun-output/drama-gen/visual-style-gallery/`, not to `自由生成/`.
- When reporting any user-facing project text, image, audio, video, JSON, or HTML file in chat, format it as a clickable Markdown link such as `[剧本/EP01.txt](剧本/EP01.txt)` or `[视频片段/成片/EP01.mp4](视频片段/成片/EP01.mp4)`. Do not rely on plain paths like `剧本/EP01.txt`; the chat UI intentionally treats those as ordinary text.
- Store the selected 短剧短片工作流 project config in `.shotfun/project.json.projectConfig`. A user-owned visual style should be saved through the member custom-style flow when available, then referenced from project config as `projectConfig.visualStyle` with name, description, source/sourceType, preview fields, and any gallery anchor used for recommendation.
- Before writing or changing `projectConfig.visualStyle`, generate or refresh the current visual style gallery, provide the user with the local gallery as a clickable Markdown link such as `[visual-style-gallery.html](<local html path or file URL>)`, and wait for the user to choose or confirm either an exact style name from that gallery or an outside-gallery custom direction. Then write the config through `drama-gen/scripts/set-visual-style.mjs`; do not write a visual style from free-form prose, screenplay metadata, or a recommendation that has not been shown alongside the gallery.
- If the user wants a custom style outside the gallery, ask whether they already have a complete prompt; if not, draft a full prompt from their direction and get explicit confirmation. Then pass that confirmed prompt as `--custom-style-prompt` to `drama-gen/scripts/set-visual-style.mjs`; a short label such as `2D 纯手绘` is not enough unless it is an exact current gallery style with a stored description.
- After storyboard generation and before downstream grouping/video work, report storyboard-derived follow-up by EP: pending new assets, pending wardrobe work, suspiciously short storyboard duration, every source-script dialogue candidate not clearly retained in `voice_content`, and every Chinese shot whose dialogue exceeds 25 effective characters but does not fit `duration * 5 + 3`. Do not group while a proposed dialogue repair is unresolved or awaiting confirmation.
- Before reporting that asset media is ready for video prompts or group-video generation, mirror the workbench missing-media semantics in chat: missing in-scope character main images, scene images, prop images, or real wardrobe images are blockers; missing character turnarounds / 三视图, character reference videos, or extracted voice/audio mappings are non-blocking warnings that must still be listed with affected characters before continuing.
- If a legacy `.shotfun/project_config.json` or `.shotfun/project-config.json` already exists, keep it consistent with `.shotfun/project.json.projectConfig`; do not create competing config files with different visual styles.
- Keep source scripts under `剧本/原剧本/`. Importing, pasting, or appending screenplay text may create multiple source files there, matching the user's files or append batches.
- Store split or pre-clipped script parts as separate visible `.txt` files under `剧本/`, using the canonical compact name `EP01.txt`, `EP02.txt`, etc. These files are user-inspectable screenplay chunks, not output media.
- During intake, split first by explicit episode or chapter markers such as `第1集`, `第一章`, `Ep 1`, `EP01`, `Episode 1`, or `Chapter 1`. If no marker exists and the script exceeds 1500 Chinese characters or 1000 English words, ask the user whether to split by length. If it is under the threshold, still write `EP01.txt` with the source text.
- Count Chinese characters as `\u4e00-\u9fff` matches and English words with `[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*`; use English word mode when Chinese characters are below 10% of visible non-whitespace characters.
- Use `drama-gen/scripts/prepare-script-parts.mjs --project-root <project> --source-file <file>` when practical. Use `--mode append` when the user appends new screenplay material to an existing project. If a `.doc` or `.docx` source needs text extraction, keep the document as the source file and pass extracted plain text through `--text-file`; do not create an intermediate Markdown source.
- Later per-episode workflow stages read the completed part `.txt` files. Asset extraction and re-identification read all original source screenplay files under `剧本/原剧本/`.
- When appending script text, continue split-part numbering from the largest existing EP plus one.
- Do not create or regenerate files under `分镜/` by local agent inference or manual JSON writing. Standard and scoped storyboard outputs must come from the ShotFun storyboard request route via `drama-gen/scripts/generate-storyboards.mjs`, with request state recorded under `.shotfun/runs/storyboard_generation/`. Existing storyboard files are also read-only by default. Only after an exact proposal and explicit user confirmation may the Agent apply the bounded dialogue-integrity repair in `storyboard-dialogue-repair.md`; reject the write if any non-allowlisted field would change. If the task route fails, report the failure and keep the storyboard absent rather than writing a local fallback.
- Do not create `资产/换装/EPXX_换装.json` until canonical `分镜/storyboard-EPXX.json` exists and the storyboard analysis found a real costume-state change. Legacy `分镜/EPXX.json` may be read only when no canonical storyboard file exists; do not create a duplicate legacy copy for new or regenerated storyboards.
- Do not create `资产/角色/音色/character_voice_mapping.json` until at least one character voice has been confirmed from an uploaded voice file or reference video audio.
- Do not create a top-level `output/` folder for new 短剧短片工作流 projects.
- Do not use date folders as the primary organization layer for the main 短剧短片 production folders. The one exception is `自由生成/`, where stand-alone requests must use `自由生成/YYYY-MM-DD-HH/<图片|文本|视频|音频>/`.
- Do not expose engineering folders such as `bin/`, `logs/`, `sql/`, raw `output/`, or `.shotfun/` as project content in the ordinary file sidebar.
- Keep `.shotfun/` machine-friendly and the visible folders user-friendly.
- Preserve existing files unless the user explicitly confirms replacement.
- When migrating legacy projects, read legacy paths for compatibility, but write new files to this contract unless the user confirms a different migration plan.

## Legacy Compatibility

Older 短剧短片工作流 runs may contain paths such as:

| Legacy path                                                                   | Canonical path for new writes                                                    |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---- | ---- | ------- |
| `assets/source_scripts/`, `assets/pre_clipped/*_origin.txt`                   | `剧本/原剧本/` for source screenplay files                                       |
| `assets/pre_clipped/*_partNN.txt`, `剧本/EPXX_partXX.txt`, `*_partNN.txt`     | Read as legacy script parts; new writes use `剧本/EPNN.txt`                      |
| `assets/script/`                                                              | `分镜/` or `资产/换装/`, depending on file content                               |
| `assets/script/storyboard_missing_reference_ignores.json`                     | `.shotfun/runs/storyboard_missing_reference_ignores.json` for new writes         |
| `assets/characters/`                                                          | `资产/角色/`                                                                     |
| `assets/characters/voices/`                                                   | `资产/角色/音色/`                                                                |
| `assets/narrator/voices/`                                                     | Read for compatibility; new narrator voice writes use `资产/旁白/音色/`          |
| `assets/scene/`, `assets/scenes/`, `assets/env/`                              | `资产/场景/`                                                                     |
| `assets/props/`, `assets/prop/`                                               | `资产/道具/`                                                                     |
| `assets/wardrobe/`                                                            | `资产/换装/`                                                                     |
| `assets/free_generation/`                                                     | Read for compatibility; new stand-alone writes use `自由生成/YYYY-MM-DD-HH/<图片 | 文本 | 视频 | 音频>/` |
| `inputs/uploads/`                                                             | `.shotfun/uploads/`                                                              |
| `output/scene_groups/`, `output/videos/`                                      | `.shotfun/runs/` for machine indexes, `视频片段/` for user-visible clips         |
| `output/supplements/`, `output/videos/reference_video_clips/EPXX/supplement/` | `补镜头/EPXX/补镜头N.*` for new final writes                                     |
| `output/merged_videos/`                                                       | `合成/EPXX/EPXX.mp4`                                                             |
| `output/images/cover_images/`, `合成/封面/`                                   | `封面/<项目名>.*`                                                                |

Compatibility means the Agent may read these paths when they already exist. It does not mean new projects should recreate them.
