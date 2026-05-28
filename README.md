# guided-demo-video

Codex skill for generating short, polished guided demo videos for Slack or Teams.

The current implementation records real browser-based app flows with Playwright, adds selector-bound demo overlays, exports MP4/H.264 with FFmpeg, optionally applies camera-style zoom toward focus targets, and extracts QA frames before delivery.

The name is intentionally source-agnostic because the workflow is designed to grow into terminal and local app capture runners.

Start with `SKILL.md`, then adapt a JSON config from `references/script-schema.md`.

## Requirements

- Node.js 18+
- Playwright
- FFmpeg and ffprobe on `PATH`

## Typical Flow

```bash
node scripts/record-demo.mjs --config demos/my-demo.json
node scripts/transcode-demo.mjs --manifest artifacts/demo-videos/<run>/manifest.json
node scripts/apply-spotlight-zoom.mjs --manifest artifacts/demo-videos/<run>/manifest.json --style camera
node scripts/extract-qa-frames.mjs --manifest artifacts/demo-videos/<run>/manifest.json
node scripts/qa-frame-report.mjs --manifest artifacts/demo-videos/<run>/manifest.json
```

Do not commit generated recordings, auth state, screenshots, QA frames, or customer-specific demo configs.
