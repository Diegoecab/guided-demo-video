# FFmpeg Presets

FFmpeg is the default transcoder because Playwright records WebM and Slack/Teams delivery needs MP4/H.264.

## Slack/Teams MP4

Equivalent command:

```bash
ffmpeg -y -i input.webm \
  -vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,fps=30" \
  -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p \
  -movflags +faststart -an output.mp4
```

Use AAC audio only when the source intentionally includes audio:

```bash
ffmpeg -y -i input.webm -map 0:v:0 -map 0:a:0? ... -c:a aac -b:a 128k output.mp4
```

## Defaults

- Container: MP4.
- Video: H.264.
- Pixel format: `yuv420p`.
- Resolution: 1920x1080.
- FPS: 30.
- CRF: 20, configurable 18-24.
- Preset: `slow`.
- `-movflags +faststart`.

## Validation

Use `ffprobe` before and after transcode:

- input has a video stream;
- duration is greater than zero;
- output codec is `h264`;
- output pixel format is `yuv420p`;
- output dimensions match target;
- output duration is plausible;
- file size is nonzero.

## QA Frames

Extract start, midpoint, end, interval frames, and focus-event midpoint frames:

```bash
ffmpeg -y -ss 12.5 -i demo.mp4 -frames:v 1 -q:v 2 frame.jpg
```

## Spotlight Zoom

`apply-spotlight-zoom.mjs` reads `manifest.focusEvents`. Its default `camera` style builds a second-pass FFmpeg filter that:

- crops around each selector-bound focus rect;
- scales the crop back to full-frame, creating a subtle camera zoom/reframe;
- fades the zoom in and out so the clip does not jump;
- preserves audio only when present.

This should be the default for Slack demos when the viewer needs a clear "look here" moment.

Legacy `patch` style is still available with `--style patch`. It:

- blurs and dims the full frame;
- overlays a zoomed sharp crop around each focus rect;
- draws a subtle white border around the zoom area;
- preserves audio only when present.

The spotlight pass is optional. Prefer live spotlight only for simple demos; use camera zoom when the UI is dense or the target is easy to miss.

For dense business apps, do not automatically prefer the post-processed spotlight file over the base MP4. The base MP4 with live selector-bound overlay is often cleaner. Use the post-processed file only when QA frames show the zoom adds clarity.

Do not post-process zoom very large focus rectangles by default. Full-width banners, whole dashboards, entire panels, and page containers create giant sharp patches that feel like a visual jump instead of a guided zoom. The script skips large events unless the step sets `spotlightZoom: "force"` or `allowLargeSpotlightZoom: true`.

Default skip thresholds:

- `spotlightMaxAreaRatio`: `0.18`
- `spotlightMaxWidthRatio`: `0.72`
- `spotlightMaxHeightRatio`: `0.72`
- `spotlightMaxPatchAreaRatio`: `0.32`
- `spotlightMaxPatchWidthRatio`: `0.62`
- `spotlightMaxPatchHeightRatio`: `0.62`

Tune these per config only after QA frames confirm the zoom feels intentional.
