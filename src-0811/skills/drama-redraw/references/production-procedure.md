---
name: shotfun-drama-localization-pipeline
description: Use when converting drama/video episodes into target-locale remakes while preserving story, acting beats, blocking, expressions, music/ambience, and timing. Covers ShotFun/Seedance 2.0 production, character identity locking, scene localization, dialogue translation, optional locked-face reference videos, QA, repair, and final concat preview workflows.
---

# ShotFun Drama Localization Pipeline

Use this skill for production-grade video transfer/remake work where a source drama episode must become a target-locale drama:

- Characters receive target-locale names, casting profile, wardrobe language, and performance style derived from the user's requested output market.
- Setting, signage, UI, and visible text are localized into the target language/market when the story requires localization.
- Plot, emotional tone, actions, blocking, eyelines, expressions, pacing, music/ambience feel, and shot rhythm stay close to the original.
- Dialogue is extracted from the source language, translated/adapted into the target language, and generated inside Seedance 2.0. Do not add separate TTS for the main remake path unless the user explicitly changes the strategy.

## Core Principle

Do not treat any single reference as universally safe.

Hard source-of-truth contract:

```text
All production redraw image assets must be 16:9 horizontal images. Character sheets, scene plates, prop plates, wardrobe variants, expression variants, continuity/keyframes, and repair image assets must all pass request-level 16:9 parameters such as `--aspect-ratio 16:9` or the service-equivalent field. Do not inherit the source video or delivery video's vertical 9:16 aspect ratio. Do not rely on prompt text alone to enforce aspect ratio.

Character identity comes only from explicitly bound named @image character reference sheets: 16:9 horizontal, pure white background, left large shoulders-up front face portrait with clear facial/hair/skin/expression detail, right front/side/back full-body views.
Scene design comes only from explicitly bound localized scene keyframes. Default scene keyframes must be 16:9 horizontal plates unless a producer explicitly approves another ratio for a specific scene.
Video reference is conditional and motion-only when used: timing, blocking, camera movement, eyelines, gestures, body position, expression rhythm, and pacing.
Dialogue comes from subtitles plus ShotFun cloud ASR/local ASR/manual correction, translated/adapted into the target language, and generated inside Seedance.
```

## ShotFun Asset Whitelist Gate

Seedance 2.0 / SD2 reference generation rejects or risk-blocks images and videos that contain recognizable real human faces unless they go through ShotFun asset whitelisting first. Treat this as a hard production gate, not an optional retry tactic.

Mandatory rule:

```text
Any reference image, reference video, source-video clip, locked-face video, motion reference, or user-provided media that contains or may contain a recognizable real human face must be submitted through the ShotFun asset whitelist flow before Seedance generation.
Do not pass raw local files, public URLs, uploaded OSS URLs, or direct-url references with real or possible faces directly to Seedance.
Do not call Seedance 2.0 / SD2 until every `face_present` or `face_possible` reference has a usable `Asset://...` URI recorded in the unit manifest.
```

Whitelist-required assets include:

- original actor/source frames used as character evidence;
- target-localized character reference sheets, wardrobe sheets, expression variants, and locked-face reference videos;
- source-video-derived scene keyframes or blocking keyframes where any recognizable face remains visible;
- identity-suppressed motion references if a face is still visible after blur/downsampling/crop;
- reference videos of any kind, including source clips, locked-face clips, motion references, and generated/edited video references, unless face-free evidence is recorded;
- any user-provided or generated reference that could be interpreted as a real person face.

Whitelist is not required for face-free assets:

- empty localized scene plates;
- face-free room, street, office, bedroom, vehicle interior, landscape, or environment keyframes;
- isolated props, UI, documents, phones, laptops, bags, food, signs, or other object references;
- contact-sheet images under `原片分析/{episode_id}/抽帧/` that are only used for human review and are not sent to Seedance/SD2;
- generated scene or prop references that have no person, no portrait, and no possible face.

Record these as `face_status: face_free` with a short reason and use them directly. Do not spend time asset-whitelisting face-free scenes or props.

Default handling:

- Run the ShotFun asset preflight before each Seedance unit and resolve every face-bearing image/video reference into an `Asset://...` URI.
- Use `--asset-mode asset` and the SD2 asset pipeline for asset preflight, but do not treat "will use asset mode later" as sufficient proof. The preflight is complete only when a returned `Asset://...` URI is available.
- For SD2 Volengine assets, use the Volengine task codes: `agent_sd2_volengine_asset_group_create` for groups and `agent_sd2_volengine_asset_create` for assets.
- Reuse existing `Asset://...` references and the local asset cache when available; do not re-upload the same face reference for every segment.
- Record the asset group name or ID, each source file/URL, face status, whitelist requirement, returned `Asset://...` URI, task number, asset type, and whitelist status in the run manifest.
- Audio references do not need face whitelist. Only references marked `face_present` or `face_possible` require ShotFun asset whitelisting; empty scene plates, prop/object references, UI/document references, rooms, landscapes, and other clearly face-free assets should be recorded as `face_free` and used without whitelisting.

If asset whitelisting fails, is unavailable, or returns no usable `Asset://...` reference, stop before Seedance submission and tell the user which asset still needs a usable whitelist result. Do not "try direct anyway" for a real-face reference.
Do not silently downgrade to no-reference, scene-only, direct source video, or direct URL generation after whitelist failure. Those degraded routes require explicit user approval and must be labeled as low-fidelity experiments outside the formal redraw pipeline.

User-facing wording: preserve the hard production check internally, but do not call it "阻塞", "blocked", "blocker", "gate", or "non-production draft" in ordinary user replies. Tell the user which preparation item still needs to be completed, for example "还差资产报白结果" or "先补齐 ASR 后再提交正式生成".

Face-free exceptions:

- Empty localized scene plates with no people.
- Props, signs, UI, documents, landscapes, rooms, vehicles, and other references with no recognizable human face.
- Fully anonymized motion references where faces are removed or unrecoverably blurred; record the anonymization evidence before treating them as face-free.

## ASR Source Policy

ShotFun cloud ASR is the default production ASR path for source dialogue extraction. Local `faster-whisper` is a supplemental or fallback path, not a prerequisite that may block the workflow.

Operational rule: after source video analysis has produced a usable `原片分析/{episode_id}/视频理解/video_understanding.json`, start dialogue extraction with the configured ShotFun cloud ASR route. Do not spend the first production turn probing local ASR models, downloading local ASR dependencies, or asking whether local ASR exists unless the cloud route has already failed or the user explicitly requests local/offline ASR.

Default cloud ASR route:

1. If the source is a local MP4, use the public ShotFun core `video-subtitle` CLI with `--video-file`; it uploads the file first and uses the returned remote MP4 URL.
2. Run the ShotFun `video-subtitle` workflow or equivalent OpenAPI task path with `agent_asr_bailian_transcription`.
3. Use exactly one source video URL per ASR task: `inputParams.videoUrls = [videoUrl]`.
4. Store the returned ASR JSON, task number, remote ASR JSON URL, and any SRT/TXT derivatives under the episode run directory, usually `原片分析/{episode_id}/台词/`.
5. Record cloud ASR status in `.shotfun/asr_status.json`, including `engine: shotfun-cloud`, task number, input URL, local JSON path, and failure reason if any.

Recommended command shape when using the local ShotFun core workflow:

```bash
node "${SHOTFUN_CORE_DIR:-.}/scripts/cli/run-workflow.js" \
  --workflow video-subtitle \
  --project-code "$SHOTFUN_PROJECT_CODE" \
  --video-file "$LOCAL_SOURCE_MP4" \
  --no-burn-subtitles \
  --run-id "$RUN_ID"
```

Use `--video-url "$REMOTE_SOURCE_MP4_URL"` instead of `--video-file` only when a remote MP4 URL already exists.

Important SRT rule: `--storyboard-text` / `--storyboard-file` is correction context, not a place for test notes or operator instructions. Pass only real corrected dialogue, subtitle text, or shot/storyboard text. If no trustworthy script exists yet, omit storyboard input and use the ASR JSON as the first evidence layer.

If ShotFun cloud ASR fails, is unavailable, or the account lacks permission:

1. Record the failure in `.shotfun/asr_status.json`.
2. Try local `faster-whisper` with a preinstalled or cached model if available.
3. Try a configured mirror or pre-downloaded model cache if the environment already provides one.
4. If an OpenAI API key is available, use OpenAI transcription (`gpt-4o-mini-transcribe` for plain transcript, `gpt-4o-transcribe-diarize` only when speaker labels are required).
5. If transcription is unavailable, ask the user for subtitles, a transcript, or permission to proceed with manual dialogue extraction from visible subtitles and sampled frames.

Do not keep retrying local model downloads silently. Tell the user which ASR route is being used and continue with source-shot analysis, character/scene asset planning, and generation-readiness checks that do not depend on ASR.

## Subtitle-First Dialogue Source Policy

Always check whether the source video includes usable subtitles before relying only on ASR:

- embedded subtitle tracks;
- sidecar subtitle files next to the source video, such as `.srt`, `.ass`, `.ssa`, or `.vtt`;
- visible hard subtitles in sampled frames, contact sheets, or screenshots.

Use subtitles as a primary source for plot, dialogue, character relationships, timeline state, and visible-text decisions. Use ASR as a complementary source for subtitle-free moments, timing refinement, tone, pauses, overlapping speech, and audio cues.

When subtitles and ASR conflict, subtitles win unless the user explicitly says the subtitles are wrong. Do not average conflicting lines into a new invented line. Preserve the subtitle wording as the canonical dialogue text, and record ASR as supporting or conflicting evidence.

For every dialogue-bearing source shot or generation unit, record provenance fields when available:

```text
subtitle_text
subtitle_source: embedded | sidecar | hard_subtitle | manual
asr_text
dialogue_source: subtitles | asr | merged
conflict_resolution: subtitles_win | asr_fill_gap | no_conflict | manual_override
```

If ASR is unavailable but subtitles are readable, continue source-shot analysis and generation planning from subtitles instead of waiting.

Default final-generation route:

```text
explicitly named 16:9 white-background character reference sheets
+ explicitly named 16:9 target-locale scene keyframe
+ strict Seedance 2.0 prompt with generation-local sub-shot timing, action beats, target-language dialogue timing when present, and @image bindings
+ optional video reference only after shot-risk classification
-> final generated segment
```

Do not use the original source video as a default reference. Use it only when the source-shot risk class allows it.

## Reference Strategy V4

The production default is **no video reference** unless the shot truly needs motion assistance.

Classify every source shot and generation unit before generation:

### Class A: No Video Reference

Use for identity-critical shots:

- clear face close-ups;
- single-person or two-person dialogue close-ups;
- car interior close-ups;
- office/living-room seated dialogue;
- phone-call shots;
- emotional reaction shots;
- any shot where target-localized character identity is more important than exact body motion;
- any shot where previous attempts pulled back the source actor face, hairstyle, skin tone, costume, or original scene.

Inputs:

- named 16:9 white-background character reference sheets;
- localized scene keyframe;
- source-shot table and prompt sub-shot timing;
- target-language dialogue timing.

Do not pass original video reference to Seedance for Class A shots.

### Class B: Identity-Suppressed Motion Reference

Use only when action/blocking cannot be reliably described by prompt and keyframes alone:

- walking into frame;
- assisted walking;
- falling, catching, lifting, sitting, entering a vehicle;
- handoff or prop choreography;
- wide shots with important camera movement;
- complex multi-person staging where faces are not the main visual risk.

Prepare the source video reference as low-identity motion data:

- strip audio;
- remove subtitles/watermarks;
- downsample heavily;
- blur strongly;
- optionally crop away face-heavy areas when the action still reads;
- use only as `Video` Asset for motion, timing, blocking, eyelines, gesture rhythm, and pacing.

Class B is forbidden for face close-ups unless explicitly approved for a repair experiment.

### Class C: Multi-Keyframe Reconstruction

Use when Class A needs better action continuity but Class B causes identity leakage.

Inputs:

- 16:9 white-background character reference sheets;
- localized start keyframe;
- localized end keyframe;
- optional intermediate localized keyframe;
- precise action and dialogue timing.

Do not pass original source video. Reconstruct the shot from localized assets and structured action timing.

### Class D: Optional Locked-Face Reference Repair

Use only after Class A/B/C fail and only for the failed shot or segment.

The locked-face reference must pass QA for:

- target-localized character identity;
- correct scene/environment;
- correct action and blocking;
- no wrong background contamination;
- no source-language signage/subtitles unless the Target Localization Contract explicitly preserves them.

If a locked-face reference has correct identity but wrong scene, do not use it.

Optional repair route:

```text
if character drift persists
-> create a target-localized locked-face reference video
-> QA that reference video for character, action, and scene correctness
-> use it only if it passes QA
```

Target-localized locked-face reference videos are **not mandatory**. They are a conditional repair layer. They can stabilize identity but can also introduce wrong backgrounds, wrong staging, or weakened original motion. If the locked-face reference scene is wrong, do not use it as the main video reference.

## Production-Grade Replication Standard

Production-grade replication means the target-locale remake preserves every intentional source beat before localization changes are applied. It is not enough for the final video to preserve only the broad plot or mood.

Hard acceptance standard:

- 100% source-shot coverage: every detected real source shot is represented in the analysis table, `source_shots.v2` covers the full true source duration with no gaps, every source shot is assigned to a generation unit, and every source shot is referenced in the prompt.
- 100% cut coverage: fast-cut originals must still be represented shot by shot. Do not collapse multiple rapid cuts into one "meaningful beat" when camera angle, foreground count, speaker/listener focus, location, action, or visual state changes.
- 100% foreground-person coverage: every foreground person appearing in any source shot is recorded with role/name, count, position, and whether they are named, unnamed/background, memory/flashback, or silhouette.
- 100% action-beat coverage: entrances, exits, handoffs, prop use, kisses, falls, turns, glances, camera reveals, UI/system screens, memory cuts, and location transitions are mandatory beats, not optional flavor.
- 100% shot-language preservation: source lighting, shot size, camera angle, camera movement, composition, lens texture, color palette, transition type, and cut rhythm must be carried from source-shot analysis into the generation-unit plan and Seedance prompt.
- 100% dialogue provenance: every target-language line is traceable to corrected source-language ASR/subtitle/manual transcript and a source timestamp.
- 100% visible-text decisioning: every subtitle, sign, UI, banner, watermark, or readable text area is either removed, localized into the target language, or explicitly forbidden.
- 100% narrative-relationship coverage: every source shot must record its story function, timeline state, visibility relation, hearing relation, and conversation participation. A shot that works because someone secretly overhears, misunderstands, remembers, hides, watches unseen, or is excluded from a conversation must preserve that relationship in the localized remake.
- 100% video-analysis grounding: source-shot analysis must start from ShotFun core video analysis (`agent_video_analyze`, default `gemini-3.5-flash`) before falling back to frame-only interpretation. Frame sampling verifies and repairs the video analysis; it is not the primary story-understanding path when video analysis is available.
- 100% analysis-review preservation: a producer-readable source-shot/story review must exist before paid-generation confirmation. It must be derived from the source-shot table, not from the shorter generation-unit table, and it must preserve title cards, identity labels, subtitles, prop handoffs, entrances/exits, dialogue source notes, camera language, lighting, shot transitions, and narrative function.
- Source identity must not leak into the remake. If original actor faces are pulled through by video reference, use identity-suppressed motion references or repair the segment before acceptance.

Narrative relationship is a hard source-of-truth layer, not a prompt flourish:

- Do not stage a secret overhearing shot as a public confrontation.
- Do not stage a person who is outside the speaker's sightline as standing in front of the speaker.
- Do not let a listener reaction shot imply the speaker can see, address, or react to the listener unless the source does.
- Do not collapse "previous night passion -> next morning regret" into a generic morning wake-up. Preserve timeline causality and emotional consequence.
- Do not remove reaction shots from humiliation, betrayal, confession, misunderstanding, or eavesdropping scenes. In short drama, the listener's silent reaction is often the plot.

Sampling cadence is only for discovery, not for final analysis:

- Use 1 fps, 0.5 fps, and higher-density sampled frames for orientation and cut discovery. Do not build producer-facing contact sheets unless they are needed for QA repair, ambiguity review, debugging, or an explicit user request.
- Internal frame sampling itself is mandatory after `video_understanding.json` is usable. Write `原片分析/{episode_id}/抽帧/frame_evidence.json` and `原片分析/{episode_id}/抽帧/frames/`; contact sheets are optional review packages, not the frame evidence source.
- Use scene detection to find candidate cuts.
- Manually inspect source shots around every candidate cut and every dialogue/action transition.
- Do not decide generation units from a fixed time interval alone.
- Fixed 6-8 second units are allowed only after every source shot inside them has been individually analyzed and represented in the sub-shot table.

Required source-shot table schema (`source_shots.v2`):

```json
{
  "schemaVersion": "source_shots.v2",
  "promptVersion": "source_shots.v2.schema",
  "episodeId": "EP01",
  "sourceFileId": "原片/EP01/source.mp4",
  "analysisUnitId": "EP01_U001",
  "model": "source_shots_reconciliation",
  "analysisVideo": {
    "kind": "480p_proxy",
    "localPath": "原片分析/EP01/proxy.mp4",
    "remoteUrlSource": "shotfun",
    "derivedFrom": "source.mp4"
  },
  "durationSeconds": 3.0,
  "aspectRatio": "9:16",
  "sourceLanguage": "Chinese",
  "unitTimeRange": {
    "unitStartOffsetSec": 0.0,
    "unitEndOffsetSec": 3.0,
    "sourceStartSeconds": 0.0,
    "sourceEndSeconds": 3.0
  },
  "overallSummary": "Corrected source-only story summary.",
  "sourceCharacters": [
    {
      "sourceCharacterId": "SC001",
      "sourceNameOrLabel": "canonical source-side name or stable temporary name",
      "aliasesObserved": ["alias seen/heard in source"],
      "firstSeenTimeRange": {
        "startSeconds": 0.0,
        "endSeconds": 3.0,
        "durationSeconds": 3.0,
        "display": "00:00:00.000-00:00:03.000"
      },
      "lastSeenTimeRange": {
        "startSeconds": 0.0,
        "endSeconds": 3.0,
        "durationSeconds": 3.0,
        "display": "00:00:00.000-00:00:03.000"
      },
      "sourceRole": "source story role",
      "appearance": "corrected source appearance facts",
      "wardrobe": "corrected source wardrobe facts",
      "relationships": [
        {
          "relatedSourceCharacterId": "SC002",
          "relation": "source-side relationship"
        }
      ],
      "storyFunction": "source story function",
      "uncertainty": []
    }
  ],
  "sourceScenes": [],
  "coreProps": [],
  "visibleText": [],
  "shots": [
    {
      "sourceShotId": "EP01_S001",
      "shotNumber": 1,
      "timeRange": {
        "startSeconds": 0.0,
        "endSeconds": 3.0,
        "durationSeconds": 3.0,
        "display": "00:00:00.000-00:00:03.000"
      },
      "scene": ["SS001"],
      "characters": ["SC001"],
      "props": ["SP001"],
      "blockingSpatialRelation": "Corrected source-side positions, distance, eyelines, visibility, hearing, and spatial relation.",
      "visualAction": "[动作] shot size｜camera position/movement｜depth/texture. Corrected source action, expression, object change, and story progression.",
      "framingComposition": "Corrected source shot size and composition.",
      "cameraMovement": "Corrected source camera movement, angle, height, and speed.",
      "lightingColor": "Corrected source lighting direction, quality, color, contrast, and atmosphere.",
      "dialogueEvents": [
        {
          "dialogueEventId": "EP01_S001_D001",
          "speakerSourceCharacterId": "SC001",
          "listenerSourceCharacterIds": ["SC002"],
          "dialogueMode": "onscreen_dialogue | offscreen_dialogue | voiceover | no_dialogue",
          "observedText": "final corrected source-language line, or empty only when no speech is confirmed",
          "evidence": "asr | subtitle | audio + mouth movement | manual",
          "certainty": "high | medium | low",
          "uncertainty": []
        }
      ],
      "audioObservation": {
        "soundEffects": "source environment, Foley, transition SFX",
        "bgm": "source music intent for analysis only"
      },
      "visibleTextRefs": ["VT001"],
      "postProductionTransitions": "source subtitles, effects, filters, and transition from previous shot",
      "storyFunction": "why this source shot exists in the story",
      "uncertainty": []
    }
  ]
}
```

No paid video segment may be generated until `source_shots.v2` is complete for its full time range and has passed schema plus timeline validation. `video_understanding.json` timestamps are evidence only; if the service returns ranges beyond the real source duration, reversed ranges, or malformed time strings, repair from ffprobe/source duration, internal frame evidence, ASR/subtitles, and visible cuts before accepting source shots. The 15-second generation limit never applies to `source_shots.v2`; long source shots remain source facts and are split later only at the `generation_units.json` layer. After writing or modifying source shots, run `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-source-shots-schema.mjs --project-root "<project-root>" --scope all` or `--episode-id EPxx`, then run `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-source-timeline-coverage.mjs --project-root "<project-root>" --scope all` or `--episode-id EPxx`; if either returns non-zero or `ok=false`, repair/rebuild source shots and rerun before generation-unit planning. First-pass character reference images may still be generated earlier from stable high-confidence character candidates.

`video_understanding.json` may use visual generic labels such as `man`, `woman`, or `man in striped shirt`, but `source_shots.v2` must resolve every trackable foreground person into stable `sourceCharacters[].sourceCharacterId`, a canonical source-side name or stable temporary source-side name, and a source role. `blockingSpatialRelation`, `visualAction`, `dialogueEvents`, entry/exit, and prop handoffs must say exactly who does what to whom using those source identities. If identity is uncertain, keep the uncertainty in `uncertainty[]` and put frame/ASR/subtitle evidence plus conflict details in `source_shot_audit.json`; do not add custom evidence fields to `source_shots.json`.

Forbidden in `source_shots.json`:

- `source_shots[]`, `sourceShots[]`, `dialogue_timing`, shot-level `evidence` objects, `foreground_count`, `source_characters[]`, `character_tracking`, `story_relations`, `target_localization`, and `production_constraints`. `dialogueEvents[].evidence` is still valid because it is part of the shared `video_understanding.v2` structure.
- target character names, target scene names, target dialogue, target-market casting, `Asset://`, `@image`, prompt text, paid-generation settings, and image/voice bindings.
- duplicate root-level shot timing such as `timestamp_start`, `timestamp_end`, `duration_seconds`, `startSeconds`, `endSeconds`, or `durationSeconds`; source shot timing belongs in `shots[].timeRange`.

Evidence and reconciliation details must live in `原片分析/{episode_id}/剧情/source_shot_audit.json`: source-vs-final shot ids, frame refs, ASR segment ids, subtitle refs, OCR refs, timestamp corrections, character alias merges, conflict notes, and manual review status.

## Target Localization Contract

Do not hardcode the target as English, American, European, Chinese, Mexican, or any other fixed locale before reading the user's request. The hard rule is to derive and then lock the target localization variables.

Before writing character image prompts, scene prompts, dialogue prompts, visible-text rules, or negative constraints, create a target localization contract and store it in the run/project state:

```text
sourceLocale
sourceLanguage
targetLocale
targetLanguage
targetMarket
targetNamingConvention
targetCastingProfile
targetWardrobeStyling
targetSpeechStyle
targetVisibleTextPolicy
sourceIdentityLeakageRules
targetVisualStylePolicy
```

Examples:

- Source Chinese drama -> US English remake: English names, US short-drama casting profile, US contemporary styling, natural American English dialogue, no Chinese source identity leakage unless explicitly requested.
- Source English drama -> Chinese remake: Chinese names, Chinese casting profile, Chinese contemporary styling, natural Chinese dialogue, no English source identity leakage unless explicitly requested.
- Source Chinese drama -> Mexican Spanish remake: Mexican names, Mexican casting profile, Mexican contemporary styling, Spanish dialogue for Mexico, no Chinese source identity leakage unless explicitly requested.

Rules:

- The target contract is derived from the user's explicit request first, then source metadata, then project defaults only if the user did not specify a target.
- Lock `targetPolicy` before writing any `targetCharacters`. This is a fast deterministic mapping step inside contract creation, not a separate user-visible stage. The model may summarize source facts, but it must not decide target casting by copying source ethnicity.
- Required `targetPolicy` fields: `targetLanguage`, `targetMarket`, `targetLocale`, `targetCastingRule`, `sourceIdentityPreservation`, `targetNamingConvention`, `targetWardrobeStyling`, `targetVisualStylePolicy`, `sourceIdentityLeakageRules`.
- If the user says `英文剧`, `English drama`, `English remake`, or `转成英文` and does not explicitly ask to preserve Chinese/East Asian identity, set `targetLanguage: English`, choose an English-speaking short-drama market, set `sourceIdentityPreservation: false`, and derive target characters from English-market casting. Do not put `East Asian`, `Chinese`, `Asian`, `Chinese-drama casting`, or source-market actor wording in `targetCharacters` or character image prompts unless the user explicitly asks to preserve that identity.
- If the user says `墨西哥西语剧` or equivalent, use Mexican Spanish target naming, wardrobe language, speech style, and Mexican-market casting. If the user says `中文剧`, use Chinese target naming, wardrobe language, speech style, and Chinese-market casting. The rule is dynamic: target market controls target characters.
- Write this contract to `转绘方案/全剧/target_localization_contract.json` before creating or updating `转绘方案/全剧/series_character_registry.json`, character prompts, scene prompts, dialogue adaptation, visible-text decisions, or generation units.
- Treat the contract as the bridge from source facts to target-market production. It decides what changes for localization: character names, casting profile, wardrobe language, speech style, scene geography, visible text, props, UI, and cultural environment.
- Keep `sourceCharacters` and `targetCharacters` strictly separated. `sourceCharacters` may preserve source ethnicity, face, costume, and source role labels as evidence. `targetCharacters` must use target-localized fields such as `localizedName`, `targetCastingProfile`, `targetWardrobeStyling`, `targetVisualStylePolicy`, and `sourceIdentityLeakageRules`; it must not reuse source ethnicity/casting as the target identity unless `sourceIdentityPreservation` is explicitly true.
- Treat source shot language as the preserve layer. Timing, action beats, blocking, standing positions, eyelines, camera movement, shot size, camera height/angle, composition, cut rhythm, lighting direction/quality, atmosphere, background ambience, sound effects, and music intent should be preserved unless the user explicitly asks for a different style.
- Character image prompts must explicitly include the contract's `targetCastingProfile`, `targetLocale`, `targetNamingConvention`, and `targetWardrobeStyling`; never leave target ethnicity/casting implicit.
- Character image prompts must explicitly include the contract's `targetVisualStylePolicy`. If the user specifies a visual style such as anime, illustration, 3D, clay, comic, photorealistic live action, or documentary realism, use that style. If the user does not specify a style, inherit the source video's visual style. A live-action source stays live-action/realistic; an anime source stays anime; a 3D source stays 3D.
- Negative prompts must forbid source-identity leakage relative to the target contract, not a fixed race or culture. For example, forbid Chinese actor face only when the target is not Chinese; forbid English/American actor identity only when the target is not English/American.
- QA fails if generated characters, names, visible text, speech, or visual style read as the wrong target market or wrong requested/inherited style, even if the broad plot is correct.
- If the user's request is ambiguous, pick a conservative target contract from the project type and ask for confirmation before paid generation, but do not start from a hardcoded English/Western assumption.

## Production Replication Gates

Production work must be source-locked before it is generation-ready.

Non-negotiable gates:

- Do not begin video generation from a plot summary, rough beat list, or fixed-length chunk plan.
- Do not let Seedance infer missing entrances, exits, extra characters, props, or scene transitions.
- Do not use a single global character-count rule for a unit whose source shots change character count.
- Do not treat "close mood" as accepted if source blocking, entry timing, foreground count, or important gestures are missing.
- Do not accept a generated segment that copies source actors, source environments, source subtitles, source signage, or source UI when those elements should be localized by the target contract.
- Do not accept a generated segment that localizes the environment but loses source action beats.
- Do not accept a generated segment that keeps action beats but fails target-locale localization.

Required evidence before paid video generation:

- `原片分析/{episode_id}/剧情/source_shots.json` exists, uses `source_shots.v2`, keeps the same field structure as `video_understanding.v2`, covers the full true source duration, has no timeline gaps, and has passed `validate-source-shots-schema.mjs` plus `validate-source-timeline-coverage.mjs`.
- `转绘方案/{episode_id}/分段/generation_units.json` maps every source shot exactly once unless overlap/repair is explicitly documented.
- Each generation unit records its natural cut reason, continuity mode from the previous unit, previous-ending state summary, next-start state lock, and whether an optional previous accepted tail frame is required for enhanced continuity or repair.
- Each generation unit has a sub-shot timing table, even when it contains only one source shot.
- `转绘方案/全剧/series_character_registry.json` exists for the project and every recurring foreground person in the unit has a confirmed project-level `characterId`.
- The source episode has an episode character match file and no unresolved duplicate/new-character decision for the unit.
- Each prompt is traceable to source-shot rows, corrected ASR rows, character assets, scene assets, and video-reference decisions.
- Each source shot has a QA status of `ready` or a documented reason for manual override.
- Every source shot has a declared narrative function and timeline state.
- Every dialogue, voiceover, overhearing, and silent reaction shot has declared visibility, hearing, and conversation-participation relations.
- Any segment containing eavesdropping, hidden listening, overhearing through a door/glass/partition, or offscreen conversation explicitly forbids public-confrontation staging in the prompt.

Required evidence after generation:

- A source-aligned QA frame grid exists for every generated unit, with source frame(s) and generated frame(s) compared at matching local timestamps.
- The QA record explicitly marks foreground count, identity, scene localization, action/blocking, dialogue language, and visible text.
- Failed units are regenerated as repairs; they are not hidden by final concat.

## Production Pipeline V3

Never submit paid video generation before the source episode has a shot-level analysis.

Image generation is a shared parallel queue, not a set of serialized category stages. Before production image generation, write the asset confirmation table and resolve whether each required character, scene, and prop uses a user-uploaded asset, an AI-generated asset, or an uploaded reference followed by AI generation. Extract the required AI-generated character sheets, scene keyframes, core prop plates, wardrobe variants, expression variants, and other image references first; generate their prompts as soon as each image has enough source facts and target localization decisions; then submit all independent image jobs concurrently. High-density source sampling validates and repairs the candidate set in parallel, but it is not a serial prerequisite when video analysis already provides enough evidence. Do not wait for complete ASR cleanup, producer-facing contact sheets, exhaustive source-shot JSON, generation-unit JSON, QA JSON, review markdown, or another image category before creating ready target-language image assets. After the asset confirmation checkpoint is resolved for ready assets, do not ask the user to confirm character sheets before generating scene/prop images. Ask for confirmation only after the full required image batch for the next paid generation batch is available.

Production redraw image assets have a fixed model fallback order unless the user explicitly specifies a different image model for this run or for a specific asset: `gpt-image2` first, then `nano2` only if `gpt-image2` is unavailable or times out, then `seedream5` only if `nano2` is also unavailable or times out. A timeout is treated as an immediate fallback trigger for that asset; do not wait for manual retry on the same model before trying the next model. This applies to character reference sheets, scene keyframes, core prop plates, wardrobe variants, expression variants, continuity/keyframes, and repair image assets. Every ShotFun core image call must pass the selected model explicitly, for example `node "$SHOTFUN_CORE_DIR/scripts/cli/image-generate.js" --project-code "$SHOTFUN_PROJECT_CODE" --model gpt-image2 --prompt "<asset prompt>" --wait --agent-output`. Do not rely on `image-generate.js` defaults, generic ShotFun core model-selection advice, realism/speed heuristics, or automatic model selection for formal redraw assets. If fallback is used, record the failed model, error reason, selected fallback model, task number, prompt id, output path, and URL in the image asset results and artifacts.

Every production image generation request must also pass 16:9 aspect settings at the request/API level. Use `--aspect-ratio 16:9` when calling ShotFun core CLI or the equivalent request field in direct service calls. If width/height are required, use a 16:9 pair such as `2560x1440` or the current service-recommended 16:9 dimensions. This is required for characters, scenes, props, wardrobe variants, expression variants, continuity/keyframes, and repair images. Never reuse the source video's `9:16` aspect ratio for asset images.

## Fast Image Asset Path

The first useful producer-visible milestone is the unified image asset batch: character reference sheets, localized scene keyframes, and core prop plates needed by the next paid generation batch. Optimize for that milestone.

Required fast path:

1. Verify the source video is readable and record duration, aspect ratio, audio presence, and `.shotfun/capabilities.json`.
2. Run source video analysis through ShotFun core `video-analyze.js` by source file split into default 45-second analysis units with 1-2 seconds of overlap, and write structured `原片分析/{episode_id}/视频理解/video_understanding.json`. This is the first story/layer/relationship/camera-language evidence source and must finish before ASR, frame sampling, character extraction, target-localization planning, or generation-unit planning starts.
3. After `原片分析/{episode_id}/视频理解/video_understanding.json` is usable, immediately write `原片分析/全剧/source_asset_candidates.json` with `node agent-skills/shotfun-drama-localization-pipeline/scripts/build-source-asset-candidates.mjs --project-root "<project-root>" --episode-id "$EPISODE_ID"`. This table is the required source-only candidate list for characters, scenes, and props.
4. Create `转绘方案/全剧/target_localization_contract.json`, then use the fixed prompt `agent-skills/shotfun-drama-localization-pipeline/prompts/asset_conversion.v1.prompt.md` to convert source candidates into target assets. Store the structured model output as `转绘方案/全剧/target_asset_conversion.json`. This step must assign localized names, target casting profiles, wardrobe/styling language, visual style policy, source-leakage negative constraints, scene/prop conversion actions, and source candidate traceability.
5. Run `node agent-skills/shotfun-drama-localization-pipeline/scripts/render-asset-confirmation.mjs --project-root "<project-root>"` to render `转绘方案/全剧/series_character_registry.json`, `series_scene_registry.json`, `series_prop_registry.json`, `资产确认表.md`, compatibility `角色确认表.md`, `asset_confirmation.json`, and `character_confirmation.json` from `target_asset_conversion.json`. Every `asset_confirmation.json` row must include `sourceCandidateIds` and `targetAssetConversionId`; the render script runs `validate-asset-confirmation.mjs`, so repair/rerender if it fails. Only after validation passes, paste the compact asset confirmation table directly in chat and ask the user to confirm extraction/conversion and choose `user_upload`, `ai_generate`, or `upload_as_reference_then_ai_generate` per asset. If the user uploads a compliant reference for an asset, register it and skip AI generation for that asset.
6. Start ShotFun cloud ASR and high-density internal sampling in parallel. ASR refines exact dialogue and timing. Sampling verifies character, scene, prop, and cut evidence. Do not create large producer-facing contact-sheet packages by default.
7. Merge source scene and prop candidates into `转绘方案/全剧/series_scene_registry.json` and `转绘方案/全剧/series_prop_registry.json`, with per-episode appearances and target-localized design fields, before creating duplicate scene/prop assets.
8. Extract the required image list for the next paid generation batch: AI-generated character reference sheets, user-uploaded character sheets, scene keyframes, core prop plates, wardrobe variants, expression variants, continuity/keyframes, and any other image references.
9. Generate prompts for every required AI-generated image whose source facts and target localization decisions are ready. Submit all independent image jobs immediately into the bounded parallel image queue. Do not wait for one image category to finish before starting another category. Unless the user specified another image model, submit ready image jobs with `--model gpt-image2`; use `nano2` and then `seedream5` only as explicit availability or timeout fallbacks.
10. Register each generated or user-uploaded image in `.shotfun/artifacts.json` as soon as it lands. Switch `image-assets` to a user-review state only when the required character, scene, and prop images for the next paid generation batch are available.
11. Ask the user to inspect/confirm the full image batch grouped by role, scene, and prop. After confirmation, continue to asset whitelisting and paid video generation preparation.
12. Continue ASR cleanup, exhaustive source-shot analysis, target-shot planning, generation-unit assembly, prompt manifest writing, final prompt rendering, QA reports, review markdown, and project manifests in parallel or after the first visible image assets.

Do not let these internal files block image prompt generation, image submission, or image visibility:

- `原片分析/{episode_id}/剧情/source_shots.json`;
- `转绘方案/{episode_id}/分段/generation_units.json`;
- `原片分析/全剧/character_merge_review.md`;
- `转绘方案/{episode_id}/确认/character_asset_review.md`;
- `转绘方案/{episode_id}/分镜/target_shots.json`;
- `转绘方案/{episode_id}/提示词/prompt_manifest.json`;
- `转绘方案/{episode_id}/确认/pre_generation_gate_report.json`;
- `.shotfun/project_manifest.json`;
- `.shotfun/agent_context.md`.

If the candidate set is uncertain, generate only high-confidence characters first and mark uncertain people as pending. Do not hold back ready scene/prop/wardrobe image jobs because one minor or ambiguous character needs more analysis.

Do not create a character-image-only review pause after the asset confirmation checkpoint is resolved. The image review point is the unified image batch. If a character image finishes first, register it and keep generating scene/prop/variant images. Ask the user to confirm image assets only after the required character, scene, and prop images for the next paid video batch are available.

Pipeline stages:

1. Fast source preflight.
2. Source video analysis through ShotFun core `agent_video_analyze`, using one default 45-second analysis unit per request with 1-2 seconds of overlap and merging units into the global source timeline; this is the primary story/camera/timeline understanding path.
3. High-density internal sampling for evidence, cut repair, character/scene/prop verification, and QA; this does not define the first-pass story segmentation.
4. Source-character candidate extraction from structured video analysis plus sampled-frame verification.
5. Target localization contract and target-market character conversion.
6. Asset confirmation table and user choice: confirm whether each extracted source role, scene, and prop maps correctly to the target-market asset, and choose user-uploaded image, AI-generated image, or upload-as-reference AI generation per asset.
7. Project-level scene and prop registry merge, avoiding duplicate scene/prop assets across episodes.
8. Parallel target-language image generation for every ready AI-generated character, scene, prop, wardrobe, expression, and keyframe asset; register user-uploaded compliant character sheets directly.
9. Immediate image registration as each image lands.
10. Unified user-visible image review after the required role/scene/prop image batch is available.
11. ShotFun cloud ASR transcript, optional local ASR cross-check, internal frame sampling verification, and dialogue correction run in parallel where possible.
12. Exhaustive full-timeline source-shot table built from video analysis + frame sampling + ASR/subtitle evidence.
13. Target-localized story/script planning from the full source timeline: adapt dialogue, names, scene geography, visible text, props, wardrobe, cultural environment, and speech style for the target market while preserving source timing, action, blocking, eyelines, camera language, lighting, sound effects, and music intent.
14. Dynamic generation-unit assembly from the localized story timeline, targeting near-15-second units while respecting the 4-15 second Seedance range.
15. Face-bearing asset whitelist and optional reference-video whitelist.
16. Dialogue translation/adaptation and target-language timing.
17. Reference-strategy classification: Class A no-video, Class B identity-suppressed motion reference, Class C multi-keyframe reconstruction, or Class D locked-face repair.
18. Continuity planning: prefer natural cut points, write previous-ending/next-start prompt state locks, and decide whether the next unit may need an optional previous-tail-frame bridge for enhanced continuity or repair.
19. Prompt construction with named `@image` bindings, complete sub-shot timing, and continuity instructions.
20. Lightweight pre-generation confirmation and QA gate.
21. Seedance 2.0 generation.
22. Extract accepted tail frames only for units that need high-continuity repair, user-requested enhanced continuity, or a failed prompt-state-lock bridge.
23. Source-aligned post-generation QA gate.
24. Segment repair.
25. Normalize, concat, and preview.

### Source Video Analysis

Run this step before ASR, frame sampling, source-shot analysis, frame-led character extraction, target localization, and generation-unit planning. Except for technical media preflight such as duration/aspect/audio probing or a quick thumbnail-readability check, do not start ASR or frame extraction before ShotFun core video analysis has produced a usable structured `原片分析/{episode_id}/视频理解/video_understanding.json`. After that file is usable, immediately start target localization and registry creation from the video-analysis facts; ASR and frame sampling may run in parallel as validators and timing/dialogue refiners. ASR/subtitles are used afterward to refine exact dialogue and timing; sampled frames are used afterward to validate and repair the video understanding. Do not let ASR or frame sampling become the first story, character, timeline-layer, or camera-language source when ShotFun core video analysis is available.

Input shape rules:

- Single short video: if the user uploads one source video that is 45 seconds or shorter, treat it as one source video analysis unit.
- Folder or batch of videos: if the user uploads a folder containing multiple source videos, treat each video file as an independent source video analysis unit first. Process independent files concurrently with default video-analysis concurrency 10, then merge episode/source-file results into the project-level character registry and run-level review files.
- Medium/long single video: if one source video is longer than 45 seconds, split it into analysis units of default 45 seconds with 1-2 seconds of overlap before calling `video-analyze.js`. For action scenes, multi-speaker dialogue, fast cuts, or dense visible information, use smaller 30-45 second units. This split is only for model/service pressure management, not the final Seedance generation-unit strategy.
- For long-video analysis units, preserve global source timestamps with `sourceFileId`, `analysisUnitId`, `unitStartOffsetSec`, `unitEndOffsetSec`, and local timestamps. `video-analyze.js` must write `原片分析/{episode_id}/视频理解/analysis_units.json`, `原片分析/{episode_id}/视频理解/parts/video_understanding.part-XXX.json`, and merged `原片分析/{episode_id}/视频理解/video_understanding.json` when called with `--analysis-output-dir`. After video analysis, run `validate-analysis-units.mjs` before treating the merged file as usable. Merge or repair later `source_shots.json` using global `shots[].timeRange` timestamps, then validate the merged source schema with `validate-source-shots-schema.mjs` and validate the timeline against the real source duration with `validate-source-timeline-coverage.mjs`. If merged analysis chunks overshoot the source duration or leave gaps, repair source shots from frame/ASR/cut evidence before planning generation units.
- Prefer natural cut points near the 45-second boundary when splitting videos. If no clean boundary is available, use a short overlap around the boundary and deduplicate overlapping source shots during merge.
- Do not create Seedance generation units directly from these 45-second analysis chunks. After analysis chunks are merged into a complete source timeline, build the target-localized story/script and then dynamically pack 4-15 second Seedance generation units.

For local source MP4 files, pass the local source file to `video-analyze.js` with `--video-file`. The CLI must create a 480p analysis proxy under `.shotfun/source_proxy/`, upload that proxy through the ShotFun file service, and submit the proxy remote URL to `agent_video_analyze`. Do not upload the original high-bitrate source MP4 directly for video analysis. Use `--video-url "$REMOTE_ANALYSIS_PROXY_URL"` only when a usable remote analysis proxy / MP4 URL already exists. Do not reuse the video-analysis remote MP4/proxy URL for ShotFun cloud ASR. ASR must first extract a lightweight audio file from the local source video and upload only that audio file, or reuse an already uploaded audio URL.

Default command:

```bash
node "$SHOTFUN_CORE_DIR/scripts/cli/video-analyze.js" \
  --project-code "$SHOTFUN_PROJECT_CODE" \
  --model gemini-3.5-flash \
  --video-file "$LOCAL_SOURCE_MP4" \
  --episode-id "$EPISODE_ID" \
  --analysis-unit-id "$EPISODE_ID" \
  --source-file-id "$SOURCE_FILE_ID" \
  --analysis-output-dir "原片分析/$EPISODE_ID/视频理解" \
  --wait \
  --agent-output
```

This command submits ShotFun OpenAPI task `agent_video_analyze`, uses `SHOTFUN_API_KEY`, and deducts ShotFun credits. Do not call direct Tencent/Gemini URLs or separate Gemini keys in the production redraw path.

Use Gemini 3.5 Flash as the default production first-pass model. If the result misses key story/camera details, run a targeted repair analysis with a stronger future ShotFun core model only after the default output has been inspected.

When no explicit `--prompt` or `--prompt-file` is passed, `video-analyze.js` must read the fixed runtime prompt from `agent-skills/shotfun-drama-localization-pipeline/prompts/video_understanding.v2.prompt.md` and record `schemaVersion: "video_understanding.v2"` plus `promptVersion: "video_understanding.v2.prompt"` in the task output metadata. The fixed prompt must request concise, valid, machine-parseable JSON. Do not ask for Markdown tables, prose essays, or freeform "detailed observations" as the primary output. Preserve complete source facts, but keep field values compact so the result can be parsed, converted, and audited without excessive token spend. `video_understanding.json` is the first source-video fact layer only; it is not a target-market adaptation plan, generation-unit plan, paid-generation prompt draft, or QA risk checklist.

Use this prompt contract:

```text
You are analyzing a complete source short-drama video for a target-locale redraw/remake.

Return valid JSON only. No Markdown, no code fences, no prose outside JSON.
Be concise but complete. Preserve every intentional visual, audio, and story beat needed for a high-quality redraw.
This output is the first source-video fact layer only. Separate source facts from target localization. Do not create target character names, target-market designs, paid-generation prompts, asset refs, @image bindings, mustPreserve/mustNotChange production rules, generationUnitCandidates, or risksForGeneration in this step.

Required top-level fields:
- schemaVersion: use "video_understanding.v2".
- episodeId: source episode id if known.
- sourceFileId: stable id/path label for the source video file.
- analysisUnitId: stable id for this video-analysis unit; for videos <=45 seconds this can equal the source file id.
- model: analysis model name returned/used by the service.
- duration_seconds: source or analysis-unit duration in seconds.
- aspect_ratio: observed aspect ratio, such as "9:16".
- source_language: detected spoken/written source language if knowable.
- unit_time_range: local unit start/end and global source start/end offsets; required when analyzing a long-video chunk.
- overall_summary: concise source-story summary.
- source_characters: stable source characters and recurring foreground people. Include only source facts: visible role/name/title-card reading if visible, appearance, wardrobe, relationship, story-layer appearances, first/last timestamp, and uncertainty.
- source_scenes: source locations/environments that appear in the unit.
- core_props: props that appear clearly more than once, have a close-up, are handed off/used/revealed, contain visible text/UI, or affect plot.
- visible_text: subtitles, title cards, signage, UI, watermarks, labels, documents, phone screens, and source-language readable text. Do not decide target localization here.
- dialogue_observations: who appears to speak, who listens, offscreen/voiceover/inner monologue candidates, and whether visible subtitles support the line. Do not invent exact dialogue if unreadable; ASR/subtitles provide exact wording later.
- shots: every detected source shot/cut in source order, including very fast cuts. If the source cuts three times in one second, output three separate shots unless they are exact duplicate frames.
```

Each `shots[]` item must use a flat, compact structure with sufficient visual detail. Split spatial staging from action. Put standing position, distance, eyeline, and spatial relation into `blocking_spatial_relation`; put shot-language plus performance/action/story progression into `visual_action`. Keep picture detail in prose fields such as `blocking_spatial_relation`, `visual_action`, `framing_composition`, `camera_movement`, and `lighting_color`; do not create deeply nested objects:

```json
{
  "shot_number": 1,
  "source_shot_id": "EP01_S001",
  "timestamp_start": "00:00",
  "timestamp_end": "00:03",
  "duration_seconds": 3.0,
  "scene": ["画面中的场景/环境的列表"],
  "characters": ["画面中的角色列表，只写源片可观察事实"],
  "props": ["提取画面中的核心交互道具列表"],
  "blocking_spatial_relation": "专门描述站位、距离、视线和空间关系。格式建议：[站位] {角色A} {面对/背对/侧对} {角色B}，{距离/空间关系}；多人同屏时写清谁在前景/后景/左/右/中，谁看向谁，谁能看见/听见谁，谁被遮挡或隐藏。",
  "visual_action": "专门描述镜头语言下的动作、表情和剧情推进。格式建议：[动作] {景别}｜{机位/运镜}｜{景深/镜头质感}。{人物动作、表情变化、物体变化、剧情推进和画面内动态事件}。",
  "framing_composition": "详细描述景别和构图特征，例如近景、过肩、三分法、右侧留白、纵深透视、前景遮挡。",
  "camera_movement": "描述镜头运动及速度，例如固定机位、缓慢推镜头、低机位跟拍、手持微晃、快速摇移。",
  "lighting_color": "描述整体色调、主光源方向、光质和氛围，例如暖金色侧光、冷色顶光、低调高反差、霓虹色调。",
  "audio": {
    "dialogue": "提取这段时间内可确认的精准台词或旁白文本；若无或不可确认则留空，后续由 ASR 修正。",
    "sound_effects": "描述环境音、拟音或转场音效，例如脚步声、键盘声、whoosh。",
    "bgm": "仅记录源片背景音乐事实，例如曲风、节奏或情绪起伏；后续 promptText 不得生成背景音乐。"
  },
  "post_production_transitions": "描述字幕花字、特效滤镜及与上一镜头的转场方式，例如硬切、黑场过渡、闪白、无字幕。"
}
```

Field constraints:

- `shot_number` starts at 1 and increments by source order.
- `source_shot_id` uses a stable episode prefix, such as `EP01_S001`.
- `timestamp_start` / `timestamp_end` use global source timeline; long-video chunk merge must not leave local chunk timestamps that shift the episode timeline.
- `scene`, `characters`, and `props` are short lists; complex standing, distance, eyeline, visibility, hearing, and spatial relationships belong in `blocking_spatial_relation`.
- `visual_action` must start with shot-language shorthand in the form `[动作] {景别}｜{机位/运镜}｜{景深/镜头质感}。...`, then describe action, expression, object changes, and story progression. Do not put standing/distance/eyeline details only in `visual_action`; duplicate only when necessary for readability.
- `audio.dialogue` may be empty, but do not hide clearly readable subtitles or clear voiceover behind an empty string.
- Do not output `generation_unit_candidates`, `risks_for_generation`, `targetCharacters`, `targetScene`, `targetDialogue`, `Asset://`, `@image`, `mustPreserve`, or `mustNotChange`.

Important rules:

- Do not merge hidden listeners into public confrontation shots.
- Do not remove silent reaction shots.
- Do not infer extra characters.
- Detect and list every source camera cut, even when cuts are very fast. Do not compress fast-cut sequences into a single shot-level row.
- Preserve shot language for redraw: lighting, shot size, camera angle, camera movement, composition, transition style, lens texture, color palette, and cut rhythm are production requirements, not optional style notes.
- Preserve visible title cards and identity labels as evidence, but later localize or remove visible text for final video.
- Capture camera movement, lighting, atmosphere, lens texture, and shot transitions because these drive redraw prompts.
- Capture background audio, music, sound effects, room tone, transition stings, comedic impact sounds, and silence because these drive redraw audio and timing decisions.
- Distinguish broad plot understanding from exact dialogue. Exact dialogue will be reconciled later from subtitles and ShotFun cloud ASR.

````

The result is not a replacement for ASR. It is the canonical first-pass evidence for:

- story layers and timeline states;
- stable character identities and cross-layer relationship facts;
- shot boundaries and source-shot/cut facts;
- foreground counts, entrances/exits, prop beats, and action blocking;
- camera language: shot size, camera angle, camera movement, framing/composition, and transition from previous shot;
- lighting and atmosphere: light direction, hard/soft quality, warm/cool tone, contrast, haze, glow, bloom, and mood;
- background ambience, music, sound effects, transition sounds, impact stings, silence, and audio mood;
- lens texture and color palette;
- visible source text, subtitles, UI, signage, and watermark facts.

ASR/subtitles remain the canonical evidence for precise dialogue timing. When video analysis and ASR disagree:

- use video analysis for character names, narrative layer, visual context, and who is visible/speaking;
- use subtitles first, then ASR, for exact dialogue text and timestamps;
- record conflicts explicitly in `原片分析/{episode_id}/剧情/source_shots.json` and the producer-readable source-shot/story review;
- do not let ASR name errors create new character identities if video analysis and visible title cards identify a stable character.

If source video analysis fails:

- record the failure in `.shotfun/capabilities.json` or `.shotfun/stage_state.json`;
- continue the older frame sampling + ASR path as a fallback;
- mark `原片分析/{episode_id}/视频理解/video_understanding.json` as unavailable with the failure reason;
- do not claim the video model judged the story if the response did not include a usable analysis text.

Video-analysis repair rule:

- If sampled frames or subtitle/ASR evidence reveal a recurring or story-relevant foreground person that `原片分析/{episode_id}/视频理解/video_understanding.json` missed, merged into another role, or assigned to the wrong story layer, repair the video-understanding-derived character list before paid generation.
- Do not silently merge a reality friend, novel-world counterpart, dream/fantasy version, flashback person, screen/UI person, or memory-only person into another character only because the narrative role is parallel or the faces are similar.
- Merge across story layers only when video analysis, visible labels, dialogue, and evidence frames jointly support the same source person or the same intended target-localized character.
- Otherwise record a separate `unresolved` or `new_candidate` entry with concrete evidence frames, include it in `原片分析/全剧/character_merge_review.md`, and ask the user to confirm before paid generation if the person is recurring or plot-relevant.

### Source Shot Analysis

A source shot is the row-level story/camera record. A 45-second video-analysis unit is only a service-request chunk for video understanding. A Seedance segment is the final paid generation unit.

Analyze every real source shot, even if it is shorter than 4 seconds. Record:

- start and end time;
- foreground character count;
- character identity;
- standing/seated position and relative blocking;
- face visibility: clear face, partial face, back view, silhouette, no face;
- action, gesture, eyeline, expression change;
- camera movement and shot size;
- lighting and atmosphere: hard/soft light, warm/cool tone, low-key/high-key, haze, glow, bloom, mist, dreamy softness, intimacy, tension, comedy, dread, or pressure;
- lens texture: shallow depth of field, soft focus, motion blur, lens flare, diffusion, low contrast, overexposure, underexposure, handheld shake, zoom, push-in, rack focus;
- color palette: dominant hue, saturation, contrast, skin highlight quality, warm/cold shadow bias, source color mood;
- character state evidence: drunk, sleepy, injured, afraid, angry, dazed, conscious/unconscious, confident, hesitant, seductive, comedic, etc. Record observable symptoms, not only labels;
- eye expression and mouth action: unfocused eyes, half-closed eyelids, stare direction, tears, smile, clenched mouth, lips parted for breathing, speaking mouth movement, silent reaction;
- carry/contact/body-weight relation: bridal carry, over-shoulder waist carry, support under arm, dragging, grabbing wrist, leaning, kneeling, pinning, who bears weight, where the center of gravity falls;
- transition from previous shot: hard cut, match cut, whip pan, dissolve, fade, flash, foreground occlusion, light flare, object wipe, or continuous camera move;
- scene type and location;
- props, signs, subtitles, UI, banners, or readable text;
- core prop candidates: any prop with a clear close-up, any prop clearly visible in two or more shots, and any prop whose handoff/use/reveal affects the story;
- source-language dialogue and speaker timing;
- required target-language/target-market localization notes.
- narrative function and timeline state: previous night, next morning, flashback, memory, fantasy, reality, reaction beat, reveal, eavesdropping, confrontation, etc.;
- visibility, hearing, and conversation relations: who sees whom, who hears whom, who is addressed, who is secretly listening, who is unaware, and who must not share foreground staging.

Do not infer extra characters. If the source shot has one foreground character, the prompt and scene keyframe must also have one foreground character.

Fast-cut rule:

- A source shot is defined by the original cut structure, not by whether the shot is long or convenient for generation.
- Extremely short shots, reaction inserts, title-card shots, UI inserts, prop close-ups, flash frames, and shot/reverse-shot cuts must each get their own `sourceShotId`.
- If several rapid cuts occur inside one second, create multiple rows with precise approximate timestamps instead of merging them into one row.
- Merge only exact duplicate frames or visually continuous frames without a cut, and record why no split was needed.
- The final generation unit may combine many short source shots, but the source-shot table and prompt sub-shot timing must still preserve each cut.

Shot-language preservation rule:

- For every source shot, record and later preserve shot size, camera height/angle, lens feel, depth of field, camera movement, composition, lighting direction/quality, atmosphere, color palette, transition type, and cut rhythm.
- Do not reduce the redraw goal to plot replication. The remake should feel like the same edited scene localized into the target environment.
- If the source uses fast cut rhythm, shot/reverse-shot timing, push-in, handheld shake, rack focus, soft bloom, low-key contrast, warm/cool color contrast, or a stylized transition, the generation prompt must explicitly carry it forward.

Shot analysis must be exhaustive before generation-unit assembly:

- Create scene-cut and high-density sampled frames for internal analysis. Do not create or register large producer-facing contact-sheet packages by default; create them only for QA repair, ambiguity review, debugging, or an explicit user request.
- Review additional frames around cut boundaries, actor entrances/exits, phone/prop use, handoffs, reveal moments, and any ASR line boundary that could hide a short shot.
- For fast-cut sources, inspect every detected cut boundary and at least one frame on both sides of each boundary. If the video model misses a cut, add it manually from sampled frames.
- Assign every detected source shot to a generation unit.
- Every source shot inside a generation unit must appear in the prompt as a sub-shot row with local timing.
- Write `原片分析/{episode_id}/剧情/source_shot_story_review.md` after the source-shot table is complete. This producer-readable review must include the story overview, source-shot table, visible text/OCR decisions, character/title-card readings, dialogue provenance, camera/lighting notes, localization notes, and generation-unit mapping. It is the reviewable analysis artifact; `generation_units.md` is not a substitute.
- Do not summarize an 8-15 second unit as a single action when it contains entrances, exits, third-person appearances, object handoffs, kisses, flashbacks, UI/system screens, or location changes.
- If a person appears in any source sub-shot, even briefly or in a memory/flashback, add that person to the unit cast or explicitly label the person as anonymous/background and preserve the count.
- Character entry beats are mandatory action beats. If the source shows a door opening, a curtain being pulled, or a character walking into frame, the prompt must state the entry and its timing.
- Third-person appearances are mandatory even if brief, silent, blurred, or partly hidden. Record whether the third person is foreground, background, silhouette, reflection, memory/flashback, or UI/screen content.
- If source action starts before a character is fully visible, record the pre-entry state separately from the fully entered state.
- When scene detection misses a cut but the foreground count, location, camera angle, or emotional beat changes, split it into separate source-shot rows manually.
- A generation unit is invalid if any source shot inside it is not represented in the sub-shot table.
- If source shots cross-cut between speakers and a hidden listener, record the hidden listener shots as their own source-shot rows. Do not absorb them into the speaker shot.
- If a scene depends on someone being unseen, behind a door, behind glass, outside a room, around a corner, or in a blind spot, record the exact spatial relation and forbid staging them in the same public foreground as the speakers.
- If a scene depends on timeline causality, such as "previous night intimacy -> next morning regret," record the timeline state per sub-shot. Do not let later shots redefine earlier shots.

Minimum manual review cadence:

- Inspect scene-cut frames plus at least one frame before and after each cut.
- Inspect at least 1 fps across the whole source.
- Inspect higher-density frames around fast action, entrances, third-person appearances, phone calls, UI/system reveals, kisses, falls, collisions, prop handoffs, ambiguous carry/support actions, intoxication/dazed states, mouth movement, eye expression, and atmosphere-heavy shots.
- Use 2-4 fps internal sampled frames or temporary frame strips for any shot where action type, body-weight relation, speaking/non-speaking status, eye state, or soft-focus atmosphere is ambiguous. Do not infer these from a single frame.
- Use 2-4 fps internal sampled frames around timeline transitions, flash/dissolves, morning-after reveals, eavesdropping setups, hidden listener reactions, and any point where a character's knowledge changes. Promote them to producer-facing contact sheets only when the user needs to inspect that ambiguity.
- If a generated result misses a beat, add the missed beat to the source-shot table and prompt standard before attempting repair.

### Multi-Layer Shot Reading

Every source shot must be read in layers before prompt writing. Do not collapse the shot into a plot summary.

Required reading layers:

- `objective_frame`: foreground count, cast, location, props, visible text, frame composition.
- `action_blocking`: body positions, entrances/exits, hand placement, carry/contact type, body-weight distribution, movement path, speed, and gesture rhythm.
- `performance_state`: eye focus, eyelid state, mouth action, breathing, posture tension, consciousness level, drunkenness/dizziness/injury evidence, emotional change.
- `camera_language`: shot size, camera height, angle, handheld/stable, pan/tilt/zoom/push-in/pull-back, rack focus, framing changes.
- `lighting_atmosphere`: light direction, warmth/coolness, contrast, haze, glow, diffusion, soft-focus, bloom, dreamy/blurred mood, intimacy or pressure.
- `continuity_transition`: how this shot connects from the previous one, including hard cut, dissolve, flash, foreground wipe, light flare, match action, or continuous camera motion.
- `dialogue_mouth_status`: whether anyone actually speaks; if no one speaks, explicitly mark `no dialogue, no lip-sync` so the prompt does not invent speech.
- `narrative_function`: story job of the shot, such as previous-night passion, morning-after regret, secret overhearing, silent reaction, betrayal reveal, humiliation beat, or setup/payoff.
- `timeline_state`: whether the shot is present reality, previous-night memory, flashback, next morning, fantasy, inner thought, simultaneous cross-cut, or transition.
- `visibility_hearing_relation`: who can see whom and who can hear whom; record hidden listeners, offscreen speakers, glass/door/partition relations, and whether speakers know the listener is present.
- `conversation_participation`: speaker, addressed listener, silent listener, secret overhearer, offscreen voice, voiceover/inner monologue, bystander, or not participating.
- `must_not_misread`: likely failure modes such as "not piggyback; over-shoulder waist carry", "not bedroom; corridor", "not speaking; only breathing", "not third person; reflection only".

Character state labels must be evidence-backed. For example, write "slightly drunk: hazy unfocused eyes, half-open eyelids, limp arms, delayed reaction, weak neck control" instead of only "drunk".

Carry and contact actions must be anatomically specific. Record whether the person is carried over one shoulder, carried in both arms, supported under the arm, dragged, held by the wrist, leaning on another person, pinned, kneeling, sitting, or standing. Record who supports the weight and which body parts contact.

### ASR Transcript

ASR is a required production input for source dialogue. Do not rely on visual analysis alone to guess plot or lines.

ASR is required before paid video generation, not before ready image assets. Start ShotFun cloud ASR as early as possible after `原片分析/{episode_id}/视频理解/video_understanding.json` is usable, but do not wait for ASR JSON/SRT cleanup, dialogue review markdown, or target-language translation before generating and showing ready character, scene, prop, wardrobe, expression, or keyframe images whose prompts already have enough evidence.

Default cloud engine:

- Use ShotFun cloud ASR through `agent_asr_bailian_transcription` for the first production transcript.
- Before cloud ASR, extract source audio to `原片分析/{episode_id}/台词/source_audio/{episode_id}.wav` or `.m4a` with stable sample rate/channels. Prefer `ffmpeg -y -i "<local-source-mp4>" -vn -ac 1 -ar 16000 "<source-audio.wav>"`.
- If using the bundled workflow, call `scripts/cli/run-workflow.js --workflow video-subtitle --audio-file "<source-audio.wav>" --no-burn-subtitles`; for already uploaded audio use `--audio-url "<remote-audio-url>"`.
- For local MP4 sources, never upload the MP4 to ASR and never pass the video URL to ASR. Upload only the extracted audio file for the ASR task.
- Keep cloud ASR outputs under the episode run directory, usually `原片分析/{episode_id}/台词/`.
- Do not let local ffmpeg/ffprobe or local model permissions block the first ASR attempt when cloud ASR is configured.

Supplemental local engine:

- Use `faster-whisper` with open-source Whisper-family models for local/free transcription.
- Use Python 3.12 in an isolated `.venv-asr` environment when available.
- In `shotfun-agent`, use `scripts/cli/transcribe-local.py` and `scripts/cli/setup-local-asr.sh`.
- Keep local ASR outputs under the episode run directory, usually `原片分析/{episode_id}/台词/local/`.

Recommended model tiers:

- `small`: smoke test only; not production quality for ancient-costume drama, battle noise, names, military terms, or fast dialogue.
- `medium`: default production baseline.
- `large-v3`: high-accuracy repair pass for noisy, dense, ancient-costume, multi-speaker, or plot-critical scenes.

Required ASR outputs:

- `*.{source_language_code}.cloud-asr.json`: ShotFun cloud ASR result with source URL, task number, duration, transcripts, sentence timestamps, and word timestamps when available.
- `*.{source_language_code}.cloud-asr.srt`: human-reviewable source-language transcript with timestamps when generated.
- `*.{source_language_code}.cloud-asr.txt`: quick dialogue reading copy derived from cloud ASR.
- optional `*.{source_language_code}.local-asr.json`: local ASR result for comparison, repair, or fallback.
- optional `*.{source_language_code}.local-asr.srt`: local human-reviewable source-language transcript with timestamps.
- optional `*.{source_language_code}.local-asr.txt`: local quick dialogue reading copy.
- optional `*.{source_language_code}.asr.srt` / `*.{source_language_code}.asr.txt`: canonical merged review copies after cloud, subtitle, local, and manual correction evidence has been reconciled.
- optional `*.glossary.{source_language_code}.txt`: production glossary or corrected terms for human correction, not a hard guarantee for ASR decoding.

Example local fallback command:

```bash
.venv-asr/bin/python scripts/cli/transcribe-local.py "$SOURCE_EPISODE" \
  --output-dir "$RUN_DIR/台词" \
  --name "$EPISODE_ID" \
  --model medium \
  --language "$SOURCE_LANGUAGE_CODE" \
  --device cpu \
  --compute-type int8
````

ASR QA rules:

- Treat raw ASR as evidence, not the final script.
- Compare ASR against visible subtitles, source audio, shot context, and character mouths.
- Correct proper nouns, ancient-costume terms, military terms, system/UI terms, names, and homophones before translation.
- Do not force a long glossary into a small model as a supposed hard constraint; this can increase hallucination. Prefer a larger model plus manual/structured correction.
- Keep uncertain words marked for review instead of silently translating guesses.
- Record corrected source-language dialogue per shot/generation unit before target-language translation/adaptation.

ASR redundancy for short drama:

- ShotFun cloud ASR plus subtitles/visible dialogue evidence is the default path. Do not run local VAD/no-VAD passes just because local ASR exists.
- Add local/open-source ASR only when ShotFun cloud ASR fails, subtitles are unavailable, or QA finds likely missed dialogue in low-volume, overlapped, music-covered, whisper, voiceover, inner-monologue, offscreen, or background-human speech.
- When local ASR is used for those repair cases, prefer one targeted VAD/no-VAD comparison for the affected time range instead of a full-episode local rerun.
- For low-volume, music-covered, morning-after, whisper, voiceover, or inner-monologue repair cases, create a loudness-normalized 16 kHz mono audio file and run a no-VAD pass on the affected span.
- Treat lines that appear only in no-VAD output as candidates, not automatic truth. Verify against mouth movement, subtitles, audio, and narrative context.
- Treat prompt text that appears in ASR output as hallucination evidence and remove it from corrected dialogue.
- Production must wait only for dialogue evidence needed by the affected paid segment. Do not hold ready image assets or unrelated generation units behind full-episode local ASR repair work.
- If one ASR source says "no dialogue" but another source finds dialogue, do not mark the shot as no-dialogue until manual review resolves the conflict.

For every source shot and generation unit, attach:

- ASR segment IDs and source timestamps;
- corrected source-language text;
- inferred speaker only when supported by shot context or audio;
- target-language translation/adaptation;
- final target-language line timing used in the Seedance prompt.

### Generation Unit Assembly

Seedance 2.0 production segments must be at least 4 seconds and no more than 15 seconds. This range applies to final generation units only, not to the source-analysis method. The source video should first be analyzed as a complete timeline; then the localized story/script timeline is dynamically packed into generation units.

Dynamic grouping strategy:

- Target fewer longer units close to the 15-second upper bound when continuity allows. The practical default target is 10-15 seconds per paid generation unit, not 4-6 seconds.
- Duration is a hard production boundary: no generation unit may be shorter than 4 seconds or longer than 15 seconds.
- Source shots are analysis rows, not generation boundaries. A 1-2 second source shot must stay as a sub-shot row inside a longer generation unit unless there is a hard production reason to split.
- Prefer natural cut points over arbitrary duration: scene changes, character switches, shot/reverse-shot angle changes, completed action beats, completed dialogue beats, flash/dissolve transitions, hard cuts, or timeline shifts.
- When a natural story beat exceeds 15 seconds, split at the best available source-shot boundary, dialogue beat completion, action beat completion, emotion turn, camera-angle change, or character focus switch.
- Avoid creating a final or following unit shorter than 4 seconds. If a candidate boundary would leave the next unit under 4 seconds, rebalance by moving the boundary earlier/later within natural cut candidates, or merge/re-split adjacent units so every unit remains 4-15 seconds.
- Avoid creating any unit under 10 seconds unless it is a final remainder, a complete self-contained scene/timeline layer, a reference-strategy boundary, or a targeted repair. A unit under 10 seconds must record a concrete hard-split reason.
- Before accepting the plan, run an automatic duration rebalance pass: every formal generation unit must be 4-15 seconds. If a unit is under 4 seconds, merge it with an adjacent compatible unit or rebalance neighboring boundaries; if a unit is over 15 seconds, split it at the strongest source-shot/cut boundary and rebalance. Then run an adjacent-unit merge pass: if two neighboring units together are 15 seconds or less and share compatible scene, timeline, reference class, character set, and continuity, merge them. This repair loop is mandatory; do not ask the user to fix bad durations and do not proceed to confirmation with `<4s`, `>15s`, or adjacent short units that can be combined. After packing, run `validate-generation-scope.mjs --stage plan`; it must confirm the units cover the full `source_shots.v2` timeline and every source shot id is assigned to a generation unit.
- Do not split under 15 seconds only because the source has multiple fast cuts. Keep fast cuts as sub-shot rows inside one longer generation unit when the scene/action/dialogue continuity is coherent.
- Do not cut in the middle of a gesture, body-contact action, prop handoff, line delivery, eye reaction, mouth movement, camera move, or carry/support motion unless the cut is needed for a repair.
- When a source shot naturally changes person, location, camera angle, or narrative state, use that boundary as the preferred generation-unit boundary even if it creates shorter neighboring source shots that must be combined carefully.
- For source videos around 30 seconds or shorter, the normal formal generation plan is 2-3 units. More than 3 units is allowed only when every extra boundary has a documented hard reason such as incompatible scene/timeline layer, incompatible reference strategy, severe identity risk, aspect/layout change, or unavoidable >15-second duration split.
- Use a three-layer continuity strategy:
  1. Natural cuts first: choose scene changes, character switches, camera-angle switches, or completed action/dialogue beats so segment boundaries feel intentional.
  2. Prompt-state-lock by default: because units may be generated in parallel, summarize the previous unit's final character state, standing/seated position, eyeline, scene geography, lighting, wardrobe, prop state, camera angle, and emotional state; then write the next unit's first sub-shot so it continues from that same state.
  3. Tail-frame bridge only when needed: after a previous segment is accepted, use its extracted tail frame as the next unit's first-frame reference only for high-continuity user requests, continuity QA failures, repair passes, or unavoidable cuts inside continuous action.
- When a unit continues the same scene, same characters, same camera flow, or same physical action from the previous unit, mark `continuity_from_previous` as `prompt-state-lock` by default unless the source uses an obvious hard cut.
- When the source has a hard scene/person switch, do not force a tail-frame bridge; preserve the source cut instead.

Allowed combine conditions:

- source shots are consecutive;
- character identities do not conflict;
- location and time of day remain coherent;
- emotional beat is continuous;
- action continuity is clear;
- the generation prompt keeps an explicit sub-shot timing table.

Do not combine shots just to reach duration when character count, scene, action, or emotion changes sharply.

For each generation unit record:

- `generationId`;
- source shot IDs and sub-shot timings;
- source-shot coverage checksum: every mapped `sourceShotId`, local timing, must-preserve details, visible-text decision, dialogue provenance, camera/lighting note, and prop/entry/exit beat carried forward from the source-shot table;
- total duration;
- target duration objective and why the unit could/could not be packed closer to 15 seconds;
- `packing_reason`;
- `hard_split_reason` for any unit shorter than 10 seconds or for any plan that uses more than 3 units for a source video around 30 seconds or shorter;
- adjacent-unit merge audit: attempted merge with previous/next unit and why it was accepted or rejected;
- `next_unit_min_duration_check`;
- `rebalance_decision`;
- natural cut reason at the unit start and end;
- continuity mode from the previous unit;
- previous-ending state summary;
- next-start state lock;
- previous accepted tail frame path or `Asset://...` URI only when enhanced continuity or repair requires a tail-frame bridge;
- cast list;
- foreground character count per sub-shot;
- source action/blocking per sub-shot;
- localized scene keyframe requirements;
- named image binding plan;
- video reference plan;
- target-language dialogue timing;
- multi-layer reading notes: lighting/atmosphere, lens texture, color palette, body-state evidence, carry/contact type, weight distribution, eye expression, mouth action, and transition type;
- forbidden additions.

Generation-unit assembly must include a coverage audit:

- Every source shot ID in the episode appears exactly once in the unit map unless intentionally duplicated for overlap/repair.
- Any combined unit has a local timing table for all source shots inside it.
- The plan has completed the mandatory adjacent-unit merge pass. Adjacent units whose combined duration is 15 seconds or less must be merged unless a documented hard split reason exists.
- Units shorter than 10 seconds must be justified by a final remainder, complete scene/timeline layer, incompatible reference strategy, or targeted repair. "It contains two source shots" or "it has several cuts" is not a valid reason.
- For source videos around 30 seconds or shorter, more than 3 generation units fails QA unless the plan records a hard reason for every extra boundary.
- Any combined unit carries forward each source shot's visible text/OCR decision, identity/title-card reading, dialogue provenance, narrative function, camera language, lighting/atmosphere, entrances/exits, and prop handoff/use beats. A one-line prompt summary cannot be the only representation of a combined unit.
- Every unit start/end boundary has a declared natural cut reason.
- Any same-scene continuation across units has a prompt-state-lock continuity plan with previous-ending state summary and next-start state lock, so units can still be generated in parallel.
- If prompt-state-lock is insufficient, if QA flags a visible jump, or if the user asks for higher continuity, extract the previous accepted unit's last usable frame and use it as the next unit's starting continuity reference in a targeted repair.
- Previous-tail-frame references are visual continuity anchors only. Use them to preserve starting composition, body pose, eyeline, lighting, wardrobe, prop position, and scene geography; do not use them to override character identity, dialogue, or the source-shot table.
- If the previous tail frame contains or may contain a recognizable face, it must go through the ShotFun asset whitelist flow and be used as an `Asset://...` image reference before Seedance submission.
- Any unit that contains a character entry, exit, third-person appearance, scene transition, or important prop action must name that beat explicitly in `must-preserve details`.
- If a unit changes character count across sub-shots, the prompt must state the count change per sub-shot.
- If a unit contains a brief third person, do not write global constraints such as "two characters only"; use per-sub-shot count rules instead.
- If the original has a walking-in, turning-in, sitting-down, standing-up, leaning, looking-back, reaching, grabbing, phone-answering, or door-opening beat, the localized unit must preserve the same timed action class unless explicitly approved.
- If a shot exists mainly to establish a location, vehicle, screen, document, or character entrance, it still needs its own sub-shot row and cannot be collapsed into neighboring dialogue.
- If a source shot contains no dialogue, preserve its visual purpose instead of using it as free padding for generated speech.

Generation-unit rejection rules:

- Reject units that hide a source shot behind vague language such as "they continue talking" or "the scene progresses."
- Reject mechanically packed short units such as "two source shots per generation unit" when adjacent units can be combined under the 15-second limit.
- Reject any adjacent pair of units where both units are under 8 seconds, their combined duration is 15 seconds or less, and no hard split reason is recorded.
- Reject a source video around 30 seconds or shorter that proposes more than 3 generation units without documented hard split reasons for every extra boundary.
- Reject units whose prompt has fewer sub-shot rows than source shots.
- Reject units whose cast list omits a foreground, reflection, screen, flashback, or silent character seen in the source.
- Reject units whose scene keyframe contradicts the source shot's location category unless the localization rule explicitly changes that category.
- Reject units that require Seedance to invent how a character enters, exits, or changes position.
- Reject units that continue the same scene/action from a previous segment but have no continuity mode, no previous-ending state summary, no next-start state lock, and no explicit reason why the source cut should be hard.

## Required Assets

For each production package, maintain:

- Original episode video, copied into `原片/`.
- Source video analysis package: ShotFun core `agent_video_analyze` result, video-analysis task metadata when available, and derived source-shot/story review.
- ASR package: ShotFun cloud ASR JSON/SRT/TXT, optional local ASR cross-check JSON/SRT/TXT, and corrected source-language dialogue timing.
- Generation-unit media package, each 4-15 seconds when sent to Seedance 2.0. This is a final generation range, not a source-analysis slicing rule.
- Character bible.
- Series/project character registry: one stable project-level identity map for all episodes, including global `characterId`, canonical role/name, source evidence frames, per-episode aliases, and match history.
- Episode character match files: per-episode mapping from detected source persons to the series/project character registry.
- Character asset library: production character reference sheets. Default format is 16:9 horizontal, pure white background, left large headshot, right front full-body, side full-body, and back full-body views. Use these only for identity/wardrobe/body type. Reuse the same project-level character identity sheet across all episodes.
- Scene asset library: localized environment keyframes. Default format is 16:9 horizontal. Use these only for environment, lighting, props, geography, camera framing, and scene style.
- Core prop asset library: localized prop reference images for every core prop. A prop becomes core if it appears clearly in two or more source shots, appears in a deliberate close-up, is handed off/used/revealed as an action beat, carries visible text/UI, or affects plot comprehension.
- Segment scene keyframes: correct localized environment, correct blocking, correct visible text language, and correct foreground character count.
- Segment continuity frames: accepted previous-segment tail frames only for units marked `tail-frame-bridge`, stored under the episode continuity plan folder and whitelisted when they contain or may contain a face. They are not required for default parallel production that uses prompt-state-lock continuity.
- Conditional silent source-video reference assets only for generation units whose reference strategy requires them, audio stripped and allowlisted as `Video` Asset when faces may be present. Do not create or require these assets for Class A no-video or Class C multi-keyframe units.
- Prompt metadata per segment: duration, cast, action beats, dialogue timing, scene constraints, negative constraints.
- Asset whitelist manifest: record every image/video reference with face status and whether whitelist is required. Only `face_present` / `face_possible` references need asset group, returned `Asset://...` URI, cache status, and failure reason if unavailable.
- Source-shot table and generation-unit coverage audit.
- Per-segment pre-generation QA checklist.
- Accepted raw segment outputs and task JSON for resumability.
- Internal sampled frames for QA and repair. Producer-facing contact sheets are optional and should not be generated by default.

## ShotFun Claw Redraw Workbench Artifact Protocol

The ShotFun Claw right-side redraw workbench is file-driven. It cannot show progress from chat text alone. Every stage that creates something a producer should review must write a local file and register it in `.shotfun/artifacts.json`.

For stage state, quiet production replies, capability preflight, background concurrency, incremental refresh, and paid-generation confirmation format, follow `references/stage-protocol.md`.

Required stable directories:

```text
.shotfun/artifacts.json
.shotfun/asr_status.json
.shotfun/capabilities.json
.shotfun/stage_state.json
原片/
原片分析/全剧/
原片分析/{episode_id}/视频理解/
原片分析/{episode_id}/台词/
原片分析/{episode_id}/抽帧/
原片分析/{episode_id}/角色/
原片分析/{episode_id}/剧情/
原片分析/{episode_id}/场景/
原片分析/{episode_id}/道具/
转绘方案/全剧/
转绘方案/{episode_id}/台词/
转绘方案/{episode_id}/分段/
转绘方案/{episode_id}/提示词/
转绘方案/{episode_id}/连续性/
转绘方案/{episode_id}/确认/
结果/资产/角色/
结果/资产/场景/
结果/资产/道具/
结果/成片/
结果/视频片段/{episode_id}/
结果/视频片段/{episode_id}/质检/
```

Preferred file locations:

- Original/source videos: `原片/{episode_id}/{source_file_name}.mp4`. Keep each user-uploaded source video under its own episode folder; do not leave source videos at the project root.
- Source video analysis: `原片分析/{episode_id}/视频理解/video_understanding.json`.
- Source ASR package: `原片分析/{episode_id}/台词/{episode_id}.{source_language_code}.cloud-asr.json`, `.srt`, `.txt`, plus `.shotfun/asr_status.json`.
- Internal sampled frames and optional contact sheets: `原片分析/{episode_id}/抽帧/`.
- Source character/person extraction and evidence: `原片分析/{episode_id}/角色/source_characters.json`, `原片分析/{episode_id}/角色/evidence/{character_id}_{timestamp}_{shot_id}.jpg`.
- Episode character matches: `原片分析/{episode_id}/角色/episode_character_matches.json`.
- Series/project source character review: `原片分析/全剧/character_merge_review.md`.
- Source asset candidates: `原片分析/全剧/source_asset_candidates.json`, plus optional per-episode mirrors at `原片分析/{episode_id}/资产/source_asset_candidates.json`.
- Asset confirmation table: `转绘方案/全剧/资产确认表.md`, compatibility `转绘方案/全剧/角色确认表.md`, `转绘方案/全剧/asset_confirmation.json`, and `转绘方案/全剧/character_confirmation.json`.
- Producer-readable source-shot/story review: `原片分析/{episode_id}/剧情/source_shot_story_review.md`.
- Source-shot table: `原片分析/{episode_id}/剧情/source_shots.json`.
- Source scene extraction from each episode: `原片分析/{episode_id}/场景/source_scenes.json` or `原片分析/{episode_id}/场景/scene_requirements.json`.
- Core prop extraction from the source: `原片分析/{episode_id}/道具/core_props.json` or `原片分析/{episode_id}/道具/asset_requirements.json`.
- Target localization contract: `转绘方案/全剧/target_localization_contract.json`.
- Target-localized series character registry: `转绘方案/全剧/series_character_registry.json`.
- Target-localized series scene registry: `转绘方案/全剧/series_scene_registry.json`.
- Target-localized series prop registry: `转绘方案/全剧/series_prop_registry.json`.
- Dialogue review and target-language adaptation: `转绘方案/{episode_id}/台词/dialogue-review.md` and `转绘方案/{episode_id}/台词/dialogue_translation.json`.
- Generation-unit plan: `转绘方案/{episode_id}/分段/generation_units.json`.
- Target-shot table: `转绘方案/{episode_id}/分镜/target_shots.json`.
- Prompt binding manifest: `转绘方案/{episode_id}/提示词/prompt_manifest.json`.
- Continuity plan: `转绘方案/{episode_id}/连续性/continuity_plan.json`.
- Segment continuity frames and tail-frame bridge references: `转绘方案/{episode_id}/连续性/tail_frames/{previous_unit_id}_tail_frame.png`.
- Pre-generation confirmation/gate: `转绘方案/{episode_id}/确认/pre_generation_confirmation.md` and `转绘方案/{episode_id}/确认/pre_generation_gate_report.json`.
- Generation task status for user review: `转绘方案/{episode_id}/确认/generation_task_status.md`.
- Reusable character references: `结果/资产/角色/{character_id}_{localized_name_slug}_reference_sheet.png`.
- Reusable/project-level scene keyframes: `结果/资产/场景/{scene_id}_{slug}_keyframe.png`.
- Reusable/project-level core prop references: `结果/资产/道具/{prop_id}_{slug}.png`.
- Whitelist manifest: `结果/资产/资产报白清单.json`.
- Raw/generated segments: `结果/视频片段/{episode_id}/{unit_id}_{model}_raw.mp4`.
- Segment QA: `结果/视频片段/{episode_id}/质检/{unit_id}_*.jpg` and `结果/视频片段/{episode_id}/质检/post_generation_qa.json`.
- Final episode video: `结果/成片/{episode_id}.mp4`.

Episode grouping rule:

- If the user uploads multiple episodes, preserve one `episode_id` per source video and keep source analysis and redraw plan under that same `episode_id`.
- Project-level cross-episode files belong under `原片分析/全剧/` or `转绘方案/全剧/`. Use these for shared character matching, shared target policy, reusable character identity assets, reusable scene registry, and reusable prop registry.
- The `结果/` directory has exactly three producer-facing top-level result buckets: `结果/资产/`, `结果/成片/`, and `结果/视频片段/`.
- Reusable character, scene, prop, wardrobe, and expression assets live under `结果/资产/` so every episode can bind the same approved assets and avoid duplicates.
- Final per-episode compositions live directly under `结果/成片/` as `EP01.mp4`, `EP02.mp4`, and so on.
- Raw/generated segment videos live under `结果/视频片段/{episode_id}/`, for example `结果/视频片段/EP01/U01_sd2_mini_720p_raw.mp4`.
- Continuity materials such as accepted tail frames, prompt-state locks, and tail-frame bridge decisions live under `转绘方案/{episode_id}/连续性/`. They are planning/repair materials, not final result files.
- Do not recreate `全剧资产`, `本集资产`, or another `资产` folder under an episode for new runs. Those are legacy structures.
- Legacy flat paths such as `分析/`, `台词/`, `资产/`, `视频/`, and `审核/` are old shorthand. For new runs, write files under the grouped directories above.

Each `.shotfun/artifacts.json` item should include:

```json
{
  "id": "character:M01",
  "kind": "character",
  "label": "M01 target-localized realistic young man reference sheet",
  "path": "结果/资产/角色/M01_target_localized_young_man_reference_sheet.png",
  "stage": "image-assets",
  "status": "ready",
  "updatedAt": "2026-06-23T00:00:00Z",
  "requiresUserConfirmation": true
}
```

Valid artifact kinds:

```text
video_understanding
localization_contract
character
character_confirmation
character_registry
character_match
character_review
scene
scene_registry
prop
prop_registry
continuity_frame
dialogue
source_shot_table
generation_unit
asset_whitelist
prompt
qa_report
source_video
segment_video
final_video
```

Stage handoff:

- Start each run by reading or creating `.shotfun/capabilities.json`, then write `.shotfun/stage_state.json` with `currentStage: "capability-preflight"`.
- After source video analysis, write structured `原片分析/{episode_id}/视频理解/video_understanding.json`, register it as `video_understanding`, and continue with ASR plus sampled-frame verification.
- Before any production image generation, write `转绘方案/全剧/target_localization_contract.json`, `转绘方案/全剧/series_character_registry.json`, `转绘方案/全剧/资产确认表.md`, compatibility `转绘方案/全剧/角色确认表.md`, `转绘方案/全剧/asset_confirmation.json`, and `转绘方案/全剧/character_confirmation.json`. The registries must contain target-localized character entries, target scene requirements, and target prop requirements, not only source descriptions. Run the asset confirmation validator and rewrite/rerun on failure. Stop for user confirmation of asset extraction and upload-vs-AI choices, and paste the compact confirmation table directly in chat only after validation passes.
- After ASR/dialogue extraction, write ASR files and tell the user the dialogue artifacts are visible in the right workbench.
- After high-confidence target-localized character candidates, scene requirements, and prop requirements are identified, merge scene and prop candidates into `转绘方案/全剧/series_scene_registry.json` and `转绘方案/全剧/series_prop_registry.json`, then create prompts for all required AI-generated images whose source facts are ready and whose asset route requires AI. Write review markdown in parallel or afterward, but do not skip the target localization contract, registries, or asset confirmation table.
- Register user-uploaded compliant character sheets directly as canonical character assets. Submit AI-generated character sheets, scene keyframes, prop plates, wardrobe variants, expression variants, and other independent image prompts to the same bounded image-generation queue. Do not wait for unified image review or another image category.
- After each usable image asset lands, register it immediately. Ask the user to review the full required image batch only after the role, scene, and prop images for the next paid generation batch are available. This unified image review is required before paid video generation.
- Face-free scene and prop assets do not need whitelist before review or later prompt use.
- After generation-unit planning and pre-generation gate, stop before paid generation if any required asset or whitelist item is missing.
- After each generated segment or final preview, write the video file, update `.shotfun/artifacts.json`, and tell the user it can be inspected in the right workbench.

Chat links must stay fixed and producer-facing. Use only these user-visible checkpoint links unless the user explicitly asks for debugging files:

1. First asset confirmation: paste the compact `资产类型 / 原片名称 / 原片定位 / 目标名称 / 目标说明` table in chat, and link only `转绘方案/全剧/资产确认表.md`.
2. Image asset confirmation: link only the exact clickable Markdown lines `- [角色](结果/资产/角色)`, `- [场景](结果/资产/场景)`, and `- [道具](结果/资产/道具)`. Do not output bare labels such as `角色`, `场景`, and `道具`, because they are not clickable in the client. Do not list every image file in chat, even when many images were generated.
3. Video plan confirmation: link only the episode redraw-plan folder, such as `- [EP01](转绘方案/EP01)` or `- [EP02](转绘方案/EP02)`. The folder contains segmentation, final prompt files, continuity files, and confirmation files for right-side workbench review. Do not list segmentation files or per-unit prompt files in chat unless the user explicitly asks for debugging details.
4. Final delivery: link only each completed episode file under `结果/成片/` as clickable Markdown file links, for example `- [EP01](结果/成片/EP01.mp4)` and `- [EP02](结果/成片/EP02.mp4)`. Do not output non-clickable labels such as `成片目录` or `视频片段目录`, and do not link raw segment folders in the final delivery reply.

Do not link `.shotfun/` internals, cache/log/temp files, manifests, indexes, machine-oriented JSON files, raw segment videos, QA files, source analysis files, prompt drafts JSON, subtitle files, contact sheets, preview internals, or report HTML unless the user explicitly asks to inspect or debug them.

Quiet production mode is the default. Keep chat replies to the stage summary, the fixed checkpoint links above, one confirmation question, and final episode links. Detailed ASR, source-shot tables, prompt drafts, manifests, logs, QA checklists, and reports belong in files.

When the required character, scene, and prop images for the next paid generation batch are generated, do not list every concrete generated image file path in chat. Ask the user to inspect the full image batch through the three fixed entry links: `角色`, `场景`, and `道具`.

Empty result rule: if no core prop is found, create a real file with the empty result and evidence summary instead of omitting the stage, for example:

```json
{
  "props": [],
  "decision": "no core prop found",
  "evidence": "No prop appears clearly in two or more shots, no deliberate close-up, no story-critical handoff/use/reveal."
}
```

## Segmentation

Do not split the source video first and then analyze each clip as the main understanding path. Analyze the original video as a whole, build a complete time-aligned source story/shot table, create the target-localized story/script, then group that localized timeline into Seedance generation units.

Rules:

- Real source shots may be shorter than 4 seconds and must still be analyzed.
- Seedance 2.0 generation units must be 4-15 seconds.
- Prefer fewer longer generation units near the 15-second upper bound instead of many small independent paid tasks. A continuous 13-second source beat should normally remain one approximately 13-second generation unit, not be split into three smaller units.
- Fast cuts do not automatically mean separate Seedance tasks. Preserve fast cuts as sub-shot rows inside one generation unit when the combined duration is 15 seconds or less and the scene/action/dialogue continuity is coherent.
- Any unit over 15 seconds must be split before Seedance submission. Use source-shot boundaries first, then completed dialogue/action/emotion beats, then camera or character focus switches.
- Any candidate grouping that would leave the following or final unit under 4 seconds must be rebalanced. Move the boundary to a nearby natural cut, borrow time from the previous/next unit, or merge and re-split adjacent units until every unit is 4-15 seconds.
- Prefer natural cut points: scene changes, character switches, shot/reverse-shot changes, completed action beats, completed dialogue beats, flash/dissolve transitions, hard cuts, or timeline shifts.
- Do not split a 4-15 second continuous source span merely because it contains multiple camera cuts, several dialogue lines, or multiple source-shot rows. Express those changes in the sub-shot timing table.
- Split under 15 seconds only when the source itself has a strong boundary or production need: scene/location/timeline change, character focus switch that cannot share one prompt, incompatible reference strategy, different aspect/layout requirement, severe identity risk, or targeted repair.
- Keep complex multi-character confrontations as their own segments.
- Keep system/UI/fantasy space reveals as their own segments.
- Avoid cutting inside fast gesture/dialogue beats unless needed for repair.
- Avoid cutting inside continuous body motion, prop handoff, carry/support action, lip movement, eyeline reaction, or camera movement.
- If a cut must happen inside a continuous scene/action because of duration or repair constraints, first use prompt-state-lock continuity; use a previous-tail-frame bridge only for repair or enhanced continuity.
- If multiple source shots are combined into one generation unit, write a sub-shot timing table in the prompt.
- Combined units must preserve every internal source cut with local timing, transition type, shot size, camera movement, lighting/atmosphere, action, and dialogue mode.
- For a hard source cut to a new scene, new character focus, or new camera angle, preserve that cut instead of forcing visual interpolation.

For each segment record:

- `id`, duration, source path.
- Natural cut reason at the segment start and end.
- Target duration objective, packing reason, next-unit minimum-duration check, and rebalance decision.
- Continuity mode from previous segment: none, hard-cut, prompt-state-lock, match-action, same-scene-continuation, camera-continuation, emotion-continuation, dialogue-continuation, or tail-frame-bridge.
- Previous-ending state summary and next-start state lock.
- Previous accepted tail-frame path and `Asset://...` URI only when enhanced continuity or repair needs an image bridge.
- Characters present.
- Foreground character count per sub-shot.
- Original action/blocking.
- Expression changes.
- Camera rhythm.
- Source-language dialogue timing.
- Target-language translated/adapted dialogue timing.
- Scene localization notes.
- Forbidden elements.

## Character Identity

Create a stable project-level character asset library for recurring characters. The identity boundary is the project/series, not a single episode.

### Series Character Registry

Every redraw project must maintain a single project-level character registry:

```text
转绘方案/全剧/series_character_registry.json
```

Use this registry for both intake modes:

- multi-episode batch intake: the user uploads several or all episodes at once;
- incremental intake: the user uploads one episode, finishes it, then later adds another episode to the same project.

Do not let each episode independently decide who the characters are. Every recurring foreground character must resolve to a stable `characterId` before paid Seedance segments are generated. First-pass target-language character sheets may be generated for high-confidence candidates before the full registry review is written.

Required registry fields:

```text
characterId
canonicalName
localizedName
targetLocale
targetLanguage
targetMarket
targetCastingProfile
targetWardrobeStyling
targetVisualStylePolicy
sourceIdentityLeakageRules
sourceRoleLabels
status: candidate | confirmed | merged | retired
firstSeenEpisode
lastSeenEpisode
episodeAppearances
sourceEvidenceFrames
faceDescription
bodyType
hair
ageRange
costumeSignatures
relationshipNotes
canonicalIdentityAssetPath
wardrobeVariantAssetPaths
assetUri
mergedFromCharacterIds
needsUserConfirmation
notes
```

### Asset Confirmation Table

Before generating or accepting any production image asset, write a producer-readable asset confirmation table:

```text
转绘方案/全剧/资产确认表.md
转绘方案/全剧/角色确认表.md
转绘方案/全剧/asset_confirmation.json
转绘方案/全剧/character_confirmation.json
```

`资产确认表.md` is the canonical producer-facing table. `角色确认表.md` is retained as a compatibility character-focused view. The assistant reply at this checkpoint must directly paste a compact Markdown table in chat with exactly these columns, so target character names and target asset names are easy to copy:

```text
资产类型
原片名称
原片定位
目标名称
目标说明
```

The chat table must include recurring or plot-relevant foreground characters, required scenes, and core props that need producer confirmation. ShotFunClaw's primary redraw producers are Chinese-speaking users, so producer-facing confirmation text must be Chinese by default. `原片名称`, `原片定位`, and `目标说明` in `资产确认表.md`, `角色确认表.md`, and the compact chat table must be Chinese; `目标名称` may preserve the target-market asset name, such as an English character or scene name, because users often need to copy the exact target name. Do not paste English-only `sourceNameOrLabel`, `sourcePositioning`, `sourceRelationshipNotes`, or `targetDescription` into the user-facing confirmation table. Keep evidence timestamps, file paths, route state, and implementation details in the markdown/json files instead of the compact chat table.

If downstream image/video prompts need English production wording, keep it in internal JSON fields such as `targetDescription` and `targetVisualStylePolicy`, but also write Chinese producer-facing fields such as `sourceNameZh`, `sourcePositioningZh`, `targetDescriptionZh`, or `producerTargetDescription`. Render the Chinese producer-facing fields into the markdown confirmation tables and chat checkpoint.

After writing the four confirmation files, run the validator from the repository root:

```bash
node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-asset-confirmation.mjs --project-root "<project-root>"
```

If `原片分析/全剧/source_asset_candidates.json` is missing, malformed, or not referenced by `asset_confirmation.json.sourceCandidateIds`, this validator must fail. If the validator exits non-zero or reports `ok=false`, the confirmation package is not producer-ready. Rewrite the source candidate table, markdown, or JSON files according to the reported errors and rerun the validator until it passes. Do not paste the compact chat table, pause for producer confirmation, or continue to image generation before this validator passes.

`asset_confirmation.json` must include one row per required character, scene, and prop asset:

```text
assetId
assetType: character | scene | prop
sourceEpisodeIds
sourceCandidateIds
sourceNameOrLabel
sourceEvidenceTimestamps
sourcePositioning
sourceNameZh
sourcePositioningZh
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

`character_confirmation.json` remains character-specific and must include one row per recurring or plot-relevant foreground character:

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

The confirmation question must ask three things explicitly:

1. 是否这些角色、场景、道具的提取和目标转换准确。
2. 每个资产是由用户上传图片，还是让 AI 继续生成。
3. 如果只上传其中一部分资产，剩下的资产是否让 AI 生成。

Mixed upload/AI decisions are valid. Resolve each asset independently. If the user uploads images and says "剩下/其他/其余让 AI 生成", mark the named/upload-bound assets as `user_upload` or `upload_as_reference_then_ai_generate`, and mark the remaining assets in that scope as `ai_generate`. Do not apply one uploaded image to multiple assets unless the user says so. Do not wait for a whole category when individual asset routes are already clear.

If the user chooses `user_upload` for a character, the uploaded image must satisfy the production character reference requirement: 16:9 horizontal, pure white background, left large headshot, right front/side/back full-body views. After validation, copy or register only the canonical target asset under `结果/资产/角色/`, set `canonicalIdentityAssetPath`, set `canonicalAssetPath`, set `uploadedReferenceCompliance: compliant_production_asset`, set `userDecision: user_upload`, and skip AI image generation for that character. Keep the original upload path only as hidden `.shotfun/uploads` or `.shotfun/tmp` metadata if needed for audit; do not keep a duplicate visible upload/reference copy under `原片/`, `原片分析/`, or other producer-facing folders once the canonical target asset exists.

If the uploaded image is not a compliant three-view sheet, do not reject the whole run and do not silently use it as a canonical identity asset. Ask the user to choose one:

1. 使用这张图作为参考，由 AI 生成一张符合要求的三视图角色图。
2. 用户重新上传符合要求的三视图角色图。

For option 1, set `userDecision: upload_as_reference_then_ai_generate`, keep `uploadedReferencePaths` as the source reference, set `threeViewGenerationReferencePath` after generation, and register the generated compliant sheet under `结果/资产/角色/` before paid video generation. For option 2, set `userDecision: needs_reupload` and wait for a corrected upload.

If the user chooses `user_upload` for a scene or prop, accept the uploaded image as canonical when it is clear, legible, and matches the target description; store only the canonical target asset under `结果/资产/场景/` or `结果/资产/道具/`, set `canonicalAssetPath`, and skip AI generation for that asset. Keep any original upload only as hidden `.shotfun/uploads` or `.shotfun/tmp` metadata, not as a duplicate visible project file. Scene and prop uploads do not need the character three-view format. If a scene or prop upload contains or may contain recognizable faces, record `face_possible` and require asset whitelisting before paid video generation.

If the user chooses `ai_generate`, keep `userDecision: ai_generate`, create the asset prompt from the target-localized registry fields, and submit it through the normal image generation fallback order. Character prompts must use target-localized character registry fields; scene and prop prompts must use target scene/prop registry fields.

Registry conversion rule:

- `faceDescription`, `bodyType`, `hair`, `ageRange`, and `costumeSignatures` may preserve source evidence, but character image prompts must not copy them as the target design by default.
- Every registry entry must include a separate target-facing design summary such as `targetCharacterDesign` or equivalent notes derived from the Target Localization Contract.
- If the source evidence says `East Asian woman` and the target contract says `US English short drama`, the target-facing design must become a plausible US English-market character profile, not `East Asian woman`, unless the user explicitly requests an East Asian character in the target adaptation.
- If the source is English and the target is Chinese, or Chinese and the target is Mexican Spanish, apply the same rule in the other direction: source-market appearance is evidence; target-market casting is production direction.
- Character image generation is not allowed from a registry entry whose target fields are missing, vague, or merely copied from source evidence.

Required per-episode match file:

```text
原片分析/{episode_id}/角色/episode_character_matches.json
```

Each episode match record must include:

```text
episodePersonId
sourceShotIds
timestamps
evidenceFramePaths
matchedCharacterId
matchStatus: matched | possible_match | new_candidate | background_only | unresolved
confidence: high | medium | low
matchEvidence
conflictEvidence
requiresUserConfirmation
decision
```

For multi-episode batch intake:

1. Scan all uploaded episodes enough to identify high-confidence recurring character candidates and image requirements before the first unified image batch. Continue the deeper cross-episode merge review in parallel.
2. Extract clear evidence frames for recurring foreground people from every episode.
3. Cluster likely same-person appearances across episodes using visual evidence, dialogue names, role labels, relationships, wardrobe continuity, and scene context.
4. Write `转绘方案/全剧/series_character_registry.json`, `原片分析/全剧/character_merge_review.md`, and per-episode match files.
5. Ask the user to confirm possible duplicates, uncertain matches, and new recurring characters when those decisions affect paid generation. High-confidence recurring candidates may begin target-language character sheet generation while the merge review is being written, and independent scene/prop images may run in the same image queue, but paid video generation still waits for required character decisions and unified image confirmation.
6. Generate one canonical identity asset per confirmed project-level character.
7. Generate episode/scene wardrobe variants under the same `characterId` only when costume changes affect readability.

For incremental single-episode intake:

1. If the registry does not exist, create registry v1 from the first episode and immediately generate first-pass target-language sheets for high-confidence recurring characters. Ask the user to confirm the image direction from the concrete character images, not from JSON alone.
2. If the registry exists, treat the new episode as an incremental match pass.
3. Match every recurring foreground person in the new episode against existing `characterId`s before creating any new production character asset.
4. High-confidence matches reuse the existing canonical identity asset.
5. Medium-confidence matches become `possible_match` and must be shown in `原片分析/全剧/character_merge_review.md` for user confirmation before paid generation.
6. Low-confidence unmatched recurring people become `new_candidate`, not production characters, until the user confirms them or the evidence becomes clear.
7. Background-only or one-off people stay out of the canonical registry unless they become recurring, speak plot-critical dialogue, or affect staging.

The user-facing merge review file must be readable without opening machine JSON. In `原片分析/全剧/character_merge_review.md`, group candidates by decision needed:

- confirmed matches that will reuse an existing `characterId`;
- possible duplicates that need user confirmation;
- proposed new recurring characters that would create a new production identity asset;
- background or one-off people that will not receive a production identity asset.

For every possible duplicate or new recurring character, include the episode number, visible role/name labels if known, evidence frame paths, short face/body/hair/costume comparison notes, the proposed decision, and the exact consequence of approving it. Ask the user to review the linked evidence frames in the right-side redraw workbench before continuing.

Character merge rules:

- If two candidates are the same source person, merge them into the older or user-confirmed `characterId`; do not keep both as separate production characters.
- Keep `mergedFromCharacterIds` so previous episode match files remain auditable.
- If a generated identity asset already exists for the duplicate candidate, mark it retired and stop using it in new prompts.
- Never regenerate a canonical identity sheet for an existing confirmed character just because a later episode has different lighting, hairstyle visibility, angle, or costume.
- Costume, injury, makeup, age progression, disguise, or scene-specific clothing belongs in wardrobe/state variants under the same `characterId`, not in a new identity.

User confirmation is mandatory before paid video generation when:

- the same-looking person appears under different episode-local names or labels;
- two candidates have similar faces/body/hair but conflicting role labels;
- a later episode appears to introduce a "new" person who resembles an existing confirmed character;
- the match confidence is medium or low for a recurring foreground person;
- a candidate would cause a new production character identity asset to be generated.

Production hold rule: do not create a Seedance manifest and do not submit paid video generation for any unit whose recurring foreground character has `matchStatus: possible_match`, `new_candidate`, or `unresolved` without explicit user confirmation. First-pass character assets may be generated for high-confidence candidates before the full merge review file is complete, but those assets must not be used for paid video generation until required character decisions are resolved.

First extract source character facts from `原片分析/{episode_id}/视频理解/video_understanding.json` and validate them with clear frames from all uploaded episodes, or from the current episode plus the existing registry when processing incrementally. Then create/update an original character card:

- original role name or label;
- representative source frames;
- age range;
- body type;
- face shape;
- hairstyle;
- costume identity;
- role, status, and personality;
- relationship to other characters.

Then convert those source facts through `转绘方案/全剧/target_localization_contract.json` into target-language character assets.

Target-localized casting is a hard acceptance rule:

- Use the Target Localization Contract before writing any character prompt. The fixed rule is explicit target localization, not a fixed target value.
- Do not start target character entries from the source character description. Start each target character from the locked `targetPolicy`, then add only story role, age range, silhouette, performance state, and wardrobe/function details that are compatible with the target market.
- Source ethnicity and source-market casting are evidence fields only. They must stay in `sourceCharacters`, `sourceEvidence`, or leakage-negative fields. They must not become `identityNotes`, `targetCastingProfile`, `targetCharacterDesign`, or the first sentence of a character image prompt unless the user explicitly asks to preserve the source identity.
- Every production character must have a target-localized name before the character sheet prompt is written. Keep source names, pinyin, title-card names, or foreign names only when the target contract says they should remain.
- Store both the source role label and the localized name, for example `sourceRoleLabels: ["唐糖"]`, `localizedName: "Tessa Hart"`, `targetLocale: "US English short drama"`; or `sourceRoleLabels: ["Emily"]`, `localizedName: "林若溪"`, `targetLocale: "Chinese short drama"`; or `sourceRoleLabels: ["唐糖"]`, `localizedName: "Valeria Cruz"`, `targetLocale: "Mexican Spanish short drama"`.
- The character should look like a plausible actor in the target-locale drama, not a copied source actor.
- Do not preserve the source actor's facial identity, source-market makeup, hairstyle language, wardrobe styling, or culturally specific styling unless the user explicitly asks to preserve that identity.
- The reference prompt must include concrete target-environment wording from the contract: target market, target casting profile, target naming convention, target wardrobe/styling language, and the selected localized name.
- The positive prompt must not say only `localized`, `target environment`, or another vague umbrella term. It must name the target population/casting profile clearly enough to guide the image model, such as `Chinese modern short-drama casting`, `US Latina young professional`, `Mexican contemporary drama actor`, `Black American executive`, `British university student`, or another producer-approved target-locale choice.
- The negative prompt must explicitly forbid source-identity leakage relative to the contract, such as source actor resemblance, source-market casting, source-market styling, source-language name text, subtitles, logo, and watermark. Do not hardcode `Chinese actor face` unless the target is not Chinese and the source identity risk is Chinese.
- Character QA must fail immediately if the generated person reads as the original source actor, a generic source-market cast member, or otherwise not aligned with the target localization contract.
- Failed target-localized casting is repaired before user confirmation; do not ask the user to approve a character sheet that violates the target-localized casting rule.
- Character visual style is controlled by the Target Localization Contract's `targetVisualStylePolicy`, not by a fixed photorealistic default. User-specified style wins. If the user does not specify style, inherit the source video's visual style.
- Character QA must fail if the sheet does not match the requested or inherited style. For a live-action source with no style override, anime/cartoon/manga/CGI/painted/illustrated/game-character-like outputs fail. For an anime or stylized source, photorealistic live-action outputs fail unless the user requested realism.
- Do not show failed character sheets as reviewable production assets. Discard or retire them, regenerate with stricter target-casting and target-visual-style constraints, then register only the usable replacement.

Required character image prompt contract:

```text
Create a production character reference sheet for {localizedName}, a native-feeling character for {targetLocale}. The internal source role label is {sourceRoleLabel}; use it only to understand story function, never as visible text, ethnicity/casting identity, or prompt-facing character identity.
Target casting: {explicit targetCastingProfile from the Target Localization Contract}.
Target language/market: {targetLanguage}, {targetMarket}.
Target visual style: {explicit targetVisualStylePolicy from the Target Localization Contract; user-specified style first, otherwise inherited from the source video}.
The person must read as a native character in the target-locale drama, not as the original source actor.
Use contemporary {targetLocale} styling, hair, makeup, wardrobe language, and performance presence appropriate to the role.
Use the target visual style consistently. If targetVisualStylePolicy is live-action/realistic, use realistic human actor, natural face, natural skin texture, real-world fashion styling. If targetVisualStylePolicy is anime/illustration/3D/stylized, use that exact style while preserving the same reference-sheet layout.
16:9 horizontal reference sheet, pure white background.
Left side: one large clean front face portrait from shoulders up, showing clear facial features, hairline, hairstyle, skin texture, eyes, nose, mouth, and expression detail.
Right side: full-body front view, side view, and back view of the same person, same face, same hair, same age, same body type, same wardrobe and shoes.
No story background, no props, no subtitles, no source-language text, no logo.
Negative: wrong visual style relative to targetVisualStylePolicy, source actor resemblance, wrong target-market casting, source-market styling leakage, source-language name text, subtitles, logo, watermark, {contract-specific source identity leakage terms}.
```

Never leave target ethnicity/casting implicit. If the user changes the target language/market mid-project, update the Target Localization Contract and regenerate or retire incompatible character assets before paid generation.

Character asset requirements:

- Default production asset is one 16:9 horizontal reference sheet per character.
- Pure white background only for the default reference sheet.
- Left side: one large clean front face portrait from shoulders up, large enough to inspect facial features, hair, skin texture, and expression details.
- Right side: three full-body views of the same character, front view, side view, and back view, evenly spaced.
- Same face, hairstyle, age, body type, skin tone, wardrobe, and shoes across all four views.
- Full-body views must show the whole body and wardrobe without cropped feet.
- Use the requested visual style; if the user did not specify one, inherit the source video's visual style. Live-action sources default to realistic live-action reference sheets, anime sources default to anime reference sheets, 3D sources default to 3D reference sheets, and so on.
- Name the target casting profile from the Target Localization Contract in every character image prompt.
- Expression variants may be generated as supplementary assets, but they do not replace the default 16:9 headshot + three-view reference sheet.
- Expression variants for major emotions when needed.
- No story scene background.
- No street, diner, UI, signs, subtitles, logos, or props that could pollute later generations.
- Same age, body type, hair, wardrobe language, and role identity across the episode.

Scene-wardrobe asset rule:

- Do not use one global character sheet as the wardrobe source for every scene.
- Keep a stable identity sheet for each recurring character, then create scene-specific wardrobe sheets when the source costume changes.
- Scene-specific wardrobe sheets must keep the same face, age, hair, body type, and identity as the identity sheet, but lock the local wardrobe for that scene: morning white sheet, silver KTV dress, office suit, wedding dress, hospital gown, armor, etc.
- In the prompt, state which image supplies identity and which image supplies scene wardrobe when they differ.
- If a character reference contains black dress, armor, robe, or other strong costume, explicitly forbid that costume in scenes where the source wardrobe is different.
- For hidden-listening, party, KTV, wedding, hospital, courtroom, or office scenes, create wardrobe-specific character references before video generation if wardrobe correctness affects plot readability.

Use character assets as image references for every segment where the character appears. In prompts, every character image must be bound with a concrete character name, not an abstract label.

Required binding style:

```text
@image1 is Adam.
Use @image1 only for Adam's face, hairstyle, age, body type, skin tone, robe, and character identity.

@image2 is Alex.
Use @image2 only for Alex's face, age, body type, armor, helmet, and character identity.
```

Do not write only:

```text
@image1 = character identity reference
```

This is too abstract and must not be used in production prompts.

## Scene Keyframes

Create target-locale keyframes from the source shot analysis and Target Localization Contract.

Default scene asset rule:

- Use 16:9 horizontal scene plates by default, even when the final video is vertical.
- Scene image requests must pass request-level 16:9 aspect settings; do not rely only on prompt wording.
- Scene plates must be target-locale references, not source-frame copies.
- Scene plates are environment references, not promotional graphics. They must show one coherent physical environment with clear geography, entrances/exits, foreground/midground/background, lighting direction, color mood, and usable camera framing.
- Scene plates should be empty or character-free unless a producer explicitly requests a blocking keyframe with people.
- Scene plate prompts must explicitly say: `empty environment plate, no people, no captions, no subtitles, no readable text, no overlay text, not a poster, not a title card, not an infographic, not a storyboard panel, not a split-screen collage`.
- Do not use phrases that invite graphic design or title cards, such as `short drama cover`, `poster`, `opening title`, `dramatic title`, `text card`, `story explanation`, `scene and prop keyframe`, or `reference board`.
- Do not use 21:9 as the default. Ultra-wide plates can make corridors, rooms, and streets too wide and can distort Seedance's sense of space.
- Use 21:9 only for a specific approved ultra-wide environment need, and record the approval in the run manifest.

Keyframe responsibilities:

- Localized setting and visible text.
- Blocking and camera framing.
- Costume and mood.
- UI/system text language when applicable.
- Correct foreground character count.
- Correct relative position when characters appear.

Keyframe QA gates:

- No source-language/source-market text leakage when the target contract requires localization.
- No generated text of any kind unless a producer-approved exact sign/UI text is required for the story. Reject Chinese characters, English title text, unreadable pseudo-text, labels, captions, subtitles, lower-thirds, posters, title cards, and explanatory overlays.
- No unreadable or wrong-market signage when the scene should be localized.
- No unwanted subtitles.
- No poster/title-card composition. The image must look like a usable production environment frame, not a marketing thumbnail or story beat explainer.
- No split-screen collage, duplicated architecture, ghosting, repeated gates/rooms/vehicles, or multi-panel layout.
- Correct scene type: diner, street, ether realm, virtual space, etc.
- Correct characters and relative positions.
- If the source shot has one foreground character, the keyframe must not add a second foreground character.

If a scene keyframe is wrong, regenerate it before video generation.

Scene keyframes must also be explicitly bound by name:

```text
@image3 is the localized scene keyframe for the mountain fortress overlook.
Use @image3 only for environment, lighting, props, geography, camera framing, and target-locale scene style.
Do not use @image3 for character faces or character identity.
```

Scene specificity rule:

- Do not use a generic location label when the story depends on a specific type of room.
- "Bar" is not the same as private KTV/VIP karaoke room; "bedroom" is not the same as morning-after hotel suite; "street" is not the same as alley, diner exterior, or ether space.
- Scene plates and prompts must name functional layout: door, corridor, glass partition, blind spot, sofa arrangement, cake table, microphones, screen, bed, window, bathroom door, desk, vehicle seat, etc.
- If a scene depends on someone hiding, overhearing, entering, or being unseen, the scene plate should support that geography with a doorway, side corridor, glass partition, screen, curtain, or other spatial separator.
- Avoid visible text unless it is needed. If needed, whitelist exact target-language text. For private KTV scenes in an English target, prefer abstract waveform graphics or English text such as `KARAOKE`, `VIP LOUNGE`, or `PRIVATE ROOM`; for other targets, use equivalent producer-approved target-language text.

## Core Props

Extract and track core props from the original source before generation. Do not rely on Seedance to invent important props from prompt text alone.

A prop is a core prop if any condition is true:

- it appears clearly in two or more source shots;
- it has an intentional close-up, insert shot, reveal shot, or UI/document readable moment;
- it is handed off, grabbed, opened, worn, placed, dropped, shown to another character, photographed, or otherwise used as an action beat;
- it identifies the scene, relationship, status, job, threat, promise, clue, memory, or plot turn;
- it contains visible text, a logo, UI, document content, label, badge, phone screen, message, sign, ticket, medical record, contract, weapon, ring, gift, drink, microphone, vehicle key, or other story-specific object.

For every core prop, create a prop record:

```text
propId
source names / aliases
source shot IDs and timestamps
appearance count
close-up evidence
story function
localized design decision
visible text decision
required image asset path
Seedance binding name
must-preserve usage beats
forbidden substitutions
QA status
```

Core prop image assets should be clean, localized references. Default prop assets must be 16:9 horizontal isolated object plates: a single core object centered on a pure white or very light gray seamless background, full object visible, sharp focus, neutral product-reference lighting, no hands, no people, no environment, no scene context, no labels, no captions, no text overlays, and no watermark. Prop image requests must pass request-level 16:9 aspect settings; do not rely only on prompt wording. Do not ask for front view plus side detail, multi-angle view, split view, collage, inset detail, repeated copies, or comparison layout in one prop asset; those phrases cause duplicated/ghosted props. If a prop truly needs multiple orthographic views, create a separately approved prop turnaround sheet and label it as such, not the default core prop plate. If the prop contains story-critical text, localize or whitelist the exact target-language text before generation; otherwise the prop asset must contain no readable text.

Prop prompt required pattern:

```text
16:9 horizontal single isolated prop reference image of {target prop name}. One object only, centered, full object visible, pure white or light gray seamless background, neutral studio/product lighting, sharp realistic material details. No environment, no road, no room, no people, no hands, no split-screen, no collage, no side-detail inset, no duplicate object, no labels, no captions, no readable text, no logos unless explicitly approved.
```

For vehicles used as props, default to the same isolated rule: one full vehicle on a clean white/light gray background, not parked in the story scene. Use a scene keyframe, not the prop plate, to show where the vehicle sits in the environment.

Core prop binding style:

```text
@image4 is the localized prop reference for the silver wedding ring.
Use @image4 only for the ring design, material, scale, and engraved English text.
Do not use @image4 for character identity, faces, scene layout, or unrelated props.
```

Prop QA gates:

- One and only one primary object unless the asset is an explicitly approved set, pair, or kit.
- No environment background, road, prison gate, room, hands, people, or scene action in the default prop plate.
- No split-screen, multi-panel, comparison view, front/side combined layout, duplicate object, ghosted object, or inset detail image.
- No labels, captions, readable text, logos, license plate text, or watermark unless the exact text/logo is approved and story-critical.

## Series Scene And Prop Registries

Per-episode scene and prop extraction must be merged into project-level registries before generating duplicate assets:

```text
转绘方案/全剧/series_scene_registry.json
转绘方案/全剧/series_prop_registry.json
```

`series_scene_registry.json` must include:

```text
sceneId
canonicalSceneName
targetLocalizedSceneName
sourceEpisodeAppearances
sourceShotIds
sourceEvidenceFrames
functionalLayout
targetMarketDesign
visibleTextPolicy
lightingAtmosphere
cameraUseNotes
canonicalAssetPath
assetUri
mergedFromSceneIds
status
notes
```

`series_prop_registry.json` must include:

```text
propId
canonicalPropName
targetLocalizedPropName
sourceEpisodeAppearances
sourceShotIds
sourceEvidenceFrames
storyFunction
targetMarketDesign
visibleTextPolicy
canonicalAssetPath
assetUri
mergedFromPropIds
status
notes
```

Merge rule:

- If two episodes use the same functional location or story prop, reuse one `sceneId` or `propId` and one canonical asset unless the target-market design must visibly differ.
- If a scene changes only by lighting, time of day, decoration, or camera angle, keep the same `sceneId` and create variants only when generation fidelity requires them.
- If a prop appears in multiple episodes, keep one `propId` and record all appearances; do not generate a new prop asset per episode.
- Store all approved scene and prop images under `结果/资产/场景/` and `结果/资产/道具/`, not under per-episode asset folders.

If a core prop appears in a generation unit, the prompt must name the prop, bind its image reference when visual fidelity matters, and preserve its timed usage beat. If the prop is intentionally removed or localized into a different object, record the approval and rationale in the generation unit.

## Video References

### Source Video Reference Is Conditional

Original source video is not the default video reference for final Seedance generation. It is allowed only for Class B identity-suppressed motion reference units or explicitly approved repair experiments.

Do not use original source video reference for:

- clear face close-ups;
- single-person or two-person dialogue close-ups;
- car interior close-ups;
- phone-call shots;
- office/living-room seated dialogue;
- emotional reaction shots;
- any shot that has already shown source-identity leakage.

For those shots, use Class A no-video generation or Class C multi-keyframe reconstruction.

### Identity-Suppressed Motion Reference

Prepare with:

```bash
ffmpeg -y -v error \
  -i "$SOURCE_SEGMENT" \
  -map 0:v:0 -an \
  -vf "delogo=...,scale=180:320,gblur=sigma=10,scale=720:1280,format=yuv420p" \
  -c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p \
  "$SEGMENT_SOURCE_VISUAL_ONLY"
```

Then create a `Video` Asset:

```bash
node "${SHOTFUN_CORE_DIR:-.}/scripts/cli/project-assets.js" \
  --action asset-create \
  --name "${GROUP_ID}_source_visual_only_video" \
  --group-id "$VIDEO_ASSET_GROUP_ID" \
  --file "$SEGMENT_SOURCE_VISUAL_ONLY" \
  --asset-type Video \
  --project-code "$SHOTFUN_PROJECT_CODE" \
  --task-code agent_sd2_volengine_asset_create
```

Use identity-suppressed silent video for motion, timing, blocking, body position, eyelines, gesture rhythm, expression rhythm, and camera rhythm only. Never keep its audio. Do not let the source video define character face, ethnicity, hairstyle, costume, skin tone, makeup, original props, original text, or original scene design.

Every prompt using a video reference must include:

```text
Video reference rule:
Use the video reference only for body motion, blocking, camera movement, shot timing, eyelines, gesture rhythm, body position, expression rhythm, and pacing.
Never use the source video's actor face, ethnicity, hairstyle, costume, skin tone, makeup, original props, original text, signage, banners, subtitles, or original scene design.
```

Clear-face or strong-costume shots must default to Class A no-video or Class C multi-keyframe reconstruction. Use a video reference only if a producer explicitly accepts the identity-leakage risk for that repair attempt.

### Optional Locked-Face Reference Video

Use only when the default route causes unacceptable character drift or source-actor/source-market face pullback.

It is not required by default.

Before using a locked-face reference video as main video reference, QA it for:

- Character identity correct.
- Scene/environment correct.
- Action and blocking close enough.
- No wrong background that could contaminate final generation.
- No source-language signage/subtitles unless the Target Localization Contract explicitly preserves them.

If the locked-face video has correct identity but wrong scene, do not use it as the main video reference. Instead repair with Class A no-video or Class C multi-keyframe reconstruction, using portraits and corrected localized keyframes.

GROUP8 lesson: a locked-face reference video with a street/diner background incorrectly pushed the system-screen segment into a street scene. The repair must use the correct ether-realm keyframe and portrait, with no contaminated locked-face reference and no source video reference unless explicitly approved.

## Seedance 2.0 Final Generation

Use formal quality route:

- Default model: `sd2.0-720p`
- Economy alternative model: `sd2_mini_720p` when the user explicitly asks for lower cost, faster iteration, or high cost-performance. Do not switch from `sd2.0-720p` to `sd2_mini_720p` silently.
- Aspect: match the source unless the user requests a format change, e.g. `16:9` for horizontal source or `9:16` for vertical source.
- Duration: generation unit duration, 4-15 seconds
- Audio: `--generate-audio`
- Asset mode: `asset`
- Image refs: explicitly named character assets + explicitly named scene keyframe, all whitelisted when they contain or may contain a real face
- Video ref: none for Class A and Class C; identity-suppressed motion Asset only for Class B; locked-face video Asset only for Class D after QA and whitelist

Paid generation submission must use the locked final plan:

- `转绘方案/{episode_id}/分镜/target_shots.json`, `转绘方案/{episode_id}/分段/generation_units.json`, `转绘方案/{episode_id}/提示词/prompt_manifest.json`, `原片分析/{episode_id}/剧情/source_shot_story_review.md`, `转绘方案/{episode_id}/确认/pre_generation_confirmation.md`, final `.prompt.txt` files, and the asset whitelist manifest must agree on target-shot ids, source-shot trace ids, unit ids, durations, model, asset mode, and reference assets before the first paid call.
- If those files disagree, return to `generation-unit-plan` or `pre-generation-confirmation` before spending credits.
- Do not create a draft `.shotfun/generation_tasks.json` by submitting a temporary short-unit plan. Task records with real task numbers are paid-generation audit records.
- If a too-fragmented or otherwise invalid plan is discovered after any task number has been returned, preserve the old task file and ask the user whether to run a paid repair/replacement batch. Do not silently replace the submitted plan.

Paid generation scripts must be progress-first:

- Before the first `generateVideo` / `video-generate.js` network call, write `.shotfun/generation_tasks.json` with all units in `READY_TO_SUBMIT`, write `转绘方案/{episode_id}/确认/generation_task_status.md`, register that file in `.shotfun/artifacts.json`, and update `.shotfun/stage_state.json` to the paid-generation running stage.
- Submit all independent units concurrently by default, up to the configured concurrency cap. Use sequential submission only when a unit explicitly depends on a previous accepted output, such as `tail-frame-bridge`.
- After each task receives a task number, immediately update `.shotfun/generation_tasks.json`, `转绘方案/{episode_id}/确认/generation_task_status.md`, `.shotfun/artifacts.json`, and `.shotfun/stage_state.json`.
- Start polling immediately after submission begins. The same script may submit and poll, or it may spawn a poller immediately, but polling must not wait for a later assistant turn.
- After every status change, successful download, failure, or timeout, refresh `.shotfun/generation_tasks.json`, `转绘方案/{episode_id}/确认/generation_task_status.md`, and `.shotfun/stage_state.json`.
- Register each downloaded segment video as an artifact as soon as it lands locally. Do not wait for QA contact sheets or final concat before making completed segments visible in the workbench.

Before any paid Seedance/SD2 submission, and only when preparing the paid-generation confirmation after generation units and required face-bearing asset whitelist status are known, verify ShotFun credit balance availability through the public ShotFun core CLI:

```bash
node "$SHOTFUN_CORE_DIR/scripts/cli/account-balance.js"
```

This command uses `SHOTFUN_API_KEY` / `shotfun_api_key` and `/open-api/v1/account/balance`; it is the production source of truth for paid generation balance availability. Do not use desktop member/settings balance, login-token balance, or `/member/analytics/balance` to decide whether formal redraw generation has enough balance. Record the returned `source`, `auth`, `endpoint`, normalized balance value, and timestamp in the generation-readiness note or run manifest. Do not display estimated credits in chat or producer-facing confirmation text; ShotFunClaw has a unified credit-consumption detail view. Only report insufficient balance after this ShotFun credit balance check confirms insufficiency, or after a real paid task API response explicitly reports insufficient balance. If the check fails, say the ShotFun credit balance could not be confirmed and pause before paid generation; do not tell the user the account has no credits.

Internal estimate rule:

- If an internal readiness file needs a cost estimate, compute video generation cost from duration-based model pricing.
- For default `sd2.0-720p`, use 250 credits per requested second, not 250 credits per generated segment.
- For economy alternative `sd2_mini_720p`, use 125 credits per requested second, not 125 credits per generated segment.
- For example, one 13-second `sd2.0-720p` generation unit estimates as `13 * 250 = 3250` credits, while one 13-second `sd2_mini_720p` unit estimates as `13 * 125 = 1625` credits. Three smaller units totaling 13 seconds have the same duration-based base estimate but worse continuity and overhead.
- Keep the estimate out of chat unless the user explicitly asks for a cost breakdown.

Do not perform this live balance query during capability preflight, source inspection, video understanding, ASR/dialogue extraction, source-shot analysis, character registry, character asset generation, or scene/prop asset generation. Those early stages may record that the credit-check command exists, but they must continue toward first reviewable assets without waiting for a balance result.

Do not ask the user to confirm default ShotFun core capabilities, default material availability, ASR availability, asset whitelist tooling, or ShotFun credit balance tooling when `.shotfun/capabilities.json` records them as available. These are runtime facts. The producer-facing decision is whether to submit the prepared paid generation batch.

Before calling `video-generate.js`, verify the asset whitelist manifest:

- every `face_present` or `face_possible` image/video/source-clip reference has a returned `Asset://...` URI;
- the asset group was created or reused with `agent_sd2_volengine_asset_group_create`;
- each required asset was created or reused with `agent_sd2_volengine_asset_create`;
- no real-face or possible-face reference is being sent as `--image-file`, `--image-url`, `--video-file`, `--video-url`, direct URL, uploaded OSS URL, or raw prompt text.
- face-free scene plates and prop/object references may be passed as normal image references without asset whitelisting.

Face-free-only command shape:

```bash
node scripts/cli/video-generate.js --wait --agent-output \
  --model "$VIDEO_MODEL" \
  --asset-mode asset \
  --asset-group-name "$IMAGE_ASSET_GROUP_NAME" \
  --aspect-ratio 9:16 \
  --duration-seconds "$DURATION" \
  --generate-audio \
  --project-code "$SHOTFUN_PROJECT_CODE" \
  --image-file "$FACE_FREE_SCENE_PLATE" \
  --image-file "$FACE_FREE_PROP_OR_UI_REF" \
  --prompt "$PROMPT"
```

Production command shape for face-bearing or possible-face references:

```bash
node scripts/cli/video-generate.js --wait --agent-output \
  --model "$VIDEO_MODEL" \
  --asset-mode asset \
  --asset-group-id "$SD2_ASSET_GROUP_ID" \
  --project-code "$SHOTFUN_PROJECT_CODE" \
  --image-ref "Asset://..." \
  --video-ref "Asset://..." \
  --prompt "$PROMPT"
```

## Prompt Template

Use concise but explicit prompts. Keep dialogue in the target language only unless the user explicitly requests bilingual dialogue.

Formal redraw video prompts are source-shot execution contracts, not plot summaries. The model must be told what happens from second to second. Do not submit prompts that contain only one overall sentence such as `中文短剧转绘提示：{summary}` plus generic rules.

## Canonical Timing Format

Use numeric seconds as the canonical timing format in every machine-readable file. This prevents service output such as `01:xx`, `1.14`, or reversed ranges from being misread during generation-unit packing and paid generation.

Required fields:

- `source_shots.json`: every shot must include `timeRange.startSeconds`, `timeRange.endSeconds`, and `timeRange.durationSeconds` as JSON numbers, matching `video_understanding.v2`.
- `target_shots.json`: every target shot must include `timeRange.startSeconds`, `timeRange.endSeconds`, and `timeRange.durationSeconds` as JSON numbers on the target-video timeline.
- `generation_units.json`: every unit must include numeric target/local timing and `durationSeconds` as JSON numbers.
- `prompt_manifest.json` and final prompt task manifests should keep numeric seconds whenever they carry timing.
- ASR alignment and task manifests should keep numeric seconds whenever they carry timing.

Display strings are optional secondary fields:

- Source absolute display time must use `HH:MM:SS.mmm`, for example `00:01:14.000`.
- Generation-local display time must use `MM:SS.cc`, for example `00:03.20`. It always starts from `00:00.00` inside each generation unit and must not exceed the unit's `durationSeconds`.
- Do not use source absolute times in the final Seedance/SD2 prompt; render only generation-local timing there.

Forbidden ambiguous forms:

- Do not write `1.14` to mean 1 minute 14 seconds. Convert it to `74.0` seconds and optional display `00:01:14.000`.
- Do not write bare `01:14`, `01:xx`, or two-part colon strings for source absolute time. Source absolute display time always has three parts: `HH:MM:SS.mmm`.
- Do not rely on string sorting for timeline order.

Validation before `generation-unit-plan` and `pre-generation-confirmation`:

- Before `source-shot-analysis`, run `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-analysis-units.mjs --project-root "<project-root>" --scope all` or `--episode-id EPxx` so `analysis_units.json`, parts, and merged `video_understanding.json` are known-good. Before `generation-unit-plan`, run `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-source-shots-schema.mjs --project-root "<project-root>" --scope all` or `--episode-id EPxx`, then run `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-source-timeline-coverage.mjs --project-root "<project-root>" --scope all` or `--episode-id EPxx`. After `source_shots.json` and `target_shots.json` are written or repaired, run `node agent-skills/shotfun-drama-localization-pipeline/scripts/build-processing-parts.mjs --project-root "<project-root>" --scope all` or `--episode-id EPxx` to materialize source-shot parts, target-shot parts, and continuity context parts. Do not build generation units from source shots that drift away from the `video_understanding.v2` field structure, leave timeline gaps, end early, overshoot the real source duration, or look like a long video-understanding shot was clamped to 15 seconds.

- `startSeconds` must be a finite number and `endSeconds` must be greater than `startSeconds`.
- `durationSeconds` must equal `endSeconds - startSeconds` within a small rounding tolerance.
- Source shots within one episode must be monotonic after normalization. If a service returns reversed, overlapping, missing, or ambiguous ranges, repair them from neighboring shots, ASR/frame evidence, or quarantine them as unresolved before paid generation.
- Generation-unit `durationSeconds` must match its first/last sub-shot local timing and remain within the model duration limits.

Before writing the final prompt text, write `转绘方案/{episode_id}/分镜/target_shots.json` with `schemaVersion: "target_shots.v1"` and validate it with `validate-target-shots-schema.mjs`. This file is the target-market shot list. It follows the same shot-field template as `source_shots.v2`, but replaces source facts with target-market content: target character ids, target scene ids, target prop ids, target-language dialogue, target visible-text decisions, and target-video `timeRange`.

`target_shots.json` must be generated from `source_shots.v2`, `target_localization_contract.json`, target registries, `asset_confirmation.json`, and dialogue translation/adaptation. Use the fixed prompt `agent-skills/shotfun-drama-localization-pipeline/prompts/target_shots.v1.prompt.md`. Do not create source facts or new story events that are absent from source shots.

Target-shot rules:

- Top level uses `shots[]`; every row has `targetShotId` and `sourceShotId`.
- `scene`, `characters`, and `props` contain target ids such as `scene:S001`, `character:C001`, and `prop:P001`.
- `dialogueEvents[]` uses `targetText`, `speakerTargetCharacterId`, `listenerTargetCharacterIds`, `language`, and target dialogue modes.
- `timeRange` is target-video timing. It may expand, compress, split, or merge around target-language dialogue and natural performance timing, but the target timeline must start at 0, be continuous, and end at top-level `durationSeconds`.
- No `Asset://`, `@image`, prompt text, generation-unit data, `sourceShotIds`, `sourceTimeRange`, `targetTimeRange`, `targetDialogue`, `observedText`, or `speakerSourceCharacterId` belongs in `target_shots.json`.

Then build `转绘方案/{episode_id}/分段/generation_units.json` from target shots. `generation_units.json` stays lightweight: target shot ids, source shot trace ids, local sub-shot timings, duration, packing reason, reference strategy, cast summary, and continuity. It does not copy full target-shot prose.

Then write `转绘方案/{episode_id}/提示词/prompt_manifest.json`. It is a lightweight binding manifest only. It records, per generation unit, asset ids, target names, `@imageN` tokens, local/remote refs, face status, whitelist status, voice/audio refs, and final prompt text paths. It does not contain target-shot content or long prompt text.

Final prompt text is materialized only as per-unit text files:

```text
转绘方案/{episode_id}/提示词/final/{unit_id}.prompt.txt
```

Each `.prompt.txt` is rendered from the current unit's target shots, the generation unit continuity data, the prompt manifest bindings, and fixed negative constraints. It is the canonical human-readable and request-audit prompt for the paid Seedance/SD2 call. Do not submit paid generation from transient in-memory text, chat text, a shortened summary, a table-only preview, or `prompt_drafts.json`.

Prompt rendering rules:

- The final text must render, in order: overview, Reference binding block, Continuity block, detailed local-time execution script, and negative constraints.
- Every `@imageN` in final text must exist in `prompt_manifest.json`, and every submitted image reference must appear in the Reference binding block.
- Character references render as target-name-only, for example `@image1 is Grace Hart. Use @image1 only for Grace Hart...`.
- Audio references render as timbre-only, for example `音频1是（角色：Grace Hart 的说话声音，只参考音色不要重复音频中的台词）`.
- Character replacement relationships remain structured data. Do not render source names, source role labels, `localized version of ...`, `original female/male lead`, or "Every time the source/original role appears..." into prompt-facing text.
- Local-time blocks must look like `0.00-2.00s: ...`, `2.00-6.00s: ...`, and fully describe target-named character actions, blocking/eyelines, performance, dialogue or no-dialogue/no-lip-sync, framing/composition, camera angle/movement, lighting/color/atmosphere, cuts/transitions, props/visible text, ambience/Foley/SFX.
- Dialogue must be deduped by `speaker + normalized target text + source/global time range`; later reaction shots use `offscreen continuation, no new dialogue` or `no-dialogue/no-lip-sync`.
- Final `.prompt.txt` must never contain `NaN`, `undefined`, `null-null`, missing local times, raw `char_XX` source ids, source-language names, pinyin/romanization, unbound `@imageN`, omitted submitted `@imageN`, duplicated dialogue, or bare `man`, `woman`, `another man`, `the couple`, or `group of men` as key action subjects.
- If any of these checks fail, repair `source_shots.v2`, `target_shots.json`, `generation_units.json`, `prompt_manifest.json`, voice bindings, or final `.prompt.txt` before paid-generation confirmation.

Required prompt components:

```text
Seedance 2.0 {targetLanguage}/{targetLocale} localization of {GENERATION_ID}.

Target localization:
Target locale: {targetLocale, e.g. US English short drama / Chinese short drama / Mexican Spanish short drama}.
Target language: {targetLanguage}.
Use target-localized character names only. Do not use source-language names, pinyin/romanization, source title-card names, or source-language labels in dialogue, visible text, or prompt-facing character identity unless the Target Localization Contract explicitly preserves them.
All recurring characters must read as native characters in the target locale according to their confirmed character reference sheets.

Reference binding:
@image1 is {LocalizedCharacterNameA}.
Use @image1 only for {LocalizedCharacterNameA}'s face, hairstyle, age, body type, skin tone, wardrobe, and character identity.
{LocalizedCharacterNameA} must remain a {targetCastingProfile} character as defined by @image1, without borrowing identity from any unbound actor reference.

@image2 is {LocalizedCharacterNameB}.
Use @image2 only for {LocalizedCharacterNameB}'s face, hairstyle, age, body type, skin tone, wardrobe, and character identity.
{LocalizedCharacterNameB} must remain a {targetCastingProfile} character as defined by @image2, without borrowing identity from any unbound actor reference.

@image3 is the localized scene keyframe for {scene name}.
Use @image3 only for environment, lighting, props, geography, camera framing, and target-locale scene style.
Do not use @image3 for character faces or character identity.

@image4 is the localized prop reference for {core prop name}.
Use @image4 only for {prop name}'s design, material, scale, approved target-language visible text, and story-specific prop identity.
Do not use @image4 for character faces, character identity, scene layout, or unrelated props.

Only include the following tail-frame reference block when `continuity_from_previous` is `tail-frame-bridge` for enhanced continuity or repair:

@image5 is the accepted tail frame from the previous generated segment, saved as {previous_unit_tail_frame_path}.
Use @image5 only as this segment's starting continuity anchor: first-frame composition, pose, eyeline, camera angle, lighting, wardrobe continuity, prop position, and scene geography.
Do not use @image5 to change character identity, dialogue, story action, or the source-shot timing table.

Video reference rule:
Use the video reference only for body motion, blocking, camera movement, shot timing, eyelines, gesture rhythm, body position, expression rhythm, and pacing.
Never use the source video's actor face, source-market casting identity, hairstyle, costume, skin tone, makeup, original props, original text, signage, banners, subtitles, or original scene design when those elements should be localized.

Foreground character count rule:
{Explicit count rule, e.g. Only Adam appears in this shot. Do not add Alex or any second foreground character.}

Shot-language replication rule:
Preserve the source shot language as closely as possible while localizing people, scene design, text, and dialogue into the target locale.
For every sub-shot, follow the source shot size, camera height/angle, camera movement, composition, lens texture, depth of field, lighting direction/quality, atmosphere, color palette, transition style, and cut rhythm.
Do not replace source cut rhythm with a generic smooth montage. If the source uses fast cuts, shot/reverse-shot timing, hard cuts, flash cuts, push-ins, handheld motion, rack focus, bloom, haze, low-key contrast, or warm/cool contrast, preserve that grammar in the generated clip.

Critical audio rule:
If the source shot has dialogue, generate natural {targetLanguage} speech only for the corrected translated/adapted lines.
If the source shot has no dialogue, do not add speech or mouth-speaking action. Use only breathing, footsteps, clothing movement, contact sounds, and room/corridor ambience.
No wrong-language speech, no source-language words or phonetics, no copied source dialogue, no bilingual speech unless the Target Localization Contract explicitly requires it.

Dialogue mode rule:
Every sub-shot must use exactly one dialogue mode:
- `no dialogue, no lip-sync`: no speech and no mouth-speaking action.
- `onscreen dialogue`: named character speaks and visible lip-sync is allowed only for that character.
- `offscreen dialogue`: speaker audio is heard while the camera shows another shot; visible listener must not lip-sync.
- `voiceover / inner monologue`: generated as voiceover; visible character must not be forced into lip-sync unless the source shows mouth movement.
- `overheard dialogue`: speaker audio continues over hidden listener reaction; listener stays silent and speakers remain unaware unless the source shows discovery.

Do not combine contradictory instructions such as "voiceover" and "no dialogue" for the same sub-shot. If a shot has voiceover, write "voiceover present, no visible lip-sync" instead of "no dialogue."

Prompt timing rule:
Use only generation-local timing in prompts. Do not include both source time and local time in the Seedance prompt; two time systems can confuse the model.

Continuity rule:
{If continuity.mode_from_previous is prompt-state-lock, same-scene-continuation, camera-continuation, emotion-continuation, dialogue-continuation, or match-action: "Previous ending frame/state from the previous segment's continuity.end_frame_description: {continuity.previous_unit_end_frame_description}. The first frame of this segment starts from that same visual state: {continuity.start_frame_description}. Preserve the same character identities, standing/seated positions, eyelines, scene geography, lighting, wardrobe, prop positions, camera angle, and emotional state, then naturally continue into the actions below. Do not reset the scene, teleport characters, change wardrobe, or alter prop placement unless the source cut explicitly changes them."}
{If continuity_from_previous is tail-frame-bridge: "Use {previous_unit_tail_frame_path} as the first-frame visual continuity reference for this segment, then naturally evolve from that image into the actions below. The first moment should match the previous segment's ending pose, eyeline, lighting, wardrobe, prop position, and scene geography, then continue with the new local timing."}
{If the source boundary is a hard cut or scene/person switch: "Previous ending frame/state from the previous segment's continuity.end_frame_description: {continuity.previous_unit_end_frame_description}. Preserve the source hard cut into the new scene/person/timeline. Do not interpolate, dissolve, morph, or visually blend from the previous segment; use the previous ending only as continuity context and cut cleanly into the new local-time action."}

Detailed local-time script:
0.00-2.00s: {complete localized plot/action beat; exact target character names and foreground count; standing/seated positions, movement path, distance, eyelines, and who can see/hear whom; performance state, facial expression, gesture rhythm, eye/mouth state; dialogue line or explicit no-dialogue/no-lip-sync; shot size, composition, camera height/angle, camera movement and speed; lighting direction/quality/color/atmosphere; prop interaction and visible-text decision; ambient sound/Foley/SFX only, no background music.}
2.00-6.00s: {next beat with the same level of detail; include any cut, hard cut, dissolve, flash, foreground wipe, reaction shot, or camera reveal at the exact local timing.}
6.00-10.00s: {continue until the unit end; preserve source cut rhythm and do not summarize multi-action choreography.}

Action detail rule: every local time block must carry the full action beats, contact type, body-weight relation, blocking, eyeline, performance, dialogue/audio state, and must-not-misread notes needed to recreate the original source shot. Do not replace this with an overall action paragraph.
Dialogue timing:
At 00:00.4, {Character} says exactly in {targetLanguage}: "..."

Spatial relationship rule:
{Who can see whom, who can hear whom, who is hidden, who is addressed, and who is unaware. For example: "Isabella is outside the men's sightline behind the glass partition; she hears them, they cannot see her, and they must not look at or address her."}

Reaction-shot rule:
{Required silent reaction beats and local timings. For example: "scene 2, 2.30-4.00s: hidden Isabella reaction; she hears the insult, freezes, lips press together, no speech, no lip-sync."}

Visible text constraints: no generated subtitles, no captions, no lower-third text, no title text, no floating text, no karaoke lyrics, no decorative text effects, no text overlays, no labels, and no readable on-screen text unless this unit explicitly requires a story-critical visible text element approved by the Target Localization Contract. If visible text is approved, include only this exact text: {allowed text only}.
Negative constraints: no subtitles, no captions, no lower-third text, no title cards, no floating text, no karaoke lyrics, no labels, no text overlays, no decorative text effects, no generated written words, no source-language text, no background music, no BGM, no music bed, no wrong-language speech, no source-language names/romanization, no extra lines, no new characters, no changed blocking, no source actor face, no source actor resemblance, no wrong target-market casting, no generic montage that loses the source cut rhythm.
```

If a source unit has no dialogue, the prompt must explicitly say:

```text
No dialogue and no mouth-speaking action. Use only breathing, footsteps, clothing movement, contact sounds, and room/corridor ambience. No background music, no BGM, no music bed.
```

For scene-sensitive segments, explicitly ban wrong spaces:

```text
Critical environment rule: no diner, no street, no rain, no storefront, no neon shop signs.
The whole clip takes place in a soft-focus ether realm / consciousness space over golden fields.
```

For eavesdropping or hidden-listener segments, explicitly ban public confrontation:

```text
Critical hidden-listening rule: {ListenerName} is not standing in front of the speakers and is not part of their conversation. {ListenerName} is outside their sightline near a doorway, side corridor, glass partition, screen, curtain, or blind spot, secretly overhearing. The speakers must not look at, address, react to, or share the same foreground composition with {ListenerName} unless the source explicitly shows discovery.
```

For previous-night to morning-after segments, explicitly preserve causality:

```text
Critical timeline rule: this segment starts in the previous-night romantic memory/intimacy beat, then transitions by flash/dissolve into the next morning. Do not start as a morning wake-up. The morning regret only makes sense after the night-before action is shown.
```

## Dialogue

Main path:

1. Extract audio from the source episode, then run ShotFun cloud ASR on the extracted audio; upload only the audio file when needed.
2. Use local/open-source ASR only as a supplemental cross-check or fallback when cloud ASR misses dialogue or is unavailable.
3. Review ASR against subtitles/audio/shot context and create corrected source-language dialogue.
4. Translate/adapt corrected source-language dialogue to concise natural target-language dialogue according to the Target Localization Contract.
5. Align target-language lines to source timestamps and generation-unit sub-shot timings.
6. Inject target-language lines into the Seedance prompt.
7. Let Seedance generate speech with the video.

For every episode with `hasAudio=true`, `原片分析/{episode_id}/台词/asr_raw.json` and `原片分析/{episode_id}/台词/asr_status.json` are hard prerequisites for source-shot construction and paid generation. Do not reuse EP01 ASR for later episodes, and do not infer full dialogue timing from un-timestamped `dialogueObservations`. If video understanding says a shot contains dialogue, spoken lines, voiceover, monologue, or narration but ASR/subtitle/manual correction cannot align a concrete line to that shot, mark a dialogue alignment conflict and stop for repair instead of writing `no-dialogue/no-lip-sync`.

Do not separately TTS and mix audio for the main remake path unless explicitly requested. Do not leave source-language dialogue in the prompt unless the Target Localization Contract explicitly preserves it.

## Pre-Generation QA Gate

Do not generate a segment until all checks pass:

- Source-shot table exists and covers every source shot inside the segment time range.
- `source_shots.v2` has completed source identity anchoring: every trackable person has a stable `sourceCharacters[].sourceCharacterId`, source-side name or temporary source-side name, and source role; `blockingSpatialRelation`, `visualAction`, `storyFunction`, and `dialogueEvents` no longer use bare `man`, `woman`, `another man`, or `group of men` as primary action subjects.
- `转绘方案/全剧/target_localization_contract.json` exists, is current for the user's requested target, and is referenced by the character registry, scene/prop localization decisions, dialogue adaptation, visible-text policy, and prompt negative constraints.
- Every source shot and generation unit has a declared reference class: Class A no-video, Class B identity-suppressed motion reference, Class C multi-keyframe reconstruction, or Class D locked-face repair.
- Class A and Class C units do not pass any original source video reference to Seedance.
- Class B units include an identity-suppressed motion reference, not a clear original source video.
- Clear face close-ups, car interior close-ups, phone-call close-ups, office/living-room seated dialogue, and previous source-identity leakage shots must wait for Class A or Class C classification, or explicit approval as Class D repair.
- The source-shot table has been reviewed against sampled frames and cut-boundary frames, not only ASR text. Producer-facing contact sheets are optional.
- Every source shot ID in the segment appears in the prompt sub-shot timing table.
- Prompt sub-shot row count is equal to source-shot count for the unit.
- `转绘方案/{episode_id}/分镜/target_shots.json` uses `target_shots.v1`, has passed `validate-target-shots-schema.mjs`, and covers the target-video timeline continuously.
- `转绘方案/{episode_id}/提示词/prompt_manifest.json` exists, records the unit's asset bindings and final prompt path, and does not copy target-shot prose or long prompt text.
- Every unit has a matching independent final prompt file at `转绘方案/{episode_id}/提示词/final/{unit_id}.prompt.txt`, and `.shotfun/generation_tasks.json` records that same `promptTextPath` for the submitted task.
- Before video-plan confirmation, if the user requested all episodes / full series / whole drama generation, every episode in `原片分析/全剧/source_episode_index.json` has full-duration `source_shots.v2`, `target_shots.json`, `generation_units.json`, `prompt_manifest.json`, all independent final `.prompt.txt` files, `pre_generation_confirmation.md`, and required voice bindings. `validate-source-shots-schema.mjs`, `validate-source-timeline-coverage.mjs`, `validate-target-shots-schema.mjs`, `validate-generation-scope.mjs --stage plan`, and `validate-voice-bindings.mjs --stage plan` have returned `ok=true`. If the user explicitly requested one episode, the same validators have returned `ok=true` with `--episode-id EPxx` / `--episode-id EPxx --stage plan`.
- Before paid submission, if the user requested all episodes / full series / whole drama generation, `.shotfun/generation_tasks.json` covers every episode in `原片分析/全剧/source_episode_index.json` and every generation unit in those episodes, each task's `requestedDurationSeconds` equals the matching unit's `Math.ceil(durationSeconds)`, and each unit records submitted `audioFiles`, `audioUrls`, or `audioRefs`. `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-generation-scope.mjs --project-root "<project-root>" --scope all --stage submit` and `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-voice-bindings.mjs --project-root "<project-root>" --stage submit` have returned `ok=true`. Fixed-duration helper scripts such as `requestedDuration(task) { return 5; }` are invalid. If the user explicitly requested one episode, the same validators have returned `ok=true` with `--episode-id EPxx --stage submit`.
- The final prompt fully inherits the corresponding `generation_units.json` row: target shot ids, source shot trace ids, local timings, duration, packing reason, reference strategy, cast summary, and continuity.
- The final prompt fully reads the corresponding `target_shots.v1` rows: `blockingSpatialRelation`, `visualAction`, `framingComposition`, `cameraMovement`, `lightingColor`, `dialogueEvents`, `audioObservation`, `visibleTextRefs`, `postProductionTransitions`, and `storyFunction`.
- The unit's `continuity.previous_unit_end_frame_description`, `continuity.start_frame_description`, `continuity.end_frame_description`, and `continuity.continuity_instruction` are complete. Except for the first unit of an episode, `previous_unit_end_frame_description` comes from the previous generation unit's `continuity.end_frame_description`, and the current `start_frame_description` starts from that previous ending state and is rendered into the start of final prompt text.
- The final `promptText` character reference binding is target-name-only, such as `@image1 is Grace Hart.` It does not contain `localized version of`, source role labels, original role labels, source character names, source-language labels, or "Every time the source/original role appears..." mapping text.
- The final `promptText` action/blocking, continuity frame descriptions, and local-time script use target character names. It does not use raw `char_XX` ids, `man`, `woman`, `another man`, `the couple`, or similar generic subjects for key actions.
- The final `promptText` contains each `speaker + normalized target dialogue + source/global time range` only once. Repeated ASR/subtitle lines are deduped during prompt drafting; reaction shots use `offscreen continuation`, `no new dialogue`, or `no-dialogue/no-lip-sync`.
- `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-character-bindings.mjs --project-root "<project-root>"` has been run after the latest source-shot/prompt changes, returned `ok=true`, and confirmed visible source characters preserve `source_character_id`, distinct characters are not collapsed into one target asset, and final prompts contain no raw `char_XX` ids.
- `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-dialogue-coverage.mjs --project-root "<project-root>"` has been run after the latest ASR/source-shot/prompt changes, returned `ok=true`, and confirmed every audio episode has successful ASR, dialogue-like source shots are not silently rendered as no-dialogue, dialogue rows are not concentrated at the beginning, and no placeholder target dialogue remains.
- `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-dialogue-dedupe.mjs --project-root "<project-root>" --fix` has been run after the latest `source_shots.json`, `target_shots.json`, and final prompt changes, returned `ok=true`, and left no repeated nearby dialogue in `source_shots.v2`, `target_shots.v1`, or final prompt text.
- `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-voice-bindings.mjs --project-root "<project-root>" --stage plan` has been run after the latest `prompt_manifest.json` and final prompt changes, returned `ok=true`, and confirmed each dialogue/narration speaker whose target character appears in more than 3 source segments has a voice binding or documented omission, audio files exist for every active binding, audio reference count is within 3, total voice-reference duration is within 15 seconds, and prompts mark reference audio as timbre-only.
- Every prompt sub-shot carries source-derived camera/framing, camera movement/angle/height, lighting_color, dialogue mode, audio/SFX/Foley, props/visible text decision, and production constraints. Unknown or placeholder values such as `same as source`, `continue`, `normal lighting`, `camera follows`, or `scene progresses` fail QA unless they are expanded into concrete source-derived detail.
- Final Seedance/SD2 `promptText` contains a continuity block, image bindings, and a readable local-time execution script. Every time block uses generation-local time such as `0.00-2.00s: ...` and fully describes plot/action, blocking/eyelines, performance, dialogue or no-dialogue/no-lip-sync, lighting, camera movement, cuts/transitions, props/visible text, ambience/Foley/SFX. A paragraph beginning with `中文短剧转绘提示：`, `English remake prompt:`, or similar summary wording is allowed only as an optional overview; it is not sufficient by itself.
- Every final `promptText` includes hard negative constraints: no subtitles/no captions/no readable text overlays, and no background music/no BGM/no music bed. Only specified dialogue, ambience, Foley, and necessary SFX are allowed.
- Final prompt QA has verified the `promptText` and `.prompt.txt` files contain no `NaN`, `undefined`, unresolved local timings, source-name leakage, raw `char_XX` ids, unbound `@imageN`, missing submitted image bindings, generic key action subjects, repeated dialogue, or table-only/summary-only prompt structure.
- `转绘方案/全剧/series_character_registry.json` exists and is current for all episodes already added to the project.
- The source episode has `原片分析/{episode_id}/角色/episode_character_matches.json`.
- Every recurring foreground character in the unit has a confirmed project-level `characterId`.
- No recurring foreground character in the unit has `matchStatus: possible_match`, `new_candidate`, or `unresolved` unless the user explicitly confirmed the decision and the decision is recorded.
- Prompt character bindings use project-level `characterId`s and canonical identity assets, not episode-local person IDs.
- Existing confirmed characters reuse the canonical identity asset; later episode costume changes use wardrobe/state variants under the same `characterId`.
- Generation-unit boundary has a natural cut reason at the start and end.
- If the unit follows the previous unit, `continuity_from_previous` is declared.
- If the unit continues a prior scene, action, camera move, emotion, or dialogue beat, the prompt includes a previous-ending state summary and a next-start state lock.
- Default continuity uses prompt-state-lock so units can be generated in parallel without waiting for the previous generated tail frame.
- If `continuity_from_previous` is `tail-frame-bridge`, the previous accepted tail frame exists as a local image and is included in the prompt as a starting continuity reference.
- If the previous tail frame contains or may contain a recognizable face, it has `whitelist_status: ready` and a returned `Asset://...` URI before Seedance submission.
- If the boundary is a scene change, character switch, hard cut, flash/dissolve, or timeline shift, the prompt explicitly preserves that cut instead of asking for interpolation from the previous segment.
- ShotFun credit balance was checked during pre-generation confirmation through `node "$SHOTFUN_CORE_DIR/scripts/cli/account-balance.js"` using `SHOTFUN_API_KEY` / `shotfun_api_key`; the result is recorded internally, no desktop member/UI balance was used as the production balance decision, and no generated-video credit estimate was displayed in chat.
- Every entry/exit, third-person appearance, prop handoff, kiss, UI/system screen, memory cut, or location change is listed as a must-preserve beat.
- Source shot analysis exists for every sub-shot.
- Generation unit duration is numeric and within 4-15 seconds. If any unit is outside this range, automatically regenerate/repack `generation_units.json` and all dependent prompt/confirmation files, then rerun validation before continuing.
- Generation unit duration is no more than 15 seconds.
- If the natural story/action beat exceeds 15 seconds, the unit has been split at the best available source-shot boundary, dialogue beat, action beat, emotion turn, camera-angle change, or character focus switch.
- If multiple source shots are combined, a sub-shot timing table exists.
- Source foreground character count matches prompt foreground character count.
- Source foreground character count matches scene keyframe foreground character count.
- Any background or anonymous person that affects staging is either preserved as anonymous/background or explicitly excluded with justification.
- If foreground character count changes inside the unit, the prompt and keyframe plan use per-sub-shot count rules instead of one global count rule.
- Single-character source shots do not have extra foreground characters in the keyframe or prompt.
- Narrative function is declared for every source shot and generation unit.
- Timeline state is declared for every sub-shot, especially previous-night, next-morning, flashback, fantasy, memory, and simultaneous cross-cut.
- Visibility relation, hearing relation, and conversation participation are declared for every dialogue, reaction, eavesdropping, and hidden-listener shot.
- Hidden-listener shots explicitly forbid public-confrontation staging unless the source shows discovery.
- Humiliation, betrayal, confession, overhearing, misunderstanding, and breakup scenes include required listener reaction shots; do not generate only speaker shots.
- Every character image is explicitly bound with concrete wording: `@imageN is {CharacterName}, ...`.
- No prompt uses abstract wording like `@imageN = character identity reference`.
- Scene-specific wardrobe assets are supplied when the source costume changes and the costume affects readability.
- Strong costume leakage from identity sheets is explicitly forbidden when it conflicts with the source scene wardrobe.
- Scene keyframe is explicitly bound: `@imageN is the localized scene keyframe for {scene name}`.
- Scene keyframe is limited to environment, lighting, props, geography, framing, and target-locale scene style.
- Scene keyframe has the correct functional location, not a generic approximation: private KTV room, VIP karaoke lounge, morning-after hotel suite, corridor, glass-partition doorway, ether realm, diner, street, etc.
- Core prop extraction has been completed for the segment and episode.
- Every prop that appears clearly in two or more shots, has a close-up, or carries a story/action beat is either included in the core prop asset library or explicitly excluded with rationale.
- Every core prop used in the segment has a localized design decision, visible-text decision, source shot evidence, and QA status.
- Core prop image references are explicitly bound when visual fidelity matters: `@imageN is the localized prop reference for {prop name}`.
- Prompt timing preserves each core prop handoff, reveal, use, placement, or readable close-up beat.
- Structured JSON records exactly which `source_character_id` maps to which target-localized character and `@image`; final `promptText` uses target character names only and does not render source/original role mapping text.
- Video reference is explicitly motion-only.
- Asset whitelist manifest exists for the unit.
- Every image/video reference has `face_status: face_present | face_possible | face_free`.
- Every `face_present` or `face_possible` image/video/source-clip reference has `whitelist_required: true`, `whitelist_status: ready`, and a returned `Asset://...` URI before Seedance submission.
- No real-face or possible-face reference is submitted with direct URL, uploaded OSS URL, `--image-file`, `--image-url`, `--video-file`, `--video-url`, or raw local path.
- Reference videos follow the same rule as reference images: if a person face is visible or uncertain, use only the whitelisted `Asset://...` video ref.
- If a reference is marked `face_free`, the manifest records why: empty scene plate, prop/UI/environment only, or anonymized motion reference with face removal evidence.
- ShotFun cloud ASR output exists for the source episode/segment, or a documented cloud-ASR failure explains why a fallback was used.
- Local ASR repair passes exist only when ShotFun cloud ASR fails, subtitles are unavailable, or QA identifies likely missed dialogue for the affected segment.
- Low-volume, music-covered, voiceover, inner-monologue, offscreen, or whisper-heavy scenes have been checked against ShotFun cloud ASR plus subtitles/visual evidence; use loudness-normalized/no-VAD local ASR only for targeted repair when needed.
- Corrected source-language dialogue exists for every dialogue line used in the prompt.
- Target-language dialogue is translated/adapted from corrected source-language dialogue, not guessed from visual action alone.
- Dialogue mode is unambiguous for every sub-shot: no-dialogue, onscreen dialogue, offscreen dialogue, voiceover/inner monologue, or overheard dialogue.
- Prompt has no dialogue-mode contradictions, such as `voiceover` plus `no dialogue` in the same sub-shot.
- Source-language text, subtitles, signage, banners, UI, and source-specific props are banned unless intentionally localized or preserved by the target contract.
- The prompt explicitly forbids generated subtitles, captions, lower-third text, title text, floating text, karaoke lyrics, labels, text overlays, decorative text effects, and generated written words unless the Target Localization Contract approves an exact story-critical visible text element for that unit.
- Target-language dialogue is aligned and contains no wrong-language leakage.
- A source-vs-prompt coverage audit has been reviewed and marked pass.
- The ShotFun core video analysis artifact `原片分析/{episode_id}/视频理解/video_understanding.json` exists, or a documented fallback explains why frame sampling + ASR was used instead.
- The producer-readable `原片分析/{episode_id}/剧情/source_shot_story_review.md` exists, matches the source-shot table, and is listed for user review before paid generation confirmation.

If any check fails, repair the analysis, keyframe, character binding, or prompt before generation.

Pre-generation QA must produce a machine-readable checklist per unit. A unit with missing or unknown fields must return to preparation instead of moving forward as "best effort."

The machine-readable checklist may be written in parallel with prompt drafting, asset whitelist resolution, and lightweight confirmation preparation. Do not delay producer-visible confirmation while rewriting long internal JSON/Markdown files that are not required for the user's decision.

## Post-Generation QA Gate

After generation, inspect the raw segment before concat:

- Foreground character count matches the source.
- Character entry/exit timing, including walking into frame or moving from background to foreground, matches the source.
- Brief third-person appearances are present when present in the source, and absent when absent in the source.
- Each generated character matches the correct named `@image` identity.
- No source actor face, hairstyle, costume, ethnicity, or skin tone has been restored.
- Scene is localized and does not copy the original scene design when localization requires change.
- Motion, blocking, eyelines, gestures, expression rhythm, and pacing remain close to the source.
- If the segment used prompt-state-lock continuity, the generated first moment preserves the previous-ending state summary closely enough in character identity, standing/seated position, eyeline, scene geography, lighting, wardrobe continuity, prop position, camera angle, and emotional state.
- If the segment used a previous-tail-frame bridge, the generated first moment matches the previous accepted tail frame closely enough in composition, body pose, eyeline, lighting, wardrobe continuity, prop position, and scene geography before evolving into the new action.
- If the source boundary is a hard cut, scene switch, character switch, or timeline shift, the generated segment does not incorrectly morph/interpolate from the previous segment.
- No extra foreground characters are added.
- No generated subtitles, captions, lower-third text, title text, floating text, karaoke lyrics, labels, text overlays, decorative text effects, generated written words, source-language subtitles, source-language text, garbled text, logos, or unintended signage unless an exact story-critical visible text element is explicitly preserved by the target contract.
- Speech is target-language only from frame 0 onward unless explicitly bilingual.
- Music/ambience mood remains close to source.

If the segment fails, repair only the failed segment and re-run QA before concat.

Post-generation QA must be source-aligned, not only watch-through:

- Compare source and generated frames at the start, middle, and end of each source shot represented inside the unit.
- Add extra comparison frames at entrances, exits, third-person appearances, handoffs, UI reveals, emotional turns, and dialogue starts.
- Mark each source-shot row as `pass`, `repair-required`, or `accepted-with-explicit-override`.
- Do not concatenate a unit marked `repair-required`.

## Resumability

Every segment must write:

- Raw output video.
- Task result JSON.
- Video Asset JSON.
- Asset whitelist manifest or cache entry for every face-bearing or possible-face image/video reference used by the segment. Face-free scene and prop references only need a manifest note explaining why they are face-free.
- Previous-tail-frame bridge image and asset reference when this segment depends on one.
- Accepted tail frame image after QA when the next segment may need same-scene continuity.
- Normalized segment.

If a raw segment exists and is accepted, skip regeneration. If a segment fails QA, regenerate only that segment and re-concat.

## Normalization And Concat

Normalize every accepted segment before concat:

```bash
ffmpeg -y -v error \
  -i "$RAW_SEGMENT" \
  -vf "scale=${TARGET_WIDTH}:${TARGET_HEIGHT},fps=${TARGET_FPS:-24},format=yuv420p" \
  -c:v libx264 -preset veryfast -crf 18 \
  -c:a aac -ar 48000 -ac 2 -b:a 192k \
  -movflags +faststart \
  "$NORM_SEGMENT"
```

For continuity-dependent runs, extract the accepted tail frame after post-generation QA:

```bash
ffmpeg -y -v error \
  -sseof -0.08 \
  -i "$ACCEPTED_SEGMENT" \
  -frames:v 1 \
  "$CONTINUITY_TAIL_FRAME"
```

Use the extracted frame only for the next unit when `continuity_from_previous` is `tail-frame-bridge`. Do not use it across hard scene/person/timeline cuts, and do not require it for default parallel production that uses prompt-state-lock continuity.

Concat:

```bash
ffmpeg -y -v error \
  -f concat -safe 0 \
  -i "$CONCAT_MANIFEST" \
  -c copy -movflags +faststart \
  "$FINAL_EPISODE"
```

## QA Gates

Technical QA:

- Video stream exists.
- AAC audio stream exists.
- Resolution matches the target/source format, e.g. 1280x720 for horizontal source or 720x1280 for vertical source.
- FPS matches the target FPS, usually 24 unless the production requires otherwise.
- Duration close to source.
- Preview page and final MP4 return HTTP 200 when served.

Visual QA:

- Every source shot's must-preserve beat is visible in the generated segment or intentionally localized with documented approval.
- Characters do not drift.
- Character ethnicity/age/wardrobe match character bible.
- Original blocking, eyelines, gestures, and emotional beats remain close.
- Environment is localized correctly.
- No source-language text or accidental signage unless intentionally preserved by the Target Localization Contract.
- System/UI text follows the target language only.
- No unwanted subtitles.
- No wrong scene contamination from optional locked-face references.
- No omitted entrances, exits, third-person appearances, object handoffs, kisses, UI/system screens, memory cuts, or location changes.

Audio QA:

- No source-language speech from frame 0 onward unless intentionally preserved by the Target Localization Contract.
- No bilingual speech unless explicitly requested.
- Target-language lines match intended dialogue order.
- Speaking character voices remain consistent with their submitted `voice_bindings` across segments; if a role drifts, repair the affected segment with the same audio reference rather than switching voices silently.
- Ambience/music mood remains close to source.

Create contact sheets for quick review only when needed for QA repair, ambiguity review, debugging, or explicit producer request:

```bash
ffmpeg -y -v error \
  -i "$FINAL_EPISODE" \
  -vf "fps=1/5,scale=180:-1,tile=5x4" \
  -frames:v 1 "$CONTACT_SHEET"
```

Create source-aligned QA frames for production review:

- one source frame at the midpoint of every source shot;
- one generated frame at the corresponding local timestamp;
- side-by-side grid with source shot ID, generation unit ID, and pass/fail notes.

Do not accept the episode if this source-aligned grid exposes a missing character, missing entry, missing prop action, wrong scene, or wrong foreground count.

## Repair Strategy

Repair only the bad segment.

Common failures:

- **Source-language audio leakage**: strengthen audio rule, ensure reference video is silent, regenerate segment.
- **Character drift**: increase portrait/keyframe pressure and switch the unit to Class A no-video or Class C multi-keyframe reconstruction before trying any video reference.
- **Wrong scene from locked-face reference**: remove that locked-face reference as main reference; use Class A no-video or Class C multi-keyframe reconstruction with corrected localized keyframes.
- **Source-language signage/text leakage**: correct keyframe, ban visible text except target-contract-approved strings, regenerate.
- **UI/system wrong language**: use keyframe with correct target-language UI text; whitelist exact approved UI strings.
- **Missing entry/exit/third person/prop beat**: repair the source-shot table and prompt first, then regenerate only the affected unit.
- **Original actor face pulled through video reference**: stop using the source video reference for that unit; switch to Class A no-video or Class C multi-keyframe reconstruction. Use Class B only if the producer explicitly accepts the risk for a motion repair.

After repair:

1. Normalize repaired segment.
2. Replace only that segment in concat manifest.
3. Rebuild final episode.
4. Update preview page.
5. Re-run targeted frame checks; create contact sheets only when the repair needs a broader visual grid.

## Production Definition

Mandatory:

- ShotFun core video analysis result for the source video when available; if unavailable, documented fallback to frame sampling + ASR.
- High-density internal source frame sampling for every episode, written to `原片分析/{episode_id}/抽帧/frames/` plus `原片分析/{episode_id}/抽帧/frame_evidence.json`. Producer-facing contact sheets are optional and created only for QA repair, ambiguity review, debugging, or explicit request; skipping contact sheets never means skipping internal frame sampling.
- Complete source-shot table.
- Producer-readable source-shot/story review derived from the source-shot table and video analysis.
- Target Localization Contract derived from the user's requested output market/language/style and stored at `转绘方案/全剧/target_localization_contract.json`.
- Generation-unit coverage audit.
- Series/project character registry covering all episodes already added to the project.
- Per-episode character match files mapping episode-local people to project-level `characterId`s.
- Character evidence frames for every confirmed recurring character and every unresolved candidate, referenced from `source_shot_audit.json` and `frame_evidence.json`.
- User-confirmed merge/new-character decisions for all possible duplicates and new recurring characters.
- Corrected source-language dialogue package based on ShotFun cloud ASR, subtitles, optional local ASR cross-check, and manual correction.
- Dynamic generation-unit media package.
- Conditional silent original video Asset only for units whose approved reference strategy requires a motion reference; do not make it mandatory for Class A no-video or Class C multi-keyframe units.
- 16:9 white-background character reference sheets: left large headshot plus front/side/back full-body views.
- Correct scene keyframes.
- Core prop asset library with localized references for every prop that appears clearly in two or more source shots, has a close-up, or affects the story/action.
- ShotFun asset whitelist manifest for all face-bearing image/video references used by Seedance 2.0 / SD2.
- Seedance 2.0 final generation with target-language dialogue prompt.
- Pre-generation QA checklist per segment.
- Segment-level QA and repair.
- Source-aligned post-generation QA frames.
- Normalized concat and preview.

Conditional:

- Target-localized locked-face reference video. Use only when identity drift requires it and only after it passes scene/action/identity QA.
