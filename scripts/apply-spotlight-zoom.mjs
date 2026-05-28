#!/usr/bin/env node
import path from 'node:path';
import {
  assertUsableVideo,
  audioStream,
  ensureDir,
  ffprobeJson,
  maybeWriteManifest,
  parseArgs,
  readJson,
  requireCommand,
  runCommand
} from './demo-runner-lib.mjs';

const args = parseArgs();
const manifestPath = args.manifest ? path.resolve(args.manifest) : null;
let manifest = manifestPath ? await readJson(manifestPath) : null;
if (!manifest && args.config) {
  const config = await readJson(path.resolve(args.config));
  if (!config.manifest) {
    throw new Error('When using --config for spotlight, the config must include a manifest path. Prefer --manifest <run>/manifest.json.');
  }
  manifest = await readJson(path.resolve(path.dirname(path.resolve(args.config)), config.manifest));
}
if (!manifest) throw new Error('Spotlight requires --manifest <manifest.json> or --config that points to a manifest');

const input = path.resolve(args.input || manifest.recording?.finalMp4 || manifest.recording?.rawWebm || '');
const output = path.resolve(args.output || manifest.recording?.spotlightMp4 || input.replace(/\.mp4$/i, '.spotlight.mp4'));
if (!input) throw new Error('Missing input video');
if (args.ffmpeg || manifest?.config?.transcoder?.ffmpegPath) process.env.FFMPEG_PATH = args.ffmpeg || manifest.config.transcoder.ffmpegPath;
if (args.ffprobe || manifest?.config?.transcoder?.ffprobePath) process.env.FFPROBE_PATH = args.ffprobe || manifest.config.transcoder.ffprobePath;
await requireCommand('ffmpeg');
await requireCommand('ffprobe');
await ensureDir(path.dirname(output));

const meta = await ffprobeJson(input);
const { stream, duration } = assertUsableVideo(meta, 'input');
const width = Number(stream.width);
const height = Number(stream.height);
const style = String(args.style || manifest.config?.focus?.spotlightStyle || manifest.config?.focus?.zoomStyle || 'camera').toLowerCase();
const maxAreaRatio = Number(args.maxAreaRatio || manifest.config?.focus?.spotlightMaxAreaRatio || 0.18);
const maxWidthRatio = Number(args.maxWidthRatio || manifest.config?.focus?.spotlightMaxWidthRatio || 0.72);
const maxHeightRatio = Number(args.maxHeightRatio || manifest.config?.focus?.spotlightMaxHeightRatio || 0.72);
const maxPatchAreaRatio = Number(args.maxPatchAreaRatio || manifest.config?.focus?.spotlightMaxPatchAreaRatio || 0.32);
const maxPatchWidthRatio = Number(args.maxPatchWidthRatio || manifest.config?.focus?.spotlightMaxPatchWidthRatio || 0.62);
const maxPatchHeightRatio = Number(args.maxPatchHeightRatio || manifest.config?.focus?.spotlightMaxPatchHeightRatio || 0.62);
const events = (manifest.focusEvents || [])
  .filter(event => event.spotlightZoom !== false)
  .map(event => normalizeEvent(event, width, height, duration, style, {
    maxAreaRatio,
    maxWidthRatio,
    maxHeightRatio,
    maxPatchAreaRatio,
    maxPatchWidthRatio,
    maxPatchHeightRatio
  }))
  .filter(Boolean)
  .slice(0, Number(args.limit || 24));

if (!events.length) throw new Error('No focusEvents are eligible for spotlight zoom');

const { filters, finalLabel } = style === 'patch'
  ? buildPatchFilters(events)
  : buildCameraFilters(events, width, height);
const hasAudio = !!audioStream(meta);
const ffmpegArgs = [
  '-y',
  '-i', input,
  '-filter_complex', filters.join(';'),
  '-map', `[${finalLabel}]`
];
if (hasAudio) ffmpegArgs.push('-map', '0:a:0?', '-c:a', 'aac', '-b:a', '128k');
else ffmpegArgs.push('-an');
ffmpegArgs.push('-c:v', 'libx264', '-preset', args.preset || 'slow', '-crf', String(args.crf || 20), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output);

await runCommand('ffmpeg', ffmpegArgs);
const outMeta = await ffprobeJson(output);
assertUsableVideo(outMeta, 'spotlight output');

manifest.recording = {
  ...(manifest.recording || {}),
  spotlightMp4: output,
  spotlightStyle: style,
  spotlightEvents: events.map(({ raw, ...event }) => ({ ...event, label: raw.label || raw.selector || '' }))
};
if (manifestPath) await maybeWriteManifest(manifestPath, manifest);

console.log(JSON.stringify({ ok: true, input, output, style, events: events.length }, null, 2));

function buildCameraFilters(events, width, height) {
  const splitLabels = ['base', ...events.map((_, i) => `zsrc${i}`)];
  const filters = [];
  filters.push(`[0:v]split=${splitLabels.length}${splitLabels.map(label => `[${label}]`).join('')}`);
  filters.push('[base]format=rgba[stage0]');
  events.forEach((event, i) => {
    const inLabel = i === 0 ? 'stage0' : `stage${i}`;
    const outLabel = `stage${i + 1}`;
    const start = event.start.toFixed(3);
    const end = event.end.toFixed(3);
    const fadeIn = Math.min(0.24, Math.max(0.08, (event.end - event.start) * 0.12));
    const fadeOut = fadeIn;
    const fadeOutStart = Math.max(event.start, event.end - fadeOut);
    const enable = `between(t\\,${start}\\,${end})`;
    filters.push(
      `[zsrc${i}]crop=${event.cropW}:${event.cropH}:${event.cropX}:${event.cropY},` +
      `scale=${width}:${height}:flags=lanczos,format=rgba,` +
      `fade=t=in:st=${start}:d=${fadeIn.toFixed(3)}:alpha=1,` +
      `fade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fadeOut.toFixed(3)}:alpha=1[z${i}]`
    );
    filters.push(`[${inLabel}][z${i}]overlay=0:0:enable='${enable}'[${outLabel}]`);
  });
  return { filters, finalLabel: `stage${events.length}` };
}

function buildPatchFilters(events) {
  const splitLabels = ['bg', ...events.map((_, i) => `p${i}`)];
  const filters = [];
  filters.push(`[0:v]split=${splitLabels.length}${splitLabels.map(label => `[${label}]`).join('')}`);
  filters.push('[bg]boxblur=10:1,eq=brightness=-0.09:saturation=0.92[base0]');
  events.forEach((event, i) => {
    filters.push(`[p${i}]crop=${event.cropW}:${event.cropH}:${event.cropX}:${event.cropY},scale=${event.patchW}:${event.patchH}[patch${i}]`);
    const inLabel = i === 0 ? 'base0' : `stage${i}`;
    const overlayLabel = `overlay${i}`;
    const outLabel = `stage${i + 1}`;
    const enable = `between(t\\,${event.start.toFixed(3)}\\,${event.end.toFixed(3)})`;
    filters.push(`[${inLabel}][patch${i}]overlay=${event.overlayX}:${event.overlayY}:enable='${enable}'[${overlayLabel}]`);
    filters.push(`[${overlayLabel}]drawbox=x=${event.overlayX}:y=${event.overlayY}:w=${event.patchW}:h=${event.patchH}:color=white@0.72:t=3:enable='${enable}'[${outLabel}]`);
  });
  return { filters, finalLabel: `stage${events.length}` };
}

function normalizeEvent(event, width, height, duration, style, limits) {
  const rect = event.rect || event.box;
  if (!rect) return null;
  const rectW = Number(rect.width);
  const rectH = Number(rect.height);
  if (!Number.isFinite(rectW) || !Number.isFinite(rectH) || rectW <= 0 || rectH <= 0) return null;
  const areaRatio = (rectW * rectH) / Math.max(1, width * height);
  const widthRatio = rectW / Math.max(1, width);
  const heightRatio = rectH / Math.max(1, height);
  const allowLarge = event.spotlightZoom === 'force' || event.allowLargeSpotlightZoom === true;
  if (!allowLarge && (
    areaRatio > limits.maxAreaRatio ||
    widthRatio > limits.maxWidthRatio ||
    heightRatio > limits.maxHeightRatio
  )) {
    return null;
  }
  const start = Number(event.startMs ?? event.start) / (Number(event.startMs ?? NaN) ? 1000 : 1);
  const end = Number(event.endMs ?? event.end) / (Number(event.endMs ?? NaN) ? 1000 : 1);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || start >= duration) return null;
  const safeStart = Math.max(0, start);
  const safeEnd = Math.min(duration, end);
  const cx = clamp(Number(rect.x) + rectW / 2, 0, width);
  const cy = clamp(Number(rect.y) + rectH / 2, 0, height);
  const zoom = clamp(Number(event.zoom || 1.18), 1.04, 1.6);
  if (style !== 'patch') {
    const cropW = Math.round(clamp(width / zoom, 120, width));
    const cropH = Math.round(clamp(height / zoom, 100, height));
    const cropX = Math.round(clamp(cx - cropW / 2, 0, width - cropW));
    const cropY = Math.round(clamp(cy - cropH / 2, 0, height - cropH));
    return { raw: event, start: safeStart, end: safeEnd, cropX, cropY, cropW, cropH, zoom };
  }
  const cropW = Math.round(clamp(Math.max(rectW * 2.4, 280), 120, width));
  const cropH = Math.round(clamp(Math.max(rectH * 2.4, 180), 100, height));
  const cropX = Math.round(clamp(cx - cropW / 2, 0, width - cropW));
  const cropY = Math.round(clamp(cy - cropH / 2, 0, height - cropH));
  const patchW = Math.round(clamp(cropW * zoom, 120, width));
  const patchH = Math.round(clamp(cropH * zoom, 100, height));
  const patchAreaRatio = (patchW * patchH) / Math.max(1, width * height);
  const patchWidthRatio = patchW / Math.max(1, width);
  const patchHeightRatio = patchH / Math.max(1, height);
  if (!allowLarge && (
    patchAreaRatio > limits.maxPatchAreaRatio ||
    patchWidthRatio > limits.maxPatchWidthRatio ||
    patchHeightRatio > limits.maxPatchHeightRatio
  )) {
    return null;
  }
  const overlayX = Math.round(clamp(cx - patchW / 2, 0, width - patchW));
  const overlayY = Math.round(clamp(cy - patchH / 2, 0, height - patchH));
  return { raw: event, start: safeStart, end: safeEnd, cropX, cropY, cropW, cropH, patchW, patchH, overlayX, overlayY, zoom };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}
