# Demo Brief

Ask for missing answers only when they materially change the recording. Privacy is the exception: always ask and document the answer before recording.

## Minimum Questions

- Target: What URL or app section should be recorded?
- Audience and goal: Who will watch it and what should they understand after 30-40 seconds?
- Language: `en`, `es`, `pt-BR`, or another language for titles and subtitles.
- Privacy: choose one:
  - `blur`: blur sensitive names, customers, owners, amounts, tokens, emails, and private notes.
  - `hide`: fully hide sensitive elements when blur is not enough.
  - `unblurred`: only when the user explicitly confirms the data is safe/non-production.
- Auth: Use API/env login, storage state, or interactive login?

When asking privacy, make the `unblurred` confirmation possible in the same answer:

```text
Antes de grabar necesito la privacidad:
- blur
- hide
- unblurred, confirmando explicitamente que los datos son seguros/no productivos y pueden compartirse sin blur
```

If the user only says `unblurred`, ask one follow-up: "Confirmas que los datos son seguros/no productivos y pueden compartirse sin blur?" Do not infer this from the word `unblurred` alone.

If the user provides only a URL, ask the privacy question and state defaults in the same message:

```text
Antes de grabar necesito la privacidad: blur, hide o unblurred.
Para responder en un solo mensaje, puedes decir: "unblurred, confirmo datos seguros/no productivos".
Si no cambias nada, usare: idioma <detected>, overlay medium bottom-left, intro "<section name>", duracion 30-40s, branding oracle-inspired sin logo.
```

## Optional Style Questions

- Intro title: exact title/subtitle to show before the first step.
- Overlay size: `small`, `medium`, or `large`.
- Overlay position: least obstructive corner.
- Branding: `neutral`, `oracle-inspired`, or authorized branded assets.
- Spotlight: normal spotlight, optional magnifier, or stronger FFmpeg spotlight zoom for dense UI.
- Outro: closing title/subtitle, or end on the last product state.

## Defaults

- Language: match the user's language.
- Overlay size: `medium`.
- Overlay position: `bottom-left`, then change after QA if it covers controls.
- Intro: 1.2 seconds, short title plus value promise.
- Outro: omitted unless the user asks for a CTA or summary.
- Captions/rotulos: 1 short title plus 1 explanatory line per step.
- Pacing: hold each meaningful state 2.5-4 seconds; avoid test-speed clicks.
- Duration: 30-40 seconds for Slack/Teams; never exceed 60 seconds without explicit approval.
- Privacy: if the user has not answered yet, stop and ask. Do not silently assume.

## Privacy Config Gate

Every config must include:

```json
{
  "privacy": {
    "reviewed": true,
    "decision": "blur",
    "reviewedBy": "user",
    "safeDataConfirmed": false,
    "reason": "User did not approve unblurred production data, so sensitive fields are blurred."
  }
}
```

Use `decision: "unblurred"` only with `allowUnblurred: true`, `safeDataConfirmed: true`, and a `reason` that records the explicit safe/non-production confirmation. Use `decision: "hide"` only when `hideSelectors` is populated.

## Preflight Before Privacy

Before privacy is answered, only run non-recording checks such as checking that credentials exist, that the target URL resolves, or that stable selectors are present. Do not record video, save screenshots, extract frames, or inspect user-sensitive content before the privacy decision.

If a temporary Playwright probe is needed, create it under the run artifact directory or a clearly named `.tmp-guided-demo-*` path and delete it after use. Avoid leaving ad hoc files such as `.tmp_ce_probe.mjs` in the project root unless the user asked to keep them.

## Good Step Text

Use concrete value language:

- "Commercial Execution"
- "Connect ACR targets, quarter allocation and workload prioritization in one view."

Avoid generic narration:

- "Click here"
- "This is the dashboard"
- "Now we can see many things"

## QA Review Additions

Check that the overlay:

- Does not cover the target element, active controls, or important KPI.
- Fits on 1920x1080 and common Slack preview sizes.
- Uses the chosen language consistently.
- Leaves enough time for the viewer to read the title and subtitle.
- Has no official logo/template unless assets and authorization were provided.
