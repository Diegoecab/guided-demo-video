# QA Checklist

Do not deliver a demo video until QA frames are extracted and reviewed.

## Required Checks

- No login, SSO, password, auth callback, or profile-token screen is visible.
- No black or blank frames.
- No unexpected modal, onboarding, product tour, morning brief, toast, notification, or progress chip blocks the feature.
- Manifest records `privacy.reviewed=true` and a `privacy.decision` of `blur`, `hide`, or `unblurred`.
- If unblurred, manifest records `privacy.safeDataConfirmed=true` and the explicit reason.
- Sensitive data is blurred unless the user explicitly confirmed safe/non-production data.
- Cursor, focus highlight, callout, and spotlight align with the intended selector.
- The default focus effect looks like subtle dimmed bands plus ripple, not a fake oversized lens, flashlight circle, or intrusive yellow box.
- Overlay text is readable at Slack/Teams preview size.
- Overlay size and corner do not cover the feature, active controls, or important metrics.
- Intro/outro cards use the requested language and are short enough for the clip.
- Pacing feels natural and not like a speed-run test.
- Duration is 10-60 seconds unless the user approved a longer clip.
- MP4 opens locally and is H.264/yuv420p.

## Spotlight Checks

- Each spotlight event appears only during the intended step.
- Focus area is sharp and centered.
- Surrounding UI is dimmed/blurred without becoming muddy.
- Patch/border does not cover the thing being explained.
- Corner and edge targets stay inside the frame.
- Camera zoom/reframe clearly moves attention toward the intended selector.
- Camera zoom fades in/out smoothly and does not feel like a hard cut.
- Post-processing zoom does not create full-width or full-height patches unless intentionally forced.
- Whole-page, banner, and dashboard-level focus events are usually better with live spotlight only, not FFmpeg zoom.

## Magnifier Checks

- Magnifier is used only when it makes tiny or dense UI easier to read.
- Enlarged content is current, readable, and centered on the same selector recorded in the manifest.
- Lens does not hide the action, important metrics, or the explanatory callout.
- Complex canvas/video/iframe areas are not shown through magnifier unless QA confirms they render correctly.

## Handoff Summary

Include:

- final MP4 path;
- manifest path;
- QA report path;
- commands run;
- privacy/branding assumptions;
- any skipped QA or blockers.
