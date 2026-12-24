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

async function runDesktopE2E(browser, errors, fails) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();

  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[Desktop] ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[Desktop pageerror] ${e.message}`));
  page.on('response', (r) => {
    if (r.status() >= 400) fails.push(`[Desktop] ${r.status()} ${r.url()}`);
  });

  await page.goto(URL, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForFunction(
    () => window.__GAME_DEBUG__?.getBounds?.().loadedModels >= 13,
    { timeout: 45000 },
  );
  await page.waitForTimeout(1200);

  // 1. Start screen with live 3D golden-hour orbit diorama
  const startStats = await page.evaluate(() => ({
    mode: window.__GAME_DEBUG__.getBounds().mode,
    loadedModels: window.__GAME_DEBUG__.getBounds().loadedModels,
    startVisible: !document.getElementById('start-screen').classList.contains('hidden'),
    loadingText: document.getElementById('start-loading-text')?.textContent,
    recordText: document.getElementById('start-record-badge')?.textContent?.trim(),
  }));
  console.log('1. START MENU:', JSON.stringify(startStats));
  await page.screenshot({ path: path.join(OUT_DIR, 'e2e_1_start_menu.png'), timeout: 60000 });

  // 2. Shortcut B works from #start-screen
  await page.keyboard.press('KeyB');
  await page.waitForTimeout(300);
  const bookOpenOnStart = await page.evaluate(
    () => !document.getElementById('book-modal').classList.contains('hidden'),
  );
  console.log('2. BOOK OPEN ON START SCREEN (KeyB):', bookOpenOnStart);
  if (!bookOpenOnStart) throw new Error('KeyB did not open #book-modal from #start-screen');
  await page.evaluate(() => document.getElementById('btn-close-book')?.click());
  await page.waitForTimeout(200);

  // 3. Click Mulai Berburu Sore -> enters active HUD
  await page.evaluate(() => document.getElementById('btn-start')?.click());
  await page.waitForTimeout(1200);

  const hudAudit = await page.evaluate(() => {
    const actions = document.querySelectorAll('#hud-actions button');
    return {
      startHidden: document.getElementById('start-screen').classList.contains('hidden'),
      hudVisible: !document.getElementById('hud').classList.contains('hidden'),
      hudActionCount: actions.length,
      hudActionIds: Array.from(actions).map((b) => b.id),
      hasBtnDebug: Boolean(document.getElementById('btn-debug')),
      drawCalls: Number(document.getElementById('dbg-calls')?.textContent || '0'),
      activeBugs: Number(document.getElementById('dbg-bugs')?.textContent || '0'),
      mode: window.__GAME_DEBUG__.getBounds().mode,
    };
  });
  console.log('3. ACTIVE HUD AUDIT:', JSON.stringify(hudAudit));
  if (!hudAudit.startHidden || !hudAudit.hudVisible) throw new Error('Start transition failed');
  if (hudAudit.hudActionCount !== 3) throw new Error(`Expected 3 HUD buttons, got ${hudAudit.hudActionCount}`);
  if (hudAudit.hasBtnDebug) throw new Error('#btn-debug should not be exposed in production HUD');
  if (hudAudit.activeBugs <= 0) throw new Error('activeDragonflies should be > 0');
  await page.screenshot({ path: path.join(OUT_DIR, 'e2e_2_gameplay_hud.png'), timeout: 60000 });

  // 3b. Wide Kampung RT 04 neighborhood overview (houses, warung, pos ronda, gang, jackfruit tree & banana grove)
  await page.evaluate(() => {
    window.__GAME_DEBUG__.setCamera(1.5, 4.4, 9.2, -1.8, 1.8, -8.5);
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT_DIR, 'e2e_7_closeup_nature_nangka.png'), timeout: 60000 });
  await page.evaluate(() => window.__GAME_DEBUG__.clearCamera());

  // 4. Pause modal via Escape
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const pauseOpen = await page.evaluate(
    () => !document.getElementById('pause-modal').classList.contains('hidden'),
  );
  console.log('4. PAUSE MODAL (Esc):', pauseOpen);
  if (!pauseOpen) throw new Error('Escape did not open #pause-modal');
  await page.screenshot({ path: path.join(OUT_DIR, 'e2e_3_pause_modal.png'), timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-pause-resume')?.click());
  await page.waitForTimeout(250);

  // 5. Photo mode 1997 via KeyV
  await page.keyboard.press('KeyV');
  await page.waitForTimeout(450);
  const photoCheck = await page.evaluate(() => ({
    photoVisible: !document.getElementById('photo-overlay').classList.contains('hidden'),
    hudHidden: document.getElementById('hud').classList.contains('hidden'),
    stampText: document.querySelector('.photo-date-stamp')?.textContent?.trim(),
  }));
  console.log('5. PHOTO MODE 1997 (KeyV):', JSON.stringify(photoCheck));
  if (!photoCheck.photoVisible || !photoCheck.hudHidden) throw new Error('Photo mode toggle failed');
  await page.screenshot({ path: path.join(OUT_DIR, 'e2e_4_photo_mode_1997.png'), timeout: 60000 });
  await page.keyboard.press('KeyV');
  await page.waitForTimeout(250);

  // 6. Simulate catch & check tangkap_capung_save_v1 persistence
  await page.evaluate(() => window.__GAME_DEBUG__.simulateCatch('merah', true));
  await page.waitForTimeout(200);
  const saveCheck = await page.evaluate(() => {
    const raw = localStorage.getItem('tangkap_capung_save_v1');
    return raw ? JSON.parse(raw) : null;
  });
  console.log('6. SAVE v1 CHECK:', JSON.stringify({
    version: saveCheck?.version,
    highScore: saveCheck?.highScore,
    merahDiscovered: saveCheck?.species?.merah?.discovered,
  }));
  if (saveCheck?.version !== 1 || !saveCheck?.species?.merah?.discovered) {
    throw new Error('localStorage tangkap_capung_save_v1 check failed');
  }

  // 7. End screen (Magrib) & Restart hygiene
  await page.evaluate(() => window.__GAME_DEBUG__.triggerMagribEnd());
  await page.waitForTimeout(350);
  const endCheck = await page.evaluate(() => ({
    endVisible: !document.getElementById('end-screen').classList.contains('hidden'),
    recordBadgeVisible: !document.getElementById('end-record-badge').classList.contains('hidden'),
    scoreText: document.getElementById('end-score')?.textContent,
  }));
  console.log('7. END SCREEN:', JSON.stringify(endCheck));
  if (!endCheck.endVisible) throw new Error('#end-screen did not appear');
  await page.screenshot({ path: path.join(OUT_DIR, 'e2e_5_end_screen.png'), timeout: 60000 });

  await page.evaluate(() => document.getElementById('btn-restart')?.click());
  await page.waitForTimeout(400);
  const afterRestart = await page.evaluate(() => ({
    score: document.getElementById('hud-score')?.textContent,
    clock: document.getElementById('hud-clock')?.textContent,
    endHidden: document.getElementById('end-screen').classList.contains('hidden'),
  }));
  console.log('8. AFTER RESTART:', JSON.stringify(afterRestart));
  if (afterRestart.score !== '0' || !afterRestart.endHidden) {
    throw new Error('Restart did not reset cleanly');
  }

  await context.close();
}

async function runMobileE2E(browser, errors, fails) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();

  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[Mobile] ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[Mobile pageerror] ${e.message}`));
  page.on('response', (r) => {
    if (r.status() >= 400) fails.push(`[Mobile] ${r.status()} ${r.url()}`);
  });

  await page.goto(URL, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForFunction(
    () => window.__GAME_DEBUG__?.getBounds?.().loadedModels >= 13,
    { timeout: 45000 },
  );
  await page.evaluate(() => document.getElementById('btn-start')?.click());
  await page.waitForTimeout(900);

  const mobileAudit = await page.evaluate(() => ({
    isTouchBody: document.body.classList.contains('is-touch'),
    joystickVisible: Boolean(document.getElementById('joystick-zone')?.offsetParent),
    lookZoneExists: Boolean(document.getElementById('touch-look-zone')),
    catchExists: Boolean(document.getElementById('touch-catch')),
    dipExists: Boolean(document.getElementById('touch-dip')),
    photoExists: Boolean(document.getElementById('touch-photo')),
  }));
  console.log('9. MOBILE 390x844 AUDIT:', JSON.stringify(mobileAudit));
  if (!mobileAudit.joystickVisible || !mobileAudit.lookZoneExists || !mobileAudit.catchExists) {
    throw new Error('Mobile dual-zone controls missing');
  }
  await page.screenshot({ path: path.join(OUT_DIR, 'e2e_6_mobile_touch.png'), timeout: 60000 });

  await context.close();
}

async function runForceLowLazyCheck(browser, errors, fails) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const requestedUrls = [];
  page.on('request', (req) => requestedUrls.push(req.url()));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[ForceLow] ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[ForceLow pageerror] ${e.message}`));
  page.on('response', (r) => {
    if (r.status() >= 400) fails.push(`[ForceLow] ${r.status()} ${r.url()}`);
  });

  await page.goto(`${URL}?forceLow=1`, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForFunction(
    () => window.__GAME_DEBUG__?.getBounds?.().loadedModels >= 13,
    { timeout: 45000 },
  );
  const lazyAudit = {
    fetchedN8AO: requestedUrls.some((u) => /postfx-n8ao|n8ao/i.test(u)),
    fetchedPostChunk: requestedUrls.some((u) => /postfx-core|\/assets\/build-/i.test(u)),
    quality: await page.evaluate(() => window.__GAME_DEBUG__.getBounds().quality),
    dpr: await page.evaluate(() => window.devicePixelRatio),
    closeSvgCount: await page.evaluate(() => document.querySelectorAll('svg.icon-close').length),
    hasViewfinderSvg: await page.evaluate(() => Boolean(document.querySelector('.photo-viewfinder-svg'))),
  };
  console.log('10. FORCE-LOW LAZY AUDIT:', JSON.stringify(lazyAudit));
  if (lazyAudit.fetchedN8AO || lazyAudit.fetchedPostChunk) {
    throw new Error('Lazy postprocessing/n8ao chunk was loaded in forceLow=1 mode!');
  }
  if (lazyAudit.quality !== 'low') {
    throw new Error(`Expected quality=low in forceLow=1, got ${lazyAudit.quality}`);
  }
  if (lazyAudit.closeSvgCount < 3) {
    throw new Error(`Expected >=3 inline SVG close icons, got ${lazyAudit.closeSvgCount}`);
  }
  await context.close();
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

  const errors = [];
  const fails = [];

  await runDesktopE2E(browser, errors, fails);
  await runMobileE2E(browser, errors, fails);
  await runForceLowLazyCheck(browser, errors, fails);

  console.log('CONSOLE ERRORS:', errors.length, errors);
  console.log('HTTP FAILURES:', fails.length, fails);

  await browser.close();
  if (errors.length > 0 || fails.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('QA FAILED:', err);
  process.exit(1);
});
