# Storyboard Dialogue Integrity And Timing Repair

This reference defines the only narrow Agent-editable exception for an existing storyboard JSON. Read it immediately after storyboard generation when the structured storyboard review reports missing-dialogue candidates or Chinese dialogue timing risks, and whenever the user explicitly asks to check whether the storyboard preserved the screenplay dialogue.

The goal is to repair clear dialogue-retention mistakes without spending the user's credits on another storyboard request when a bounded correction is reliable. This is not permission to rewrite the storyboard, improve the visual direction, or change the story.

## Timing In The Workflow

Run this review after storyboard generation and before storyboard grouping, video-prompt construction, or video generation.

- Do not advance to grouping while a proposed dialogue repair is waiting for user confirmation.
- If grouping or video-prompt files already exist, identify every downstream artifact whose duration or dialogue would become stale. Do not silently change the storyboard and leave those derived files inconsistent.
- A later request to change acting, action, camera, composition, lighting, setting, props, or story content is not a dialogue-integrity repair. Route an ordinary production adjustment to the matching video prompt, or regenerate the authoritative storyboard when the user truly needs a new storyboard.

## Deterministic Audit Contract

Use the `storyboardReview` returned by `scripts/generate-storyboards.mjs` when available. The script may identify candidates and calculate timing, but it must not choose a semantic repair location or write a storyboard repair.

For dialogue retention:

- Compare screenplay dialogue with storyboard `voice_content` after removing punctuation, whitespace, and delivery annotations for matching purposes.
- For a scoped storyboard, compare against the exact scoped source file submitted for that task, not the full episode script.
- Keep each missing candidate's original screenplay line number, speaker, and text. A candidate is not automatically a confirmed omission: the line may have been split across shots, paraphrased, or intentionally represented as narration. Read the surrounding screenplay and storyboard shots before proposing a repair.
- Review every missing candidate. Do not suppress one or two missing lines only because the episode duration looks normal or the missing percentage is low.

For Chinese dialogue timing:

- A shot enters the long-dialogue review only when `voice_content` contains more than 25 effective characters.
- Count visible letters and numbers; do not count punctuation or whitespace.
- Use a nominal rate of 5 characters per second and allow 3 extra characters of tolerance.
- The allowed capacity is `duration * 5 + 3` characters.
- Four seconds with 22 or 23 characters is acceptable and must not be extended.
- When a long line exceeds the allowed capacity, calculate the proposed integer duration as `ceil((characterCount - 3) / 5)`.
- This 25-character rule is for Chinese dialogue. Do not apply character-count timing to English or another language as if it were Chinese; use a language-appropriate speaking-rate review instead.

After appending or moving any dialogue, rerun the timing calculation for every affected shot even when its original line was 25 characters or shorter.

## Default Read-Only Rule And Narrow Exception

Existing storyboard JSON remains read-only by default. An Agent may edit the active storyboard file only when all of the following are true:

1. The issue is a confirmed screenplay-dialogue omission or the duration needed for that repaired/existing dialogue.
2. The Agent has read the relevant screenplay context and adjacent storyboard shots.
3. The Agent has shown the user an exact field-level repair proposal.
4. The user has explicitly confirmed that proposal.
5. The write changes only the allowed fields below and preserves the existing JSON structure and every unrelated value.

Allowed fields:

- `voice_content`
- `narrator_instructions`, only when assigning the confirmed speaker or delivery to a previously silent shot
- `voice_type`, only when required to keep dialogue, narration, voice-over, or psychological OS delivery consistent
- `emotion`, only when the screenplay explicitly supplies it and the field must stop saying `无`
- `duration`, only to extend speaking time; keep it a finite JSON number

Do not change any of these fields during a dialogue-integrity repair:

- `scene_number`, `scene_title`, or `scene_type`
- `spatial_anchor`
- `scene_description`
- `end_state_action`
- `video_description`
- `characters`, `set`, `use_new_set`, or `props`
- sound, camera, lighting, action, wardrobe, visual continuity, or any unknown compatible field

Do not shorten duration automatically. Do not add a character to `characters` just to make a spoken line fit a shot; if the line cannot work as a reliable off-screen voice, narration, or existing on-screen speaker, recommend storyboard regeneration instead.

## Missing-Dialogue Decision Tree

Process candidates in screenplay order.

### 1. Confirm That The Line Is Really Missing

- Check whether the line is already split across two or more adjacent `voice_content` fields.
- Check whether only punctuation, parenthetical delivery text, or harmless whitespace changed.
- If the storyboard paraphrased or materially rewrote the line, do not append a duplicate. Present the source and storyboard wording to the user and ask whether to restore the original screenplay wording.

### 2. Find The Nearest Speaking Context

Find the nearest previous and next shots with real `voice_content`. Pure visual shots with `voice_content = "无"` do not break dialogue adjacency; retain them as possible insertion locations while looking through them for the nearest actual speakers.

Use the screenplay order, scene ids, action context, and current shot order. Never choose a location from speaker name alone when the story position does not fit.

### 3. Prefer A Same-Speaker Repair

- If the nearest previous speaking shot has the same speaker and the missing line immediately follows that speaker's existing screenplay line, append the missing text to that shot's `voice_content` with natural punctuation.
- If the nearest next speaking shot has the same speaker and the missing line immediately precedes that speaker's existing screenplay line, prepend the missing text to that shot's `voice_content`.
- Do not duplicate text already present through partial overlap.
- Recalculate the affected shot's dialogue timing and propose a duration extension when required.

### 4. Consider A Pure Visual Shot Only When It Is Unambiguous

A silent shot between the correct screenplay beats may carry the missing line without changing its visuals when all of the following are true:

- its position matches the missing line's screenplay order;
- the speaker and delivery are unambiguous from the screenplay and adjacent shots;
- the line can be heard as existing on-screen speech, off-screen voice, narration, or psychological OS without changing the shot's visual content;
- no visual field or character list needs to change.

For that repair, set `narrator_instructions` to the confirmed speaker/delivery, set `voice_content`, adjust `voice_type` only when necessary, and extend `duration` only when the timing calculation requires it. Leave the visual and camera fields semantically unchanged in the parsed before/after comparison.

### 5. Regenerate When Placement Is Ambiguous

Recommend regenerating the affected storyboard scope instead of patching when:

- the nearest previous and next speaking shots are both different speakers from the missing line;
- the missing line is not adjacent in story order to a reliable same-speaker shot;
- using a silent shot would require changing visible characters, action, camera, setting, props, or continuity;
- several plausible insertion locations remain after reading context;
- repairing the line would materially change the dramatic beat rather than restore omitted dialogue.

Prefer scoped regeneration of the affected episode or segment. Do not replace a whole season when the ambiguity is local.

## Confirmation Protocol

Before writing, show one compact proposal per affected shot:

```text
EP01_SC03
- 原因：原剧本中「沈璃：……」未在分镜 voice_content 命中
- 修改：voice_content "原内容" -> "原内容……"
- 时长：4s -> 6s（29 字，按每秒 5 字并含 3 字容差）
- 其他字段：不变
```

For a silent-shot repair, also show the exact `narrator_instructions`/`voice_type` change. For an ambiguous candidate, show why no safe field-level repair exists and recommend regeneration; do not mix an unsafe patch into the confirmation list.

Ask for confirmation after presenting the complete proposal. Do not write on the first review pass unless the user's same message explicitly confirms the exact proposed changes.

## Confirmed Write And Validation

After confirmation:

1. Parse the active storyboard file as JSON.
2. Resolve every target by exact `scene_number`; fail rather than guessing when a target is missing or duplicated.
3. Mutate only the confirmed allowed fields.
4. Serialize valid JSON while preserving the existing object/array shape, chapter order, scene order, unknown fields, and unrelated values.
5. Compare the parsed before/after values and reject the write if any non-allowlisted field changed.
6. Rerun the storyboard dialogue-retention and timing review.
7. Report the changed scene ids, exact fields, final character counts, and final durations. Do not claim completeness if unresolved candidates remain.

Do not create a second canonical storyboard, a legacy mirror, or a temporary replacement just to perform the repair. Modify the active confirmed source file in place only after the confirmation gate.
