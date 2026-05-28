#!/usr/bin/env node
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ensureDir, parseArgs, readJson } from './demo-runner-lib.mjs';

const args = parseArgs();
const manifestPath = args.manifest ? path.resolve(args.manifest) : null;
const manifest = manifestPath ? await readJson(manifestPath) : null;
const framesDir = path.resolve(args.frames || manifest?.qa?.framesDir || '');
const outPath = path.resolve(args.out || manifest?.qa?.reportPath || path.join(framesDir, '..', 'qa-report.md'));
if (!framesDir) throw new Error('Missing --frames or manifest.qa.framesDir');

const files = (await fsp.readdir(framesDir))
  .filter(name => /\.(png|jpe?g)$/i.test(name))
  .sort();
await ensureDir(path.dirname(outPath));
const rel = file => path.relative(path.dirname(outPath), file).replace(/\\/g, '/');

const lines = [];
lines.push('# Demo Video QA Report');
lines.push('');
if (manifest) {
  lines.push(`- Run: ${manifest.runId || ''}`);
  lines.push(`- Source: ${manifest.sourceUrl || ''}`);
  lines.push(`- Final MP4: ${manifest.recording?.spotlightMp4 || manifest.recording?.finalMp4 || ''}`);
  lines.push(`- Privacy blur allowed off: ${manifest.privacy?.allowUnblurred ? 'yes' : 'no'}`);
  if (manifest.mocks?.length) lines.push(`- Runtime mocks: ${manifest.mocks.length}`);
  if (manifest.console?.length) lines.push(`- Console warnings/errors captured: ${manifest.console.length}`);
  if (manifest.pageErrors?.length) lines.push(`- Page errors captured: ${manifest.pageErrors.length}`);
  lines.push('');
}
lines.push('## Manual Checklist');
lines.push('');
[
  '[ ] No login, SSO, password, or auth screen is visible.',
  '[ ] No black/blank frames.',
  '[ ] No unexpected modal, onboarding, tour, morning brief, toast, or progress chip covers the demo.',
  '[ ] Sensitive data is blurred or explicitly approved as safe/non-production.',
  '[ ] Cursor, loupe, and spotlight are aligned with the intended selectors.',
  '[ ] Labels are readable at Slack/Teams preview size.',
  '[ ] Pacing feels natural and the video stays under the configured duration.',
  '[ ] Oracle logo or official assets appear only if approved assets were provided.'
].forEach(item => lines.push(item));
lines.push('');
lines.push('## Frames');
lines.push('');
for (const name of files) {
  const fullPath = path.join(framesDir, name);
  lines.push(`### ${name}`);
  lines.push('');
  lines.push(`![${name}](${rel(fullPath)})`);
  lines.push('');
}

await fsp.writeFile(outPath, lines.join('\n'), 'utf8');
console.log(JSON.stringify({ ok: true, report: outPath, frameCount: files.length }, null, 2));
