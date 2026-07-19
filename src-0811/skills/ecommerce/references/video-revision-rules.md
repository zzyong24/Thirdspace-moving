# Seedance Generated-Video Revision Rules

Use this reference when the user wants to revise a Seedance-generated ecommerce video after seeing an output.

## Trigger Signals

Apply these rules when the user provides or refers to any of the following:

- A generated video that needs revision.
- Screenshots or frame captures from a generated video.
- The original prompt plus feedback about the result.
- Feedback such as "too commercial", "product unclear", "hands weird", "more real", "change opening", "make it less like an ad", "the product is not visible enough", or "the first seconds are boring".

## Diagnosis Categories

### Local correction

Use when only one part of the video is wrong and the rest should stay stable.

Examples:

- The hand pose looks unnatural in one close-up.
- The product label is blurry in the middle shot.
- A background object distracts from the product.
- The model's gaze or gesture feels awkward for one moment.

### Style correction

Use when the overall feel, tone, or production style is off.

Examples:

- The video feels too polished and commercial for UGC.
- Lighting is too glossy, dramatic, or studio-like.
- The pacing feels like a formal brand ad instead of a natural review.
- The camera movement is too cinematic for a casual ecommerce post.

### Shot correction

Use when the shot order, opening, framing, or visual emphasis needs to change.

Examples:

- The opening does not show the product soon enough.
- The product is too small in frame.
- The first shot should start with use-in-context instead of a beauty shot.
- The video needs a clearer before/after or problem/solution sequence.

### Selling-point correction

Use when the video does not communicate the intended product benefit clearly.

Examples:

- The waterproof feature is mentioned but not demonstrated.
- The texture, size, capacity, or material is hard to understand.
- The product use case is unclear.
- The strongest benefit appears too late or is visually weak.

### Compliance / realism correction

Use when the video risks exaggerated claims, unrealistic effects, or implausible behavior.

Examples:

- The result looks medically impossible, financially guaranteed, or too absolute.
- A product transformation happens unrealistically fast.
- A claim sounds like "cures", "guaranteed", "instant", or "best in the world".
- Hands, faces, physics, reflections, or product scale look artificial.

## Default Interaction

Recommend one default edit direction first. Ask for missing artifacts only if they are necessary to make a useful revision prompt.

Good:

- "The main issue looks like product clarity. I would revise toward a closer, more natural use-in-hand shot while preserving the current setting and pacing."
- "This reads too commercial. I would keep the same product and scenario, but make the delivery more authentic UGC: handheld camera, softer everyday lighting, and less perfect posing."
- "The opening is weak. I would change the first 2 seconds to show the product solving the problem immediately, then keep the remaining demo structure."

Avoid:

- Asking for every source asset before offering a direction.
- Rewriting the entire concept when a local correction would solve the problem.
- Ignoring the user's concrete feedback and proposing a generic new ad.
- Adding stronger claims to compensate for weak visuals.

Ask for missing artifacts only when needed:

- Ask for the original prompt if the requested change depends on preserving an exact concept.
- Ask for screenshots or timestamps if the user mentions a specific visual defect but does not identify where it happens.
- Ask for product reference images if product shape, label, color, or scale must be corrected precisely.

## Edit Prompt Structure

Default to revising the existing generated video. Do not rewrite from scratch unless the user explicitly asks for a new video, new concept, or complete remake.

Use a structured revision prompt with these fields:

- Preserve: Identify what should remain from the current video. By default, preserve product identity and appearance, duration, aspect ratio, setting, and any good existing shots unless the user asks to change them.
- Change: State the main revision clearly, such as making the product larger in frame, changing the opening, reducing polish, or correcting a hand interaction.
- Keep unchanged: Protect details that should not drift, such as color, packaging, use case, duration, aspect ratio, background, or brand-safe tone. Product appearance, duration, aspect ratio, setting, and successful shots are default required preservation targets.
- Improve: Describe the positive target quality, such as more authentic UGC, clearer product visibility, more realistic motion, or stronger first-second hook.
- Avoid: List failure modes to prevent, such as exaggerated claims, warped hands, fake-looking reflections, overproduced lighting, unreadable labels, or changing the product design.

Template:

```text
Revise the generated video while preserving [successful elements].
Preserve the current product appearance, duration, aspect ratio, setting, and any shots that already work.
Change [specific issue] so that [desired result].
Keep unchanged [protected details].
Improve [quality target].
Avoid [known failure modes].
```

## Common Fix Patterns

### More authentic UGC

Use when feedback says the video is too commercial, too polished, fake, or not relatable.

Revision direction:

- Preserve the product, use case, and main scene.
- Change the style to a natural handheld UGC review.
- Keep lighting ordinary and believable.
- Improve small human imperfections: natural pauses, casual gestures, realistic timing, glance shifts, subtle handheld shake, and creator-like phrasing.
- Use selfie-style or POV moments when they fit the product, then keep product detail shots briefly stable and readable.
- Add natural sound cues where relevant, such as cap click, package rustle, fabric movement, chewing, water, appliance hum, flame hiss, or room tone.
- Make dialogue more conversational: short spoken lines, real-time reactions, subjective experience, and mild hesitation are better than polished ad copy.
- Avoid glossy ad lighting, perfect posing, luxury-commercial camera moves, over-scripted expressions, sales-presenter delivery, hard-sell CTAs, and slogan-like lines.

Example:

```text
Revise the video to feel like an authentic UGC product review. Preserve the product, room setting, and basic demo sequence. Change the performance and camera style to casual handheld footage with natural gestures and everyday lighting. Keep the product design and use case unchanged. Improve realism in hand movement, timing, and facial expression. Avoid glossy commercial lighting, exaggerated enthusiasm, and scripted ad-like posing.
```

Stronger version when the video lacks trust:

```text
Revise the video to feel like a real short-form creator captured an honest product moment. Preserve the product appearance, duration, aspect ratio, setting, and any shots that already work. Change the camera language to include a selfie or POV hook, slight natural handheld shake, casual timing, and a believable reaction from the host or subject. Rewrite dialogue into short, conversational lines that sound like real speech, not advertising copy. Keep the product clear during the first reveal, the proof action, and the final shot; use stable close-ups only for label, texture, controls, or product detail. Improve trust by adding ordinary room details, natural sound cues, and unscripted-feeling dialogue. Avoid glossy studio lighting, perfect ad posing, heavy overlays, generic sales lines, hard-sell CTAs, unreadable labels, distorted hands, unrealistic behavior, and unsupported claims.
```

### Product clearer

Use when feedback says product unclear, label unreadable, shape confusing, too small, or benefit hard to see.

Revision direction:

- Preserve the overall concept and setting.
- Change framing so the product is larger, centered, and well lit during key moments.
- Keep label, packaging, color, and proportions unchanged.
- Improve focus, readability, and use-in-context demonstration.
- Avoid cropping the product, changing the packaging, adding unrelated props, or hiding the product behind hands.

Example:

```text
Revise the video so the product is clearer and easier to understand. Preserve the current scene, actor, and demo flow. Change the key product moments to closer framing with the product centered, stable, and well lit. Keep the packaging, color, label placement, and proportions unchanged. Improve focus and visibility during the first product reveal and the main demo. Avoid motion blur, blocked labels, distorted product shape, and unnecessary props.
```

### Opening stronger

Use when feedback says change opening, hook is weak, first seconds are boring, or product appears too late.

Revision direction:

- Preserve the main demo and ending if they work.
- Change the first 1-3 seconds to show the product being used in the main scenario, with any benefit limited to observable behavior.
- Keep the same product and scenario.
- Improve immediacy, clarity, and viewer curiosity.
- Avoid abstract beauty shots, slow intros, unrelated lifestyle footage, or claim-heavy text.

Example:

```text
Revise the opening to create a stronger hook. Preserve the product, setting, and later demo sequence. Change the first 2 seconds to show the product being used in the main scenario, with any benefit limited to observable behavior. Keep the same product design, user, environment, and aspect ratio unchanged. Improve immediacy and clarity so viewers understand the use case right away. Avoid slow beauty shots, vague lifestyle footage, exaggerated claims, and delaying the product reveal.
```

### Less exaggerated claim

Use when feedback or review risk indicates the video overpromises, sounds noncompliant, or looks unrealistic.

Revision direction:

- Preserve the general benefit and use case.
- Change absolute claims into observable, realistic demonstrations.
- Keep the product behavior plausible.
- Improve credibility through specific visual proof.
- Avoid guaranteed outcomes, medical or financial certainty, instant transformations, and impossible before/after effects.

Example:

```text
Revise the video to make the claim more realistic and compliant. Preserve the product, setting, and main use case. Change any exaggerated result into an observable demonstration of the product in normal use. Keep the benefit grounded in what the viewer can see. Improve credibility with realistic pacing, believable reactions, and clear visual evidence. Avoid guaranteed results, medical-sounding claims, instant transformations, and impossible effects.
```
