---
name: other-skills
description: Use for miscellaneous ShotFun task skills that are not owned by a dedicated workflow package, including image cards, WeChat covers/articles, HyperFrames project helpers, workbench pages, reference-video analysis, and WeChat Channels publishing. Read the matching file under task-skills/ before execution.
---

# Other ShotFun Task Skills

## Scope

This package owns ShotFun task-level capabilities that do not belong to a dedicated domain package such as `koubo`, `media-download`, `drama-gen`, or `shotfun-drama-localization-pipeline`.

Use the relevant task skill under `task-skills/`:

- `wechat-cover-image.md`: generate a WeChat article cover image.
- `wechat-write-publish-allinone.md`: write a WeChat article package and optionally publish a draft.
- `xhs-images-gen.md`: generate Xiaohongshu/RedNote image cards or short card series.
- `universal-content-to-image.md`: convert arbitrary content into a generated image.
- `reference-video-analysis.md`: analyze a reference video for pacing, frames, subtitles, and style guidance.
- `auto-use-hyperframe-better.md`: choose and compose a HyperFrames template stack.
- `hyperframes-project.md`: create, inspect, or render a HyperFrames project.
- `workbench-web-skill.md`: build a lightweight local web workbench for a skill run.
- `shipinhao-publish.md`: publish a prepared video and cover to WeChat Channels through the browser.

## Shared ShotFun Core

This package keeps workflow instructions, references, and examples. Shared OpenAPI implementation remains in `../shotfun-core`.

When a task skill needs image, video, audio, workflow, or asset services, call `../shotfun-core/scripts/cli/*.js` or import `../shotfun-core/scripts/services/*.js` directly. Do not add local wrapper scripts in this package.

Read these local references when mentioned by a task skill:

- `references/model-catalog.md`
- `references/voice_minimax.json`

## Output Rule

Follow each task skill's output contract. Prefer project-local outputs and return local clickable paths before remote URLs.
