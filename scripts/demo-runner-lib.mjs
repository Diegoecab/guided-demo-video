import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

export const skillDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const defaultConfig = {
  name: 'guided-demo',
  baseUrl: '',
  startUrl: '',
  artifactDir: 'artifacts/demo-videos',
  video: {
    viewport: { width: 1920, height: 1080 },
    fps: 30,
    crf: 20,
    targetSeconds: 35,
    maxSeconds: 60,
    format: 'mp4-h264',
    deviceScaleFactor: 1
  },
  transcoder: {
    engine: 'ffmpeg',
    requireFfprobe: true,
    preset: 'slow',
    preserveAudio: false
  },
  auth: { mode: 'none' },
  demo: {
    language: 'en',
    audience: '',
    objective: '',
    initialTitle: '',
    initialSubtitle: '',
    introMs: 1200,
    outroTitle: '',
    outroSubtitle: '',
    outroMs: 0
  },
  overlay: {
    cardSize: 'medium',
    position: 'bottom-left',
    showProgress: true
  },
  privacy: {
    reviewed: false,
    decision: '',
    reviewedBy: '',
    reason: '',
    safeDataConfirmed: false,
    blur: 'default',
    allowUnblurred: false,
    blurSelectors: [],
    hideSelectors: []
  },
  focus: {
    mode: 'loupe',
    effect: 'spotlight',
    zoomStyle: 'camera',
    captureMetadata: true,
    spotlightZoom: false,
    defaultZoom: 1.18,
    magnifierZoom: 1.45,
    shape: 'rounded'
  },
  branding: {
    mode: 'oracle-inspired',
    includeLogo: false
  },
  cleanup: {
    localStorage: {},
    hideSelectors: [
      '.toast-container',
      '.notification-container',
      '.ui-progress-chip',
      '.progress-chip',
      '#modalOverlay',
      '.modal-overlay',
      '.ui-modal',
      '.modal-backdrop',
      '[role="dialog"][aria-hidden="true"]',
      '[data-tour]',
      '[data-onboarding]',
      '.onboarding',
      '.tour'
    ]
  },
  steps: []
};

export function parseArgs(argv = process.argv.slice(2)) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

export function deepMerge(base, override) {
  if (Array.isArray(base) || Array.isArray(override)) return override ?? base;
  if (!isPlainObject(base) || !isPlainObject(override)) return override ?? base;
  const out = { ...base };
  for (const [key, value] of Object.entries(override)) {
    out[key] = deepMerge(base[key], value);
  }
  return out;
}

function isPlainObject(value) {
  return !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
}

export async function readJson(filePath) {
  return JSON.parse(await fsp.readFile(filePath, 'utf8'));
}

export async function writeJson(filePath, data) {
  await ensureDir(path.dirname(filePath));
  await fsp.writeFile(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

export async function loadConfig(configPath) {
  if (!configPath) throw new Error('Missing --config <file>');
  const absolutePath = path.resolve(configPath);
  const raw = await readJson(absolutePath);
  const config = deepMerge(defaultConfig, raw);
  config.__configPath = absolutePath;
  config.__configDir = path.dirname(absolutePath);
  config.artifactDir = resolveFrom(config.__configDir, config.artifactDir);
  return config;
}

export function resolveFrom(baseDir, value) {
  if (!value) return value;
  if (path.isAbsolute(value)) return value;
  return path.resolve(baseDir || process.cwd(), value);
}

export async function ensureDir(dirPath) {
  await fsp.mkdir(dirPath, { recursive: true });
}

export function sanitizeFilename(value) {
  return String(value || 'demo')
    .trim()
    .replace(/[^a-z0-9._-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'demo';
}

export function timestamp() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function executableFor(command) {
  if (command === 'ffmpeg') return process.env.FFMPEG_PATH || command;
  if (command === 'ffprobe') return process.env.FFPROBE_PATH || command;
  return process.env[`${command.toUpperCase()}_PATH`] || command;
}

export async function commandExists(command) {
  const executable = executableFor(command);
  if (executable !== command || path.isAbsolute(executable) || hasPathSeparator(executable)) {
    try {
      await fsp.access(executable, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  }
  const probe = process.platform === 'win32' ? 'where.exe' : '/bin/sh';
  const args = process.platform === 'win32' ? [executable] : ['-lc', `command -v ${shellQuote(executable)}`];
  try {
    await runCommand(probe, args, { stdio: 'pipe' });
    return true;
  } catch (err) {
    if (String(err.message || err).includes('EPERM')) throw err;
    return false;
  }
}

export async function requireCommand(command) {
  if (!(await commandExists(command))) {
    const envName = command === 'ffmpeg' ? 'FFMPEG_PATH' : command === 'ffprobe' ? 'FFPROBE_PATH' : `${command.toUpperCase()}_PATH`;
    throw new Error(`${command} was not found on PATH. Install it or set ${envName} to an executable path.`);
  }
  return executableFor(command);
}

export function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(executableFor(command), args, {
      cwd: options.cwd || process.cwd(),
      stdio: options.stdio || ['ignore', 'pipe', 'pipe'],
      windowsHide: process.platform === 'win32'
    });
    let stdout = '';
    let stderr = '';
    if (child.stdout) child.stdout.on('data', chunk => { stdout += chunk.toString(); });
    if (child.stderr) child.stderr.on('data', chunk => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', code => {
      if (code === 0) resolve({ stdout, stderr, code });
      else reject(new Error(`${command} ${args.join(' ')} failed with exit ${code}\n${stderr || stdout}`));
    });
  });
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function hasPathSeparator(value) {
  return /[\\/]/.test(String(value));
}

export async function ffprobeJson(filePath) {
  await requireCommand('ffprobe');
  const { stdout } = await runCommand('ffprobe', [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    filePath
  ]);
  return JSON.parse(stdout);
}

export function videoStream(meta) {
  return (meta.streams || []).find(stream => stream.codec_type === 'video');
}

export function audioStream(meta) {
  return (meta.streams || []).find(stream => stream.codec_type === 'audio');
}

export function getDurationSeconds(meta) {
  const fromFormat = Number(meta?.format?.duration);
  if (Number.isFinite(fromFormat) && fromFormat > 0) return fromFormat;
  const stream = videoStream(meta);
  const fromStream = Number(stream?.duration);
  return Number.isFinite(fromStream) ? fromStream : 0;
}

export function assertUsableVideo(meta, label = 'video') {
  const stream = videoStream(meta);
  if (!stream) throw new Error(`${label} has no video stream`);
  const duration = getDurationSeconds(meta);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error(`${label} has invalid duration`);
  if (Number(stream.width) <= 0 || Number(stream.height) <= 0) throw new Error(`${label} has invalid dimensions`);
  return { stream, duration };
}

export async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch (err) {
    const localCandidates = [
      path.resolve(process.cwd(), '.tmp-playwright-qa', 'node_modules', 'playwright', 'index.mjs'),
      path.resolve(process.cwd(), 'node_modules', 'playwright', 'index.mjs'),
      ...nodeModuleCandidates(process.cwd(), 'playwright'),
      ...nodeModuleCandidates(skillDir, 'playwright')
    ];
    for (const candidate of localCandidates) {
      if (fs.existsSync(candidate)) return import(pathToFileURL(candidate).href);
    }
    throw new Error(`Playwright is required. Install it in the working project or run via npx with Playwright available. On macOS/Linux/Windows: npm install -D playwright && npx playwright install chromium. Original error: ${err.message}`);
  }
}

function nodeModuleCandidates(startDir, packageName) {
  const candidates = [];
  let current = path.resolve(startDir);
  while (true) {
    candidates.push(path.join(current, 'node_modules', packageName, 'index.mjs'));
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return candidates;
}

export async function readOverlayCss() {
  return fsp.readFile(path.join(skillDir, 'assets', 'overlay.css'), 'utf8');
}

export async function injectOverlay(page, config) {
  await page.addStyleTag({ content: await readOverlayCss() });
  const brandingMode = config.branding?.mode || 'neutral';
  const overlay = config.overlay || {};
  const focus = config.focus || {};
  await page.evaluate(({ brandingMode, overlay, focusConfig }) => {
    if (window.__webDemo) return;
    const host = document.createElement('div');
    host.className = '__web_demo_host';
    host.dataset.cardSize = overlay.cardSize || 'medium';
    host.dataset.position = overlay.position || 'bottom-left';
    host.dataset.progress = overlay.showProgress === false ? 'hidden' : 'visible';
    host.dataset.focusEffect = focusConfig.effect || (focusConfig.mode === 'loupe' ? 'spotlight' : focusConfig.mode) || 'spotlight';
    host.innerHTML = `
      <div class="__web_demo_scrim">
        <div class="__web_demo_scrim_panel __web_demo_scrim_top"></div>
        <div class="__web_demo_scrim_panel __web_demo_scrim_right"></div>
        <div class="__web_demo_scrim_panel __web_demo_scrim_bottom"></div>
        <div class="__web_demo_scrim_panel __web_demo_scrim_left"></div>
      </div>
      <div class="__web_demo_card ${brandingMode}">
        <div class="__web_demo_title"></div>
        <p class="__web_demo_subtitle"></p>
      </div>
      <div class="__web_demo_focus"></div>
      <div class="__web_demo_ripple"></div>
      <div class="__web_demo_magnifier"><div class="__web_demo_magnifier_inner"></div></div>
      <div class="__web_demo_cursor"></div>
      <div class="__web_demo_progress"></div>
    `;
    document.documentElement.appendChild(host);
    const title = host.querySelector('.__web_demo_title');
    const subtitle = host.querySelector('.__web_demo_subtitle');
    const scrim = host.querySelector('.__web_demo_scrim');
    const focus = host.querySelector('.__web_demo_focus');
    const ripple = host.querySelector('.__web_demo_ripple');
    const magnifier = host.querySelector('.__web_demo_magnifier');
    const magnifierInner = host.querySelector('.__web_demo_magnifier_inner');
    const cursor = host.querySelector('.__web_demo_cursor');
    let rippleTimer = null;

    function clamp(value, min, max) {
      return Math.max(min, Math.min(max, value));
    }

    function removeHostCloneArtifacts(root) {
      root.querySelectorAll('.__web_demo_host, script').forEach(el => el.remove());
      root.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    }

    function renderMagnifier(rect, cx, cy, size, opts) {
      const effect = opts.effect || host.dataset.focusEffect || 'spotlight';
      if (effect !== 'magnifier') {
        magnifier.classList.remove('is-visible');
        magnifierInner.replaceChildren();
        return;
      }
      const zoom = clamp(Number(opts.magnifierZoom || opts.zoom || 1.45), 1.12, 2.25);
      const lensSize = clamp(Math.max(size, 148), 148, 260);
      const clone = document.body.cloneNode(true);
      removeHostCloneArtifacts(clone);
      clone.style.position = 'absolute';
      clone.style.left = '0';
      clone.style.top = '0';
      const docWidth = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0, window.innerWidth);
      const docHeight = Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0, window.innerHeight);
      const sourceX = cx + window.scrollX;
      const sourceY = cy + window.scrollY;
      clone.style.width = `${docWidth}px`;
      clone.style.minHeight = `${docHeight}px`;
      clone.style.margin = '0';
      clone.style.pointerEvents = 'none';
      clone.style.transformOrigin = '0 0';
      clone.style.transform = `translate(${(-sourceX * zoom) + lensSize / 2}px, ${(-sourceY * zoom) + lensSize / 2}px) scale(${zoom})`;
      magnifier.style.left = `${cx}px`;
      magnifier.style.top = `${cy}px`;
      magnifier.style.width = `${lensSize}px`;
      magnifier.style.height = `${lensSize}px`;
      magnifierInner.replaceChildren(clone);
      magnifier.classList.add('is-visible');
    }

    window.__webDemo = {
      setStep(step) {
        title.textContent = step.title || '';
        subtitle.textContent = step.subtitle || '';
        host.style.setProperty('--web-demo-progress', `${Math.max(0, Math.min(100, step.progress || 0))}%`);
      },
      focusRect(rect, opts = {}) {
        if (!rect) {
          scrim.classList.remove('is-visible');
          focus.classList.remove('is-visible');
          ripple.classList.remove('is-visible');
          magnifier.classList.remove('is-visible');
          magnifierInner.replaceChildren();
          cursor.classList.remove('is-visible');
          return;
        }
        const cx = rect.x + rect.width / 2;
        const cy = rect.y + rect.height / 2;
        const pad = clamp(Math.max(rect.width, rect.height) * 0.14, 16, 34);
        const focusWidth = clamp(rect.width + pad * 2, 74, Math.min(620, window.innerWidth - 48));
        const focusHeight = clamp(rect.height + pad * 2, 54, Math.min(360, window.innerHeight - 48));
        const radius = Math.round(Math.max(focusWidth, focusHeight) / 2 + 34);
        const holePad = 10;
        const holeX = clamp(cx - focusWidth / 2 - holePad, 0, window.innerWidth);
        const holeY = clamp(cy - focusHeight / 2 - holePad, 0, window.innerHeight);
        const holeRight = clamp(cx + focusWidth / 2 + holePad, 0, window.innerWidth);
        const holeBottom = clamp(cy + focusHeight / 2 + holePad, 0, window.innerHeight);
        const effect = opts.effect || host.dataset.focusEffect || 'spotlight';
        host.dataset.focusEffect = effect;
        host.style.setProperty('--web-demo-focus-x', `${cx}px`);
        host.style.setProperty('--web-demo-focus-y', `${cy}px`);
        host.style.setProperty('--web-demo-focus-radius', `${radius}px`);
        host.style.setProperty('--web-demo-hole-x', `${holeX}px`);
        host.style.setProperty('--web-demo-hole-y', `${holeY}px`);
        host.style.setProperty('--web-demo-hole-w', `${Math.max(0, holeRight - holeX)}px`);
        host.style.setProperty('--web-demo-hole-h', `${Math.max(0, holeBottom - holeY)}px`);
        focus.style.left = `${cx}px`;
        focus.style.top = `${cy}px`;
        focus.style.width = `${focusWidth}px`;
        focus.style.height = `${focusHeight}px`;
        focus.style.borderRadius = `${clamp(Math.min(focusWidth, focusHeight) * 0.18, 14, 28)}px`;
        ripple.style.left = `${cx}px`;
        ripple.style.top = `${cy}px`;
        ripple.style.width = `${Math.max(42, Math.min(110, Math.max(rect.width, rect.height) * 0.9))}px`;
        ripple.style.height = ripple.style.width;
        cursor.style.left = `${cx + Math.min(42, rect.width / 2 + 20)}px`;
        cursor.style.top = `${cy + Math.min(24, rect.height / 2 + 12)}px`;
        scrim.classList.add('is-visible');
        focus.classList.add('is-visible');
        cursor.classList.add('is-visible');
        renderMagnifier(rect, cx, cy, Math.max(focusWidth, focusHeight), opts);
        ripple.classList.remove('is-visible');
        window.requestAnimationFrame(() => {
          ripple.classList.add('is-visible');
          window.clearTimeout(rippleTimer);
          rippleTimer = window.setTimeout(() => ripple.classList.remove('is-visible'), 720);
        });
      },
      hideFocus() {
        scrim.classList.remove('is-visible');
        focus.classList.remove('is-visible');
        ripple.classList.remove('is-visible');
        magnifier.classList.remove('is-visible');
        magnifierInner.replaceChildren();
        cursor.classList.remove('is-visible');
      },
      cleanup() {
        host.remove();
        delete window.__webDemo;
      }
    };
  }, { brandingMode, overlay, focusConfig: focus });
}

export async function applyCleanupAndPrivacy(page, config) {
  const hideSelectors = [
    ...(config.cleanup?.disableDefaultHideSelectors ? [] : defaultConfig.cleanup.hideSelectors),
    ...(config.cleanup?.hideSelectors || []),
    ...(config.privacy?.hideSelectors || [])
  ].filter(Boolean);
  const uniqueHideSelectors = [...new Set(hideSelectors)];
  const blurSelectors = config.privacy?.allowUnblurred ? [] : (config.privacy?.blurSelectors || []);
  const blurPx = Math.max(1, Math.min(32, Number(config.privacy?.blurPx || 7)));
  if (uniqueHideSelectors.length || blurSelectors.length) {
    await page.addStyleTag({
      content: `
        ${uniqueHideSelectors.map(sel => `${sel}{display:none!important;}`).join('\n')}
        ${blurSelectors.map(sel => `${sel}{filter:blur(${blurPx}px)!important;}`).join('\n')}
      `
    });
  }
}

export async function applyLocalStorage(page, entries = {}) {
  await page.addInitScript(storageEntries => {
    for (const [key, value] of Object.entries(storageEntries || {})) {
      window.localStorage.setItem(key, String(value));
    }
  }, entries);
}

export async function resolveFocusRect(page, selectorOrCoordinate, options = {}) {
  if (!selectorOrCoordinate) return null;
  if (typeof selectorOrCoordinate === 'object' && Number.isFinite(selectorOrCoordinate.x) && Number.isFinite(selectorOrCoordinate.y)) {
    return {
      x: Number(selectorOrCoordinate.x),
      y: Number(selectorOrCoordinate.y),
      width: Number(selectorOrCoordinate.width || 24),
      height: Number(selectorOrCoordinate.height || 24)
    };
  }
  const locator = page.locator(selectorOrCoordinate).first();
  await locator.waitFor({ state: options.state || 'visible', timeout: options.timeout || 15000 });
  await locator.scrollIntoViewIfNeeded();
  await page.waitForTimeout(options.settleMs || 250);
  const box = await locator.boundingBox();
  if (!box || box.width < 2 || box.height < 2) {
    throw new Error(`Selector did not resolve to a usable visible box: ${selectorOrCoordinate}`);
  }
  const viewport = page.viewportSize();
  if (viewport) {
    const x2 = box.x + box.width;
    const y2 = box.y + box.height;
    if (x2 < 0 || y2 < 0 || box.x > viewport.width || box.y > viewport.height) {
      throw new Error(`Selector is outside the viewport: ${selectorOrCoordinate}`);
    }
  }
  return {
    x: Math.round(box.x),
    y: Math.round(box.y),
    width: Math.round(box.width),
    height: Math.round(box.height)
  };
}

export async function showFocus(page, rect, options = {}) {
  await page.evaluate(payload => window.__webDemo?.focusRect(payload.rect, payload.options), {
    rect: rect || null,
    options
  });
}

export async function setStepOverlay(page, step, progress) {
  await page.evaluate(payload => window.__webDemo?.setStep(payload), {
    title: step.title || step.section || step.action || '',
    subtitle: step.subtitle || '',
    progress
  });
}

export async function assertNotLoginSurface(page) {
  const url = page.url();
  if (/\/(login|auth|sso)(\/|$|\?)/i.test(url)) {
    throw new Error(`Refusing to record an auth surface: ${url}`);
  }
  const passwordVisible = await page.locator('input[type="password"]:visible').count().catch(() => 0);
  if (passwordVisible > 0) throw new Error('Refusing to record because a visible password field is present');
}

export async function setHiddenFileInput(page, selector, filePath, options = {}) {
  const resolvedFile = path.resolve(filePath);
  const stat = await fsp.stat(resolvedFile);
  if (!stat.isFile() || stat.size <= 0) throw new Error(`Upload file is missing or empty: ${resolvedFile}`);
  const locator = page.locator(selector);
  const count = await locator.count();
  if (count !== 1) throw new Error(`Expected exactly one file input for ${selector}, found ${count}`);
  const inputType = await locator.first().getAttribute('type');
  if (String(inputType || '').toLowerCase() !== 'file') throw new Error(`Selector is not an input[type=file]: ${selector}`);
  await locator.first().waitFor({ state: 'attached', timeout: options.timeout || 15000 });
  await locator.first().setInputFiles(resolvedFile);
  if (options.waitSelector) await page.locator(options.waitSelector).first().waitFor({ state: 'visible', timeout: options.timeout || 15000 });
  if (options.waitMs) await sleep(options.waitMs);
}

export async function setupRoutes(page, routes = []) {
  const active = [];
  for (const routeSpec of routes || []) {
    if (!routeSpec.url) continue;
    await page.route(routeSpec.url, async route => {
      if (routeSpec.delayMs) await sleep(Number(routeSpec.delayMs));
      if (routeSpec.abort) return route.abort(routeSpec.abort);
      if (routeSpec.fulfill) return route.fulfill(routeSpec.fulfill);
      if ('json' in routeSpec) {
        return route.fulfill({
          status: routeSpec.status || 200,
          contentType: 'application/json',
          body: JSON.stringify(routeSpec.json)
        });
      }
      if ('body' in routeSpec) {
        return route.fulfill({
          status: routeSpec.status || 200,
          contentType: routeSpec.contentType || 'text/plain',
          body: String(routeSpec.body)
        });
      }
      return route.continue();
    });
    active.push({ url: routeSpec.url, mode: routeSpec.abort ? 'abort' : routeSpec.json ? 'json' : 'fulfill' });
  }
  return active;
}

export async function maybeWriteManifest(manifestPath, manifest) {
  manifest.updatedAt = new Date().toISOString();
  await writeJson(manifestPath, manifest);
}
