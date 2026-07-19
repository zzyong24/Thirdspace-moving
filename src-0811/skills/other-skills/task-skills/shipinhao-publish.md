# Shipinhao Publish Task Skill

## Goal

Publish an already generated video and cover image to WeChat Channels through the browser.

Use this task skill when the user already has:

- a final video file;
- a cover image file or accepted default cover behavior;
- title/description text;

and wants Codex to open the browser and complete the Video Channels publish form at:

- `https://channels.weixin.qq.com/platform/post/create`

This is a bounded publishing task. It does not generate the video or cover itself. Upstream content-generation workflows should call this task only after the publish-ready assets already exist.

## Inputs

Required:

- `videoPath`: absolute local path to the final video file to upload.
- `description`: the publish description/body text.

Optional but commonly needed:

- `coverPath`: absolute local path to the cover image when the platform allows or requires a custom cover workflow.
- `shortTitle`: short title for the platform's short-title field.
- `location`: default publish location. Use the platform's current default unless the user explicitly wants another one.
- `declareOriginal`: whether to enable original declaration. Default `true` for the user's own original talking-head content unless the user says otherwise.
- `publishMode`: `publish-now`, `save-draft`, or `preview-first`. Default `publish-now` only when the user explicitly asks to publish.
- `scheduledTime`: when `publishMode` is scheduled publish.
- `projectOutputDir`: optional run/output directory for publish logs or screenshots.

## Browser Requirement

This skill must use browser/computer-use style interaction rather than local API publishing.

Preferred execution surface:

- existing logged-in Chrome session on macOS

Expected page:

- `https://channels.weixin.qq.com/platform/post/create`

## Execution Pattern

1. Validate local files.
   - Confirm `videoPath` exists and is readable.
   - Confirm `coverPath` exists when one is provided.
   - Confirm the video is a plausible upload target: MP4/H.264 or the currently accepted platform format.

2. Open or focus the browser.
   - Prefer reusing an already logged-in Chrome session.
   - Navigate to the Video Channels publish page.

3. Verify page state.
   - If not logged in, stop and ask the user to complete login first.
   - If the create page is unavailable, reload once, then report the blocker.

4. Upload the video.
   - Use the page upload control.
   - Select the exact local video file.
   - Wait until the upload and cover-preview generation stabilize enough for form filling.

5. Fill the publish form.
   - Put `description` into the main description box.
   - Fill `shortTitle` when provided or when the platform strongly expects one.
   - Leave optional fields unchanged unless the user explicitly asked to set them.

6. Handle cover behavior.
   - If the page only auto-generates a cover preview and no custom cover upload path is exposed, use the platform preview as-is and report that behavior.
   - If a custom cover-edit flow is available and the user supplied `coverPath`, use it.
   - Do not silently replace a user-provided cover with another image.

7. Original declaration handling.
   - If `declareOriginal` is `true`, enable original declaration.
   - If the platform opens a confirmation dialog, check the required agreement box and continue.
   - If the user explicitly says not to declare original, leave it off.

8. Submit according to mode.
   - `publish-now`: click publish.
   - `save-draft`: save draft instead.
   - `preview-first`: stop after preview-ready state and report that the post is prepared.
   - `scheduled publish`: fill the schedule time first, then publish.

9. Report result.
   - Confirm whether the page returned to a success state, content list, success message, or an obvious failure.
   - Return the upload/publish status and any manual-follow-up needed.

## Safety And Confirmation Rules

- Do not publish externally visible content on a guess when required fields are missing.
- If login, QR scan, SMS verification, or another irreversible human-auth step is needed, pause and tell the user exactly what to do.
- If the user says "发布" or "自动发布", publishing is allowed after the form is correctly filled.
- If the user only says "准备一下" or "帮我上传", stop before the final publish click unless they also asked to publish.
- If the page changes and the target element is ambiguous, re-read the page state before clicking.

## Quality Checks

Before final publish:

- the uploaded file matches the requested local video file;
- the description field contains the intended copy;
- the short title field is filled when requested;
- original declaration matches user intent;
- the page does not still show upload-in-progress or an obvious validation error;
- the visible account/page context appears to be the intended logged-in account.

After final publish:

- capture whether the page shows a success confirmation, draft confirmation, redirect, or visible error;
- report if the platform accepted the post but used its own generated cover instead of the provided cover.

## Output

Return:

- publish status: `published`, `draft-saved`, `prepared`, or `failed`;
- the local video path used;
- the local cover path used, or note that the platform auto-generated the cover preview;
- the description used;
- the short title used when applicable;
- any manual follow-up needed, such as login, account switch, or final verification in the content list.

## Fallbacks

- If the browser is not logged in, stop and ask the user to log in.
- If custom cover upload is not available on the current page, publish with the platform-generated cover preview and report that limitation.
- If the publish button remains disabled, inspect which required field is missing and fill or report it.
- If browser automation becomes unreliable after a dialog or page refresh, re-read the current app state before the next action.
