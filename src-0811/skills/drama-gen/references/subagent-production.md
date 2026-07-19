# 短剧短片工作流 Subagent Production Reference

This reference defines how the 短剧短片工作流 may use Codex native subagents or equivalent controlled worker agents for large episode batches. It is a production protocol, not a free-form brainstorming guide.

Ordinary user-facing replies should call this `并行生产`, `并行子任务`, or `多子任务生产`. Only say `Codex subagent` when the user explicitly asks about developer/runtime details.

## When To Use

Read this reference before planning or starting parallel subagent work when any of these are true:

- Script intake or append produces more than 5 `EPXX.txt` parts.
- The user asks to use subagents, multi-agent, or parallel agents.
- The requested scope is a full drama, many episodes, or hands-off production where video generation may later exceed one agent's 50 group-video capacity.
- Existing storyboard/grouping state shows the selected scope likely exceeds 50 group-video tasks.

After script intake, immediately count the resulting visible script parts and give a subagent assessment before moving into storyboard or asset generation. If the script has no explicit episode markers and the split script requires length-split confirmation, ask for that confirmation first; after the split succeeds, perform the assessment.

If the episode count is 5 or fewer, do not push subagents as the default. Say that ordinary single-agent production is enough unless the user wants more parallelism.

If the episode count is more than 5, recommend subagents before starting production work beyond script intake.

Recommended Chinese shape:

```text
剧本已经拆成 <N> 个 EP。按当前目标估算，每个子任务最多承接约 50 个正片视频分组；如果按 <estimatedGroupsPerEp> 组/EP 估算，建议每个子任务负责 <episodesPerSubagent> 个 EP，共 <subagentCount> 个并行子任务。是否启用并行子任务生产？
```

## Capacity Estimation Template

The parent agent must estimate from group-video capacity, not hard-code 5 EP for every project.

Constants:

- `maxGroupsPerSubagent = 50`.
- Default short-drama estimate: `estimatedGroupsPerEp = 10` when each EP is about 1 minute and no storyboard/grouping exists yet.
- Group duration boundaries: `4-15s`.
- Planning target group duration: `8s` unless the project has a different confirmed pacing target.

Use the most concrete available source:

1. If grouping files already exist, count real groups per EP.
2. If storyboard files exist, estimate groups from storyboard total duration:
   - `estimatedGroupsPerEp = ceil(totalStoryboardSeconds / 8)`.
   - Keep the displayed range if useful: low `ceil(seconds / 15)`, high `ceil(seconds / 4)`.
3. If only target episode duration is known, estimate from duration:
   - `estimatedGroupsPerEp = ceil(targetEpisodeSeconds / 8)`.
4. If only common short-drama assumptions are available, use `10 groups/EP`.
5. If the content is long-form, dialogue-heavy, or action-heavy and the estimate is uncertain, present the assumption and ask the user to confirm the target episode duration or pacing.

Then compute:

```text
episodesPerSubagent = max(1, floor(maxGroupsPerSubagent / estimatedGroupsPerEp))
subagentCount = ceil(targetEpisodeCount / episodesPerSubagent)
```

Examples:

| Project shape | Estimate | Recommended assignment |
| --- | --- | --- |
| 45 EP, about 1 minute each | 10 groups/EP | 5 EP/subagent, 9 subagents |
| 20 EP, about 2 minutes each | 15 groups/EP | 3 EP/subagent, 7 subagents |
| 8 EP, about 5 minutes each | 38 groups/EP | 1 EP/subagent, 8 subagents |
| Existing grouping has 42 groups total | real count <= 50 | 1 video subagent can handle it |

The parent may propose active-subagent levels separately:

- Conservative: 3 active EP subagents.
- Fast: 5 active EP subagents.
- Maximum: all planned EP subagents, with credit/API safety checks.

These active-subagent levels do not change `maxGroupsPerSubagent = 50`; they only decide how many subagents run at once.

## Authority Model

The parent agent is the only owner of cross-episode production truth.

Parent-only writes:

- `资产/角色/角色定义.json`
- `资产/场景/场景定义.json`
- `资产/道具/道具定义.json`
- user-visible final grouping/video prompt files when promoting staged worker outputs
- user-visible current group-video files under `视频片段/视频/EPXX/`
- final assembly files under `合成/`
- run-level production plan, credit ledger, retry index, and workbench state

Subagents may write only assigned staging outputs, or use controlled runtime tools that stage outputs. A subagent must not directly overwrite shared asset definitions, final group-video paths, final assemblies, or another subagent's EP range.

Use this division even when using Codex native subagents. Native subagents can analyze, propose, and execute bounded local tasks, but the parent agent decides and commits shared state.

## Initial Asset Recognition

Base assets are global and must not be independently committed by EP subagents.

Allowed parallel recognition:

- One character-recognition subagent may extract candidate recurring characters.
- One scene-recognition subagent may extract candidate reusable scenes.
- One prop-recognition subagent may extract candidate plot-bearing props.
- For very large scripts, the parent may shard each kind by script range, but all workers still return candidates only.

Candidate-only output shape:

```json
{
  "kind": "character",
  "candidates": [
    {
      "name": "角色名",
      "aliases": [],
      "evidence": ["剧本/EP01.txt: ..."],
      "reason": "反复出现并承担剧情功能"
    }
  ]
}
```

The parent agent must merge candidates by normalized name, aliases, role/setting equivalence, and screenplay evidence before writing official definitions. Do not let asset-recognition subagents generate images or update official definitions.

## Asset Generation Batches

After the parent commits official asset definitions, it may assign image/video asset generation to subagents.

Recommended batch sizes:

- Asset image subagent: `20-30` assigned assets per batch.
- Character reference videos: use the workflow's existing 50-character queue; keep it global so a character is generated once for the whole series.
- Wardrobe image generation: batch by EP or by 20-30 wardrobe entries after wardrobe JSON is promoted.

Subagent asset-generation rules:

- Generate only parent-assigned `assetId` / `kind` / `name`.
- Do not create new assets while generating images.
- Do not rename assets.
- Do not overwrite existing accepted images without parent approval.
- Return generated files and QA notes to staging; parent promotes or registers accepted outputs.

## Episode Subagent Assignment

Default short-drama assignment:

- `5 EP/subagent` when estimated groups are about `10 groups/EP`.
- Each EP subagent owns one contiguous EP range, such as `EP01-EP05`.
- Each EP subagent may later run up to `50` group-video tasks for its assigned range.

For other formats, use the capacity template. The assignment is based on expected group count, not on EP count alone.

EP subagent readable context:

- Full series bible or parent summary.
- Official asset definitions and accepted asset references.
- Assigned EP scripts.
- Previous and next EP summaries when available.
- Project config and visual style.

EP subagent writable scope:

- Staging storyboard outputs for assigned EPs.
- Staging missing-asset candidates.
- Staging wardrobe candidates.
- Staging grouping/video-prompt candidates for assigned EPs.
- Staging group-video task results for assigned groups.

EP subagent forbidden scope:

- Official shared asset definition files.
- Unassigned EPs.
- Final current group-video paths.
- Final assembly files.
- Manual credit ledger edits.

## Post-Storyboard New Assets And Wardrobe

Each EP subagent must output storyboard-derived candidates after storyboard generation:

```json
{
  "episodeRange": "EP01-EP05",
  "missing_asset_candidates": [
    {
      "episode": "EP03",
      "kind": "scene",
      "name": "废弃码头",
      "appears_in": ["EP03_SC04", "EP03_SC05"],
      "appearance_count": 2,
      "reason": "分镜中反复出现，但当前场景资产库没有对应资产"
    }
  ],
  "wardrobe_candidates": [
    {
      "episode": "EP04",
      "character": "林晚",
      "from_sc": "EP04_SC02",
      "to_sc": "EP04_SC07",
      "reason": "雨中逃亡后服装湿透破损",
      "clothing": "..."
    }
  ]
}
```

Parent handling:

- Merge missing assets after each EP-subagent batch completes; do not wait until all 45 EP finish if the next production stage can benefit from earlier asset work.
- Run one final global dedupe pass after all storyboard batches complete.
- Add, design, ignore, or ask about missing assets through the normal Process New Assets rules.
- Wardrobe is naturally by EP, but the parent still promotes accepted wardrobe JSON to `资产/换装/EPXX_换装.json` so later video prompts reference the official file.

## Group Video Execution

Each video subagent may submit/poll up to `50` group-video tasks for its assigned EP range. This 50 is subagent-local, not shared across all subagents.

The parent/runtime should still enforce safety checks that are not the same as a shared 50 cap:

- Stop new paid submissions if confirmed credits are insufficient.
- Back off when ShotFun APIs return rate-limit or service-health errors.
- Keep retry indexes per `groupId`.
- Keep downloads and ffmpeg assembly separately bounded to protect local IO/CPU.

Group ids must be stable:

```text
EP07_GROUP12
```

Subagents must stage generated videos. The parent or controlled runtime promotion tool must:

- Verify the staged video exists.
- Verify playable audio/video streams when practical.
- Archive any previous current clip under `视频片段/视频/history/`.
- Move/copy the accepted clip into `视频片段/视频/EPXX/`.
- Update failure/retry/workbench state.

## Retry Rules

- Retry only failed group tasks, not whole EPs or whole subagent batches.
- Default automatic retries: 2 attempts per group.
- If the same group fails twice for the same input/prompt/reference reason, return it to the parent for prompt/reference review.
- If a regenerated group already has a current visible clip, archive the old clip before promotion.
- Do not let two subagents claim the same `groupId`.

## Progress Reporting

When recommending or starting subagent production, include:

- EP count.
- Estimated groups per EP and total groups.
- `maxGroupsPerSubagent = 50`.
- EPs per subagent.
- Planned subagent count.
- Active subagent level if known.

When work is running, report product-facing progress:

```text
正在并行处理分镜：9 个子任务，每个负责约 5 个 EP；完成一个批次后会先汇总新资产和换装，再继续后续视频分组。
```

Do not expose staging paths or internal state files in ordinary replies unless the user asks for developer/debug details.

## Parent Prompt Template

The parent agent can use this compact template when deciding whether to recommend subagents:

```text
Subagent assessment:
- episodeCount: <N>
- targetEpisodeSeconds or observedStoryboardSeconds: <value/unknown>
- estimatedGroupsPerEp: <number and assumption>
- maxGroupsPerSubagent: 50
- episodesPerSubagent: floor(50 / estimatedGroupsPerEp), minimum 1
- plannedSubagentCount: ceil(episodeCount / episodesPerSubagent)
- recommended: yes if episodeCount > 5 or totalEstimatedGroups > 50
- defaultAssignment: contiguous EP ranges
- assetPolicy: parent-only official asset definitions; subagents return candidates/staging only
- videoPolicy: 50 group tasks per subagent; parent/runtime handles credit/API safety and promotion
```

If the user accepts subagents, record the accepted assignment and assumptions in the production plan before starting paid or large-scale generation.
