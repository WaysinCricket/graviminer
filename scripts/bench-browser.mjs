#!/usr/bin/env node
/**
 * Drive a real Chromium session against a local GRAVIMINER build and
 * record presentation-interval FPS, frame-time percentiles, digging stutter,
 * and JS heap growth. Numbers are from this machine's Chrome, not a phone.
 *
 * Usage:
 *   npx puppeteer-core is required (dev-only, not a runtime game dependency).
 *   node scripts/bench-browser.mjs --url http://127.0.0.1:4173 --out /workspace/graviminer-v0.4-screenshots
 */
import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const url = arg("url", "http://127.0.0.1:4173/");
const outDir = resolve(arg("out", "/workspace/graviminer-v0.4-screenshots"));
const chrome = arg("chrome", "/usr/bin/google-chrome");
const width = Number(arg("width", "390"));
const height = Number(arg("height", "844"));
const dsf = Number(arg("dsf", "2"));

mkdirSync(outDir, { recursive: true });

async function loadPuppeteer() {
  try {
    return (await import("puppeteer-core")).default;
  } catch {
    console.error(
      "puppeteer-core is not installed. From /workspace/graviminer run:\n" +
        "  npm install --no-save puppeteer-core\n" +
        "  npx vite preview --host 127.0.0.1 --port 4173\n" +
        "  node scripts/bench-browser.mjs --url http://127.0.0.1:4173 --out /workspace/graviminer-v0.4-screenshots",
    );
    process.exit(2);
  }
}

function stats(intervals) {
  if (intervals.length === 0) {
    return { count: 0, avgFps: 0, p95Ms: 0, onePercentLowFps: 0, meanMs: 0, maxMs: 0 };
  }
  const sorted = [...intervals].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const meanMs = sum / sorted.length;
  const avgFps = 1000 / meanMs;
  const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
  const worstCount = Math.max(1, Math.ceil(sorted.length * 0.01));
  const worst = sorted.slice(-worstCount);
  const worstMean = worst.reduce((a, b) => a + b, 0) / worst.length;
  const onePercentLowFps = 1000 / worstMean;
  return {
    count: sorted.length,
    avgFps,
    meanMs,
    p95Ms,
    onePercentLowFps,
    maxMs: sorted[sorted.length - 1],
  };
}

const puppeteer = await loadPuppeteer();
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: "new",
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    `--window-size=${width},${height}`,
    `--force-device-scale-factor=${dsf}`,
  ],
  defaultViewport: { width, height, deviceScaleFactor: dsf },
});

const page = await browser.newPage();
page.setDefaultTimeout(30000);
const consoleLog = [];
page.on("console", (msg) => consoleLog.push(`${msg.type()}: ${msg.text()}`));
page.on("pageerror", (err) => consoleLog.push(`pageerror: ${err.message}`));

await page.goto(url, { waitUntil: "networkidle0" });
await page.waitForFunction(() => window.__GRAVIMINER_BENCH__);

await page.screenshot({ path: `${outDir}/01-title.png`, type: "png" });

await page.evaluate(() => {
  const b = window.__GRAVIMINER_BENCH__;
  b.game.openSettings();
});
await new Promise((r) => setTimeout(r, 80));
await page.screenshot({ path: `${outDir}/02-settings.png`, type: "png" });
await page.evaluate(() => window.__GRAVIMINER_BENCH__.game.closeSettings());

await page.evaluate(() => window.__GRAVIMINER_BENCH__.start(21));
await new Promise((r) => setTimeout(r, 300));
await page.screenshot({ path: `${outDir}/03-playing.png`, type: "png" });

// Timed windows have no screenshots, so a capture hitch is not counted as stutter.
await page.evaluate(() => {
  window.__GM_FRAMES = [];
  window.__GM_MEM = [];
  window.__GM_STOP = false;
  const rec = (t) => {
    window.__GM_FRAMES.push(t);
    if (performance.memory) window.__GM_MEM.push(performance.memory.usedJSHeapSize);
    if (!window.__GM_STOP) requestAnimationFrame(rec);
  };
  requestAnimationFrame(rec);
});

await new Promise((r) => setTimeout(r, 4000));
const idleMark = await page.evaluate(() => window.__GM_FRAMES.length);

await page.evaluate(() => window.__GRAVIMINER_BENCH__.hold("forward"));
await new Promise((r) => setTimeout(r, 4000));
const digMark = await page.evaluate(() => window.__GM_FRAMES.length);
await page.evaluate(() => window.__GRAVIMINER_BENCH__.release());
await page.evaluate(() => {
  window.__GM_STOP = true;
});
await new Promise((r) => setTimeout(r, 80));

await page.evaluate(() => window.__GRAVIMINER_BENCH__.hold("forward"));
await new Promise((r) => setTimeout(r, 200));
await page.screenshot({ path: `${outDir}/04-digging.png`, type: "png" });
await page.evaluate(() => window.__GRAVIMINER_BENCH__.release());

await page.evaluate(() => {
  const g = window.__GRAVIMINER_BENCH__.game;
  g.particles.spawnCollect(g.miner.x + 16, g.miner.y - 10, 12, 6);
});
await new Promise((r) => setTimeout(r, 70));
await page.screenshot({ path: `${outDir}/05-collect.png`, type: "png" });

await page.evaluate(() => window.__GRAVIMINER_BENCH__.game.toggleDebug());
await new Promise((r) => setTimeout(r, 200));
await page.screenshot({ path: `${outDir}/06-debug-collision.png`, type: "png" });
await page.evaluate(() => window.__GRAVIMINER_BENCH__.game.toggleDebug());

await page.evaluate(() => window.__GRAVIMINER_BENCH__.game.pause());
await new Promise((r) => setTimeout(r, 80));
await page.screenshot({ path: `${outDir}/07-paused.png`, type: "png" });

await page.evaluate(() => {
  const g = window.__GRAVIMINER_BENCH__.game;
  if (g.phase === "paused") g.resume();
  g.energy.energy = 0;
  g.energy.depletedTime = 10;
  g.tick(0.05);
});
await new Promise((r) => setTimeout(r, 80));
await page.screenshot({ path: `${outDir}/08-gameover.png`, type: "png" });

const raw = await page.evaluate(() => {
  const frames = window.__GM_FRAMES.slice();
  const mem = window.__GM_MEM.slice();
  const snap = window.__GRAVIMINER_BENCH__.snapshot();
  return {
    frames,
    mem,
    snap,
    dpr: window.devicePixelRatio,
    size: { w: window.innerWidth, h: window.innerHeight },
  };
});

await browser.close();

function intervals(frames, from = 0, to = frames.length) {
  const out = [];
  const slice = frames.slice(from, to);
  for (let i = 1; i < slice.length; i++) {
    const dt = slice[i] - slice[i - 1];
    if (dt > 0 && dt < 250) out.push(dt);
  }
  return out;
}

const all = intervals(raw.frames);
const idle = intervals(raw.frames, 0, idleMark);
const dig = intervals(raw.frames, idleMark, digMark);
const heap0 = raw.mem[0] ?? null;
const heap1 = raw.mem.length ? raw.mem[raw.mem.length - 1] : null;

const report = {
  measuredOn: "Linux box Google Chrome (headless), not a phone",
  chrome,
  url,
  viewport: { width, height, deviceScaleFactor: dsf, reportedDpr: raw.dpr, inner: raw.size },
  snapshot: raw.snap,
  framesRecorded: raw.frames.length,
  overall: stats(all),
  idlePlay: stats(idle),
  whileDigging: stats(dig),
  memory: {
    startBytes: heap0,
    endBytes: heap1,
    growthBytes: heap0 != null && heap1 != null ? heap1 - heap0 : null,
    samples: raw.mem.length,
    note:
      heap0 == null
        ? "performance.memory was not exposed in this Chrome session"
        : "JS heap (performance.memory.usedJSHeapSize) over the same session; not GPU memory",
  },
  screenshots: [
    "01-title.png",
    "02-settings.png",
    "03-playing.png",
    "04-digging.png",
    "05-collect.png",
    "06-debug-collision.png",
    "07-paused.png",
    "08-gameover.png",
  ],
  consoleLog,
};

const jsonPath = `${outDir}/bench-results.json`; // v0.4
writeFileSync(jsonPath, JSON.stringify(report, null, 2));
const md = `# GRAVIMINER v0.4 browser measurements

All numbers were measured in Google Chrome on this Linux box (headless), **not on a phone**.

- URL: ${url}
- Viewport: ${width}×${height} CSS px, --force-device-scale-factor=${dsf} (reported DPR ${raw.dpr})
- Quality at snapshot: ${raw.snap.quality} (world DPR ${raw.snap.worldDpr}, UI DPR ${raw.snap.uiDpr})
- Frames recorded: ${raw.frames.length}

## Overall (idle + digging)

- Average FPS: ${report.overall.avgFps.toFixed(2)}
- 1% low FPS (mean of slowest 1% of frames): ${report.overall.onePercentLowFps.toFixed(2)}
- P95 frame time: ${report.overall.p95Ms.toFixed(2)} ms
- Mean frame time: ${report.overall.meanMs.toFixed(2)} ms
- Max frame time: ${report.overall.maxMs.toFixed(2)} ms

## Idle play (~4 s after start)

- Average FPS: ${report.idlePlay.avgFps.toFixed(2)}
- 1% low: ${report.idlePlay.onePercentLowFps.toFixed(2)}
- P95 frame time: ${report.idlePlay.p95Ms.toFixed(2)} ms

## While holding 前挖 (~4 s)

- Average FPS: ${report.whileDigging.avgFps.toFixed(2)}
- 1% low: ${report.whileDigging.onePercentLowFps.toFixed(2)}
- P95 frame time: ${report.whileDigging.p95Ms.toFixed(2)} ms
- Max frame time (stutter): ${report.whileDigging.maxMs.toFixed(2)} ms

## Memory

- Start heap: ${heap0 ?? "n/a"}
- End heap: ${heap1 ?? "n/a"}
- Growth: ${report.memory.growthBytes ?? "n/a"} bytes
- ${report.memory.note}

Raw JSON: ${jsonPath}
`;
writeFileSync(`${outDir}/bench-results.md`, md);
console.log(md);
console.log("Wrote", jsonPath);
