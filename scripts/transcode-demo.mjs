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
  runCommand,
  videoStream
} from './demo-runner-lib.mjs';

const args = parseArgs();
const manifestPath = args.manifest ? path.resolve(args.manifest) : null;
const manifest = manifestPath ? await readJson(manifestPath) : null;
const input = path.resolve(args.input || manifest?.recording?.rawWebm || '');
const output = path.resolve(args.output || manifest?.recording?.finalMp4 || input.replace(/\.[^.]+$/, '.mp4'));
const width = Number(args.width || manifest?.viewport?.width || 1920);
const height = Number(args.height || manifest?.viewport?.height || 1080);
const fps = Number(args.fps || manifest?.recording?.fps || manifest?.config?.video?.fps || 30);
const crf = String(args.crf || manifest?.config?.video?.crf || manifest?.config?.transcoder?.crf || 20);
const preset = String(args.preset || manifest?.config?.transcoder?.preset || 'slow');
const preserveAudio = args.audio === 'keep' || !!manifest?.config?.transcoder?.preserveAudio;
if (args.ffmpeg || manifest?.config?.transcoder?.ffmpegPath) process.env.FFMPEG_PATH = args.ffmpeg || manifest.config.transcoder.ffmpegPath;
if (args.ffprobe || manifest?.config?.transcoder?.ffprobePath) process.env.FFPROBE_PATH = args.ffprobe || manifest.config.transcoder.ffprobePath;

if (!input) throw new Error('Missing --input or manifest.recording.rawWebm');
await requireCommand('ffmpeg');
await requireCommand('ffprobe');
const inputMeta = await ffprobeJson(input);
assertUsableVideo(inputMeta, 'input');
await ensureDir(path.dirname(output));

const hasAudio = !!audioStream(inputMeta);
const vf = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,fps=${fps}`;
const ffmpegArgs = ['-y', '-i', input, '-map', '0:v:0'];
if (preserveAudio && hasAudio) ffmpegArgs.push('-map', '0:a:0?');
ffmpegArgs.push(
  '-vf', vf,
  '-c:v', 'libx264',
  '-preset', preset,
  '-crf', crf,
  '-pix_fmt', 'yuv420p'
);
if (preserveAudio && hasAudio) ffmpegArgs.push('-c:a', 'aac', '-b:a', '128k');
else ffmpegArgs.push('-an');
ffmpegArgs.push('-movflags', '+faststart', output);

await runCommand('ffmpeg', ffmpegArgs);
const outputMeta = await ffprobeJson(output);
const { stream, duration } = assertUsableVideo(outputMeta, 'output');
if (stream.codec_name !== 'h264') throw new Error(`Expected h264 output, got ${stream.codec_name}`);
if (stream.pix_fmt !== 'yuv420p') throw new Error(`Expected yuv420p output, got ${stream.pix_fmt}`);
if (Number(stream.width) !== width || Number(stream.height) !== height) {
  throw new Error(`Expected ${width}x${height}, got ${stream.width}x${stream.height}`);
}

if (manifest && manifestPath) {
  manifest.recording = {
    ...(manifest.recording || {}),
    finalMp4: output,
    outputDurationSeconds: Number(duration.toFixed(3)),
    outputCodec: stream.codec_name,
    outputPixFmt: stream.pix_fmt,
    outputWidth: Number(stream.width),
    outputHeight: Number(stream.height)
  };
  await maybeWriteManifest(manifestPath, manifest);
}

console.log(JSON.stringify({ ok: true, input, output, durationSeconds: duration, codec: videoStream(outputMeta).codec_name }, null, 2));
