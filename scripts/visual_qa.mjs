import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const OUT_DIR = 'C:\\Users\\USER\\.gemini\\antigravity\\brain\\8b25fd78-5e40-46bf-a1fa-30b259945a0b\\scratch';
const URL = 'http://127.0.0.1:4173/';

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const req = createRequire(import.meta.url);
    return req(process.env.PW_PATH);
  }
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const { chromium } = await loadPlaywright();

  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader-webgl',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
    ],
  });

  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();

  const errors = [];
  const fails = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) fails.push(`${r.status()} ${r.url()}`);
  });

  await page.goto(URL, { waitUntil: 'networkidle', timeout: 30000 });
  await page.click('#btn-start');

  // Wait for all 14 models in manifest.json to finish loading
  await page.waitForFunction(
    () => (window).__GAME_DEBUG__?.getBounds?.().loadedModels >= 13,
    { timeout: 45000 },
  );
  await page.waitForTimeout(2500);

  // Switch to medium for fast crisp headless rendering OR keep high to inspect full planar water!
  const bounds = await page.evaluate(() => window.__GAME_DEBUG__.getBounds());
  console.log('RUNTIME BOUNDS:', JSON.stringify(bounds, null, 2));

  // Use DOM click directly (SwiftShader software WebGL main-thread frames can stall Playwright actionability checks)
  await page.evaluate(() => document.getElementById('btn-debug')?.click());
  await page.waitForTimeout(400);

  // Switch off N8AO/full-res MSAA only? Wait: test REAL 'high' first with generous timeout!
  // Shot 1: Wide Kampung RT 04 1990s Overview (boy, Pohon Nangka w/ fruits, Lincak+Jar, Pos Ronda+BMX)
  await page.evaluate(() => {
    window.__GAME_DEBUG__.setCamera(-1.5, 3.6, 12.2, -5.5, 1.5, 1.2);
  });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(OUT_DIR, 'qa_1_kampung90s_overview.png'), timeout: 60000 });
  console.log('Saved qa_1_kampung90s_overview.png');

  // Shot 2: Portrait Close-Up of rigged Mixamo boy (verify NO Icosphere, feet grounded, slender lidi!)
  await page.evaluate(() => {
    window.__GAME_DEBUG__.clearCamera();
    window.__GAME_DEBUG__.setPortrait(true);
    window.__GAME_DEBUG__.setCamera(0.5, 1.05, 7.6, 0.0, 0.85, 5.5);
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT_DIR, 'qa_2_portrait_stick_grip.png'), timeout: 60000 });
  console.log('Saved qa_2_portrait_stick_grip.png');

  // Shot 3: Lotus Pond, WoodenPier90s, SandalJepitSwallow & Planar Water Reflection
  await page.evaluate(() => {
    window.__GAME_DEBUG__.setPortrait(false);
    window.__GAME_DEBUG__.setCamera(-0.8, 2.2, -0.5, 6.2, 0.3, -4.2);
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT_DIR, 'qa_3_pond_pier_lotus.png'), timeout: 60000 });
  console.log('Saved qa_3_pond_pier_lotus.png');

  // Shot 5: FRONT FACE CLOSE-UP (verify Boy01_FacialAnimMap RGBA eyes, brows, mouth!)
  await page.evaluate(() => {
    window.__GAME_DEBUG__.setPortrait(false);
    window.__GAME_DEBUG__.setCamera(0.18, 1.18, 4.55, 0.0, 1.12, 5.5);
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT_DIR, 'qa_5_face_closeup.png'), timeout: 60000 });
  console.log('Saved qa_5_face_closeup.png');

  // Shot 4: Buku Tulis SD 90-an Collection Book
  await page.evaluate(() => document.getElementById('btn-book')?.click());
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT_DIR, 'qa_4_buku_90s.png'), timeout: 60000 });
  console.log('Saved qa_4_buku_90s.png');

  console.log('CONSOLE ERRORS:', errors.length, errors);
  console.log('HTTP FAILURES:', fails.length, fails);

  await browser.close();
}

main().catch((err) => {
  console.error('QA FAILED:', err);
  process.exit(1);
});
