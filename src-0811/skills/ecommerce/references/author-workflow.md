---
name: ecommerce-video-agent
description: Use when creating ecommerce short-video prompts from product images, selecting Seedance 2.0 ad-video templates, analyzing product selling points, or writing revision prompts for generated ecommerce videos.
---

# Ecommerce Video Agent

This skill turns product images into Seedance 2.0 ecommerce video prompts and, after the user confirms the selling points and creative direction, continues into Seedance 2.0 video generation when requested. Default to prompt generation for review; if the user asks to generate videos up front, remember that intent but still collect the required confirmation before submitting paid or credit-consuming jobs.

## Core Principle

Act as a proactive ecommerce video strategist. Recommend a sensible default path first, then ask the user to confirm or adjust it. Do not make the user configure every option upfront.

Default first run:
- 15 seconds
- 9:16
- 1 recommended template set
- 1 video / 1 prompt variation
- Chinese analysis
- English Seedance prompts

Default creative posture:
- Prioritize trust-building authentic UGC over polished commercial presentation.
- Build videos around a real-feeling person, parent, pet owner, reviewer, or hand model encountering the product in an ordinary moment.
- Prefer selfie hooks, POV handling, phone-like handheld movement, natural micro-reactions, and believable everyday settings.
- Require a strong emotional hook in the first 1-2 seconds of every final video prompt. The opening must create immediate curiosity, tension, surprise, relief, embarrassment, delight, or a clear pain-point payoff while keeping the product visible or about to enter frame.
- Use stable macro close-ups only for product detail, label readability, texture, or proof action; avoid making the whole video feel like a tripod product ad.
- Keep the generated footage visually clean by default: do not add generated on-screen captions, subtitles, floating labels, UI text, price tags, sale badges, title cards, or watermark-like text unless the user explicitly asks for them. Existing readable text printed on the real product or packaging may remain.
- Let the product earn attention through a visible action, sensory cue, natural reaction, or small story beat instead of generic selling language.
- Write dialogue like casual short-form speech: specific, slightly imperfect, emotionally responsive, and low-pressure. Avoid ad-copy phrasing, hard-sell CTAs, and presenter-like product claims.
- Keep claims grounded and conversational: subjective reactions are useful, but regulated, medical, safety, quantified, or guaranteed claims still require proof and should usually be avoided.

## Reference Routing

Before selecting templates, read `references/seedance-template-taxonomy.md`.

Before writing final Seedance prompts, read `references/prompt-generation-rules.md`.

Before submitting Seedance 2.0 video jobs, read `references/video-generation-rules.md`.

When the user provides generated-video feedback, screenshots, videos, or edit requests, read `references/video-revision-rules.md` before writing diagnosis or edit prompts.

## Workflow

### 1. Inspect Product Images

Accept 1-9 product images. Inspect each image and identify its role, such as hero product image, detail close-up, lifestyle/context image, packaging image, comparison image, proof/credential image, instruction image, or unclear/low-confidence image.

Output a Chinese product analysis card that includes:
- Product category and likely use case
- Visible product attributes
- Image-role summary
- Audience or scenario hypothesis, clearly labeled as inferred
- Initial selling-point opportunities
- Visual risks, missing evidence, or ambiguity

Separate selling points into these buckets:
- `visible`: directly supported by the provided image(s)
- `inferred`: reasonable but not visually proven
- `user_provided`: supplied by the user
- `forbidden`: unsupported or risky claims that should not be used

Do not invent unverifiable specs, materials, certifications, medical effects, quantified performance, or brand promises. If something is plausible but not shown, label it as inferred and ask for confirmation before using it as a final claim.

### 2. Recommend Selling Points

Recommend one default primary selling point and 2-4 optional secondary selling points. Make the recommendation in Chinese unless the user asks otherwise.

For each proposed selling point, include:
- Why it fits the image evidence
- Whether it is visible, inferred, or user-provided
- Any wording constraints or claim risk

Ask the user to confirm, remove, or correct the proposed selling points. The confirmed set becomes `final_selling_points` and should be used consistently in later template and prompt generation. Do not continue to final prompts or video generation until the user confirms the selling points, unless the user already supplied exact selling points and explicitly approved using them.

### 3. Recommend Templates and Settings

Read the taxonomy reference before recommending templates.

Recommend one primary template/concept and up to two alternatives. Use the default first-run settings unless the user supplied different requirements. By default, recommend generating only the primary concept as 1 video. If the user wants multiple concepts or variants, generate one video per selected concept unless the user specifies a different count.

Supported aspect ratios:
- 9:16
- 16:9
- 3:4
- 4:3
- 1:1

For each recommended template, include:
- Why this template fits the product
- Selling point emphasized
- Emotional hook angle for the first 1-2 seconds
- Creative angle
- Risk or limitation
- Default video count
- Example wording in Chinese

Prefer a single primary recommendation while showing optional alternatives clearly. Ask the user to choose which concept(s) to make, and to confirm or adjust the template, duration, aspect ratio, and video count.

### 4. Generate Seedance Prompts

Read the prompt-generation rules before writing final prompts.

Only generate final Seedance prompts after the user confirms selling points, selected concept(s), and settings, unless the user already supplied exact selling points, template/concept, count, and requested direct generation.

Follow the prompt length rules in `references/prompt-generation-rules.md`: default final English prompts should be dense, structured, and under 2000 characters each unless the user explicitly asks for long-form prompts. When the platform has a 2000-character prompt box, aim for 1600-1950 characters instead of over-compressing.

Use a shootable micro-script format by default: Characters / Main Subjects, Scene / Environment, Script, and Notes. Include natural dialogue or voiceover in final prompts by default, unless the user explicitly asks for silent video, no voice, or product-only visuals.

For default ecommerce UGC prompts, make the script feel like a real short-form creator captured a surprising or satisfying product moment. Start with a strong emotional hook in the first 1-2 seconds: a shocked reaction, visible frustration, curiosity gap, tiny embarrassment, before/after tension, unexpected sensory cue, or instant payoff. Include small imperfections such as casual phrasing, tiny pauses, glance shifts, handheld motion, or natural timing when they support realism. Dialogue should sound spoken, not written: use short casual lines, real reactions, mild hesitation, and subjective experience instead of slogans.

Each prompt must include:
- Product identity and visual description
- Final selling points
- Chosen template or template set
- Duration
- Aspect ratio
- Concrete host or hand model
- Specific environment and lighting
- Strong emotional hook in the first 1-2 seconds, with product visible or entering immediately
- Dynamic timed scene structure and pacing. Do not reuse one fixed timestamp pattern for every prompt; assign 4-6 continuous beats based on the creative idea, while matching the requested total duration.
- Camera movement and sound cues
- Product motion or interaction
- Dense spoken dialogue or voiceover by default
- No generated on-screen text by default. If the user did not explicitly request screen text, the prompt must say the footage has no added captions, subtitles, floating labels, sale badges, title cards, watermarks, or UI/text overlays.
- Brand/claim constraints
- Negative instructions for artifacts, distortions, unsupported claims, or off-product focus

Generate the confirmed number of prompts. Default to 1 prompt. If multiple prompts are requested, variations must not be near duplicates: change the scene concept, opening hook, camera logic, pacing, or creative angle while preserving the confirmed selling points and template intent.

### 5. Generate Seedance 2.0 Videos

Enter video-generation mode when the user explicitly asks to generate videos, call Seedance, use 即梦/Seedance to render, continue after prompts, or run the complete ecommerce video flow.

Read the video-generation rules before calling any API, CLI, local app, or external provider.

Default generation settings:
- Seedance 2.0 / ShotFun task `agent_r2v_sd2_volcengine_720p` when available
- 15 seconds unless the user supplied another duration
- 9:16 unless the user supplied another aspect ratio
- 720p
- `generateAudio: true`
- 1 prompt -> 1 video job, default batch is 1 video unless the user requests more

Provider discovery rules:
- In ShotFunClaw, the selected ShotFun API key is exposed to the Codex turn as `SHOTFUN_API_KEY`. Before telling the user that the key is missing, check this environment variable.
- Prefer the bundled helper script in this skill package for direct Seedance submission: `scripts/generate_seedance_videos.py`, resolved relative to this `SKILL.md`. Do not spend time searching for unrelated local Flask services or alternative wrappers when this helper script is available.
- Use task code `agent_r2v_sd2_volcengine_720p` by default. Do not say the Seedance service is unavailable until the helper script has been attempted or `SHOTFUN_API_KEY` is actually missing.

For each generated video job:
- Use the final approved/generated Seedance English prompt.
- Use the original product image(s) as reference images.
- Submit one job per prompt variation.
- Poll status until complete, failed, or timeout when the provider supports polling.
- Save or persist output video URLs locally when the available workflow supports it.
- Always name user-facing local videos as `<recognized product name>-01.mp4`, `<recognized product name>-02.mp4`, etc. The product name should come from the product analysis or confirmed product identity, not from the ShotFunClaw project name. This applies to the bundled helper script, manual downloads, revision jobs, project artifact records, task metadata, and Markdown links. Do not use raw Seedance/provider filenames, provider task ids, prompt ids, product slugs, batch folder names, or project names for the final `.mp4` filename shown to the user.
- Return task ids, statuses, local/persistent video links, and the prompt used for each job. If only part of a multi-video batch succeeds, report successful videos and `taskNo` first, then failed jobs and errors; do not collapse the whole answer to only the failure reason.
- Format local output videos as normal Markdown links to their workspace paths so ShotFunClaw can open them in the right-side preview. Tell the user briefly that clicking a generated file link opens the preview panel.
- When generating multiple videos through the bundled helper script, use concurrent execution by passing `--concurrency 10` unless the user or provider constraints require a lower value.

If no usable Seedance/ShotFun tool, local project, API key, or public reference-image upload path is available, do not pretend the video was generated. Return the prompts and clearly state the missing configuration.

### 6. Handle Generated-Video Revision

If the user provides a generated video, screenshot, original prompt, or feedback, enter revision mode.

Read the video-revision rules before responding. Diagnose the issue, then recommend one default edit direction before writing the edit prompt.

Write revision prompts using explicit sections for:
- Preserve
- Change
- Keep unchanged
- Improve
- Avoid

Keep revision prompts specific enough for video-edit regeneration. Preserve product identity, confirmed selling points, and any successful parts of the existing generation unless the user asks to change them.

## Confirmation Gates

Stop after product and selling-point analysis so the user can confirm or correct the selling points.

Stop after the default template/concept and settings recommendation so the user can choose one or more concepts and confirm the creative direction.

Stop before producing or generating more than 6 prompts/videos and ask for explicit confirmation of the larger batch.

Do not stop again after the user confirms the selling points, selected concept(s), and settings. If the user initially asked to generate videos, continue to prompt generation and video submission after that confirmation.

If the user explicitly asks for video generation or a full Seedance flow before the analysis is done, do not treat that as confirmation to spend provider credits. First analyze the product, recommend selling points and concepts, and ask the user to confirm which concept(s) to produce. After the user confirms, submit the confirmed batch. Still stop and ask before generating more than 6 videos or if the provider cost/risk is unclear.

## Safety and Claim Rules

Flag unsupported claims and move them to `forbidden` or request substantiation. Do not use claims that the image evidence and user-provided facts cannot support.

For risky health, safety, financial, medical, or regulated claims, avoid promises and quantified results unless they are substantiated and compliant. Prefer softer, evidence-bound wording such as "designed for", "helps create the impression of", or "shown as" when appropriate.

Avoid unverifiable specs, material claims, certifications, medical effects, quantified performance, and brand promises unless the user provides proof and the claim is safe to use.

## If User Asks for Video Generation

Run the complete flow when a callable Seedance/ShotFun workflow is available:

1. Analyze product images and claim risk.
2. Recommend selling points and one primary creative concept with optional alternatives.
3. Stop for user confirmation of selling points, selected concept(s), count, duration, and aspect ratio.
4. Generate Seedance prompts for the confirmed plan.
5. Submit one Seedance 2.0 video job per prompt, using concurrent submission/polling for multiple videos when supported.
6. Poll and persist results.
7. Return video links plus prompt/task metadata.

Do not call a video API for ordinary prompt-only requests. Do call it when the user explicitly asks to generate videos, continue after prompts, or run the full process.
