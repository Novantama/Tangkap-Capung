import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const OUT_DIR = 'C:\\Users\\USER\\.gemini\\antigravity\\brain\\8b25fd78-5e40-46bf-a1fa-30b259945a0b\\scratch';
const URL = 'http://127.0.0.1:4173/';

const REQUIRED_SKILLS = [
  'blender-export-pipelines',
  'blender-game-optimization',
  'blender-pbr-materials',
  'game-feel',
  'game-loop',
  'game-visuals',
  'level-design',
  'shader-programming',
  'threejs-aaa-graphics-builder',
  'threejs-aaa-vfx-builder',
  'threejs-animation',
  'threejs-asset-pipeline',
  'threejs-debug-profiler',
  'threejs-game-director',
  'threejs-game-ui-designer',
  'threejs-gameplay-systems',
  'threejs-lighting',
  'threejs-materials',
  'threejs-postprocessing',
  'threejs-qa-release',
  'threejs-shaders',
  'web-game-playtest',
];

function assert(cond, msg) {
  if (!cond) throw new Error(`AUDIT FAIL: ${msg}`);
}

async function runStaticAudit() {
  console.log('=== PART A: STATIC WORLD, SKILLS & ASSET AUDIT ===');

  // 1. Verify all 22 skills exist
  for (const s of REQUIRED_SKILLS) {
    const stat = await fs.stat(path.join('.agents', 'skills', s, 'SKILL.md'));
    assert(stat.size > 100, `Skill ${s}/SKILL.md missing or too small`);
  }
  console.log(`PASS Skills verified: ${REQUIRED_SKILLS.length}/22 present`);

  // 2. Verify sprite file exists and is non-empty
  const reedPath = path.join('public', 'assets', 'ultimate', 'sprites', '19_alang_alang_empang_alpha.png');
  const reedStat = await fs.stat(reedPath);
  assert(reedStat.size > 50_000, `Reed sprite unexpectedly small: ${reedStat.size}`);
  console.log(`PASS Sprite verified: 19_alang_alang_empang_alpha.png (${reedStat.size} B)`);

  // 3. Static building AABB overlap check against relocated props/trees
  const layoutRaw = await fs.readFile('src/config/mega/village-houses-layout.json', 'utf8');
  const layout = JSON.parse(layoutRaw);
  const boxes = layout.buildings.map((b) => {
    const [x, z] = b.posXZ;
    const rot = (b.yawDeg * Math.PI) / 180;
    const isWarung = b.role === 'warung';
    let w = 7.4;
    let d = 5.4;
    let td = 1.75;
    if (b.role === 'musholla_background') {
      w = 7.6; d = 7.0; td = 0;
    } else if (b.role === 'pos_ronda') {
      w = 3.1; d = 3.1; td = 0;
    } else if (isWarung) {
      w = 6.6; d = 4.8; td = 1.75;
    }
    const fwdOffset = b.role === 'rumah_warga' || isWarung ? td * 0.55 + (isWarung ? 0.25 : 0.08) : 0;
    const cx = x + Math.sin(rot) * fwdOffset;
    const cz = z + Math.cos(rot) * fwdOffset;
    const fullW = b.role === 'rumah_warga' || isWarung ? w + 0.45 : w;
    const fullD = b.role === 'rumah_warga' || isWarung ? d + td + (isWarung ? 0.85 : 0.45) : d;
    const cosR = Math.abs(Math.cos(rot));
    const sinR = Math.abs(Math.sin(rot));
    const effW = fullW * cosR + fullD * sinR;
    const effD = fullW * sinR + fullD * cosR;
    return {
      id: b.id,
      minX: cx - effW * 0.5,
      maxX: cx + effW * 0.5,
      minZ: cz - effD * 0.5,
      maxZ: cz + effD * 0.5,
    };
  });

  const props = [
    ['TREE_NANGKA', 12.2, -5.8, 1.4],
    ['STUMP', 9.8, -3.9, 0.52],
    ['BUCKET', 10.65, -4.35, 0.34],
    ['LINCAK_JAR', -5.2, -5.8, 0.75],
    ['SANDAL', -2.1, -1.65, 0.25],
    ['LANTERN', -0.25, -1.35, 0.24],
    ['BMX', 13.8, -9.6, 0.52],
    ['CLOTHES_MID', 12.75, -14.3, 0.8],
    ['UMBUL_1', -1.0, -15.6, 0.25],
    ['UMBUL_2', 1.7, -16.4, 0.25],
    ['UMBUL_3', -11.8, -10.2, 0.25],
    ['POLE_1', -11.4, -13.2, 0.26],
    ['POLE_2', 1.8, -13.6, 0.26],
    ['POLE_3', 13.2, -11.6, 0.26],
    ['POND_SIGN', -5.6, -0.7, 0.22],
    // Relocated banana clumps
    ['BANANA_0', 15.8, -3.6, 0.75],
    ['BANANA_1', 17.6, -1.2, 0.7],
    ['BANANA_2', 15.4, 1.8, 0.72],
    ['BANANA_3', 17.8, 4.4, 0.76],
    ['BANANA_4', 15.2, 6.8, 0.67],
    ['BANANA_5', 17.2, 9.6, 0.71],
    ['BANANA_6', 13.6, 11.4, 0.65],
    ['BANANA_7', 18.8, -6.4, 0.72],
    ['BANANA_8', 13.0, -17.8, 0.67],
    ['BANANA_9', -13.2, -23.8, 0.7],
    ['BANANA_10', -14.2, 15.6, 0.68],
    ['BANANA_11', 11.4, 14.2, 0.64],
    // Relocated rim trees
    ['RIM_0', -25.5, -23.5, 1.0],
    ['RIM_1', 22.8, -17.5, 1.0],
    ['RIM_2', 22.4, 4.5, 1.0],
    ['RIM_3', -1.5, -26.5, 1.0],
    ['RIM_4', 14.0, -24.5, 1.0],
    ['RIM_5', -28.8, 11.5, 1.0],
    ['RIM_6', 20.8, 13.8, 1.0],
  ];

  const overlaps = [];
  for (const [name, px, pz, pr] of props) {
    for (const b of boxes) {
      if (px >= b.minX - pr && px <= b.maxX + pr && pz >= b.minZ - pr && pz <= b.maxZ + pr) {
        overlaps.push(`${name}(${px},${pz}) overlaps ${b.id} [${b.minX.toFixed(1)}..${b.maxX.toFixed(1)}, ${b.minZ.toFixed(1)}..${b.maxZ.toFixed(1)}]`);
      }
    }
  }
  if (overlaps.length > 0) {
    for (const o of overlaps) console.log('  OVERLAP:', o);
  }
  assert(overlaps.length === 0, `Found ${overlaps.length} building overlaps`);
  console.log(`PASS Spatial overlaps: 0 across ${props.length} props/trees vs ${boxes.length} buildings`);
}

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const req = createRequire(import.meta.url);
    return req(process.env.PW_PATH);
  }
}

async function runBrowserAudit() {
  console.log('\n=== PART B: HEADLESS BROWSER PLAYTEST & 4-ANGLE VISUAL AUDIT ===');
  await fs.mkdir(OUT_DIR, { recursive: true });
  const pw = await loadPlaywright();
  const launchArgs = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const fallbackExe = path.join(
    process.env.LOCALAPPDATA || '',
    'ms-playwright',
    'chromium_headless_shell-1255',
    'chrome-headless-shell-win64',
    'chrome-headless-shell.exe',
  );
  let browser;
  try {
    browser = await pw.chromium.launch({ headless: true, args: launchArgs });
  } catch {
    browser = await pw.chromium.launch({ headless: true, executablePath: fallbackExe, args: launchArgs });
  }

  const errors = [];
  const httpFails = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();

    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('response', (r) => {
      if (r.status() >= 400) httpFails.push(`${r.status()} ${r.url()}`);
    });

    await page.goto(URL, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForFunction(
      () => window.__GAME_DEBUG__?.getBounds?.().loadedModels >= 13,
      { timeout: 45000 },
    );
    await page.waitForTimeout(800);

    // Start game
    await page.evaluate(() => document.getElementById('btn-start')?.click());
    await page.waitForTimeout(600);

    // Check HUD TOPLES starts at '0' (not lifetime 6/6)
    const startHud = await page.evaluate(() => ({
      score: document.getElementById('hud-score')?.textContent?.trim(),
      toples: document.getElementById('hud-species')?.textContent?.trim(),
      metrics: window.__GAME_DEBUG__.getAuditMetrics(),
    }));
    console.log('HUD START:', JSON.stringify(startHud));
    assert(startHud.score === '0', `Expected start score '0', got '${startHud.score}'`);
    assert(startHud.toples === '0', `Expected start TOPLES '0', got '${startHud.toples}'`);

    // Set dusk time (17:40, porch lights & halos ON!)
    await page.evaluate(() => window.__GAME_DEBUG__.setDayProgress(0.84));
    await page.waitForTimeout(300);

    // Angle 1: Rumah 01 (no banana on porch, no yellow window boxes!)
    await page.evaluate(() => {
      window.__GAME_DEBUG__.tryMovePlayer(-14.5, -8.5);
      window.__GAME_DEBUG__.setCamera(-13.8, 2.5, -5.2, -17.5, 1.8, -15.5);
    });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(OUT_DIR, 'audit_1_rumah01.png'), timeout: 60000 });
    console.log('CAPTURE audit_1_rumah01.png');

    // Angle 2: Warung Bu Siti (no yellow boxes, no green poles blocking counter, clothesline tucked right!)
    await page.evaluate(() => {
      window.__GAME_DEBUG__.tryMovePlayer(6.5, -10.5);
      window.__GAME_DEBUG__.setCamera(6.5, 2.4, -7.0, 7.2, 1.8, -17.5);
    });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(OUT_DIR, 'audit_2_warung_siti.png'), timeout: 60000 });
    console.log('CAPTURE audit_2_warung_siti.png');

    // Collision Check: Warung counter solid push-out
    const warungPush = await page.evaluate(() => window.__GAME_DEBUG__.tryMovePlayer(7.0, -14.2));
    console.log('WARUNG COLLISION CHECK (7.0, -14.2) ->', JSON.stringify(warungPush));
    assert(warungPush.z > -12.6, `Player clipped inside Warung counter/terrace: z=${warungPush.z}`);

    // Collision Check: Lincak bench solid push-out
    const lincakPush = await page.evaluate(() => window.__GAME_DEBUG__.tryMovePlayer(-5.2, -5.8));
    console.log('LINCAK COLLISION CHECK (-5.2, -5.8) ->', JSON.stringify(lincakPush));
    const lincakDist = Math.hypot(lincakPush.x - -5.2, lincakPush.z - -5.8);
    assert(lincakDist >= 0.45, `Player clipped inside Lincak bench: dist=${lincakDist.toFixed(2)}`);

    // Collision Check: Tree stump solid push-out
    const stumpPush = await page.evaluate(() => window.__GAME_DEBUG__.tryMovePlayer(9.8, -3.9));
    const stumpDist = Math.hypot(stumpPush.x - 9.8, stumpPush.z - -3.9);
    console.log('STUMP COLLISION CHECK (9.8, -3.9) ->', JSON.stringify(stumpPush), `dist=${stumpDist.toFixed(2)}`);
    assert(stumpDist >= 0.78, `Player clipped inside stump: dist=${stumpDist.toFixed(2)}`);

    // Angle 3: Jackfruit tree & stump (player pushed out cleanly, no banner clipping behind trunk!)
    await page.evaluate(() => {
      window.__GAME_DEBUG__.setCamera(8.4, 2.5, -0.5, 11.8, 1.8, -6.5);
    });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(OUT_DIR, 'audit_3_nangka_stump.png'), timeout: 60000 });
    console.log('CAPTURE audit_3_nangka_stump.png');

    // Angle 5: Close-up hero shot of the sculpted organic Jackfruit Tree
    await page.evaluate(() => {
      window.__GAME_DEBUG__.setCamera(8.6, 2.3, -2.2, 12.2, 2.4, -5.8);
    });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(OUT_DIR, 'audit_5_pohon_nangka_hero.png'), timeout: 60000 });
    console.log('CAPTURE audit_5_pohon_nangka_hero.png');

    // Angle 4: Pond edge reeds (rooted on bank, zero white sticker halo, no red hibiscus in pond!)
    await page.evaluate(() => {
      window.__GAME_DEBUG__.tryMovePlayer(-6.8, 0.2);
      window.__GAME_DEBUG__.setCamera(-5.2, 2.3, -2.5, -7.2, 0.4, 4.8);
    });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(OUT_DIR, 'audit_4_pond_reeds.png'), timeout: 60000 });
    console.log('CAPTURE audit_4_pond_reeds.png');

    // Bridge handrail lateral clamp check
    const bridgeStep1 = await page.evaluate(() => window.__GAME_DEBUG__.tryMovePlayer(-0.9, 2.0));
    const bridgeStep2 = await page.evaluate(() => window.__GAME_DEBUG__.tryMovePlayer(-1.85, 2.0));
    console.log('BRIDGE CLAMP CHECK:', JSON.stringify({ step1: bridgeStep1, step2: bridgeStep2 }));
    assert(bridgeStep2.x > -1.75, `Bridge handrail clamp failed: x=${bridgeStep2.x}`);

    // Catch simulation increments HUD TOPLES from 0 -> 1
    await page.evaluate(() => window.__GAME_DEBUG__.simulateCatch('merah', true));
    await page.waitForTimeout(200);
    const afterCatchToples = await page.evaluate(() => document.getElementById('hud-species')?.textContent?.trim());
    console.log('AFTER CATCH TOPLES:', afterCatchToples);
    assert(afterCatchToples === '1', `Expected TOPLES '1' after catch, got '${afterCatchToples}'`);

    const finalMetrics = await page.evaluate(() => window.__GAME_DEBUG__.getAuditMetrics());
    console.log('FINAL METRICS:', JSON.stringify(finalMetrics));
    assert(finalMetrics.drawCalls < 360, `Draw calls over budget: ${finalMetrics.drawCalls}`);

    assert(errors.length === 0, `Console/page errors: ${errors.join(' | ')}`);
    assert(httpFails.length === 0, `HTTP failures: ${httpFails.join(' | ')}`);

    console.log('\nALL GAME AUDIT CHECKS PASSED (0 errors, 0 HTTP fails, 0 overlaps).');
    await context.close();
  } finally {
    await browser.close();
  }
}

await runStaticAudit();
await runBrowserAudit();
