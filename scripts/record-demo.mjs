#!/usr/bin/env node
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  applyCleanupAndPrivacy,
  applyLocalStorage,
  assertNotLoginSurface,
  deepMerge,
  ensureDir,
  injectOverlay,
  loadConfig,
  loadPlaywright,
  maybeWriteManifest,
  parseArgs,
  resolveFocusRect,
  resolveFrom,
  sanitizeFilename,
  setHiddenFileInput,
  setStepOverlay,
  setupRoutes,
  showFocus,
  sleep,
  timestamp,
  writeJson
} from './demo-runner-lib.mjs';

const args = parseArgs();
const config = await loadConfig(args.config);
validatePrivacyDecision(config);
if (config.transcoder?.ffmpegPath) process.env.FFMPEG_PATH = config.transcoder.ffmpegPath;
if (config.transcoder?.ffprobePath) process.env.FFPROBE_PATH = config.transcoder.ffprobePath;
if (config.auth?.mode === 'apiEnv') {
  config.auth.localStorage = {
    ...(config.auth.localStorage || {}),
    ...(await apiLoginLocalStorage(config))
  };
}
const { chromium } = await loadPlaywright();

const runName = sanitizeFilename(args.name || config.name || 'guided-demo');
const runId = `${runName}-${timestamp()}`;
const artifactDir = path.resolve(args['artifact-dir'] || config.artifactDir, runId);
const rawDir = path.join(artifactDir, 'raw');
await ensureDir(rawDir);

const manifestPath = path.join(artifactDir, 'manifest.json');
const manifest = {
  schemaVersion: 1,
  runId,
  sourceUrl: config.startUrl || config.baseUrl || '',
  configPath: config.__configPath,
  artifactDir,
  viewport: {
    width: config.video.viewport.width,
    height: config.video.viewport.height,
    deviceScaleFactor: config.video.deviceScaleFactor || 1
  },
  recording: {
    rawWebm: path.join(artifactDir, `${runId}.raw.webm`),
    fps: config.video.fps,
    maxSeconds: config.video.maxSeconds
  },
  config: {
    video: config.video,
    transcoder: config.transcoder,
    focus: config.focus,
    demo: config.demo,
    overlay: config.overlay
  },
  privacy: {
    reviewed: !!config.privacy.reviewed,
    decision: config.privacy.decision || '',
    reviewedBy: config.privacy.reviewedBy || '',
    reason: config.privacy.reason || '',
    safeDataConfirmed: !!config.privacy.safeDataConfirmed,
    blur: config.privacy.blur,
    allowUnblurred: !!config.privacy.allowUnblurred,
    blurPx: config.privacy.blurPx,
    blurSelectors: config.privacy.blurSelectors || [],
    hideSelectors: config.privacy.hideSelectors || []
  },
  branding: config.branding,
  mocks: [],
  steps: [],
  focusEvents: [],
  console: [],
  pageErrors: [],
  warnings: [],
  createdAt: new Date().toISOString()
};

if (!config.privacy?.allowUnblurred && (!config.privacy?.blurSelectors || config.privacy.blurSelectors.length === 0)) {
  manifest.warnings.push('Privacy blur is enabled by policy, but no blurSelectors were configured. Review QA frames carefully.');
}
if (config.branding?.includeLogo && !config.branding?.authorizationConfirmed) {
  throw new Error('Oracle/logo branding requires authorizationConfirmed=true and user-provided approved assets.');
}

await writeJson(manifestPath, manifest);

const browser = await chromium.launch({
  headless: config.browser?.headless !== false,
  executablePath: config.browser?.executablePath,
  args: config.browser?.args || []
});

try {
  const storageStatePath = await prepareAuthStorageState(browser, config, artifactDir);
  const contextOptions = {
    viewport: config.video.viewport,
    deviceScaleFactor: config.video.deviceScaleFactor || 1,
    ignoreHTTPSErrors: !!config.browser?.ignoreHTTPSErrors,
    recordVideo: {
      dir: rawDir,
      size: config.video.viewport
    }
  };
  if (storageStatePath) contextOptions.storageState = storageStatePath;
  if (config.auth?.mode === 'storageState') {
    contextOptions.storageState = resolveFrom(config.__configDir, config.auth.path);
  }

  const context = await browser.newContext(contextOptions);
  await context.addInitScript(({ cleanupLocalStorage, authLocalStorage }) => {
    for (const [key, value] of Object.entries(cleanupLocalStorage || {})) {
      localStorage.setItem(key, String(value));
    }
    for (const [key, value] of Object.entries(authLocalStorage || {})) {
      localStorage.setItem(key, String(value));
    }
  }, {
    cleanupLocalStorage: config.cleanup?.localStorage || {},
    authLocalStorage: config.auth?.localStorage || {}
  });

  const page = await context.newPage();
  const video = page.video();
  const recordingStartedAt = Date.now();
  page.setDefaultTimeout(config.timeouts?.defaultMs || 45000);
  page.on('console', msg => {
    if (['error', 'warning'].includes(msg.type())) {
      manifest.console.push({ type: msg.type(), text: msg.text(), timeMs: Date.now() - recordingStartedAt });
    }
  });
  page.on('pageerror', err => {
    manifest.pageErrors.push({ message: err.message, timeMs: Date.now() - recordingStartedAt });
  });

  if (config.mocks?.initScripts) {
    for (const script of config.mocks.initScripts) await page.addInitScript(script);
  }
  manifest.mocks = await setupRoutes(page, config.mocks?.routes || []);

  const startUrl = startUrlForConfig(config);
  if (!startUrl) throw new Error('Config requires baseUrl or startUrl');
  await page.goto(startUrl, { waitUntil: config.navigation?.waitUntil || 'domcontentloaded' });
  if (config.navigation?.waitForLoadState) {
    await page.waitForLoadState(config.navigation.waitForLoadState).catch(() => {});
  }
  if (config.ready?.selector) {
    await page.locator(config.ready.selector).first().waitFor({ state: 'visible', timeout: config.ready.timeoutMs || 30000 });
  }
  if (config.ready?.function) {
    await page.waitForFunction(config.ready.function, null, { timeout: config.ready.timeoutMs || 30000 });
  }
  await assertNotLoginSurface(page);
  await applyCleanupAndPrivacy(page, config);
  await injectOverlay(page, config);
  await maybeShowTitleCard(page, config, 'intro');
  await maybeWriteManifest(manifestPath, manifest);

  for (let index = 0; index < (config.steps || []).length; index += 1) {
    const step = config.steps[index];
    const stepRecord = {
      index,
      action: step.action,
      title: step.title || '',
      selector: step.selector || '',
      focus: step.focus || step.selector || step.coordinate || null,
      startedAtMs: Date.now() - recordingStartedAt,
      status: 'running'
    };
    manifest.steps.push(stepRecord);
    await maybeWriteManifest(manifestPath, manifest);

    try {
      await setStepOverlay(page, step, ((index + 1) / Math.max(1, config.steps.length)) * 100);
      if (step.preWaitMs) await sleep(Number(step.preWaitMs));
      const focusRef = step.focus ?? step.selector ?? step.coordinate;
      const focusAfterAction = shouldFocusAfterAction(step);
      let focusEvent = null;
      if (!focusAfterAction) {
        focusEvent = await maybeStartFocusEvent(page, focusRef, step, recordingStartedAt, config);
      }
      await runStep(page, step, config);
      if (focusAfterAction) {
        focusEvent = await maybeStartFocusEvent(page, focusRef, step, recordingStartedAt, config);
      }
      if (step.holdMs) await sleep(Number(step.holdMs));
      if (focusEvent) {
        focusEvent.endMs = Date.now() - recordingStartedAt;
        manifest.focusEvents.push(focusEvent);
      }
      if (step.postWaitMs) await sleep(Number(step.postWaitMs));
      stepRecord.status = 'ok';
      stepRecord.endedAtMs = Date.now() - recordingStartedAt;
      await maybeWriteManifest(manifestPath, manifest);
    } catch (err) {
      stepRecord.status = 'error';
      stepRecord.error = err.message;
      stepRecord.endedAtMs = Date.now() - recordingStartedAt;
      await maybeWriteManifest(manifestPath, manifest);
      throw err;
    }
  }

  await page.evaluate(() => window.__webDemo?.hideFocus());
  await maybeShowTitleCard(page, config, 'outro');
  await sleep(config.video?.tailMs || 900);
  await context.close();
  const videoPath = await video.path();
  await fsp.copyFile(videoPath, manifest.recording.rawWebm);
  manifest.recording.durationSeconds = Number(((Date.now() - recordingStartedAt) / 1000).toFixed(2));
  manifest.recording.playwrightWebm = videoPath;
  manifest.status = 'recorded';
  await maybeWriteManifest(manifestPath, manifest);

  console.log(JSON.stringify({ ok: true, manifest: manifestPath, rawWebm: manifest.recording.rawWebm }, null, 2));
} finally {
  await browser.close();
}

async function prepareAuthStorageState(browser, cfg, artifactDirForRun) {
  const auth = cfg.auth || { mode: 'none' };
  if (auth.mode !== 'env') return null;
  const emailEnv = auth.emailEnv || 'APP_LOGIN_EMAIL';
  const passwordEnv = auth.passwordEnv || 'APP_LOGIN_PASSWORD';
  const email = process.env[emailEnv];
  const password = process.env[passwordEnv];
  if (!email || !password) throw new Error(`Missing ${emailEnv} or ${passwordEnv}`);

  const context = await browser.newContext({
    viewport: cfg.video.viewport,
    deviceScaleFactor: cfg.video.deviceScaleFactor || 1,
    ignoreHTTPSErrors: !!cfg.browser?.ignoreHTTPSErrors
  });
  const page = await context.newPage();
  page.setDefaultTimeout(cfg.timeouts?.defaultMs || 45000);
  await applyLocalStorage(page, cfg.cleanup?.localStorage || {});
  const loginUrl = absoluteUrl(auth.loginUrl || cfg.startUrl || cfg.baseUrl, cfg.baseUrl);
  await page.goto(loginUrl, { waitUntil: auth.waitUntil || 'domcontentloaded' });
  const emailSelector = auth.emailSelector || '#loginEmail';
  const passwordSelector = auth.passwordSelector || '#loginPassword';
  const submitSelector = auth.submitSelector || 'button[type="submit"]';
  if (auth.expandSelector) {
    const expand = page.locator(auth.expandSelector).first();
    if (await expand.count()) await expand.click().catch(() => {});
  }
  await page.locator(emailSelector).fill(email);
  await page.locator(passwordSelector).fill(password);
  await Promise.all([
    auth.successFunction
      ? page.waitForFunction(auth.successFunction, null, { timeout: auth.timeoutMs || 30000 })
      : page.waitForURL(url => !/\/(login|auth|sso)(\/|$|\?)/i.test(String(url)), { timeout: auth.timeoutMs || 30000 }).catch(() => {}),
    page.locator(submitSelector).first().click()
  ]);
  if (auth.successSelector) {
    await page.locator(auth.successSelector).first().waitFor({ state: 'visible', timeout: auth.timeoutMs || 30000 });
  }
  const statePath = path.join(artifactDirForRun, '.auth-storage-state.json');
  await context.storageState({ path: statePath });
  await context.close();
  return statePath;
}

function validatePrivacyDecision(cfg) {
  const privacy = cfg.privacy || {};
  const decision = String(privacy.decision || '').trim().toLowerCase();
  const valid = new Set(['blur', 'hide', 'unblurred']);
  if (privacy.reviewed !== true || !valid.has(decision)) {
    throw new Error([
      'Privacy decision is required before recording.',
      'Ask the user whether to blur/hide data or record unblurred safe data, then set:',
      'privacy.reviewed=true and privacy.decision="blur", "hide", or "unblurred".'
    ].join(' '));
  }
  if (decision === 'unblurred') {
    if (privacy.allowUnblurred !== true) {
      throw new Error('privacy.decision="unblurred" requires privacy.allowUnblurred=true.');
    }
    if (privacy.safeDataConfirmed !== true) {
      throw new Error('privacy.decision="unblurred" requires privacy.safeDataConfirmed=true after explicit safe/non-production confirmation.');
    }
    if (!String(privacy.reason || '').trim()) {
      throw new Error('Unblurred recording requires privacy.reason documenting the explicit safe/non-production confirmation.');
    }
  }
  if (privacy.allowUnblurred === true && decision !== 'unblurred') {
    throw new Error('privacy.allowUnblurred=true is only allowed when privacy.decision="unblurred".');
  }
  if (decision === 'hide' && (!Array.isArray(privacy.hideSelectors) || privacy.hideSelectors.length === 0)) {
    throw new Error('privacy.decision="hide" requires privacy.hideSelectors with the elements to remove from the recording.');
  }
}

async function maybeShowTitleCard(page, cfg, phase) {
  const demo = cfg.demo || {};
  const isIntro = phase === 'intro';
  const title = isIntro ? demo.initialTitle : demo.outroTitle;
  const subtitle = isIntro ? demo.initialSubtitle : demo.outroSubtitle;
  const holdMs = Number(isIntro ? demo.introMs : demo.outroMs);
  if (!title && !subtitle) return;
  if (!Number.isFinite(holdMs) || holdMs <= 0) return;
  await setStepOverlay(page, {
    title,
    subtitle,
    action: isIntro ? 'intro' : 'outro'
  }, isIntro ? 0 : 100);
  await page.evaluate(() => window.__webDemo?.hideFocus());
  await sleep(holdMs);
}

async function apiLoginLocalStorage(cfg) {
  const auth = cfg.auth || {};
  const emailEnv = auth.emailEnv || 'APP_LOGIN_EMAIL';
  const passwordEnv = auth.passwordEnv || 'APP_LOGIN_PASSWORD';
  const email = process.env[emailEnv];
  const password = process.env[passwordEnv];
  if (!email || !password) throw new Error(`Missing ${emailEnv} or ${passwordEnv}`);
  if (!auth.apiBase && !cfg.apiBase) throw new Error('auth.mode="apiEnv" requires auth.apiBase or apiBase.');
  const apiBase = String(auth.apiBase || cfg.apiBase).replace(/\/+$/, '');
  const resp = await fetch(`${apiBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const text = await resp.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!resp.ok || !data?.token) {
    throw new Error(`API login failed with HTTP ${resp.status}: ${String(data?.error || data?.raw || text).slice(0, 180)}`);
  }
  return {
    pitwall_api_base: apiBase,
    pitwall_token: data.token,
    pitwall_user: JSON.stringify(data.user || { email })
  };
}

async function maybeStartFocusEvent(page, focusRef, step, recordingStartedAt, cfg) {
  if (!focusRef) return null;
  const stepSpotlight = step.spotlightZoom ?? cfg.focus?.spotlightZoom ?? false;
  const effect = step.focusEffect || step.effect || cfg.focus?.effect || (cfg.focus?.mode === 'loupe' ? 'spotlight' : cfg.focus?.mode) || 'spotlight';
  const wantsVisualFocus = cfg.focus?.mode !== 'none' && effect !== 'none';
  const wantsFocusMetadata = cfg.focus?.captureMetadata !== false || stepSpotlight !== false;
  if (!wantsVisualFocus && !wantsFocusMetadata) return null;
  const rect = await resolveFocusRect(page, focusRef, { state: step.focusState || 'visible', settleMs: step.focusSettleMs || 250 });
  const focusOptions = {
    effect,
    zoom: Number(step.zoom || cfg.focus?.defaultZoom || 1.18),
    magnifierZoom: Number(step.magnifierZoom || cfg.focus?.magnifierZoom || 1.45),
    shape: step.shape || cfg.focus?.shape || 'circle'
  };
  if (wantsVisualFocus) await showFocus(page, rect, focusOptions);
  return {
    label: step.title || step.action,
    selector: typeof focusRef === 'string' ? focusRef : '',
    startMs: Date.now() - recordingStartedAt,
    endMs: null,
    rect,
    effect: focusOptions.effect,
    zoom: focusOptions.zoom,
    magnifierZoom: focusOptions.magnifierZoom,
    shape: focusOptions.shape,
    spotlightZoom: stepSpotlight
  };
}

function shouldFocusAfterAction(step) {
  const timing = String(step.focusTiming || '').toLowerCase();
  return step.focusAfterAction === true || timing === 'after' || timing === 'afteraction';
}

async function runStep(page, step, cfg) {
  const action = step.action || 'wait';
  if (action === 'navigate') {
    if (step.routeFunction) {
      await page.evaluate(({ fnPath, route }) => {
        const fn = fnPath.split('.').reduce((obj, part) => obj && obj[part], window);
        if (typeof fn !== 'function') throw new Error(`Route function not found: ${fnPath}`);
        return fn(route);
      }, { fnPath: step.routeFunction, route: step.route });
    } else {
      await page.goto(absoluteUrl(step.url || step.route, cfg.baseUrl), { waitUntil: step.waitUntil || 'domcontentloaded' });
    }
    if (step.waitSelector) await page.locator(step.waitSelector).first().waitFor({ state: 'visible', timeout: step.timeoutMs || 30000 });
    if (step.waitMs) await sleep(Number(step.waitMs));
    return;
  }
  if (action === 'click') {
    const locator = page.locator(step.selector).first();
    await locator.waitFor({ state: step.state || 'visible', timeout: step.timeoutMs || 15000 });
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 });
    await locator.click({ delay: step.clickDelayMs || 60 });
    return;
  }
  if (action === 'fill') {
    await page.locator(step.selector).first().fill(String(step.value ?? ''));
    return;
  }
  if (action === 'select') {
    await page.locator(step.selector).first().selectOption(step.value);
    return;
  }
  if (action === 'hover') {
    await page.locator(step.selector).first().hover();
    return;
  }
  if (action === 'uploadFile') {
    const filePath = resolveFrom(cfg.__configDir, step.file);
    if (step.mode === 'filechooser') {
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser', { timeout: step.timeoutMs || 15000 }),
        page.locator(step.triggerSelector).first().click()
      ]);
      await chooser.setFiles(filePath);
      if (step.waitSelector) await page.locator(step.waitSelector).first().waitFor({ state: 'visible', timeout: step.timeoutMs || 15000 });
    } else {
      await setHiddenFileInput(page, step.selector, filePath, step);
    }
    return;
  }
  if (action === 'evaluate') {
    await page.evaluate(expression => {
      return (0, eval)(expression);
    }, step.expression || 'undefined');
    return;
  }
  if (action === 'screenshotCheckpoint') {
    const outPath = resolveFrom(cfg.__configDir, step.path || path.join(cfg.artifactDir, `checkpoint-${Date.now()}.png`));
    await page.screenshot({ path: outPath, fullPage: !!step.fullPage });
    return;
  }
  if (action === 'focusOnly' || action === 'wait') {
    if (step.waitSelector) await page.locator(step.waitSelector).first().waitFor({ state: step.state || 'visible', timeout: step.timeoutMs || 15000 });
    if (step.waitFunction) await page.waitForFunction(step.waitFunction, null, { timeout: step.timeoutMs || 15000 });
    await sleep(Number(step.ms || step.waitMs || 1000));
    return;
  }
  throw new Error(`Unsupported step action: ${action}`);
}

function absoluteUrl(value, baseUrl) {
  if (!value) return baseUrl || '';
  if (/^https?:\/\//i.test(value) || /^file:\/\//i.test(value)) return value;
  if (!baseUrl) return value;
  return new URL(value.replace(/^\/+/, ''), baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`).toString();
}

function startUrlForConfig(cfg) {
  const value = cfg.startUrl || cfg.baseUrl;
  if (!value) return '';
  if (/^https?:\/\//i.test(value) || /^file:\/\//i.test(value)) return value;
  if (!cfg.baseUrl) return pathToFileURL(resolveFrom(cfg.__configDir, value)).toString();
  return absoluteUrl(value, cfg.baseUrl);
}
