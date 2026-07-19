# Model JSON Result Recovery

Use this reference when a registered short-drama text task or an existing AI-produced artifact cannot be parsed as JSON. This recovery path fixes syntax only; it must never invent, remove, summarize, or reinterpret screenplay, storyboard, asset, wardrobe, grouping, or video-prompt content.

## Automatic Wrapper Behavior

`generate-storyboards.mjs`, `identify-assets.mjs`, `process-new-assets.mjs`, and `generate-storyboard-groups.mjs` use the shared parser in `shotfun-core/scripts/core/model-json-result.js`.

The parser performs these steps:

1. Extract the likely JSON from a fenced block or surrounding prose.
2. Try strict `JSON.parse` first.
3. On failure, save the raw response under `.shotfun/runs/json_recovery/` and generate a repair candidate.
4. Compare semantic tokens before and after repair.
5. Run the owning workflow's domain validator.
6. Auto-apply only a low-risk candidate that passes validation.

Low-risk automatic repairs are limited to structural punctuation changes that preserve every string and scalar token:

- inserting missing commas;
- removing trailing or redundant commas;
- appending deterministically matched `}` or `]` characters at the end of the document;
- extracting otherwise valid JSON from a Markdown code fence or surrounding explanation.

Any changed string, key, number, boolean, null token, quote style, escape sequence, opening delimiter, or non-terminal structure is high risk. A string truncated before its closing quote is always high risk. Do not apply these candidates even when they can be parsed.

## Domain Validation

Successful parsing is not enough. The repaired payload must still pass the owning artifact contract:

- storyboards: canonical top-level fields plus non-empty `chapters[].scenes[]` and scene ids;
- character, scene, and prop definitions: the registered visible definition contract;
- new assets: one valid requested asset object before merge;
- grouping: the prompt-shaped grouping contract and exact storyboard-shot coverage;
- wardrobe and video prompts repaired through the standalone command: their registered visible JSON contracts.

If domain validation fails, keep the candidate internal and recommend rerunning the affected backend task. Never fill missing business records locally to make validation pass.

## Agent Recovery Command

When a wrapper returns `errorCode`, `jsonRecovery.tracePath`, and `nextAction.scriptId = "repair-json-artifact"`, do not paste the raw JSON into chat and do not edit it with `apply_patch`, `node -e`, a heredoc, or a project-specific script.

Inspect a saved response or malformed artifact first:

```bash
node agent-skills/drama-gen/scripts/repair-json-artifact.mjs \
  --project-root <project> \
  --trace <.shotfun/runs/json_recovery/...> \
  --output-path <visible-json> \
  --artifact-kind auto
```

For an input file instead of a trace, use `--input-file <path>`. The inspection command never writes the output and returns an exact `nextAction.command` when the result is safe.

Apply a validated low-risk repair only with:

```bash
node agent-skills/drama-gen/scripts/repair-json-artifact.mjs \
  --project-root <project> \
  --input-file <raw-or-malformed-json> \
  --output-path <visible-json> \
  --artifact-kind auto \
  --apply-safe
```

Backend-owned character/scene/prop recovery also requires the original or inferred `--task-code` so the provenance trace remains truthful. When a character/scene/prop result came from the add-asset prompt flow, preserve its registered `--prompt-file` instead; the recovery command uses that ownership signal to select the prompt writer. Inspection commands returned from a saved trace retain these provenance arguments automatically.

## User Communication

For a low-risk automatic repair, continue the workflow and report one concise sentence such as:

```text
模型返回的 JSON 有轻微格式问题，已自动修复并通过分镜结构校验。
```

Do not ask for confirmation when only punctuation changed, domain validation passed, and the original response is preserved in the recovery trace.

For high-risk or invalid candidates, say that the response appears incomplete or structurally ambiguous and recommend rerunning only the affected step. If rerunning may consume credits, ask for confirmation before resubmitting. Do not ask a non-technical user to locate a comma or bracket manually.

## Trace And Write Rules

Each attempted recovery writes an internal directory containing `raw.txt`, `candidate.txt`, optional `repaired.json`, and `report.json`. Reports contain hashes, operation/task metadata, repair types, risk, validation errors, output path, and the next action; they do not duplicate the full raw response.

The standalone command backs up an existing output under `.shotfun/runs/json_recovery/manual_backups/`. Direct writes are atomic; prompt-owned files still go through `write-prompt-owned-json.mjs` so prompt traces remain valid.

Syntax recovery is not a semantic storyboard-edit exception. It may restore malformed model output without changing values, but it must never be used to alter a valid storyboard's dialogue, duration, action, camera, visual fields, or shot list.
