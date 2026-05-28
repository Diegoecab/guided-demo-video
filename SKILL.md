---
name: guided-demo-video
description: Generate short polished guided demo videos for Slack or Teams. Current implementation records browser-based flows with Playwright and FFmpeg; use when Codex needs to run scripted demo steps, guide attention with recording-only focus overlays and camera zoom, protect sensitive data with blur by default, extract QA frames, and export MP4/H.264 demo clips.
---

# Guided Demo Video

Use this skill to create 10-60 second guided demo videos from real applications, terminals, or local workflows. The current runner is optimized for browser-accessible apps: it records with Playwright, then exports a Slack/Teams-ready MP4 through FFmpeg. The skill name intentionally emphasizes guided viewing instead of a specific capture source, leaving room for future terminal and local desktop capture runners.

## Workflow

1. Collect a short demo brief: target URL/app, audience, objective, language, auth mode, privacy decision, title card, overlay size/position, duration, and branding. See `references/demo-brief.md`.
2. Prefer a demo or test account. Do not record login screens unless the user explicitly asks for that.
3. Write a JSON config with auth, cleanup selectors, privacy decision/selectors, branding mode, and scripted steps. See `references/script-schema.md`.
4. Run `scripts/record-demo.mjs` to authenticate before recording, prepare the page, inject overlays, run steps, and save WebM plus focus metadata.
5. Run `scripts/transcode-demo.mjs` to export MP4/H.264 with Slack defaults.
6. If requested, run `scripts/apply-spotlight-zoom.mjs` using recorded focus metadata. Its default `camera` style reframes the full video toward the selector; keep the base MP4 only when QA frames show zoom is unnecessary.
7. Run `scripts/extract-qa-frames.mjs` and `scripts/qa-frame-report.mjs`.
8. Inspect QA frames before handoff. Do not call the video complete until privacy and visual QA pass.

## Commands

```bash
node scripts/record-demo.mjs --config demos/my-demo.json
node scripts/transcode-demo.mjs --manifest artifacts/demo-videos/<run>/manifest.json
node scripts/apply-spotlight-zoom.mjs --manifest artifacts/demo-videos/<run>/manifest.json
node scripts/extract-qa-frames.mjs --manifest artifacts/demo-videos/<run>/manifest.json
node scripts/qa-frame-report.mjs --manifest artifacts/demo-videos/<run>/manifest.json
```

Load `references/playwright-patterns.md` before adapting auth, hidden file uploads, runtime mocks, or selector-bound focus. Load `references/ffmpeg-presets.md` before changing codec, CRF, frame extraction, or spotlight filters. Load `references/platform-compatibility.md` when setting up Windows, Linux, or macOS machines.
Load `references/demo-brief.md` when the prompt does not already specify language, title, audience, privacy, or overlay size.

## Defaults

- Duration target: 30-40 seconds; hard guidance: 10-60 seconds.
- Recording: Playwright WebM, 1920x1080, 30 fps.
- Delivery: MP4/H.264, `yuv420p`, `-movflags +faststart`, CRF 20.
- Focus: selector-bound professional spotlight, subtle cursor, and click ripple. Use the true magnifier effect only for tiny or dense UI details; use coordinates only as a fallback.
- Overlay: medium bottom-left callout, 1 title line + 1 subtitle line, optional 900-1800 ms intro title card.
- Privacy: always ask the user whether to blur, hide, or keep data visible. Blur by default only after documenting that decision in config. Disable blur only after explicit confirmation that the data is safe/non-production.
- Branding: `neutral` or `oracle-inspired`. Use Oracle logos/templates only when the user provides approved assets and explicitly confirms authorization.

## Guardrails

- Never ask users to paste passwords into scripts. Use environment variables, reusable storage state, or interactive login.
- Never commit auth state, cookies, tokens, recordings, screenshots, or QA frames.
- Keep real demo configs and generated artifacts in the working project, for example `artifacts/demo-videos/`, not inside the skill folder. Use skill-local sample artifacts only for smoke tests.
- Do not record until `privacy.reviewed=true` and `privacy.decision` is `blur`, `hide`, or `unblurred`. This is a hard gate in `record-demo.mjs`.
- A bare `unblurred` answer is not enough; record unblurred only after explicit safe/non-production confirmation and set `privacy.safeDataConfirmed=true`.
- Ask privacy in a way that lets the user answer once, for example: `unblurred, confirmo datos seguros/no productivos`. If they only answer `unblurred`, ask the follow-up confirmation.
- Avoid destructive clicks such as delete, send, publish, submit, or irreversible writes unless the user explicitly approves that exact action.
- Hide onboarding, tours, morning brief popups, toasts, progress chips, and debug UI unless the demo is specifically about them.
- When inspecting an app repo, start from the feature's view/component files or repo feature map; avoid broad searches that include `vendor/`, generated bundles, recordings, or artifacts.
- Before privacy is answered, only run non-recording preflight checks. Do not save screenshots, frames, or video; put any temporary probe under a `.tmp-guided-demo-*` path or the run artifact directory and delete it after use.
- Use `focusTiming: "after"` for steps that reveal a new view, drawer, tab, or result panel before focusing it.
- Avoid fake lens effects. Default to dimmed/blurred bands around a clean selector-bound focus area with a tight highlight and cursor ripple; use `focus.effect: "magnifier"` only when the enlarged content is actually readable and helpful.
- For "look here" guidance, prefer `focus.zoomStyle: "camera"` plus `spotlightZoom: true` on the steps that need emphasis. This produces a full-frame zoom/reframe instead of an inserted patch.
- If a non-demo overlay intercepts clicks, hide it through cleanup or prefer an idempotent app function via `evaluate` over brittle pointer clicks.
- Use `uploadFile`/`setInputFiles` for hidden file inputs and wait for `attached`, not `visible`.
- Runtime mocks are allowed for fragile demo dependencies such as microphone, Whisper, AI calls, imports, or PPTX parsing, but disclose that the demo used simulated processing.
- Do not automatically deliver any post-processed zoom MP4 without QA. Compare frames against the base MP4 and prefer the version that makes the target easier to understand.
- Extract QA frames and inspect them for login screens, black frames, unexpected modals, obstructive overlays, misaligned focus, and sensitive data.

## Resources

- `scripts/record-demo.mjs`: Playwright recording runner.
- `scripts/demo-runner-lib.mjs`: shared config, overlay, focus, auth, and process helpers.
- `scripts/transcode-demo.mjs`: FFmpeg WebM to MP4/H.264 export.
- `scripts/apply-spotlight-zoom.mjs`: optional camera zoom/reframe post-processing, with legacy patch style available.
- `scripts/extract-qa-frames.mjs`: FFmpeg QA frame extraction.
- `scripts/qa-frame-report.mjs`: manual QA report generator.
- `assets/sample-page.html` and `assets/sample-demo.config.json`: minimal fixture for smoke-testing the runner after adapting the absolute file URL.
- `references/script-schema.md`: config and step schema.
- `references/demo-brief.md`: questions, defaults, language, title, and overlay sizing guidance.
- `references/playwright-patterns.md`: browser automation patterns.
- `references/ffmpeg-presets.md`: transcode, validation, and spotlight notes.
- `references/platform-compatibility.md`: Windows, Linux, and macOS setup and path guidance.
- `references/qa-checklist.md`: handoff checklist.
- `references/oracle-branding.md`: neutral, Oracle-inspired, and authorized Oracle-branded guidance.
