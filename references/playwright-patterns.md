# Playwright Patterns

## Authentication

Do not record login by default. Prefer `auth.mode: "apiEnv"` when the app has a local JSON login endpoint: the runner signs in by API before opening the recorded page and injects `pitwall_token`/`pitwall_user` style localStorage values. For `auth.mode: "env"`, the runner signs in through the UI in a non-recording context, saves a temporary `storageState`, then creates a fresh recording context.

Supported auth modes:

- `apiEnv`: read email/password from environment variables, call an API login endpoint, and inject returned token/user into localStorage before the recorded page opens.
- `none`: public or already prepared local app.
- `storageState`: use a user-provided Playwright storage state file.
- `env`: read email/password from environment variables and log in before recording.
- `localStorage`: inject configured token/user values before page load.

Never commit storage state, tokens, recordings, or screenshots.

## Page Cleanup

Set app-specific dismiss flags through `cleanup.localStorage` before navigation. Hide onboarding, tours, morning brief, toasts, notification containers, progress chips, and debug surfaces through `cleanup.hideSelectors`.

The runner hides common inert modal layers by default (`#modalOverlay`, `.modal-overlay`, `.ui-modal`, `.modal-backdrop`) because these often intercept clicks during recording even when no useful modal is visible. Default hide selectors are applied in addition to config selectors. If the demo is about a modal, set `cleanup.disableDefaultHideSelectors: true` and provide an app-specific `cleanup.hideSelectors` list.

## Selector-Bound Focus

Always bind focus to selectors when possible.

The runner:

- waits for the selector;
- scrolls it into view;
- waits briefly for layout to settle;
- reads `boundingBox()`;
- rejects tiny or offscreen boxes;
- writes the resolved rect to `manifest.focusEvents`.

Capture focus geometry after the UI state that reveals the element. Lock viewport and `deviceScaleFactor: 1` so recorded pixels and spotlight metadata align.

Use `focusTiming: "after"` or `focusAfterAction: true` for steps where the action creates or reveals the focused element. This is common for view switches, drawers, tabs, and `evaluate` calls such as `CommercialExecution.setViewMode('board')`.

## Professional Focus Effects

Use `focus.effect: "spotlight"` as the default. It creates subtle dim/blur bands around the selector, leaves a clean rectangular focus area, draws a tight highlight, and adds a small cursor/click ripple. This reads closer to modern product demo tools than a large fake lens, flashlight circle, or yellow rectangle.

Use `focusEffect: "magnifier"` only for small, dense controls where a real enlarged DOM clone improves readability. Check QA frames carefully because magnifiers can cover the target, duplicate complex canvas/video content poorly, or feel heavy in short Slack demos.

Use the FFmpeg `spotlightZoom` pass for cinematic auto-zoom. Its timing should come from `manifest.focusEvents`, never from guessed coordinates after recording. The preferred `camera` style zooms/reframes the full video toward the selector; avoid patch-style inserts unless the user explicitly asks for that look.

Keep `focus.captureMetadata: true` when disabling live overlays. Without focus metadata, post-processing has no reliable selector rectangles and cannot add a proper zoom later.

## Hidden File Inputs

Use `uploadFile` with `mode: "setInputFiles"` for deterministic demos. Playwright can set files on hidden `<input type="file">` elements.

Requirements:

- selector resolves to exactly one input;
- file exists and has nonzero size;
- input is waited with `state: "attached"`, not `visible`;
- optional `waitSelector` proves the app processed the change.

Use `mode: "filechooser"` only when the demo specifically needs the visible chooser path.

## Runtime Mocks

Use explicit mocks for fragile or slow demo dependencies:

- AI/LLM responses;
- transcription or microphone flows;
- file analysis endpoints;
- external APIs;
- slow polling;
- unstable metrics;
- date/time and feature flags.

Record mocks in the manifest. Prefer a deterministic mocked recording plus a lightweight live smoke run without recording.

## Login Leak Guards

The runner fails if the recording surface contains a visible password input or URL segments such as `/login`, `/auth`, or `/sso`. QA frames must still be inspected because app-specific login text can vary.
