---
name: redraw-stage-protocol
description: Stage state machine, quiet production replies, capability preflight, incremental artifacts, and paid-generation confirmation for ShotFun drama localization/redraw projects.
---

# Redraw Stage Protocol

Use this file together with `production-procedure.md`. The production procedure defines quality rules; this file defines how progress is reported and when the agent may advance.

## Stage State Machine

Every redraw run must keep stage state in `.shotfun/stage_state.json` and update it after each stage transition.

Allowed stages:

```text
intake
capability-preflight
source-inspection
video-understanding
asr-dialogue
source-shot-analysis
character-registry
image-assets
scene-prop-assets
generation-unit-plan
asset-whitelist
pre-generation-confirmation
paid-generation
seedance-generation
post-generation-qa
final-preview
done
```

Allowed status values:

```text
pending
running
needs-user-confirmation
ready
failed
skipped
```

State file shape:

```json
{
  "schemaVersion": 1,
  "runId": "2026-06-24-ep01",
  "currentStage": "image-assets",
  "quietProductionMode": true,
  "stages": [
    {
      "id": "image-assets",
      "status": "needs-user-confirmation",
      "summary": "已生成角色、场景和道具图片，等待用户统一确认。",
      "reviewableArtifacts": [
        "结果/资产/角色/M01_reference_sheet.png",
        "结果/资产/场景/S01_keyframe.png",
        "结果/资产/道具/P01_prop.png"
      ],
      "updatedAt": "2026-06-24T12:00:00Z"
    }
  ],
  "nextRequiredAction": "请用户确认本批图片资产后继续正式视频生成。"
}
```

Transition rules:

- A stage may move from `pending` to `running`, then to `ready`, `needs-user-confirmation`, `failed`, or `skipped`.
- User-review stages must stop at `needs-user-confirmation` until the user confirms.
- Paid generation must not start unless `pre-generation-confirmation` is `ready`.
- Failed preparation stages must return to the same stage after repair; do not jump directly to paid generation.
- Update `.shotfun/artifacts.json` before marking a stage `ready` when that stage produced reviewable files.

## Fast Visible Path

The redraw flow must optimize for the first useful producer-visible asset, not for completing every internal document first.

Fast path order:

1. Verify source readability and runtime capabilities.
2. Run source video analysis with ShotFun core `video-analyze.js` by default 45-second analysis units with 1-2 seconds of overlap, then write the merged `原片分析/{episode_id}/视频理解/video_understanding.json` using `schemaVersion: "video_understanding.v2"`. This file is the first source-fact layer only: source characters, source scenes, core props, visible text, dialogue observations, and source `shots[]`; it must not contain generation-unit candidates, generation risks, target-localized content, `Asset://`, `@image`, `mustPreserve`, or `mustNotChange`.
3. Immediately normalize video analysis into `原片分析/全剧/source_asset_candidates.json` with `build-source-asset-candidates.mjs`. This source asset candidate table is the required intermediate source-fact list for characters, scenes, and props. It must stay source-only and must not contain target-localized names, casting, target scene designs, or image-generation instructions.
4. Create `转绘方案/全剧/target_localization_contract.json`, then run the fixed prompt `agent-skills/shotfun-drama-localization-pipeline/prompts/asset_conversion.v1.prompt.md` against only `source_asset_candidates.json`, the target contract, and necessary project metadata. Store the model's structured conversion decision as `转绘方案/全剧/target_asset_conversion.json`. This conversion step maps source people, scenes, and props into target-market assets while preserving source traceability and applying the target policy.
5. Run `node agent-skills/shotfun-drama-localization-pipeline/scripts/render-asset-confirmation.mjs --project-root "<project-root>"` to generate `转绘方案/全剧/series_character_registry.json`, `series_scene_registry.json`, `series_prop_registry.json`, `资产确认表.md`, compatibility `角色确认表.md`, `asset_confirmation.json`, and `character_confirmation.json`; every `asset_confirmation.json` row must include `sourceCandidateIds` pointing to `原片分析/全剧/source_asset_candidates.json` and `targetAssetConversionId` pointing to `转绘方案/全剧/target_asset_conversion.json`; register the producer-readable markdown files as reviewable artifacts. The render script runs `validate-asset-confirmation.mjs`; repair `target_asset_conversion.json` or rerender if validation fails, and pause `character-registry` at `needs-user-confirmation` only after validation passes. The user-facing reply must directly include a compact Markdown confirmation table with columns `资产类型`, `原片名称`, `原片定位`, `目标名称`, `目标说明` so target names can be copied from chat. Because the primary producers/users are Chinese-speaking, the confirmation table and chat checkpoint must display producer-facing text in Chinese by default: `原片名称`, `原片定位`, and `目标说明` must be Chinese; `目标名称` may remain the target-market name. The user must confirm whether the extracted source roles/scenes/props and target-market conversions are correct, and choose per asset whether to upload an image, let AI generate one, or use an upload as a reference for AI generation.
6. Start ShotFun cloud ASR and high-density internal frame sampling in parallel. Internal frame sampling is mandatory for every episode: write sampled frames under `原片分析/{episode_id}/抽帧/frames/` and write `原片分析/{episode_id}/抽帧/frame_evidence.json` with frame ids, timestamps, paths, and evidence purpose tags. ShotFun cloud ASR is mandatory for every `hasAudio=true` episode: write `原片分析/{episode_id}/台词/asr_raw.json` and `原片分析/{episode_id}/台词/asr_status.json`, and do not build `source_shots`, `target_shots`, `generation_units`, `prompt_manifest`, final `.prompt.txt`, or paid tasks for that episode until ASR status is successful. ASR refines exact dialogue/timing; sampling verifies character/scene/prop/cut evidence. These checks may repair image requirements, but they must not delay ready image prompt preparation when video analysis already provides enough facts.
7. Merge per-episode scene and prop candidates into `转绘方案/全剧/series_scene_registry.json` and `转绘方案/全剧/series_prop_registry.json`, then extract required character sheets, scene keyframes, prop plates, wardrobe variants, expression variants, and other image references; write their prompts into a single image job queue.
8. After the asset confirmation checkpoint is resolved enough to determine routes, register any user-uploaded compliant assets as canonical assets and skip AI generation for those assets. For mixed decisions, handle each asset independently: user-uploaded assets are registered immediately, assets marked `ai_generate` enter the image queue, assets marked `upload_as_reference_then_ai_generate` enter the queue with the uploaded reference, and only `needs_user_decision` assets remain paused. Submit every remaining ready image job in the same bounded image-generation queue as soon as its own prompt is ready. Do not serialize image work by category.
9. Register each usable image in `.shotfun/artifacts.json` immediately. Switch `image-assets` to `needs-user-confirmation` only after the required character, scene, and prop images for the next paid generation batch are available.
10. Continue ASR cleanup, exhaustive shot analysis, target-shot planning, generation-unit planning, prompt manifest writing, final prompt rendering, QA JSON, review markdown, project manifests, and other internal files in parallel or after the first visible assets.

Do not wait for these files before generating and showing ready image assets:

- producer-facing contact sheets;
- `原片分析/{episode_id}/剧情/source_shots.json`;
- `转绘方案/{episode_id}/分段/generation_units.json`;
- `原片分析/全剧/character_merge_review.md`;
- `转绘方案/{episode_id}/分镜/target_shots.json`;
- `转绘方案/{episode_id}/提示词/prompt_manifest.json`;
- `转绘方案/{episode_id}/提示词/final/{unit_id}.prompt.txt`;
- `转绘方案/{episode_id}/确认/pre_generation_gate_report.json`;
- `.shotfun/project_manifest.json`;
- `.shotfun/agent_context.md`.

Producer-facing contact sheets are optional by default. High-density internal frames are not optional: they must be created and recorded in `frame_evidence.json` for every episode after video understanding is available. Large contact-sheet packages should be created only when needed for QA repair, ambiguity review, debugging, or an explicit user request. Do not treat "no contact sheet by default" as permission to skip internal frame sampling.

Ordering rule: except for technical media preflight such as duration/aspect/audio probing or a quick thumbnail-readability check, video understanding must finish first. Do not run ASR, frame sampling, frame-led character extraction, target-localization planning, source-shot table construction, ASR-led plot interpretation, character asset generation, or generation-unit planning before the source video analysis stage has produced usable `原片分析/{episode_id}/视频理解/analysis_units.json`, `视频理解/parts/video_understanding.part-XXX.json`, and merged `原片分析/{episode_id}/视频理解/video_understanding.json`. Run `validate-analysis-units.mjs` after source video analysis and repair any missing part, gap, overlap, or >45-second owner range before treating video understanding as usable. After that file is usable, target-localization planning and target registry creation start immediately, while ASR and internal frame sampling run in parallel. ASR/subtitles refine exact dialogue after video understanding; sampled frames validate and repair video understanding. Do not advance to `source-shot-analysis` unless `原片分析/{episode_id}/抽帧/frame_evidence.json` exists for that episode and every `hasAudio=true` episode also has successful `原片分析/{episode_id}/台词/asr_status.json` plus usable `asr_raw.json`. Do not advance to `generation-unit-plan` unless `source_shots.json` has passed `validate-source-shots-schema.mjs`, uses top-level `shots[]` aligned with `video_understanding.v2`, and dialogue-like source shots have been aligned from ASR/subtitles/manual correction rather than guessed from un-timestamped `dialogueEvents`. After `source_shots.json` and `target_shots.json` are written or repaired, run `build-processing-parts.mjs` so downstream model calls and final prompt rendering can use `source_shots.parts`, `target_shots.parts`, and `continuity_context.parts` instead of full-episode shot JSON. Frame refs, ASR refs, repair reasons, and conflicts belong in `source_shot_audit.json`, not in the source_shots rows.

Character conversion rule: raw source-person descriptions are evidence only. Do not generate character sheets from source ethnicity, source actor likeness, source-market styling, source names, or raw sampled-frame captions. Before character image generation, create the target localization contract, target-localized character registry, and asset confirmation table. Character image prompts must use the registry's `localizedName`, `targetCastingProfile`, `targetWardrobeStyling`, `targetVisualStylePolicy`, and source-leakage negative constraints.

Asset confirmation rule: `character-registry` is now the first producer-facing asset-review checkpoint, but it must be derived from the source asset candidate table plus `target_asset_conversion.json`, not directly from a full `video_understanding.json` dump or freehand Markdown. `原片分析/全剧/source_asset_candidates.json` and `转绘方案/全剧/target_asset_conversion.json` must exist first. Every `asset_confirmation.json` row must include `sourceCandidateIds` that trace back to the source candidate table and `targetAssetConversionId` that traces back to the conversion file. `转绘方案/全剧/资产确认表.md` is the canonical confirmation table and `转绘方案/全剧/角色确认表.md` remains as a compatibility character-focused view. The assistant reply at this checkpoint must paste a compact Markdown table directly in chat with exactly these producer-facing columns: `资产类型`, `原片名称`, `原片定位`, `目标名称`, `目标说明`. Use rows for recurring characters, required scenes, and core props that need confirmation. The table is for Chinese-speaking producers, so all explanatory cells must be Chinese by default. `原片名称`, `原片定位`, and `目标说明` must not be English-only. `目标名称` can preserve the target-market name, such as `Grace Hart`, `County Prison Exit`, or another localized asset name. Keep evidence timestamps, route fields, file paths, and machine details in `asset_confirmation.json` and the markdown file, not in the compact chat table. User-visible links at this first asset confirmation checkpoint are fixed: provide only `转绘方案/全剧/资产确认表.md`; do not link `角色确认表.md`, JSON files, registries, source analysis, prompt files, logs, or `.shotfun` files. Generate the confirmation package with `render-asset-confirmation.mjs`; if validation fails, repair `target_asset_conversion.json` or rerender until it passes before presenting the chat table or moving to image generation.

`asset_confirmation.json` must contain asset rows with at least:

```text
assetId
assetType: character | scene | prop
sourceEpisodeIds
sourceCandidateIds
sourceNameOrLabel
sourceEvidenceTimestamps
sourcePositioning
sourceRelationshipNotes
targetName
targetDescription
targetDescriptionZh or producerTargetDescription
targetVisualStylePolicy
recommendedAssetRoute: user_upload | ai_generate
userDecision: pending | user_upload | ai_generate | upload_as_reference_then_ai_generate | needs_reupload | merge | remove
uploadedReferencePaths
canonicalAssetPath
uploadedReferenceCompliance: compliant_production_asset | non_compliant_reference_only | missing | unknown
aiReferencePromptId
notesForProducer
```

`character_confirmation.json` must contain character rows with at least:

```text
characterId
sourceEpisodeIds
sourceNameOrLabel
sourceEvidenceTimestamps
sourceRolePositioning
sourceRelationshipNotes
targetLocalizedName
targetMarketPersona
targetCastingProfile
targetWardrobeStyling
targetVisualStylePolicy
sourceIdentityLeakageRules
recommendedAssetRoute: user_upload | ai_generate
userDecision: pending | user_upload | ai_generate | upload_as_reference_then_ai_generate | needs_reupload | merge | remove
uploadedReferencePath
uploadedReferenceCompliance: compliant_three_view | non_compliant_single_reference | missing | unknown
threeViewGenerationReferencePath
aiReferencePromptId
notesForProducer
```

Uploaded images are transient references until canonicalized. For a compliant `user_upload` asset, write only the canonical target file under `结果/资产/角色/`, `结果/资产/场景/`, or `结果/资产/道具/`, set `canonicalAssetPath`, and keep any original upload path only as hidden `.shotfun/uploads` or `.shotfun/tmp` metadata. Do not copy or retain the original upload as a second visible file under `原片/`, `原片分析/`, or other producer-facing folders after the canonical asset exists.

Mixed upload/AI decisions are valid and must be resolved per asset, not per batch. Examples: if the user says "女主和男主用我上传的图，其他角色 AI 生成", set those two characters to `user_upload` and all remaining characters to `ai_generate`; if the user says "第一张是女主，第二张是办公室场景，第三张是戒指，道具剩下 AI 生成", bind the attachments in order to the named assets and mark the remaining props as `ai_generate`. If a message contains uploads plus "剩下/其他/其余/全部剩下的让 AI 生成", apply that fallback only to the mentioned asset type when clear; if not clear, apply it to all still-pending assets and record the interpretation in `notesForProducer`.

Character uploads have stricter compliance: a canonical production character sheet must be a 16:9 horizontal image with pure white background, left large headshot, and right front/side/back full-body views. If a character upload is missing or non-compliant, do not silently use it as canonical. Ask the user to choose one of two next actions: use the uploaded image as a reference for AI to generate a compliant three-view sheet, or re-upload a compliant three-view sheet. Record the first route as `upload_as_reference_then_ai_generate` and the second as `needs_reupload`.

Scene and prop uploads are lighter-weight: accept clear producer-approved images as canonical scene/prop assets when they are legible and match the target description. If they contain or may contain recognizable faces, they still need the face-bearing asset whitelist before paid video generation. Face-free scene and prop uploads do not need the character three-view rule.

Target policy lock rule: create the Target Localization Contract by first locking `targetPolicy` from the user's requested output language/market/style, then deriving target characters from that policy. This happens inside the same contract-writing step and must not add a separate user-visible stage. For English drama/remake requests, unless the user explicitly asks to preserve Chinese/East Asian identity, use English-market localized casting and `sourceIdentityPreservation: false`; keep `East Asian`, `Chinese`, and similar source facts only under `sourceCharacters` or leakage-negative notes. Apply the same dynamic rule to other targets, such as Mexican Spanish or Chinese drama.

Character visibility rule: if sampled frames show a recurring or story-relevant foreground person that the video analysis missed, merged into another role, or assigned to the wrong story layer, record that person as `unresolved` or `new_candidate` with concrete evidence frames. Do not proceed to paid generation with that person silently collapsed into another character.

Fast visible assets may precede full analysis, but they do not replace it. When the run advances to `source-shot-analysis` or `generation-unit-plan`, write and register a producer-readable review file such as `原片分析/{episode_id}/剧情/source_shot_story_review.md` alongside machine-readable `原片分析/{episode_id}/剧情/source_shots.json`. New runs must write `source_shots.v2` as the corrected source-only final version of `video_understanding.v2`: top-level `shots[]`, the same shot field names as `video_understanding.shots[]`, corrected `timeRange`, corrected `sourceCharacters`/`sourceScenes`/`coreProps`/`visibleText`, and corrected per-shot `dialogueEvents`. `source_shots.json` must not include target localization, production constraints, shot-level evidence/process fields, `source_shots[]`, `sourceShots[]`, `dialogue_timing`, `Asset://`, `@image`, target names, or prompt text; `dialogueEvents[].evidence` remains valid because it is part of the shared `video_understanding.v2` field structure. If the video-understanding timeline exceeds the true source duration or has malformed/reversed ranges, repair from ffprobe duration, sampled frames, ASR/subtitles, and visible cut evidence before accepting `source_shots.v2`. `source_shots.v2` must cover the full true source duration from 0 to the source end with no gaps; do not apply the 15-second Seedance generation-unit limit to source-shot rows. Evidence frames, ASR segment ids, subtitle refs, OCR refs, uncertainty repair notes, and source-vs-final diffs must be stored in `原片分析/{episode_id}/剧情/source_shot_audit.json`. After writing or modifying `source_shots.json`, first run `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-source-shots-schema.mjs --project-root "<project-root>" --scope all`, then run `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-source-timeline-coverage.mjs --project-root "<project-root>" --scope all` for full-series scope or pass `--episode-id EPxx` to both scripts for a single episode. After target shots are available, run `build-processing-parts.mjs` to materialize `source_shots.parts`, `target_shots.parts`, and `continuity_context.parts`; final prompt rendering should prefer those part files. If either source-shot validator fails or reports `ok=false`, rebuild/repair source shots and rerun before advancing to `generation-unit-plan`. This review must summarize the story, list every source shot, and preserve visible text/OCR decisions, identity/title cards, entrances/exits, prop handoffs, dialogue provenance, camera language, lighting, shot transitions, and narrative function. A generation-unit table is an execution artifact and must not be the only reviewable analysis file.

Canonical timing rule: machine-readable timeline files must use numeric seconds as the source of truth. In `source_shots.json`, every source shot must carry its source-video timing only inside `timeRange.startSeconds`, `timeRange.endSeconds`, and `timeRange.durationSeconds`, matching `video_understanding.v2`. In `target_shots.json`, every target shot also uses `timeRange.startSeconds`, `timeRange.endSeconds`, and `timeRange.durationSeconds`, but this is the target-video timeline and must be adapted to target-language dialogue duration and natural performance pacing rather than copied from the source. `generation_units.json`, ASR alignment files, prompt manifests, and task manifests may use their own layer-specific number fields such as `startSeconds`, `endSeconds`, and `durationSeconds`. Display strings are allowed only as secondary fields. Source absolute display time must be `HH:MM:SS.mmm` such as `00:01:14.000`. Generation-local display time must be `MM:SS.cc` such as `00:03.20`, starts at `00:00.00` inside each unit, and must not exceed that unit's `durationSeconds`. Do not write ambiguous shorthand such as `1.14` for 1 minute 14 seconds, bare `01:14`, or `01:xx`; convert them to numeric seconds first, for example `74.0`. If a service response returns reversed, overlapping, missing, or ambiguous time ranges, repair or quarantine those rows before advancing to `generation-unit-plan` or `pre-generation-confirmation`.

Target localization rule: after source facts are known, localize the production content before asset or prompt creation. Dialogue, names, visible text, scene design, props, wardrobe, and cultural environment adapt to the target market. Source timing, action, blocking, standing positions, eyelines, camera movement, shot size, composition, cut rhythm, lighting, ambience, and sound effects remain close to the original. Source music intent may be retained as analysis context, but the final `promptText` must explicitly ban background music unless the user intentionally approves music for that unit.

Source identity anchoring rule: `source_shots.v2.blockingSpatialRelation`, `source_shots.v2.visualAction`, entry/exit, prop handoff, story function, and dialogue provenance must identify who does what to whom using stable source-side character ids and canonical source-side names from `sourceCharacters`. Every visible character inherited from `video_understanding.shots[].characters[]` must remain represented in that source shot's `characters[]` by stable source character id; target ids, target names, asset ids, and `Asset://` refs are forbidden in `source_shots.json` and belong in target localization / asset manifest files. `blockingSpatialRelation` is dedicated to standing position, distance, eyeline, visibility/hearing, and spatial relation. `visualAction` is dedicated to `[动作] {shot size}｜{camera position/movement}｜{depth/texture}. {action, expression, object change, story progression}`. Bare `man`, `woman`, `another man`, `group of men`, or similar generic labels may remain only as low-confidence uncertainty/audit notes; they must not be the main subject of source-shot actions or downstream prompts.

Generation-unit continuity rule: `generation_units.json` stays lightweight. Each unit records only source shot ids, sub-shot local timings, duration, packing reason, reference strategy, cast summary, and continuity. Every unit must include `continuity.start_frame_description` and `continuity.end_frame_description`. Except for the first unit of an episode, the next unit's start description must inherit the previous unit's `continuity.end_frame_description`; hard cuts, scene switches, character switches, and timeline shifts still record the previous ending state, then explicitly instruct hard cut/no interpolation/no morph. Default continuity is prompt-state-lock; tail-frame bridge is reserved for repair, explicit user request, or prompt-state-lock QA failure.

Generation-unit duration rule: every formal unit must have numeric `durationSeconds` within 4-15 seconds before video-plan confirmation or paid submission. This 4-15 second range applies only to final paid generation units, not source-shot or target-shot analysis rows. If any candidate unit is `<4s` or `>15s`, automatically merge, split, or rebalance the unit boundaries, then rewrite `target_shots.json` timing when needed, `generation_units.json`, `prompt_manifest.json`, final `.prompt.txt` files, and confirmation files before continuing. Do not ask the user to fix duration errors and do not present or submit a plan with invalid unit durations. Before video-plan confirmation, `validate-target-shots-schema.mjs` must confirm target shot schema/timeline validity, and `validate-generation-scope.mjs --stage plan` must confirm generation units cover the complete target-shot timeline and trace back to source shots. Before paid submission, `validate-generation-scope.mjs --stage submit` must also confirm each `.shotfun/generation_tasks.json` task has `requestedDurationSeconds` equal to the corresponding unit's `Math.ceil(durationSeconds)`; fixed 5-second request scripts are invalid.

Target-shot and prompt detail rule: `转绘方案/{episode_id}/分镜/target_shots.json` must use `target_shots.v1` before generation-unit planning. It is the target-market shot list and uses the same shot-field template as `source_shots.v2`, replacing source names/dialogue/scenes/props with target-market content and target timeline timing. It must not contain `Asset://`, `@image`, prompt text, generation units, `sourceTimeRange`, `targetTimeRange`, or custom prompt fields. `转绘方案/{episode_id}/提示词/prompt_manifest.json` is the lightweight binding layer for each generation unit; it records only asset-to-`@imageN` bindings, face/whitelist status, audio/voice refs, and final prompt file paths. The independent final prompt file at `转绘方案/{episode_id}/提示词/final/{unit_id}.prompt.txt` is the canonical text submitted to Seedance/SD2. It must be rendered from the current unit's target shots, generation-unit continuity, and prompt manifest bindings; it must render all submitted references in a Reference binding block. Prompt-facing text must not include source names, source role labels, `localized version of ...`, `original female/male lead`, or "Every time the source/original role appears..." mapping instructions.

Voice binding rule: after unified image confirmation and before video-plan confirmation, create a stable voice reference map only for target characters that speak and appear in more than 3 source segments in the planned scope; short-run characters at 3 segments or fewer may omit fixed voice binding unless the producer provided a voice reference. Store user-confirmed or generated reference audio under `结果/资产/角色/音色/`, store generated reference videos under `结果/资产/角色/视频参考/`, and write the machine-readable map to `转绘方案/全剧/character_voice_mapping.json`. This does not add separate TTS to the main redraw path; Seedance/SD2 still generates the target-language speech internally. For each prompt unit, write `voice_bindings` or `audio_bindings` for every required fixed-voice speaker with `targetName`/`characterId`, `audioPath` or `audioRef`, `durationSeconds`, and `required: true` unless a documented `omissionReason` is used. Existing optional voice bindings still must be valid and submitted consistently. The final prompt must render each submitted voice reference as timbre-only, for example `音频1是（角色：Grace Hart 的说话声音，只参考音色不要重复音频中的台词）`, and must not repeat the role-reference sampling line such as `我是 Grace Hart` or `I am Grace Hart`.

Prompt execution rule: final `promptText` and its independent `.prompt.txt` file must be an executable generation-local script, not a summary table. It should render local timing blocks such as `0.00-2.00s: ...`, `2.00-6.00s: ...`, and fully describe plot progression, target-named character actions, standing/blocking/eyelines, performance, dialogue or no-dialogue/no-lip-sync state, framing/composition, camera movement, lighting/color/atmosphere, cuts/transitions, props/visible-text decisions, ambience/Foley/SFX. Main action subjects must use target character names and never raw `char_01`/`char_02` ids, bare `man`, `woman`, `another man`, `the couple`, or `group of men`. Dialogue must be deduped by `speaker + normalized target text + source/global time range`; repeated ASR/subtitle lines are written once at the actual speaking beat, with later reaction shots marked as `offscreen continuation`, `no new dialogue`, or `no-dialogue/no-lip-sync`. Every prompt must hard-ban subtitles/captions/text overlays and background music/BGM/music bed. Before showing pre-generation confirmation or submitting paid tasks, reject and repair any final prompt containing `NaN`, `undefined`, `null-null`, missing local timing, source-name leakage, raw `char_XX` ids, collapsed character bindings, unbound `@imageN`, omitted submitted `@imageN`, duplicated dialogue, or table-only/summary-only structure.

Character binding gate: before `pre-generation-confirmation`, run `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-character-bindings.mjs --project-root "<project-root>"`. This script rejects missing source-character ids, distinct visible source characters collapsed into one target character, and raw `char_XX` ids leaking into prompt text. If it exits non-zero or returns `ok=false`, repair `source_shots`, `target_shots`, `prompt_manifest`, and final prompt files before asking for confirmation or submitting Seedance/SD2.

Dialogue dedupe gate: before `pre-generation-confirmation`, run `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-dialogue-dedupe.mjs --project-root "<project-root>" --fix`. This script is the mechanical guard for ASR/subtitle lines that cross source-shot boundaries. It assigns each repeated nearby line to one primary speaking shot and converts later duplicate rows to `offscreen_continuation_no_new_dialogue`. If the script exits non-zero or returns `ok=false`, do not show paid-generation confirmation and do not submit Seedance/SD2.

Voice binding gate: before `pre-generation-confirmation`, run `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-voice-bindings.mjs --project-root "<project-root>" --stage plan`. Before paid submission, run the same script with `--stage submit`. The plan check verifies every dialogue speaker whose target character appears in more than 3 source segments has a voice binding or explicit omission reason, local audio files exist for every active binding, active audio bindings do not exceed 3, combined voice-reference duration does not exceed 15 seconds, and final prompts say the audio is timbre-only. The submit check also verifies `.shotfun/generation_tasks.json` includes the declared audio references through `audioFiles`, `audioUrls`, or `audioRefs`.

Parallel file-writing rule: long review markdown, QA JSON, machine-readable checklists, project manifests, and producer-facing contact sheets must not sit in the critical path before ready image jobs or paid generation submission when their required decision data already exists. Write the minimum decision files and image prompts first, register outputs as they land, then continue richer documentation in parallel or afterward.

## Stage Report Format

For each stage handoff, reply with only:

```text
阶段：{stage display name}
进展：{one-sentence summary}
可检查文件：
- {reviewable file path}
下一步：{single confirmation question or next action}
```

Do not paste long analysis, raw JSON, logs, prompts, ASR dumps, task payloads, stack traces, or full checklists into chat. Put details in files and link only files the user should inspect.

## Quiet Production Mode

Quiet production mode is the default for redraw projects.

Chat should show only:

- stage summary;
- reviewable result links;
- concise confirmation questions;
- the compact asset confirmation Markdown table at the asset confirmation checkpoint;
- final episode result links.

User-facing review links are fixed by checkpoint:

1. First asset confirmation: show the compact asset confirmation table in chat and link only `转绘方案/全剧/资产确认表.md`.
2. Image asset confirmation: link only the exact clickable Markdown lines `- [角色](结果/资产/角色)`, `- [场景](结果/资产/场景)`, and `- [道具](结果/资产/道具)`; do not output bare labels, and do not expand a long list of individual image files in chat.
3. Video plan confirmation: link only the episode redraw-plan folders, one clickable Markdown link per episode, such as `- [EP01](转绘方案/EP01)` and `- [EP02](转绘方案/EP02)`. Do not list the segmentation file or per-unit prompt files in chat unless the user explicitly asks for debug details.
4. Final delivery: link only each episode's final completed video under `结果/成片/` using clickable Markdown file links such as `- [EP01](结果/成片/EP01.mp4)` and `- [EP02](结果/成片/EP02.mp4)`; do not output bare labels such as `成片目录` or `视频片段目录`, do not output plain non-clickable paths, and do not link raw segments, QA files, manifests, logs, preview internals, or debug reports unless the user explicitly asks.

Chat should not show:

- internal chain-of-thought style planning;
- verbose tool exploration;
- repeated capability probing;
- raw task JSON;
- full prompts unless the user asks to inspect prompts;
- internal words such as "阻塞", "blocked", "blocker", "gate", "tool not registered", or "capability not enabled".

Use production-friendly wording:

- "还差几项生成前准备"
- "先补齐 ASR/角色资产/报白结果"
- "这一步先暂停在确认环节"
- "完成后再提交正式生成"

## Capability Preflight

Before starting source analysis or paid generation, read `.shotfun/capabilities.json`.

If it does not exist, create it with `mode: "preflight"` and record the availability and preferred command for:

- ShotFun cloud ASR;
- ShotFun core video analysis through `agent_video_analyze`;
- ShotFun asset whitelist;
- ShotFun credit balance check route for later paid-generation confirmation;
- Seedance/SD2 generation.

Rules:

- Use capabilities as project-local facts for the current run.
- Do not skip source video analysis for a redraw project when `videoAnalysis.status` is `available`; it is the first story/layer/camera-language evidence source, while ASR remains the precise dialogue-timing evidence source.
- After source video analysis is usable, do not search for local ASR before trying ShotFun cloud ASR when `shotfunCloudAsr.status` is `available`.
- Do not ask the user for asset whitelist tooling when `assetWhitelist.status` is `available`; use the ShotFun core asset CLI.
- Do not run a live ShotFun credit balance check during `capability-preflight`, `source-inspection`, `video-understanding`, `asr-dialogue`, `source-shot-analysis`, `character-registry`, `image-assets`, or `scene-prop-assets`. Those stages may only record that the ShotFun credit balance check route is available for later.
- Do not say the account has no credits unless `creditBalanceCheck.sourceOfTruth` is `shotfun-openapi` and the ShotFun credit balance check confirms insufficient credits during `pre-generation-confirmation`, or a real paid task response says insufficient credits.
- Update the capability file if a command fails with a durable reason, but do not overwrite user-added fields.

## Incremental Artifact Refresh

The right-side workbench is file-driven. After each stage writes a reviewable output:

1. Write the concrete file under the project workspace.
2. Update `.shotfun/artifacts.json` with `kind`, `label`, `path`, `stage`, `status`, `updatedAt`, and `requiresUserConfirmation` when applicable.
3. Update `.shotfun/stage_state.json`.
4. Mention reviewable files in the quiet stage report only through the fixed checkpoint link rules in Quiet Production Mode. `.shotfun/artifacts.json` may contain more files for the workbench than the chat should display.

This refresh is the first write after a reviewable image/video lands. Do not batch it behind review markdown, QA reports, prompt files, project manifests, or other internal bookkeeping. Those files may be written afterward and registered later.

Do not list directories as review links. Link concrete files only.

Do not list empty ASR placeholder subtitle files or temporary raw `.srt`/`.vtt` outputs as reviewable chat links. Prefer `转绘方案/全剧/资产确认表.md`, `转绘方案/全剧/角色确认表.md`, `dialogue-review.md`, producer-readable story/shot reviews, QA reports, concrete images, and concrete videos. Link subtitle files only when they contain non-empty corrected subtitles that the user must inspect or the user explicitly asks for subtitle files.

## Background Concurrency

Redraw concurrency is configured per project in `.shotfun/project.json`:

```json
{
  "projectConfig": {
    "redraw": {
      "imageConcurrencyCap": 50,
      "videoConcurrencyCap": 50
    }
  }
}
```

`projectConfig.redraw.imageConcurrencyCap` is the source of truth for independent image generation. `projectConfig.redraw.videoConcurrencyCap` is the source of truth for independent Seedance/SD2 segment submission. If either field is missing in an older project, treat the default as 50 and write the missing key back the next time project config is updated. Do not scatter literal concurrency numbers in ad hoc scripts or chat instructions; reference the config key and resolved value.

Default concurrency for independent preparation or generation work is 50. Treat 50 as the normal upper bound for image generation, scene/prop generation, asset uploads, independent Seedance segments, and other parallel-safe work; use a lower value only when the user requests stability, the model is high-cost, the network is unstable, a real rate-limit/service failure requires a temporary reduction, or a stage depends on sequential continuity. Any runtime reduction must be recorded in the relevant job manifest as `concurrencyOverrideReason`.

Video-analysis concurrency is separate because each request may carry a multi-minute video. Default video-analysis concurrency is 10 for independent source files or independent long-video analysis units. Reduce it when the service is slow, the account is rate-limited, uploads are large, or the network is unstable.

Parallel-safe:

- sampled frame extraction by episode; producer-facing contact sheet creation only when needed for QA repair, ambiguity review, debugging, or explicit user request;
- video analysis for independent source files or independent 45-second analysis units, default concurrency 10;
- ASR for independent source files;
- character evidence frame extraction;
- all independent image generation after each prompt is ready, including character sheets, scene keyframes, prop plates, wardrobe variants, expression variants, continuity frames, and QA keyframes;
- first-pass character asset generation after stable candidates are identified;
- scene/prop candidate extraction;
- scene/prop asset generation;
- review markdown, prompt drafts, QA JSON, manifests, and other internal file writes after reviewable images are visible;
- independent asset whitelist uploads;
- independent Seedance segments after pre-generation confirmation when they do not require tail-frame bridging.

Sequential:

- project-level character merge decisions;
- stages waiting for user confirmation;
- paid generation that uses previous accepted tail frame as the next segment's first-frame continuity anchor;
- final concat after all accepted segments are ready.

Even when work runs in parallel, write stage files incrementally so the workbench can refresh as outputs arrive.

Image generation category rule:

- Do not run image generation as `all characters -> all scenes -> all props` unless a specific image depends on a previous image output.
- Build a single ready queue for image jobs. Submit every ready character, scene, prop, wardrobe, expression, and keyframe job concurrently up to `projectConfig.redraw.imageConcurrencyCap`.
- `转绘方案/全剧/图片生成/image_jobs.json` must include `concurrencyCap`, `concurrencySource`, and a single mixed `jobs[]` queue. `concurrencyCap` must equal the resolved `.shotfun/project.json` value, and `concurrencySource` must be exactly `projectConfig.redraw.imageConcurrencyCap`.
- Do not write `concurrencyCap: 3`, do not create a first batch of only 3 character jobs, and do not split jobs by role category. If the user explicitly asks for lower concurrency or a real service/rate-limit failure requires a temporary lower cap, record `concurrencyOverrideReason` and keep all ready independent categories in the same queue.
- If some images depend on a previous generated image, only those dependent images wait. Independent face-free scene plates, props, UI/document references, environment keyframes, and character sheets whose prompts are ready continue.
- Do not ask for character-only confirmation before scene/prop generation. User confirmation happens after the full required image batch for the next paid generation batch is available.
- User confirmation of the full image batch pauses paid video generation and final reference binding, but it does not pause unrelated independent image tasks for later units or episodes.
- Register each completed image immediately. Do not wait for the whole category or the whole image batch to finish before updating `.shotfun/artifacts.json` and `.shotfun/stage_state.json`.

## Unified Image Confirmation

The image-asset review point is batch-level, not character-only.

Before asking the user to confirm image assets for paid video generation:

1. Extract the required character, scene, prop, wardrobe, expression, and keyframe image list for the next paid generation batch.
2. Resolve the asset confirmation table: register compliant user-uploaded character, scene, and prop assets; create AI prompts only for assets the user selected for AI generation or reference-guided AI generation; and leave only truly undecided assets paused.
3. Generate prompts for all required images whose source facts and target localization decisions are ready.
4. Submit all independent image jobs concurrently through the bounded image queue.
5. Register each image as it lands.
6. Before asking for confirmation, reject and regenerate invalid image assets. Every production image asset must be 16:9 horizontal; if metadata or visual inspection shows a non-16:9 asset, regenerate it with request-level 16:9 aspect settings. Character sheets must have pure white background, one large shoulders-up front face portrait on the left, and front/side/back full-body views on the right. Scene keyframes must be coherent 16:9 environment plates with no text, no poster/title-card layout, no infographic/storyboard-panel style, no split-screen/collage, and no ghosted duplicated structures. Prop plates must be 16:9 and show one isolated object on pure white or light gray background with no environment, no people/hands, no split view, no collage, no duplicate object, no labels, and no readable text unless exact approved story text is required.
7. Ask for user confirmation only after the required character sheets, valid scene keyframes, and valid core prop plates for that batch are available, or after a real missing/failed image is explicitly reported.

The image confirmation question should not expand a long asset list in chat. It must provide exactly this user-facing Markdown link block:

```md
可检查文件：

- [角色](结果/资产/角色)
- [场景](结果/资产/场景)
- [道具](结果/资产/道具)
```

Do not replace the Markdown links with bare labels such as `角色`, `场景`, and `道具`; bare labels are not clickable in the client.

Do not list every image, asset id, prompt, JSON file, whitelist manifest, or debug artifact in chat. Those details may exist in project files and `.shotfun/artifacts.json` for the workbench, but the chat checkpoint stays compact. After the user confirms the full image batch, proceed to asset whitelisting for face-bearing references and then paid video confirmation/generation.

## Paid Generation Submission Runtime

Paid generation must be observable from the right-side workbench while it is running.

Before the first Seedance/SD2 network call:

1. Re-read `转绘方案/{episode_id}/分镜/target_shots.json`, `转绘方案/{episode_id}/分段/generation_units.json`, `转绘方案/{episode_id}/提示词/prompt_manifest.json`, `原片分析/{episode_id}/剧情/source_shot_story_review.md`, `转绘方案/{episode_id}/确认/pre_generation_confirmation.md`, and the asset whitelist manifest.
2. Verify they all describe the same final generation-unit plan. If the unit count, unit ids, durations, target-shot ids, source-shot trace ids, model, or asset mode disagree, return to `generation-unit-plan` before paid submission.
3. Re-read every `转绘方案/{episode_id}/提示词/final/{unit_id}.prompt.txt`; verify every prompt file exists, is referenced by `prompt_manifest.json`, and passes final prompt QA.
4. Write `.shotfun/generation_tasks.json` with every planned unit in `READY_TO_SUBMIT` status, including `promptTextPath` for the exact final prompt file that will be submitted, plus the exact `audioFiles`, `audioUrls`, or `audioRefs` selected from the unit `voice_bindings`.
5. Write `转绘方案/{episode_id}/确认/generation_task_status.md` with a table for every planned unit.
6. Register `转绘方案/{episode_id}/确认/generation_task_status.md` in `.shotfun/artifacts.json`.
7. Set `.shotfun/stage_state.json` to `currentStage: "paid-generation"` or the project-compatible `seedance-generation` stage, `status: "running"`, and summary text such as `正在提交 0/{N} 个正式生成任务。`

During submission:

- Submit independent Seedance units concurrently by default, using the configured concurrency cap. Use sequential submission only for units whose continuity mode explicitly depends on a previous generated result, such as `tail-frame-bridge`.
- After each task receives a `taskNo`, update `.shotfun/generation_tasks.json`, `转绘方案/{episode_id}/确认/generation_task_status.md`, `.shotfun/artifacts.json`, and `.shotfun/stage_state.json` with `SUBMITTED` / `PENDING` status and the submitted count.
- Do not wait until all tasks are submitted before creating the status markdown, stage state, or artifact entry.
- Do not silently overwrite or rename an existing generation task file that contains task numbers for the same project unless this is an explicit repair/replacement batch approved by the user. Preserve older paid task records as audit files.

During polling and download:

- Start polling immediately after task submission starts. Do not defer polling to a later assistant turn or to a script created only after the model finishes thinking.
- Refresh `.shotfun/generation_tasks.json`, `转绘方案/{episode_id}/确认/generation_task_status.md`, and `.shotfun/stage_state.json` after every status change, successful download, failure, or timeout.
- Register each generated segment video in `.shotfun/artifacts.json` as soon as it lands locally so the workbench can preview it before concat/QA finishes.
- When all required segment videos are local, move to post-generation QA and concat. QA contact sheets may run after the videos are visible; they should not delay workbench visibility of completed segments.

## Paid Generation Confirmation

Before submitting any paid Seedance/SD2 generation, create a concise confirmation artifact such as `转绘方案/{episode_id}/确认/pre_generation_confirmation.md` and stop for user confirmation.

Generation scope is part of both the video-plan confirmation contract and the paid submission contract. If the project has multiple source episodes and the user asks to generate all, the full series, the whole drama, or all provided videos, the plan confirmation and paid task manifest must cover every episode from `原片分析/全剧/source_episode_index.json`; do not default to EP01 or the currently visible episode. Before showing video-plan confirmation for full-series scope, run `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-target-shots-schema.mjs --project-root "<project-root>" --scope all`, `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-generation-scope.mjs --project-root "<project-root>" --scope all --stage plan`, and `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-voice-bindings.mjs --project-root "<project-root>" --stage plan`. This must pass only after every expected episode has target shots, generation units, prompt manifests, independent final prompt files, a pre-generation confirmation file, and required voice bindings. Before paid submission for full-series scope, run `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-generation-scope.mjs --project-root "<project-root>" --scope all --stage submit` and `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-voice-bindings.mjs --project-root "<project-root>" --stage submit`. For an explicit single-episode scope, run the same validators with `--episode-id EPxx --stage plan` before plan confirmation and `--episode-id EPxx --stage submit` before paid submission. If either exits non-zero or returns `ok=false`, repair the missing plans/tasks/voice bindings before asking for confirmation, submitting, or claiming completion.

The confirmation must include:

- episode/source files included;
- number of generation units and each unit duration;
- generation-unit packing audit: whether adjacent short units were merged, and hard-split reasons for any unit under 10 seconds or any source video around 30 seconds or shorter that still has more than 3 units;
- selected model and asset mode;
- ShotFun credit balance check status, without displaying a credit estimate in chat;
- face-bearing asset whitelist status counts: ready / pending / failed;
- voice binding status: ready / omitted-with-reason / needs repair;
- required reviewable files and whether each exists;
- source-shot/story review status and source-shot coverage audit status;
- continuity mode: prompt-state-lock by default, tail-frame-bridge only when requested or required for repair;
- exact confirmation question.

User-visible review links at this video-plan confirmation checkpoint are fixed to episode folders only:

```md
可检查文件：

- [EP01](转绘方案/EP01)
- [EP02](转绘方案/EP02)
```

For single-episode projects, list only the one episode folder. For multi-episode projects, list the episode folders included in the current confirmation/generation batch; do not dump all future episodes if they are not part of the current confirmation. The folder must contain the generated segmentation, final prompt files, continuity files, and confirmation file so the right-side workbench can expand it.

Do not link generation-unit JSON, per-unit prompt files, prompt drafts JSON, source shots JSON, `.shotfun/generation_tasks.json`, asset whitelist manifests, logs, QA files, or other internal files in chat unless the user explicitly asks for debugging details.

Do not use this confirmation to re-ask whether ShotFun core ASR, default assets/materials, asset whitelist tooling, or ShotFun credit balance checking exist when `.shotfun/capabilities.json` already records them as available. Keep those as runtime facts, not producer decisions.

Run the live ShotFun credit balance check only when entering `pre-generation-confirmation`, after the generation units and required face-bearing whitelist status are known. The check must not block first-pass character images, ASR, source inspection, scene/prop assets, or reviewable preparation files.

Plan-lock rule: `转绘方案/{episode_id}/确认/pre_generation_confirmation.md`, `转绘方案/{episode_id}/分段/generation_units.json`, and the source-shot/story review must be final and mutually consistent before the confirmation question is shown. If a too-fragmented or otherwise invalid plan is discovered before any paid task is submitted, replace the plan and ask for confirmation on the corrected plan. If any paid task has already been submitted, do not silently discard it and submit a replacement; ask the user whether to run a paid repair/replacement batch.

Do not show generated-video credit estimates in chat or producer-facing confirmation text. ShotFunClaw has a unified credit-consumption detail view. If an internal readiness file needs an estimate, compute video generation cost from model duration pricing: for default `sd2.0-720p`, use 250 credits per second of requested video duration; for economy alternative `sd2_mini_720p`, use 125 credits per second. Never compute either model as credits per segment.

Chat format:

```text
阶段：生成前确认
进展：已准备好 {N} 个片段，ShotFun 积分余额检查已完成，报白已完成 {ready}/{total}。
可检查文件：
- 转绘方案/{episode_id}
- ...
下一步：请确认是否提交这 {N} 个片段进行正式生成。
```

Only after the user confirms may the agent submit paid generation.
