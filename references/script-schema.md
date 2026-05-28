# Script Schema

Use one JSON config per demo. Keep credentials out of the file.

```json
{
  "name": "pmo-import-auth-demo",
  "baseUrl": "https://example.com",
  "startUrl": "https://example.com",
  "artifactDir": "artifacts/demo-videos",
  "demo": {
    "language": "en",
    "audience": "Slack channel",
    "objective": "Show the value of the feature in under 40 seconds",
    "initialTitle": "PMO Import Demo",
    "initialSubtitle": "From file upload to validated follow-up actions",
    "introMs": 1200,
    "outroTitle": "Ready to share",
    "outroSubtitle": "MP4/H.264 with QA frames reviewed",
    "outroMs": 900
  },
  "overlay": {
    "cardSize": "medium",
    "position": "bottom-left",
    "showProgress": true
  },
  "auth": {
    "mode": "apiEnv",
    "apiBase": "https://example.com/ords/pitwall/api/v1",
    "emailEnv": "APP_LOGIN_EMAIL",
    "passwordEnv": "APP_LOGIN_PASSWORD",
    "loginUrl": "https://example.com",
    "emailSelector": "#loginEmail",
    "passwordSelector": "#loginPassword",
    "submitSelector": "button[type=submit]",
    "successFunction": "!!window.APP?.token"
  },
  "ready": {
    "selector": "#app",
    "timeoutMs": 30000
  },
  "cleanup": {
    "localStorage": { "pmo_start_here_dismissed": "1" },
    "disableDefaultHideSelectors": false,
    "hideSelectors": [".toast-container", ".tour", ".onboarding"]
  },
  "privacy": {
    "reviewed": true,
    "decision": "blur",
    "reviewedBy": "user",
    "safeDataConfirmed": false,
    "reason": "User did not approve unblurred production data, so sensitive fields are blurred.",
    "blur": "default",
    "allowUnblurred": false,
    "blurPx": 7,
    "blurSelectors": [".customer-name", "[data-sensitive]"],
    "hideSelectors": []
  },
  "focus": {
    "mode": "loupe",
    "effect": "spotlight",
    "zoomStyle": "camera",
    "captureMetadata": true,
    "spotlightZoom": false,
    "defaultZoom": 1.18,
    "magnifierZoom": 1.45,
    "spotlightMaxAreaRatio": 0.18,
    "spotlightMaxWidthRatio": 0.72,
    "spotlightMaxHeightRatio": 0.72,
    "shape": "rounded"
  },
  "branding": {
    "mode": "oracle-inspired",
    "includeLogo": false
  },
  "mocks": {
    "routes": [
      { "url": "**/api/slow-analysis", "delayMs": 800, "json": { "ok": true } }
    ]
  },
  "transcoder": {
    "engine": "ffmpeg",
    "requireFfprobe": true,
    "ffmpegPath": null,
    "ffprobePath": null
  },
  "steps": []
}
```

## Step Fields

- `action`: `navigate`, `click`, `fill`, `select`, `hover`, `wait`, `evaluate`, `uploadFile`, `focusOnly`, or `screenshotCheckpoint`.
- `title` and `subtitle`: recording overlay text.
- `selector`: Playwright selector for the action.
- `focus`: selector or coordinate used for loupe/spotlight. Defaults to `selector`.
- `focusTiming`: `before` by default, or `after` when the action/evaluate reveals the element to focus. Equivalent boolean: `focusAfterAction: true`.
- `focusEffect`: per-step visual focus override. Use `spotlight` by default, `magnifier` only for tiny/dense UI details, or `none` to suppress the visual effect for that step.
- `magnifierZoom`: per-step magnifier zoom override. Keep it subtle, usually `1.25`-`1.6`.
- `holdMs`, `preWaitMs`, `postWaitMs`: pacing controls. Demos should be slower than tests.
- `spotlightZoom`: per-step override for the post-processing spotlight pass. Use `true` for small/medium targets, `false` for whole sections, or `"force"` only after QA confirms a large zoom looks intentional.
- `allowLargeSpotlightZoom`: per-step escape hatch for post-processing zoom on large regions.
- `cleanup.disableDefaultHideSelectors`: set `true` only when the demo intentionally shows modals/tours. Defaults still hide common toasts, progress chips, and inert modal overlays.
- `privacy.reviewed`: must be `true`; `record-demo.mjs` refuses to record without it.
- `privacy.decision`: required; use `blur`, `hide`, or `unblurred`.
- `privacy.reviewedBy`: who made or confirmed the decision, usually `user`.
- `privacy.safeDataConfirmed`: must be `true` only when the user explicitly confirmed safe/non-production data for `unblurred`.
- `privacy.reason`: short note explaining the decision. Required for unblurred recordings.
- `privacy.blurPx`: optional blur strength in pixels. Increase for large text, financial amounts, or dense customer data that remains readable in QA frames.

## Demo Brief Fields

- `demo.language`: overlay language, such as `en`, `es`, or `pt-BR`. The runner does not auto-translate; write `title` and `subtitle` in this language.
- `demo.audience`: intended viewers, such as Slack channel, sales team, PMO leadership, or customer.
- `demo.objective`: one-sentence outcome. Use it to cut steps that do not support the point.
- `demo.initialTitle` and `demo.initialSubtitle`: optional title card shown after auth/page readiness and before the first step.
- `demo.introMs`: title card hold time. Use 900-1800 ms for Slack.
- `demo.outroTitle`, `demo.outroSubtitle`, and `demo.outroMs`: optional closing card. Keep it short; omit if the last feature state is a better ending.
- `overlay.cardSize`: `small`, `medium`, or `large`. Use `small` for dense dashboards, `medium` by default, and `large` for executive summaries.
- `overlay.position`: `bottom-left`, `bottom-right`, `top-left`, or `top-right`. Pick the least obstructive corner after inspecting the target page.
- `overlay.showProgress`: set `false` only when the progress bar distracts from the app UI.
- `focus.effect`: `spotlight`, `magnifier`, or `none`. `spotlight` is the default professional overlay: dim/blur the rest of the page, keep the target clear, draw a tight highlight, show a subtle cursor and click ripple.
- `focus.mode`: legacy compatibility field. `none` disables focus; `loupe` maps to the professional spotlight default.
- `focus.zoomStyle`: `camera` or `patch`. Use `camera` by default; it zooms/reframes the full video toward the selector like modern product-demo tools. `patch` is legacy and should be used only when explicitly desired.
- `focus.captureMetadata`: keep `true` so `record-demo.mjs` records selector rectangles even when live overlay is disabled. Post-processing zoom depends on this metadata.
- `focus.magnifierZoom`: zoom used by the optional real DOM magnifier. Do not use it as the default effect because it can cover the target and duplicate complex UI.
- `focus.spotlightMaxAreaRatio`, `focus.spotlightMaxWidthRatio`, `focus.spotlightMaxHeightRatio`: large-event safety thresholds for `apply-spotlight-zoom.mjs`.

## Useful Step Examples

```json
{
  "action": "click",
  "selector": "button:has-text('Document Tools')",
  "title": "Document Tools",
  "subtitle": "Open the PMO review workflow",
  "focusEffect": "spotlight",
  "holdMs": 1800,
  "spotlightZoom": true
}
```

```json
{
  "action": "click",
  "selector": "[data-demo-small-control]",
  "title": "Fine detail",
  "subtitle": "Use magnifier only when the enlarged control remains readable",
  "focusEffect": "magnifier",
  "magnifierZoom": 1.45,
  "holdMs": 1600
}
```

```json
{
  "action": "uploadFile",
  "selector": "#pmoDocReviewFile",
  "file": "fixtures/sample-review.pptx",
  "title": "Upload review deck",
  "subtitle": "Hidden file inputs use setInputFiles",
  "waitSelector": "[data-demo-upload-ready]",
  "holdMs": 2200
}
```

```json
{
  "action": "evaluate",
  "expression": "window.Pmo?.setTab('time')",
  "focusTiming": "after",
  "focus": "[data-tab-panel=time]",
  "title": "Time and holidays",
  "subtitle": "Jump to a real app state without fragile clicks",
  "holdMs": 1800
}
```

```json
{
  "action": "evaluate",
  "expression": "CommercialExecution.setViewMode('board')",
  "focusTiming": "after",
  "focus": ".ce-priority-board",
  "title": "Board view",
  "subtitle": "Use direct UI state changes when a global overlay intercepts pointer events.",
  "holdMs": 2500
}
```

## Manifest

`record-demo.mjs` writes `manifest.json`. Downstream scripts should read the manifest instead of guessing filenames, dimensions, or focus timings.

Important fields:

- `recording.rawWebm`
- `recording.finalMp4`
- `recording.spotlightMp4`
- `viewport`
- `steps`
- `focusEvents`
- `mocks`
- `qa.frames`

## Cross-Platform Path Rules

- Prefer relative paths in config files; scripts resolve them from the config file directory.
- Use absolute paths only for external files outside the demo folder.
- Use `/` in JSON examples when possible; Node accepts forward slashes on Windows too.
- For local HTML fixtures, a relative `startUrl` such as `sample-page.html` is converted to a `file://` URL on Windows, Linux, and macOS.
- If FFmpeg is not on PATH, set `transcoder.ffmpegPath` and `transcoder.ffprobePath`, or set `FFMPEG_PATH` and `FFPROBE_PATH`.
