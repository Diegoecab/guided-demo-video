#!/usr/bin/env node
import path from 'node:path';
import {
  assertUsableVideo,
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
const manifest = manifestPath ? await readJson(manifestPath) : null;
const input = path.resolve(args.input || manifest?.recording?.spotlightMp4 || manifest?.recording?.finalMp4 || '');
const outDir = path.resolve(args.out || args.frames || manifest?.qa?.framesDir || path.join(path.dirname(input), 'qa-frames'));
if (!input) throw new Error('Missing --input or manifest recording output');
if (args.ffmpeg || manifest?.config?.transcoder?.ffmpegPath) process.env.FFMPEG_PATH = args.ffmpeg || manifest.config.transcoder.ffmpegPath;
if (args.ffprobe || manifest?.config?.transcoder?.ffprobePath) process.env.FFPROBE_PATH = args.ffprobe || manifest.config.transcoder.ffprobePath;

await requireCommand('ffmpeg');
await requireCommand('ffprobe');
await ensureDir(outDir);
const meta = await ffprobeJson(input);
const { duration } = assertUsableVideo(meta, 'input');
const interval = Number(args.interval || 8);
const times = new Set();
addTime(times, 1, duration);
addTime(times, duration / 2, duration);
addTime(times, Math.max(0.5, duration - 1), duration);
for (let t = interval; t < duration; t += interval) addTime(times, t, duration);
for (const event of manifest?.focusEvents || []) {
  const start = Number(event.startMs) / 1000;
  const end = Number(event.endMs) / 1000;
  if (Number.isFinite(start) && Number.isFinite(end)) addTime(times, (start + end) / 2, duration);
}

const frameRecords = [];
const sorted = Array.from(times).sort((a, b) => a - b);
for (let i = 0; i < sorted.length; i += 1) {
  const t = sorted[i];
  const file = path.join(outDir, `${String(i + 1).padStart(2, '0')}-${String(t.toFixed(2)).replace('.', 'p')}s.jpg`);
  await runCommand('ffmpeg', ['-y', '-ss', t.toFixed(3), '-i', input, '-frames:v', '1', '-q:v', '2', file]);
  frameRecords.push({ timeSeconds: Number(t.toFixed(3)), path: file });
}

if (manifest && manifestPath) {
  manifest.qa = {
    ...(manifest.qa || {}),
    framesDir: outDir,
    frames: frameRecords
  };
  await maybeWriteManifest(manifestPath, manifest);
}

console.log(JSON.stringify({ ok: true, input, framesDir: outDir, frames: frameRecords }, null, 2));

function addTime(set, value, duration) {
  if (!Number.isFinite(value)) return;
  const clamped = Math.max(0.25, Math.min(duration - 0.25, value));
  set.add(Number(clamped.toFixed(2)));
}
