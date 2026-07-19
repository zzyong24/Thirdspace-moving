# Seedance Prompt Generation Rules

This reference defines how the ecommerce video agent should generate Seedance video prompts for product-selling short videos.

## Defaults

- Duration: 15 seconds.
- Default aspect ratio: 9:16.
- Supported aspect ratios: 9:16, 16:9, 3:4, 4:3, 1:1.
- User-facing language: Chinese.
- Final Seedance prompt language: English.
- Default batch: 1 template/concept, 1 prompt/video.
- Default English prompt length: 1600-1950 characters per prompt when the platform allows 2000 characters.
- Hard prompt length limit: never exceed 2000 characters unless the user explicitly asks for a long-form prompt.
- Default audio: include short natural spoken dialogue or voiceover unless the user explicitly asks for silent video, no voice, or product-only visuals.
- Default creative style: authentic trust-building UGC, not a polished brand commercial, unless the user explicitly asks for TVC, studio, packshot, or luxury ad styling.
- Default dialogue style: casual spoken UGC, not advertising copy. Lines should feel like something a real creator would say while reacting, testing, or showing a product to a friend.
- Default hook style: every final prompt must start with a strong emotional hook in the first 1-2 seconds. Use curiosity, surprise, frustration, relief, tiny embarrassment, delight, contrast, or an instant visible payoff to stop the scroll.
- Default visual text policy: clean footage with no generated on-screen captions, subtitles, floating labels, UI text, sale badges, title cards, or watermark-like text unless the user explicitly requests screen text. Preserve only real text already printed on the product or packaging.

## Prompt Length Rules

Many video-generation interfaces have short prompt limits. Default to compact prompts.

- Keep each final English prompt under 2000 characters unless the user explicitly asks for long-form. Aim for 1600-1950 characters when quality matters.
- Use a dense structured format, not a generic paragraph. Prefer: Characters / Main Subjects, Scene / Environment, Script, Notes.
- Preserve these essentials first: specific host/protagonist, exact product description, vivid environment, strong first 1-2 second emotional hook, dynamically timed script, dense dialogue, proof action, camera sequence, product visibility, claim/appearance constraints.
- Dialogue or voiceover is essential by default. Keep it short instead of removing it when compressing for length.
- Compress or remove: redundant adjectives, repeated product descriptions, broad marketing phrases, long negative lists, and any text-overlay guidance unless the user explicitly requested screen text.
- If a platform cap is 2000 characters and a prompt exceeds 2000 characters, rewrite it shorter before returning it.
- If the user asks for a platform with a known 2000-character cap, mention that prompts are kept under the cap.

## Prompt Quality Rules

High-performing prompts should read like a shootable micro-script, not like a checklist.

- Design the opening around a concrete emotional hook, not a neutral product reveal. The first shot should make the viewer feel "wait, what?", "I need that", "that is annoying", "that looks satisfying", or "I did not expect that."
- Invent a concrete but ordinary host or hand model when a person is useful: age range, styling, personality, and believable role such as gadget enthusiast, busy parent, beauty reviewer, home organizer, or gift shopper.
- Build a specific environment with background objects, lighting, and visual tone. Avoid empty "clean background" unless the user asks for packshot-only ads.
- Give a timed script with 4-6 beats. Each beat should include camera framing, action, and dialogue or VO when relevant. Allocate timestamps dynamically based on the concept and requested duration.
- Create a clear emotional arc, such as skeptical to impressed, frustrated to relieved, curious to surprised, or calm routine to satisfied finish.
- Include sound cues when they help realism: click, hiss, fabric rustle, package tear, room tone, kitchen ambience, pet sounds, etc.
- Keep the product visible during the hook, payoff, and final shot, but let the human reaction carry the believability.
- Avoid generic lines such as "This product is amazing." Dialogue should sound like something a real creator would say while discovering or demonstrating the item.
- Do not use copyrighted franchise names or trademark comparisons unless the user explicitly provides them and wants that risk. Use safer descriptive wording such as "sci-fi movie prop style" instead.

## Emotional Hook Rules

Every final Seedance prompt must make the first 1-2 seconds attention-grabbing and emotionally specific.

- Use one primary hook type: visible frustration, surprise reveal, curiosity gap, social proof moment, sensory satisfaction, small personal confession, embarrassing before-state, or instant visual payoff.
- Keep the product visible in the hook or have it enter immediately by the next beat. Do not open on unrelated scenery, slow lifestyle mood shots, generic packshots, or abstract beauty footage.
- Tie the hook to the confirmed selling point. The emotion should make the product feel relevant, not just dramatic.
- Write the first dialogue line as a natural scroll-stopper, such as "Wait, why did that actually work?", "I was not expecting this part", "Okay, this was the annoying bit", "This is weirdly satisfying", or "I thought this would look worse."
- Avoid fake urgency, clickbait that the video does not pay off, fearmongering, exaggerated claims, medical/safety scares, and hard-sell CTA hooks.

## Trust-Building UGC Realism Rules

Use these by default for ecommerce videos unless the user explicitly requests a polished TVC, silent packshot, or product-only render.

- Start from a believable creator moment, not a product catalog shot. The hook should feel like someone just noticed, tested, tasted, tried on, opened, or reacted to the product.
- Prefer selfie-style hooks, first-person POV handling, close hand actions, and handheld phone movement with slight natural shake.
- Keep product-detail or proof-action shots briefly stable, centered, and well lit. Realism should not make labels, texture, size, controls, or usage unclear.
- Use a concrete creator identity that matches the product: mom-vlog parent, pet owner, fitness reviewer, gadget enthusiast, beauty shopper, home organizer, gift buyer, or practical routine user.
- Use ordinary room anchors: sofa, rug, kitchen island, fridge, bathroom cup, toy basket, dog bed, mirror, bedside table, car keys, gym bottle, or other natural props relevant to the product.
- Include natural micro-behaviors: a quick glance off camera, a half-second pause before reacting, a small laugh, raised eyebrows, adjusting grip, turning the product toward window light, or checking the label.
- Use sensory cues when relevant: package crinkle, cap click, spray hiss, torch hiss, fabric rustle, liquid pour, chewing, water rinse, key fob beep, room tone, or soft footsteps.
- Let the "proof" be observable. Examples: dog keeps chewing, toddler moves freely, host tastes and reacts, lighter ignites, cream spreads, organizer closes, item fits in a bag.
- Do not over-center the product for the full video. It may move in and out of frame naturally, but it must be clear during the hook, demonstration, and closing.
- Avoid overproduced ad signals unless requested: perfect posing, glossy studio lighting, cinematic crane moves, slow abstract beauty shots, heavy text overlays, presenter-like sales language, or unnatural smiles.
- Avoid generated screen text unless explicitly requested: no captions, subtitles, floating labels, sale badges, title cards, UI overlays, watermark-like text, or text callouts. Use spoken dialogue, visible actions, and product handling instead of overlay text.
- Pair claim safety with authenticity. Prefer subjective creator phrasing like "I did not expect that," "this feels easier," "I barely notice the smell," or "she can move around in it" instead of absolute guarantees.
- Keep spoken lines low-pressure. The host should sound like they are sharing a discovery, complaint, surprise, or small routine moment, not reading a sales script.

Useful UGC structure:

1. Specific creator or owner appears in a real setting.
2. First 1-2 seconds show a strong emotional hook: surprise, complaint, curiosity gap, embarrassment, satisfying payoff, or immediate use.
3. Product enters through hands, POV, selfie framing, or an in-use moment.
4. A visible action proves the reason to care.
5. The creator or subject has a natural reaction.
6. A short stable detail shot clarifies product identity.
7. End with a casual recommendation or product-in-life closing shot.

## Dynamic Timing Rules

Do not mechanically reuse the same timestamp pattern across prompts. The default duration is 15 seconds, but the script beats should be dynamically allocated for each creative concept.

- Use 4-6 beats for a 15-second video, depending on the product and story.
- Timecodes must be continuous, non-overlapping, and cover the full requested duration from 0:00 to about 0:15.
- Keep the first emotional hook short, usually 1-2 seconds and no longer than 3 seconds. A fast visual surprise may take 1 second; a selfie complaint may need 2-3 seconds.
- Give more time to the strongest proof action or reaction. Examples: tasting reaction, dog chewing, toddler moving, flame ignition, texture demo, before/after reveal, or packaging close-up.
- Use uneven but believable pacing when it fits UGC. Real short videos often have beats like 0:00-0:01, 0:01-0:04, 0:04-0:07, 0:07-0:12, 0:12-0:15.
- Do not default every prompt to [0:00-0:02], [0:03-0:06], [0:07-0:11], [0:12-0:15]. That pattern is only an example shape, not a template.
- If the user requests a different duration, scale the beat lengths to match that duration instead of keeping 15-second timestamps.

## Voice and Dialogue Rules

Most ecommerce UGC and selfie-style videos should feel spoken, not silent. Unless the user asks for no voice, include 1-3 short natural lines of dialogue or voiceover in every final prompt.

- Selfie / UGC templates: use front-camera spoken dialogue from the protagonist. Make it casual, direct, and shopper-like.
- Product demo / function proof templates: use off-camera voiceover, hand-model narration, or one brief human reaction line if no face appears.
- Before/after, comparison, and product-detail templates: use concise explanatory VO tied to visible actions, not unsupported claims.
- TVC or polished ad templates: use presenter dialogue or a short brand-neutral VO, still claim-safe.
- Keep lines short enough to fit under the platform cap. Prefer several short memorable lines over one long script block.
- Dialogue must not add unsupported specs, certifications, safety promises, quantified performance, or exaggerated guarantees.
- If the user requests silent video, replace dialogue with natural ambient sound guidance or no-audio guidance.

### Conversational Dialogue Rules

Use these by default for UGC scripts.

- Write dialogue as spoken fragments, not polished copy. Prefer contractions, simple words, short sentences, and casual reactions.
- Use real-life hooks: "Wait, look at this," "Okay, I did not expect that," "Why is he so obsessed?", "This is going straight in my bag," "I thought this was going to be annoying."
- Let the creator react to what is happening on screen. Tie each line to the visible action, such as tasting, pouring, opening, trying on, handing to a pet, pressing a button, or checking a detail.
- Use subjective phrasing for claims: "I barely notice the smell," "It feels easier to grab," "She can move around in it," "I am not getting that aftertaste," "This looks way cleaner on my counter."
- Allow small imperfections: a half-laugh, a pause, "okay," "honestly," "wait," "no way," or "I get it now" when it fits the persona.
- Avoid ad-copy lines: "must-have," "game changer," "premium quality," "perfect for everyone," "say goodbye to," "transform your routine," "limited-time offer," "shop now," "best on the market," "guaranteed results," and generic lines like "this product is amazing."
- Avoid over-explaining. Do not make the host list every selling point. One strong reaction plus one visible proof action is usually more believable than a dense sales pitch.

## Required Prompt Sections

Every final English prompt must cover these 12 elements. They do not need to appear as long separate sections when a compact prompt is required:

1. Product and exact visible form.
2. Protagonist or hand model.
3. Protagonist personality or viewer role.
4. Scene and environment with background detail.
5. Lighting and visual tone.
6. Strong emotional hook action in the first 1-2 seconds.
7. Product visibility and handling.
8. Proof action or demonstration.
9. Dense spoken dialogue or voiceover by default.
10. Emotional beat or shopper reaction.
11. Camera sequence, movement, and sound cues.
12. Technical, appearance, and claim constraints.
13. A clean-footage constraint forbidding generated captions, subtitles, floating labels, UI overlays, title cards, watermarks, and sale badges unless screen text was explicitly requested.

For UGC outputs, also include at least 3 realism signals when appropriate: selfie framing, POV hand action, slight handheld shake, natural pause or glance, room-tone sound, creator-style hook, ordinary household prop, or stable macro detail shot.

For UGC outputs, dialogue must include at least one casual creator line and should avoid hard-sell CTA language unless the user explicitly requests a direct-response ad.

## Batch Output Format

Return batch results in Chinese for review and execution planning. Each batch response must start with a concise Chinese task summary, followed by one entry per video.

Task summary fields:

- 产品:
- 目标受众:
- 视频数量:
- 时长:
- 画幅:
- 变化策略:

Per-video output fields:

- 视频编号:
- 中文创意摘要:
- 开头情绪钩子:
- 差异点:
- 卖点表达:
- 风险提示:
- Seedance English Prompt:

## Variation Rules

For the default batch, generate 1 prompt/video. If the user confirms multiple concepts or variations, each variation must be meaningfully different while preserving the same product objective.

Each variation must change at least three of these dimensions:

- Hook: change the opening action, tension, question, or immediate visual payoff.
- Protagonist: change age range, styling, role, hand model, or relationship to the product.
- Scene: change location, time of day, surface, background, or shopping context.
- Proof action: change the demonstration, comparison, setup, usage moment, or reveal.
- Emotional beat: change the user reaction, confidence moment, relief, delight, curiosity, or social validation.
- Camera sequence: change shot order, framing, camera movement, macro detail, transition rhythm, or ending shot.

Do not produce near-duplicates. A variation is invalid if it changes fewer than three of hook, protagonist, scene, proof action, emotional beat, and camera sequence, or if it only swaps adjectives, colors, or minor wording.

## Claim Safety Rules

Keep product claims visually grounded and suitable for ecommerce ad generation.

Allowed:

- Claims that can be shown directly through ordinary use, such as size, texture, material appearance, storage capacity, fit, portability, ease of handling, or visible before/after changes.
- Subjective reactions framed as personal experience, such as "looks cleaner", "feels more organized", or "makes the routine feel easier".
- Demonstrations that show process and context without guaranteeing a result.

Do not generate or infer unless a separate compliance step has approved the exact wording:

- Medical, health, weight-loss, skin-treatment, financial, legal, or safety-critical outcomes.
- Absolute performance claims, such as permanent effects, guaranteed results, fastest, strongest, best, or clinically proven.
- Claims that require lab testing, certification, regulated proof, long-term usage data, or exact quantified evidence.
- Ecommerce failure modes including unsupported product specs, certifications, ratings, compliance badges, quantified outcomes, durability figures, waterproof, fireproof, or safety claims, ingredient percentages, and before/after in X days claims.
- Regulated proof claims, including clinically proven, dermatologist tested, lab tested, certified, FDA-approved, CE-certified, medically recommended, or legally compliant.

User-supplied proof is not enough by itself. Regulated proof claims require separate compliance approval of the exact wording; otherwise do not include them.

Use softer wording:

- "helps create the look of..."
- "designed to support..."
- "can make it easier to..."
- "visibly appears..."
- "in this demonstration..."
- "for many everyday routines..."

Avoid stronger wording:

- "guarantees..."
- "cures..."
- "eliminates..."
- "proves..."
- "permanently..."
- "100% effective..."
- "clinically proven..."

## Product Visibility Rules

- The product must be visible within the first 1-3 seconds.
- Keep the product identifiable throughout the video, especially during the proof action and ending shot.
- Show the actual product form, packaging, label-facing angle, texture, scale, and usage context when relevant.
- Do not let hands, props, overlays, motion blur, or camera crops obscure the product during key selling moments.
- Use macro shots only when they clarify product details; return to a wider shot so the viewer understands the whole item.
- End with a clean product-focused shot, either in use, held naturally, or placed clearly in the scene.
- Do not include generated on-screen text by default. If text overlays are explicitly requested, keep them minimal and do not rely on text to make claims the image cannot support.

## Default English Prompt Skeleton

Use this structured skeleton as the base for final Seedance prompts. Replace bracketed fields with concrete details and remove irrelevant clauses. Keep the final prompt under 2000 characters, ideally 1600-1950 characters when the user is testing Jimeng or another short prompt box.

```text
Create a 15-second [selected aspect ratio] [template style] ecommerce video.

Characters / Main Subjects:
- The Host: [concrete age/style/personality/role].
- The Product: [exact visible product form, color, shape, controls, texture, packaging].

Scene / Environment:
- Location: [specific believable place].
- Background: [2-3 concrete objects or visual anchors].
- Lighting / Tone: [specific lighting, realism level, camera feel].

Script:
- [dynamic 0:00-0:01/0:02] ([camera/framing]) [strong emotional hook with product visible or entering immediately: surprise/frustration/curiosity gap/instant payoff]. Dialogue: "[natural scroll-stopper line]"
- [dynamic next beat] ([action]) [product reveal, setup, or first proof]. Dialogue/VO: "[natural line]"
- [dynamic middle beat] ([camera/action]) [main use, detail, comparison, sensory cue, or reaction]. Dialogue/VO: "[natural line]"
- [dynamic optional beat] ([camera/action]) [secondary proof, macro detail, packaging, or subject reaction]. Dialogue/VO: "[natural line]"
- [dynamic final beat ending at requested duration] ([ending action]) [final reaction and product-in-life closing]. Dialogue/VO: "[natural line]"

Notes:
- Camera Movement: [selfie/POV/handheld with slight natural shake; stable macro only for detail/proof; cut rhythm].
- Sound Cues: [relevant natural sounds and room tone].
- Key Emotional Beat: [specific emotional transition].
- Dialogue Style: casual spoken UGC, short lines, no hard-sell ad copy.
- Visual Focus: [what the model must render accurately].
- Realism Signals: [casual creator behavior, micro-pause, glance, imperfect timing, natural gesture, or ordinary prop].
- Constraints: preserve product shape, color, real packaging/label/control placement, and scale. Clean footage only: no generated captions, subtitles, floating labels, UI/text overlays, title cards, sale badges, watermarks, or new readable text. Avoid distorted hands, extra features, exaggerated effects, overpolished studio-ad style, cluttered overlays, and unsupported claims such as [claim risks].
```
