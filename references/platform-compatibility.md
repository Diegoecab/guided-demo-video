# Platform Compatibility

The scripts are Node.js ESM and are intended to run on Windows, Linux, and macOS.

## Requirements

- Node.js 20+ recommended.
- Playwright available to Node.
- Chromium installed by Playwright or an explicit `browser.executablePath`.
- FFmpeg and ffprobe available on PATH, or configured through env/config paths.

## Setup Commands

Windows PowerShell:

```powershell
npm install -D playwright
npx playwright install chromium
winget install Gyan.FFmpeg
```

macOS:

```bash
npm install -D playwright
npx playwright install chromium
brew install ffmpeg
```

Debian/Ubuntu:

```bash
npm install -D playwright
npx playwright install chromium
sudo apt-get update
sudo apt-get install -y ffmpeg
```

If Playwright reports missing Linux browser dependencies:

```bash
npx playwright install --with-deps chromium
```

## Running Scripts

Use `node` explicitly for portability:

```bash
node scripts/record-demo.mjs --config demos/my-demo.json
node scripts/transcode-demo.mjs --manifest artifacts/demo-videos/<run>/manifest.json
```

The `.mjs` files include shebangs, but direct execution depends on Unix execute bits and shell behavior. `node script.mjs` is the portable form.

If Playwright is not installed in the repo, run the recorder through `npx`:

```bash
npx --yes --package=playwright node scripts/record-demo.mjs --config demos/my-demo.json
```

On Windows PowerShell with a local browser cache:

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH=(Resolve-Path .tmp-playwright-qa\browsers).Path
npx --yes --package=playwright node scripts/record-demo.mjs --config demos/my-demo.json
```

## FFmpeg Paths

Preferred: put `ffmpeg` and `ffprobe` on PATH.

Environment overrides on Linux/macOS:

```bash
export FFMPEG_PATH=/opt/homebrew/bin/ffmpeg
export FFPROBE_PATH=/opt/homebrew/bin/ffprobe
```

PowerShell:

```powershell
$env:FFMPEG_PATH="C:\path\to\ffmpeg.exe"
$env:FFPROBE_PATH="C:\path\to\ffprobe.exe"
```

Config overrides:

```json
{
  "transcoder": {
    "ffmpegPath": "/opt/homebrew/bin/ffmpeg",
    "ffprobePath": "/opt/homebrew/bin/ffprobe"
  }
}
```

## Browser Paths

Prefer Playwright-managed Chromium. Use `browser.executablePath` only when necessary.

macOS:

```json
{
  "browser": {
    "executablePath": "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  }
}
```

Linux:

```json
{
  "browser": {
    "executablePath": "/usr/bin/google-chrome"
  }
}
```

Windows:

```json
{
  "browser": {
    "executablePath": "C:/Program Files/Google/Chrome/Application/chrome.exe"
  }
}
```

## Path Guidance

- Keep demo configs, fixtures, and output under one folder when possible.
- Use relative paths in JSON configs.
- Node resolves paths from the config file directory.
- JSON strings may use forward slashes on all platforms.
- Local HTML pages should be referenced as relative paths; the runner converts them to `file://` URLs portably.

## Known Platform Notes

- Linux CI/headless machines may need extra Playwright browser dependencies.
- macOS may require granting screen/audio permissions only for external device capture; standard Playwright page video does not need screen recording permission.
- Windows sandboxed environments can block process spawning; if Chromium or FFmpeg launch fails with `EPERM`, rerun outside the sandbox or with approved execution permissions.
