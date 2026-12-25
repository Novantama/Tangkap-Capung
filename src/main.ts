import './style.css';
import { GameEngine } from './game/GameEngine';
import type { CatchPopupPayload } from './game/SessionController';
import { getOptionalEl, getRequiredEl, installGlobalErrorBoundary } from './game/kit/domSafe';
import { getDiscoveredCount, loadSave, writeSave, type SaveDataV1 } from './game/SaveStore';
import { downloadEndCard } from './game/ShareCard';
import {
  SPECIES_LIST,
  UPGRADE_LIST,
  type GraphicsQuality,
  type HudSnapshot,
  type SpeciesDefinition,
  type UpgradeId,
} from './game/types';
import { assetUrl, checkWebGLSupport } from './game/WebGLPreflight';

document.documentElement.style.setProperty(
  '--kit-buku-pattern',
  `url("${assetUrl('assets/kit/buku-catatan-pattern.svg')}")`,
);

const canvas = getRequiredEl<HTMLCanvasElement>('game-canvas');
const startScreen = getRequiredEl('start-screen');
const hud = getRequiredEl('hud');
const bookModal = getRequiredEl('book-modal');
const shopModal = getOptionalEl('shop-modal');
const pauseModal = getRequiredEl('pause-modal');
const feverVignette = getOptionalEl('fever-vignette');
const photoOverlay = getRequiredEl('photo-overlay');
const endScreen = getRequiredEl('end-screen');
const debugPanel = getRequiredEl('debug-panel');
const toastContainer = getRequiredEl('toast-container');
const floatingLayer = getRequiredEl('floating-score-layer');
const actionPrompt = getRequiredEl('action-prompt');
const contextLostBanner = getRequiredEl('context-lost-banner');

const startLoading = getRequiredEl('start-loading');
const startLoadingFill = getRequiredEl<HTMLElement>('start-loading-fill');
const startLoadingText = getRequiredEl('start-loading-text');
const webglCaveatBanner = getOptionalEl('webgl-caveat-banner');
const webglCaveatText = getOptionalEl('webgl-caveat-text');
const webglErrorPanel = getRequiredEl('webgl-error-panel');
const webglErrorText = getRequiredEl('webgl-error-text');
const btnStart = getRequiredEl<HTMLButtonElement>('btn-start');
const startHighScore = getRequiredEl('start-high-score');
const startSpeciesCount = getRequiredEl('start-species-count');
const startCoins = getOptionalEl('start-coins');
const startBtnAudio = getRequiredEl('start-btn-audio');
const startSelectQuality = getRequiredEl<HTMLSelectElement>('start-select-quality');

const elScore = getRequiredEl('hud-score');
const elCoins = getOptionalEl('hud-coins');
const elComboBlock = getRequiredEl('hud-combo-block');
const elComboDivider = getRequiredEl('hud-combo-divider');
const elCombo = getRequiredEl('hud-combo');
const elComboFill = getOptionalEl<HTMLElement>('hud-combo-fill');
const elSpecies = getRequiredEl('hud-species');
const elTimePanel = getOptionalEl('hud-time-panel');
const elTimePhase = getRequiredEl('hud-time-phase');
const elClock = getRequiredEl('hud-clock');
const elTimeFill = getRequiredEl<HTMLElement>('hud-time-fill');
const elFeverLabel = getOptionalEl('hud-fever-label');
const elFeverFill = getOptionalEl<HTMLElement>('hud-fever-fill');
const elCompass = getOptionalEl('hud-compass');
const elCompassArrow = getOptionalEl<HTMLElement>('hud-compass-arrow');
const elCompassText = getOptionalEl('hud-compass-text');
const elBuffPill = getOptionalEl('hud-buff-pill');
const elBuffText = getOptionalEl('hud-buff-text');
const elLungePill = getOptionalEl('hud-lunge-pill');
const elTouchLunge = getOptionalEl('touch-lunge');
const elQuest = getRequiredEl('hud-quest');
const elStance = getRequiredEl('hud-stance');
const elNoiseFill = getRequiredEl<HTMLElement>('hud-noise-fill');
const elSapLabel = getRequiredEl('hud-sap-label');
const elSapDrops = getRequiredEl('hud-sap-drops');
const elHintBar = getRequiredEl('hud-hint-bar');
const elTouchDip = getRequiredEl('touch-dip');
const elBookGrid = getRequiredEl('book-grid');

const elDbgFps = getRequiredEl('dbg-fps');
const elDbgQuality = getRequiredEl('dbg-quality');
const elDbgModels = getRequiredEl('dbg-models');
const elDbgCalls = getRequiredEl('dbg-calls');
const elDbgTris = getRequiredEl('dbg-tris');
const elDbgDpr = getRequiredEl('dbg-dpr');
const elDbgBugs = getRequiredEl('dbg-bugs');
const elFocusWrap = getRequiredEl('focus-ring-wrap');
const elFocusInner = getRequiredEl<HTMLElement>('focus-ring-inner');
const elFocusLabel = getRequiredEl('focus-ring-label');
const elAimReticle = getOptionalEl('aim-reticle');
const elAimReticleTag = getOptionalEl('aim-reticle-tag');

// Pause modal settings inputs
const optBgm = getRequiredEl<HTMLInputElement>('opt-bgm');
const optBgmVal = getRequiredEl('opt-bgm-val');
const optSfx = getRequiredEl<HTMLInputElement>('opt-sfx');
const optSfxVal = getRequiredEl('opt-sfx-val');
const optMute = getRequiredEl<HTMLInputElement>('opt-mute');
const optQuality = getRequiredEl<HTMLSelectElement>('opt-quality');
const optBloom = getRequiredEl<HTMLInputElement>('opt-bloom');
const optSens = getRequiredEl<HTMLInputElement>('opt-sens');
const optSensVal = getRequiredEl('opt-sens-val');
const optInvertY = getRequiredEl<HTMLInputElement>('opt-invert-y');
const optShowHints = getRequiredEl<HTMLInputElement>('opt-show-hints');
const optReduceShake = getOptionalEl<HTMLInputElement>('opt-reduce-shake');

let engine: GameEngine | null = null;
const fallbackSave: SaveDataV1 = loadSave();
let bookOpen = false;
let shopOpen = false;
let bookTab: 'collection' | 'dictionary' = 'collection';
let bookRegion = 'all';
let bookSearch = '';
let pauseOpen = false;
let photoModeActive = false;
let lastSnapshot: HudSnapshot | null = null;
let hintFadeTimer: number | null = null;
let catchPopupTimer: number | null = null;
let catchPopupHideTimer: number | null = null;
let lastCaughtSpeciesName = '';
let downloadFeedbackTimer: number | null = null;

function refreshEndCoinsLine(roundCoinsOverride?: number): void {
  const endCoinsLine = getOptionalEl('end-coins-line');
  if (!endCoinsLine) return;
  const roundCoins = roundCoinsOverride ?? lastSnapshot?.roundCoins ?? 0;
  const totalCoins = getActiveSave().coins;
  endCoinsLine.textContent = `💰 Koin Sore Ini: +Rp ${roundCoins.toLocaleString('id-ID')} • Tabungan: Rp ${totalCoins.toLocaleString('id-ID')}`;
}

function hideCatchPopup(): void {
  const el = getOptionalEl('catch-popup');
  if (!el) return;
  if (catchPopupTimer !== null) {
    window.clearTimeout(catchPopupTimer);
    catchPopupTimer = null;
  }
  if (catchPopupHideTimer !== null) {
    window.clearTimeout(catchPopupHideTimer);
    catchPopupHideTimer = null;
  }
  el.classList.add('closing');
  catchPopupHideTimer = window.setTimeout(() => {
    el.classList.add('hidden');
    el.classList.remove('closing');
    catchPopupHideTimer = null;
  }, 220);
}

function showCatchPopup(payload: CatchPopupPayload): void {
  const el = getOptionalEl<HTMLElement>('catch-popup');
  const artEl = getOptionalEl('catch-popup-art');
  const badgeEl = getOptionalEl('catch-popup-badge');
  const rarityEl = getOptionalEl('catch-popup-rarity');
  const pointsEl = getOptionalEl('catch-popup-points');
  const nameEl = getOptionalEl('catch-popup-name');
  const sciEl = getOptionalEl('catch-popup-sci');
  const metaEl = getOptionalEl('catch-popup-meta');
  const factEl = getOptionalEl('catch-popup-fact');
  if (!el || !artEl || !badgeEl || !rarityEl || !pointsEl || !nameEl || !sciEl || !metaEl || !factEl) {
    return;
  }

  if (catchPopupTimer !== null) window.clearTimeout(catchPopupTimer);
  if (catchPopupHideTimer !== null) window.clearTimeout(catchPopupHideTimer);

  const sp = payload.species;
  lastCaughtSpeciesName = sp.name;
  el.style.setProperty('--popup-accent', sp.swatchCss);
  el.classList.remove('hidden', 'closing', 'new-species', 'legendary');
  if (sp.rarityLabel === 'Legendaris') el.classList.add('legendary');
  else if (payload.isNewSpecies) el.classList.add('new-species');

  artEl.innerHTML = makeDragonflySvgBadge(sp, false);
  badgeEl.textContent = payload.isGolden
    ? '✨ CAPUNG EMAS x3!'
    : payload.isNewSpecies
      ? '✨ SPESIES BARU!'
      : payload.isPerfect
        ? '🌟 SEMPURNA!'
        : payload.isAerial
          ? '✈️ TANGKAP UDARA!'
          : '🎯 TERTANGKAP!';
  rarityEl.textContent = sp.rarityLabel;
  pointsEl.textContent = `+${payload.points}${payload.combo >= 2 ? ` x${payload.combo}` : ''} • +Rp${payload.coinsEarned}`;
  nameEl.textContent = sp.name;
  sciEl.textContent = sp.scientificName;
  metaEl.textContent = `🌍 ${sp.worldRegion} • 📏 ${sp.wingspanCm} • Koleksi ${payload.discoveredCount}/${payload.totalSpeciesCount}`;
  factEl.textContent = `💡 ${sp.funFact}`;

  // Restart subtle pop-in animation on back-to-back combo catches
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';

  catchPopupTimer = window.setTimeout(() => {
    hideCatchPopup();
  }, 4000);
}

function showToast(text: string, variant: 'normal' | 'rainbow' | 'warn' = 'normal'): void {
  const maxToasts = document.body.classList.contains('is-touch') ? 1 : 2;
  while (toastContainer.children.length >= maxToasts) {
    toastContainer.firstElementChild?.remove();
  }
  const el = document.createElement('div');
  el.className = `toast ${variant === 'normal' ? '' : variant}`.trim();
  el.textContent = text;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 2400);
}

function showFloatingScore(
  text: string,
  screenX: number,
  screenY: number,
  variant: 'normal' | 'perfect' | 'rainbow',
): void {
  const el = document.createElement('div');
  el.className = `floating-score ${variant}`;
  el.textContent = text;
  el.style.left = `${screenX}px`;
  el.style.top = `${screenY}px`;
  floatingLayer.appendChild(el);
  setTimeout(() => el.remove(), 1050);
}

function getActiveSave(): SaveDataV1 {
  return engine ? engine.getSaveData() : fallbackSave;
}

function refreshStartBadges(): void {
  const s = getActiveSave();
  startHighScore.textContent = s.highScore.toLocaleString('id-ID');
  startSpeciesCount.textContent = `${getDiscoveredCount(s)}/${SPECIES_LIST.length}`;
  if (startCoins) startCoins.textContent = `Rp ${s.coins.toLocaleString('id-ID')}`;
  startBtnAudio.textContent = s.settings.muted ? '🔇 Bisu' : '🔊 Suara';
  startSelectQuality.value = s.settings.quality;
}

function renderShop(): void {
  const grid = getOptionalEl('shop-grid');
  const wallet = getOptionalEl('shop-coins');
  if (!grid) return;
  const save = getActiveSave();
  if (wallet) wallet.textContent = `Rp ${save.coins.toLocaleString('id-ID')}`;

  grid.innerHTML = '';
  for (const item of UPGRADE_LIST) {
    const lv = save.upgrades[item.id] ?? 0;
    const isMax = lv >= item.maxLevel;
    const cost = isMax ? 0 : item.costs[lv];
    const canAfford = !isMax && save.coins >= cost;
    const pips = Array.from({ length: item.maxLevel }, (_, idx) =>
      `<span class="shop-pip ${idx < lv ? 'filled' : ''}"></span>`,
    ).join('');

    const card = document.createElement('div');
    card.className = `shop-item ${isMax ? 'maxed' : ''}`;
    card.innerHTML = `
      <div class="shop-item-head">
        <span class="shop-item-icon">${item.icon}</span>
        <div>
          <div class="shop-item-name">${item.name}</div>
          <div class="shop-pips">${pips}<span class="shop-lv-text">Lv ${lv}/${item.maxLevel}</span></div>
        </div>
      </div>
      <div class="shop-item-desc">${item.desc}</div>
      <button type="button" class="shop-buy-btn ${isMax ? 'is-max' : ''}" data-upgrade-id="${item.id}" ${isMax || !canAfford ? 'disabled' : ''}>
        ${isMax ? '✅ MAKSIMAL' : `Beli • Rp ${cost.toLocaleString('id-ID')}`}
      </button>
    `;
    const btn = card.querySelector<HTMLButtonElement>('.shop-buy-btn');
    btn?.addEventListener('click', () => {
      if (!engine) return;
      const res = engine.buyUpgrade(item.id as UpgradeId);
      if (res.ok) {
        showToast(`${item.icon} ${item.name} naik ke Level ${res.newLevel}!`, 'rainbow');
        renderShop();
        refreshStartBadges();
        refreshEndCoinsLine();
      } else if (res.reason) {
        showToast(res.reason, 'warn');
      }
    });
    grid.appendChild(card);
  }
}

function toggleShop(force?: boolean): void {
  if (!shopModal) return;
  const next = force !== undefined ? force : !shopOpen;
  shopOpen = next;
  if (shopOpen) {
    if (bookOpen) toggleBook(false);
    if (pauseOpen) togglePause(false);
    renderShop();
  }
  shopModal.classList.toggle('hidden', !shopOpen);
  if (startScreen.classList.contains('hidden') && endScreen.classList.contains('hidden')) {
    engine?.setPaused(shopOpen || bookOpen || pauseOpen);
  }
}

function syncSettingsUI(): void {
  const s = getActiveSave().settings;
  optBgm.value = String(Math.round(s.bgmVolume * 100));
  optBgmVal.textContent = `${Math.round(s.bgmVolume * 100)}%`;
  optSfx.value = String(Math.round(s.sfxVolume * 100));
  optSfxVal.textContent = `${Math.round(s.sfxVolume * 100)}%`;
  optMute.checked = s.muted;
  optQuality.value = s.quality;
  optBloom.checked = s.bloom;
  optSens.value = String(Math.round(s.sensitivity * 100));
  optSensVal.textContent = `${s.sensitivity.toFixed(1)}x`;
  optInvertY.checked = s.invertY;
  optShowHints.checked = s.showHints;
  if (optReduceShake) optReduceShake.checked = Boolean(s.reduceShake);
  startBtnAudio.textContent = s.muted ? '🔇 Bisu' : '🔊 Suara';
  startSelectQuality.value = s.quality;
}

function setControlTab(device: 'keyboard' | 'touch' | 'gamepad'): void {
  document.querySelectorAll('.ctrl-tab').forEach((btn) => {
    btn.classList.toggle('active', (btn as HTMLElement).dataset.ctrlTab === device);
  });
  getOptionalEl('ctrl-panel-keyboard')?.classList.toggle('hidden', device !== 'keyboard');
  getOptionalEl('ctrl-panel-touch')?.classList.toggle('hidden', device !== 'touch');
  getOptionalEl('ctrl-panel-gamepad')?.classList.toggle('hidden', device !== 'gamepad');
}

function toHexCss(colorNum: number): string {
  return `#${colorNum.toString(16).padStart(6, '0')}`;
}

function makeDragonflySvgBadge(sp: SpeciesDefinition, locked: boolean): string {
  const body = locked ? '#6b5b4a' : toHexCss(sp.bodyColor);
  const accent = locked ? '#8b7a68' : toHexCss(sp.accentColor);
  const wing = locked ? 'rgba(139,122,104,0.30)' : toHexCss(sp.wingColor);
  const stroke = locked ? '#524638' : '#181410';
  const vein = locked ? 'rgba(82,70,56,0.45)' : 'rgba(24,20,16,0.58)';
  const eyeFill = locked ? '#4a3f34' : '#1b1d24';
  return `
    <svg class="species-svg-icon ${locked ? 'is-locked' : ''}" viewBox="0 0 120 68" width="52" height="30" aria-hidden="true">
      <!-- Forewings (slender, costal nodus & pterostigma) -->
      <path d="M56,22 C44,12 19,10 6,17 C2,19 3,25 10,27 C24,30 42,27 56,25 Z" fill="${wing}" fill-opacity="0.72" stroke="${stroke}" stroke-width="1.2"/>
      <path d="M64,22 C76,12 101,10 114,17 C118,19 117,25 110,27 C96,30 78,27 64,25 Z" fill="${wing}" fill-opacity="0.72" stroke="${stroke}" stroke-width="1.2"/>
      <!-- Hindwings (broader anal loop) -->
      <path d="M56,26 C42,25 19,28 10,36 C8,38 12,43 22,42 C38,41 50,35 56,30 Z" fill="${wing}" fill-opacity="0.65" stroke="${stroke}" stroke-width="1.1"/>
      <path d="M64,26 C78,25 101,28 110,36 C112,38 108,43 98,42 C82,41 70,35 64,30 Z" fill="${wing}" fill-opacity="0.65" stroke="${stroke}" stroke-width="1.1"/>
      <!-- Crisp polygonal venation lines -->
      <g stroke="${vein}" stroke-width="0.65" fill="none">
        <path d="M55,22 L9,19 M44,16 L38,26 M32,14 L27,27 M21,15 L18,26 M52,26 L14,35 M40,29 L33,40 M28,31 L22,41"/>
        <path d="M65,22 L111,19 M76,16 L82,26 M88,14 L93,27 M99,15 L102,26 M68,26 L106,35 M80,29 L87,40 M92,31 L98,41"/>
      </g>
      <!-- Pterostigma wingtip cells -->
      <rect x="13" y="14.5" width="7" height="2.4" rx="1" transform="rotate(-8 16.5 15.7)" fill="${locked ? '#574a3b' : '#5c3312'}" opacity="0.9"/>
      <rect x="100" y="14.5" width="7" height="2.4" rx="1" transform="rotate(8 103.5 15.7)" fill="${locked ? '#574a3b' : '#5c3312'}" opacity="0.9"/>
      <!-- 6 slender raptorial legs tucked forward -->
      <g stroke="${stroke}" stroke-width="1.0" fill="none" stroke-linecap="round">
        <path d="M56,21 L49,17 L47,12 M56,24 L46,24 L43,21 M56,27 L48,31 L46,36"/>
        <path d="M64,21 L71,17 L73,12 M64,24 L74,24 L77,21 M64,27 L72,31 L74,36"/>
      </g>
      <!-- 10-segment tapered abdomen + terminal cerci claspers -->
      <path d="M57.6,29 L62.4,29 L61.7,59 L60,62.5 L58.3,59 Z" fill="${body}" stroke="${stroke}" stroke-width="0.9"/>
      <g stroke="${stroke}" stroke-width="0.7" opacity="0.72">
        <line x1="57.7" y1="33" x2="62.3" y2="33"/>
        <line x1="57.8" y1="37" x2="62.2" y2="37"/>
        <line x1="57.9" y1="41" x2="62.1" y2="41"/>
        <line x1="58.0" y1="45" x2="62.0" y2="45"/>
        <line x1="58.1" y1="49" x2="61.9" y2="49"/>
        <line x1="58.2" y1="53" x2="61.8" y2="53"/>
        <line x1="58.3" y1="57" x2="61.7" y2="57"/>
      </g>
      <path d="M59,61 L57.2,65.5 M61,61 L62.8,65.5" stroke="${stroke}" stroke-width="1.0" stroke-linecap="round"/>
      <!-- Muscular synthorax & prothorax -->
      <ellipse cx="60" cy="23.5" rx="4.4" ry="6.2" fill="${accent}" stroke="${stroke}" stroke-width="1.0"/>
      <path d="M57.5,20 L60,23 L62.5,20" stroke="${stroke}" stroke-width="0.7" fill="none" opacity="0.55"/>
      <!-- Wrap-around compound eyes & labrum -->
      <ellipse cx="60" cy="14.5" rx="3.2" ry="2.2" fill="${accent}" stroke="${stroke}" stroke-width="0.8"/>
      <ellipse cx="57.5" cy="15.0" rx="2.9" ry="3.3" fill="${eyeFill}" stroke="${stroke}" stroke-width="0.8"/>
      <ellipse cx="62.5" cy="15.0" rx="2.9" ry="3.3" fill="${eyeFill}" stroke="${stroke}" stroke-width="0.8"/>
      <circle cx="56.8" cy="13.8" r="0.9" fill="#fff" opacity="0.5"/>
      <circle cx="63.2" cy="13.8" r="0.9" fill="#fff" opacity="0.5"/>
    </svg>
  `.trim();
}

function renderBook(): void {
  const save = getActiveSave();
  const discoveredTotal = getDiscoveredCount(save);
  const totalSpecies = SPECIES_LIST.length;
  const pct = totalSpecies > 0 ? Math.round((discoveredTotal / totalSpecies) * 100) : 0;

  const progressText = getOptionalEl('book-progress-text');
  const progressFill = getOptionalEl<HTMLElement>('book-progress-fill');
  if (progressText) {
    progressText.textContent = `Terkoleksi: ${discoveredTotal}/${totalSpecies} Spesies (${pct}%)`;
  }
  if (progressFill) progressFill.style.width = `${pct}%`;

  document.querySelectorAll('.book-tab').forEach((btn) => {
    btn.classList.toggle('active', (btn as HTMLElement).dataset.bookTab === bookTab);
  });
  document.querySelectorAll('.book-filter-chip').forEach((btn) => {
    btn.classList.toggle('active', (btn as HTMLElement).dataset.bookRegion === bookRegion);
  });

  const q = bookSearch.trim().toLowerCase();
  const filtered = SPECIES_LIST.filter((sp) => {
    if (bookRegion !== 'all' && sp.regionGroup !== bookRegion) return false;
    if (!q) return true;
    const hay = `${sp.name} ${sp.englishName} ${sp.scientificName} ${sp.family} ${sp.worldRegion} ${sp.habitat} ${sp.nickname}`.toLowerCase();
    return hay.includes(q);
  });

  elBookGrid.innerHTML = '';
  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'book-empty';
    empty.textContent = 'Tidak ada spesies capung yang cocok dengan pencarianmu.';
    elBookGrid.appendChild(empty);
    return;
  }

  for (const sp of filtered) {
    const entry = save.species[sp.id];
    const count = entry?.count ?? 0;
    const discovered = Boolean(entry?.discovered || count > 0);
    const isDictionary = bookTab === 'dictionary';
    const card = document.createElement('div');
    card.className = `species-card ${!isDictionary && !discovered ? 'locked' : ''}`;

    if (isDictionary) {
      card.innerHTML = `
        <div class="species-head">
          <div class="species-title-wrap">
            ${makeDragonflySvgBadge(sp, false)}
            <div>
              <div class="species-name">${sp.name}</div>
              <div class="species-sci">${sp.scientificName}</div>
            </div>
          </div>
          <span class="species-status-pill ${discovered ? 'caught' : 'missing'}">
            ${discovered ? `✅ ×${count}` : '📌 Belum'}
          </span>
        </div>
        <div class="species-tags">
          <span class="species-tag">${sp.family}</span>
          <span class="species-tag">📏 ${sp.wingspanCm}</span>
          <span class="species-tag">${sp.rarityLabel}</span>
        </div>
        <div class="species-meta">🌍 ${sp.worldRegion} • ${sp.englishName}</div>
        <div class="species-desc">${sp.behaviorDesc}</div>
        <div class="species-fact">💡 ${sp.funFact}</div>
        ${discovered ? '' : `<div class="species-clue">🎯 Lokasi di Kampung: ${sp.clueText} (${sp.timeWindowLabel})</div>`}
      `;
    } else if (discovered) {
      card.innerHTML = `
        <div class="species-head">
          <div class="species-title-wrap">
            ${makeDragonflySvgBadge(sp, false)}
            <div>
              <div class="species-name">${sp.name}</div>
              <div class="species-sci">${sp.scientificName}</div>
            </div>
          </div>
          <span class="species-count">×${count}</span>
        </div>
        <div class="species-tags">
          <span class="species-tag">${sp.family}</span>
          <span class="species-tag">📏 ${sp.wingspanCm}</span>
          <span class="species-tag">+${sp.points} poin</span>
        </div>
        <div class="species-meta">🌍 ${sp.worldRegion}${entry?.bestQuality ? ` • Terbaik: ${entry.bestQuality}` : ''}</div>
        <div class="species-desc">${sp.note1997 || sp.behaviorDesc}</div>
        <div class="species-fact">💡 ${sp.funFact}</div>
      `;
    } else {
      card.innerHTML = `
        <div class="species-head">
          <div class="species-title-wrap">
            ${makeDragonflySvgBadge(sp, true)}
            <div>
              <div class="species-name">Siluet Misterius</div>
              <div class="species-sci">${sp.family} • ${sp.rarityLabel}</div>
            </div>
          </div>
          <span class="species-count">${sp.rarityLabel}</span>
        </div>
        <div class="species-meta">Jam ideal: ${sp.timeWindowLabel} • ${sp.worldRegion}</div>
        <div class="species-desc">${sp.clueText}</div>
      `;
    }

    elBookGrid.appendChild(card);
  }
}

function scheduleHintFade(): void {
  if (hintFadeTimer !== null) {
    window.clearTimeout(hintFadeTimer);
    hintFadeTimer = null;
  }
  const showHints = getActiveSave().settings.showHints;
  elHintBar.classList.toggle('hidden', !showHints);
  elHintBar.classList.remove('faded');
  const joyLabel = document.querySelector('.joystick-label');
  joyLabel?.classList.remove('faded');
  if (showHints) {
    hintFadeTimer = window.setTimeout(() => {
      elHintBar.classList.add('faded');
      joyLabel?.classList.add('faded');
    }, 10000);
  } else {
    joyLabel?.classList.add('faded');
  }
}

function renderHud(snap: HudSnapshot): void {
  lastSnapshot = snap;
  elScore.textContent = snap.score.toLocaleString('id-ID');
  if (elCoins) elCoins.textContent = `Rp ${snap.coins.toLocaleString('id-ID')}`;

  const showCombo = snap.combo >= 2;
  elComboBlock.classList.toggle('hidden', !showCombo);
  elComboDivider.classList.toggle('hidden', !showCombo);
  elCombo.textContent = `x${snap.combo}`;
  if (elComboFill) {
    elComboFill.style.width = `${Math.round(snap.comboProgress * 100)}%`;
    elComboFill.classList.toggle('urgent', snap.comboProgress > 0 && snap.comboProgress < 0.3);
  }

  elSpecies.textContent = String(snap.totalCaught);

  elTimePhase.textContent = snap.phaseLabel;
  elClock.textContent = snap.clockText;
  elTimeFill.style.width = `${(snap.dayProgress * 100).toFixed(1)}%`;
  elQuest.textContent = snap.questText;

  // Fever Meter & Vignette
  const feverPct = Math.round((snap.feverActive ? snap.feverProgress : snap.feverMeter) * 100);
  if (elFeverFill) {
    elFeverFill.style.width = `${feverPct}%`;
    elFeverFill.classList.toggle('is-fever', snap.feverActive);
  }
  if (elFeverLabel) {
    elFeverLabel.textContent = snap.feverActive ? '🔥 DEMAM x2 AKTIF!' : `🔥 Demam ${feverPct}%`;
  }
  elTimePanel?.classList.toggle('is-fever', snap.feverActive);
  feverVignette?.classList.toggle('hidden', !snap.feverActive || photoModeActive);

  // Live Compass for Golden Bounty / Pasar Jajanan Pickup
  if (elCompass && elCompassArrow && elCompassText) {
    if (snap.compassTarget && !photoModeActive) {
      elCompass.classList.remove('hidden', 'kind-golden', 'kind-snack');
      elCompass.classList.add(snap.compassTarget.kind === 'golden' ? 'kind-golden' : 'kind-snack');
      elCompassArrow.style.transform = `rotate(${Math.round(snap.compassTarget.angleDeg)}deg)`;
      elCompassText.textContent = `${snap.compassTarget.icon} ${snap.compassTarget.label} • ${snap.compassTarget.distance}m`;
    } else {
      elCompass.classList.add('hidden');
    }
  }

  // Active Pasar Buff Pill
  if (elBuffPill && elBuffText) {
    if (snap.activeBuff && !photoModeActive) {
      elBuffPill.classList.remove('hidden');
      elBuffText.textContent = `${snap.activeBuff.icon} ${snap.activeBuff.label} • ${Math.ceil(snap.activeBuff.timeLeft)}d`;
    } else {
      elBuffPill.classList.add('hidden');
    }
  }

  // Lunge Dash readiness pill & touch button
  const lungeReady = snap.lungeCooldownRatio <= 0.01;
  if (elLungePill) {
    elLungePill.classList.toggle('ready', lungeReady);
    elLungePill.textContent = lungeReady
      ? '⚡ Sergap [X] Siap'
      : `⚡ Sergap ${Math.round((1 - snap.lungeCooldownRatio) * 100)}%`;
  }
  if (elTouchLunge) {
    elTouchLunge.classList.toggle('glow-active', lungeReady);
    elTouchLunge.classList.toggle('cooling', !lungeReady);
  }

  elStance.className = `stance-badge ${snap.stance}`;
  if (snap.stance === 'crouch') {
    elStance.textContent = '🤫 Mengendap';
  } else if (snap.stance === 'run') {
    elStance.textContent = '🏃 Lari (Berisik!)';
  } else {
    elStance.textContent = '🚶 Jalan';
  }
  elNoiseFill.style.width = `${Math.round(snap.noiseLevel * 100)}%`;
  elNoiseFill.dataset.stance = snap.stance;

  if (snap.sapCharges === 0) {
    elSapLabel.textContent = 'Habis!';
    elSapLabel.className = 'sap-status dry';
  } else if (snap.feverActive) {
    elSapLabel.textContent = '🔥 Getah Abadi!';
    elSapLabel.className = 'sap-status';
  } else if (snap.sapCharges <= 3) {
    elSapLabel.textContent = 'Mulai Kering';
    elSapLabel.className = 'sap-status';
  } else {
    elSapLabel.textContent = 'Getah Segar';
    elSapLabel.className = 'sap-status';
  }

  // Dynamic sap drop pips matching Lidi Bambu upgrade capacity!
  while (elSapDrops.children.length < snap.maxSapCharges) {
    const dot = document.createElement('span');
    dot.className = 'drop';
    elSapDrops.appendChild(dot);
  }
  while (elSapDrops.children.length > snap.maxSapCharges) {
    elSapDrops.lastElementChild?.remove();
  }
  const drops = elSapDrops.children;
  for (let i = 0; i < drops.length; i++) {
    drops[i].classList.toggle('active', i < snap.sapCharges);
  }

  elTouchDip.classList.toggle(
    'glow-active',
    snap.nearTree || snap.sapCharges === 0 || (snap.nearPasarKios && snap.pasarSnackReady),
  );

  // Persistent Center Aim Dot (visible in front of the boy when NOT holding focus ring)
  if (elAimReticle && elAimReticleTag) {
    const showDot = !snap.focusActive && !photoModeActive;
    elAimReticle.classList.toggle('hidden', !showDot);
    elAimReticle.classList.toggle('is-ready', showDot && snap.aimTargetStatus === 'locked');
    elAimReticle.classList.toggle('is-too-far', showDot && snap.aimTargetStatus === 'too_far');
    if (showDot && snap.aimTargetStatus === 'locked' && snap.aimTargetName) {
      elAimReticleTag.classList.remove('hidden');
      elAimReticleTag.textContent = `🎯 ${snap.aimTargetName} • Tahan Klik!`;
    } else if (showDot && snap.aimTargetStatus === 'too_far' && snap.aimTargetName) {
      const distStr = Number.isFinite(snap.aimTargetDistance)
        ? ` (${snap.aimTargetDistance.toFixed(1)}m)`
        : '';
      elAimReticleTag.classList.remove('hidden');
      elAimReticleTag.textContent = `${snap.aimTargetName} • Dekati${distStr}`;
    } else {
      elAimReticleTag.classList.add('hidden');
    }
  }

  if (snap.focusActive) {
    elFocusWrap.classList.remove('hidden');
    const scale = Math.max(0.28, 1.35 - snap.focusProgress * 1.0);
    elFocusInner.style.transform = `scale(${scale.toFixed(3)})`;
    elFocusWrap.classList.toggle('locked', snap.aimTargetStatus === 'locked');
    elFocusWrap.classList.toggle('too-far', snap.aimTargetStatus === 'too_far');
    elFocusWrap.classList.toggle('sweet', snap.focusInSweetSpot);
    if (snap.isTargetLockedHold && snap.focusInSweetSpot) {
      elFocusLabel.textContent = '✨ TERKUNCI! LEPAS SEKARANG (Sempurna 2x)';
    } else if (snap.isTargetLockedHold) {
      const distStr = Number.isFinite(snap.aimTargetDistance)
        ? ` • ${snap.aimTargetDistance.toFixed(1)}m`
        : '';
      elFocusLabel.textContent =
        snap.aimTargetDistance > 3.65
          ? `⚠️ Hampir lepas — maju ikuti ${snap.aimTargetName ?? 'capung'}!${distStr}`
          : `🔒 Terkunci: ${snap.aimTargetName ?? 'Capung'}${distStr} — tunggu emas!`;
    } else if (snap.aimTargetStatus === 'too_far') {
      elFocusLabel.textContent = `${snap.aimTargetName ?? 'Capung'} terlalu jauh — dekati pelan!`;
    } else {
      elFocusLabel.textContent = 'Putar 360° arahkan titik tengah ke capung!';
    }
  } else {
    elFocusWrap.classList.add('hidden');
    elFocusWrap.classList.remove('locked', 'too-far', 'sweet');
  }

  if (snap.promptText && !photoModeActive) {
    actionPrompt.textContent = snap.promptText;
    actionPrompt.classList.remove('hidden');
  } else {
    actionPrompt.classList.add('hidden');
  }

  elDbgFps.textContent = String(snap.fps);
  elDbgQuality.textContent = snap.quality;
  elDbgModels.textContent = String(snap.loadedModels);
  elDbgCalls.textContent = String(snap.drawCalls);
  elDbgTris.textContent = snap.triangles.toLocaleString('id-ID');
  elDbgDpr.textContent = snap.dpr.toFixed(2);
  elDbgBugs.textContent = String(snap.activeDragonflies);
}

function setPhotoModeUI(active: boolean): void {
  photoModeActive = active;
  photoOverlay.classList.toggle('hidden', !active);
  if (startScreen.classList.contains('hidden')) {
    hud.classList.toggle('hidden', active);
  }
}

function toggleBook(force?: boolean, preserveSearch = false): void {
  const wasOpen = bookOpen;
  const next = force !== undefined ? force : !bookOpen;
  bookOpen = next;
  if (bookOpen) {
    if (pauseOpen) togglePause(false);
    if (shopOpen) toggleShop(false);
    if (!wasOpen && !preserveSearch) {
      bookSearch = '';
      const searchInput = getOptionalEl<HTMLInputElement>('book-search');
      if (searchInput) searchInput.value = '';
    }
  }
  bookModal.classList.toggle('hidden', !bookOpen);
  if (startScreen.classList.contains('hidden') && endScreen.classList.contains('hidden')) {
    engine?.setPaused(bookOpen || pauseOpen || shopOpen);
  }
  if (bookOpen) renderBook();
}

function togglePause(force?: boolean): void {
  if (!startScreen.classList.contains('hidden') || !endScreen.classList.contains('hidden')) {
    if (shopOpen && force === undefined) toggleShop(false);
    else if (bookOpen && force === undefined) toggleBook(false);
    return;
  }
  if (photoModeActive && force === undefined) {
    const active = engine?.togglePortraitCamera() ?? false;
    setPhotoModeUI(active);
    return;
  }
  if (shopOpen && force === undefined) {
    toggleShop(false);
    return;
  }
  if (bookOpen && force === undefined) {
    toggleBook(false);
    return;
  }
  const next = force !== undefined ? force : !pauseOpen;
  pauseOpen = next;
  pauseModal.classList.toggle('hidden', !pauseOpen);
  engine?.setPaused(pauseOpen || bookOpen || shopOpen);
  if (pauseOpen) syncSettingsUI();
}

function toggleDebug(): void {
  debugPanel.classList.toggle('hidden');
}

function showEndScreen(snap: HudSnapshot): void {
  lastSnapshot = snap;
  hideCatchPopup();
  const discoveredCount = Object.values(snap.speciesCaught).filter((n) => n > 0).length;
  const endScore = getOptionalEl('end-score');
  const endTotal = getOptionalEl('end-total');
  const endSpecies = getOptionalEl('end-species');
  const endCombo = getOptionalEl('end-combo');
  const endRecordBadge = getOptionalEl('end-record-badge');
  const endRank = getOptionalEl('end-rank-title');
  const btnDownload = getOptionalEl<HTMLButtonElement>('btn-download-card');

  if (endScore) endScore.textContent = snap.score.toLocaleString('id-ID');
  if (endTotal) endTotal.textContent = String(snap.totalCaught);
  if (endSpecies) endSpecies.textContent = `${discoveredCount}/${SPECIES_LIST.length}`;
  if (endCombo) endCombo.textContent = `x${snap.bestCombo}`;
  if (endRank) endRank.textContent = snap.rankTitle;
  refreshEndCoinsLine(snap.roundCoins);
  if (downloadFeedbackTimer !== null) {
    window.clearTimeout(downloadFeedbackTimer);
    downloadFeedbackTimer = null;
  }
  if (btnDownload) {
    btnDownload.textContent = '🖼️ Unduh Kartu Hasil';
    btnDownload.classList.remove('btn-download-done');
  }
  endRecordBadge?.classList.toggle('hidden', !snap.isNewRecord);
  feverVignette?.classList.add('hidden');

  setPhotoModeUI(false);
  pauseOpen = false;
  pauseModal.classList.add('hidden');
  endScreen.classList.remove('hidden');
  refreshStartBadges();
}

function showBootError(message: string): void {
  webglErrorText.textContent = message;
  webglErrorPanel.classList.remove('hidden');
  startLoading.classList.add('hidden');
  btnStart.disabled = true;
}

function hideBootError(): void {
  webglErrorPanel.classList.add('hidden');
  startLoading.classList.remove('hidden');
  btnStart.disabled = false;
}

function applySettingUpdate(partial: Partial<SaveDataV1['settings']>): void {
  if (engine) {
    engine.updateSettings(partial);
  } else {
    fallbackSave.settings = { ...fallbackSave.settings, ...partial };
    writeSave(fallbackSave);
  }
  syncSettingsUI();
}

function bootEngine(forceLowMode = false): void {
  try {
    const caps = checkWebGLSupport();
    if (!caps.ok && !forceLowMode) {
      showBootError(caps.reason ?? 'WebGL tidak tersedia di perangkat ini.');
      return;
    }

    if (engine) {
      engine.dispose();
      engine = null;
    }

    hideBootError();
    if (forceLowMode) {
      webglCaveatBanner?.classList.add('hidden');
      fallbackSave.settings.quality = 'low';
      fallbackSave.settings.bloom = false;
      writeSave(fallbackSave);
    } else if (caps.hasPerformanceCaveat && webglCaveatBanner) {
      if (webglCaveatText && caps.caveatMessage) {
        webglCaveatText.textContent = caps.caveatMessage;
      }
      webglCaveatBanner.classList.remove('hidden');
    }

    engine = new GameEngine(
      canvas,
      {
        onHudUpdate: renderHud,
        onToast: showToast,
        onFloatingScore: showFloatingScore,
        onCatchPopup: showCatchPopup,
        onDayEnd: showEndScreen,
        onToggleBook: () => toggleBook(),
        onToggleShop: () => toggleShop(),
        onToggleDebug: toggleDebug,
        onTogglePause: () => togglePause(),
        onTogglePortrait: (active) => {
          setPhotoModeUI(active);
          if (active) showToast('📷 Mode Potret 1997 aktif (tekan V untuk kembali)');
        },
        onDeviceChange: setControlTab,
        onAssetProgress: (pct, label, done) => {
          startLoadingFill.style.width = `${pct}%`;
          startLoadingText.textContent = done ? label : `${label} ${pct}%`;
          if (done) {
            setTimeout(() => startLoading.classList.add('done'), 450);
          }
        },
        onContextLost: () => {
          contextLostBanner.classList.remove('hidden');
        },
        onContextRestored: () => {
          contextLostBanner.classList.add('hidden');
          showToast('Grafis 3D berhasil dipulihkan!');
        },
      },
      caps,
      { forceLowMode },
    );
    refreshStartBadges();
    syncSettingsUI();
  } catch (err) {
    console.error('[Main] Fatal boot error:', err);
    showBootError(
      `Gagal memulai grafis 3D: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

// ============================================================
// 0. GLOBAL ERROR BOUNDARY (from src/game/kit/domSafe.ts)
// ============================================================
installGlobalErrorBoundary((msg) => {
  if (!engine && !startScreen.classList.contains('hidden')) {
    showBootError(`Terjadi kesalahan saat memuat game: ${msg}`);
  }
});

// ============================================================
// 1. WIRE ALL UI & KEYBOARD LISTENERS FIRST
// ============================================================
refreshStartBadges();
syncSettingsUI();

const initialTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
setControlTab(initialTouch ? 'touch' : 'keyboard');

const params = new URLSearchParams(window.location.search);
if (params.get('debug') === '1') {
  debugPanel.classList.remove('hidden');
}

document.querySelectorAll('.ctrl-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = (btn as HTMLElement).dataset.ctrlTab as 'keyboard' | 'touch' | 'gamepad';
    setControlTab(tab);
  });
});

getOptionalEl('btn-retry-boot')?.addEventListener('click', () => {
  window.location.reload();
});

getOptionalEl('btn-force-low')?.addEventListener('click', () => {
  bootEngine(true);
});

getOptionalEl('btn-caveat-low')?.addEventListener('click', () => {
  applySettingUpdate({ quality: 'low', bloom: false });
  webglCaveatBanner?.classList.add('hidden');
  showToast('Mode Rendah aktif — grafis ringan tanpa post-processing.');
});

btnStart.addEventListener('click', () => {
  if (!engine) {
    showBootError('Mesin 3D belum siap. Silakan muat ulang atau coba Mode Rendah.');
    return;
  }
  startScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  setPhotoModeUI(false);
  scheduleHintFade();
  try {
    engine.start();
  } catch (err) {
    console.warn('[Main] engine.start warning:', err);
  }
  const isTouch = document.body.classList.contains('is-touch');
  showToast(
    isTouch
      ? 'Dorong pelan joystick untuk mengendap mendekati capung!'
      : 'Mengendaplah pelan [C/Ctrl] untuk mendekati capung!',
  );
});

getOptionalEl('start-btn-book')?.addEventListener('click', () => toggleBook(true));
getOptionalEl('start-btn-shop')?.addEventListener('click', () => toggleShop(true));
getOptionalEl('start-cta-kios')?.addEventListener('click', () => toggleShop(true));
getOptionalEl('start-btn-preview3d')?.addEventListener('click', (e) => {
  const active = startScreen.classList.toggle('is-3d-preview');
  (e.currentTarget as HTMLElement).textContent = active ? '🖼️ Poster Key Art' : '🎬 3D Live';
});
getOptionalEl('btn-close-shop')?.addEventListener('click', () => toggleShop(false));
getOptionalEl('btn-pause-shop')?.addEventListener('click', () => toggleShop(true));
getOptionalEl('btn-end-shop')?.addEventListener('click', () => toggleShop(true));

startBtnAudio.addEventListener('click', () => {
  const nextMuted = !getActiveSave().settings.muted;
  applySettingUpdate({ muted: nextMuted });
});

startSelectQuality.addEventListener('change', () => {
  applySettingUpdate({ quality: startSelectQuality.value as GraphicsQuality });
});

getOptionalEl('btn-book')?.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur();
  toggleBook();
});
getOptionalEl('btn-close-book')?.addEventListener('click', () => toggleBook(false));

getOptionalEl('catch-popup-close')?.addEventListener('click', () => hideCatchPopup());
getOptionalEl('catch-popup-book')?.addEventListener('click', () => {
  hideCatchPopup();
  bookTab = 'dictionary';
  bookRegion = 'all';
  bookSearch = lastCaughtSpeciesName;
  const searchInput = getOptionalEl<HTMLInputElement>('book-search');
  if (searchInput) searchInput.value = lastCaughtSpeciesName;
  toggleBook(true, true);
});

document.querySelectorAll('.book-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = (btn as HTMLElement).dataset.bookTab;
    if (tab === 'collection' || tab === 'dictionary') {
      bookTab = tab;
      renderBook();
    }
  });
});

document.querySelectorAll('.book-filter-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    bookRegion = (btn as HTMLElement).dataset.bookRegion ?? 'all';
    renderBook();
  });
});

getOptionalEl<HTMLInputElement>('book-search')?.addEventListener('input', (e) => {
  bookSearch = (e.currentTarget as HTMLInputElement).value;
  renderBook();
});

getOptionalEl('btn-cam')?.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur();
  const active = engine?.togglePortraitCamera() ?? false;
  setPhotoModeUI(active);
});

getOptionalEl('btn-pause')?.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur();
  togglePause();
});

getOptionalEl('btn-pause-close')?.addEventListener('click', () => togglePause(false));
getOptionalEl('btn-pause-resume')?.addEventListener('click', () => togglePause(false));

getOptionalEl('btn-pause-restart')?.addEventListener('click', () => {
  hideCatchPopup();
  togglePause(false);
  setPhotoModeUI(false);
  scheduleHintFade();
  engine?.restart();
});

getOptionalEl('btn-pause-menu')?.addEventListener('click', () => {
  hideCatchPopup();
  pauseOpen = false;
  bookOpen = false;
  shopOpen = false;
  pauseModal.classList.add('hidden');
  bookModal.classList.add('hidden');
  shopModal?.classList.add('hidden');
  feverVignette?.classList.add('hidden');
  hud.classList.add('hidden');
  setPhotoModeUI(false);
  startScreen.classList.remove('hidden');
  refreshStartBadges();
  engine?.returnToMenu();
});

optBgm.addEventListener('input', () => applySettingUpdate({ bgmVolume: Number(optBgm.value) / 100 }));
optSfx.addEventListener('input', () => applySettingUpdate({ sfxVolume: Number(optSfx.value) / 100 }));
optMute.addEventListener('change', () => applySettingUpdate({ muted: optMute.checked }));
optQuality.addEventListener('change', () =>
  applySettingUpdate({ quality: optQuality.value as GraphicsQuality }),
);
optBloom.addEventListener('change', () => applySettingUpdate({ bloom: optBloom.checked }));
optSens.addEventListener('input', () => applySettingUpdate({ sensitivity: Number(optSens.value) / 100 }));
optInvertY.addEventListener('change', () => applySettingUpdate({ invertY: optInvertY.checked }));
optShowHints.addEventListener('change', () => {
  applySettingUpdate({ showHints: optShowHints.checked });
  scheduleHintFade();
});
optReduceShake?.addEventListener('change', () => {
  applySettingUpdate({ reduceShake: optReduceShake.checked });
});

getOptionalEl('btn-photo-snap')?.addEventListener('click', () => {
  const url = engine?.captureAnalogPhoto();
  if (url) showToast('📸 Foto kenangan 1997 berhasil diunduh!');
});
getOptionalEl('btn-photo-exit')?.addEventListener('click', () => {
  const active = engine?.togglePortraitCamera() ?? false;
  setPhotoModeUI(active);
});

bookModal.addEventListener('click', (e) => {
  if (e.target === bookModal) toggleBook(false);
});
shopModal?.addEventListener('click', (e) => {
  if (e.target === shopModal) toggleShop(false);
});

getOptionalEl('btn-download-card')?.addEventListener('click', (e) => {
  const btn = e.currentTarget as HTMLButtonElement;
  const snap = lastSnapshot ?? engine?.getHudSnapshot() ?? null;
  if (!snap) {
    showToast('Data hasil sore belum tersedia.', 'warn');
    return;
  }
  try {
    downloadEndCard(snap);
    showToast('🖼️ Kartu hasil sore berhasil diunduh!');
    btn.textContent = '✅ Kartu Tersimpan!';
    btn.classList.add('btn-download-done');
    if (downloadFeedbackTimer !== null) window.clearTimeout(downloadFeedbackTimer);
    downloadFeedbackTimer = window.setTimeout(() => {
      btn.textContent = '🖼️ Unduh Kartu Hasil';
      btn.classList.remove('btn-download-done');
      downloadFeedbackTimer = null;
    }, 2200);
  } catch (err) {
    console.error('[ShareCard] Download error:', err);
    showToast('Gagal mengunduh kartu hasil.', 'warn');
  }
});
getOptionalEl('btn-end-book')?.addEventListener('click', () => {
  toggleBook(true);
});
getOptionalEl('btn-restart')?.addEventListener('click', () => {
  hideCatchPopup();
  endScreen.classList.add('hidden');
  bookModal.classList.add('hidden');
  shopModal?.classList.add('hidden');
  bookOpen = false;
  shopOpen = false;
  setPhotoModeUI(false);
  scheduleHintFade();
  engine?.restart();
});

window.addEventListener('keydown', (e) => {
  if (engine) return;
  if (e.code === 'KeyB') toggleBook();
  if (e.code === 'F3' || (e.code === 'KeyD' && e.shiftKey)) {
    e.preventDefault();
    toggleDebug();
  }
  if (e.code === 'Escape' && bookOpen) toggleBook(false);
});

// ============================================================
// 2. PREFLIGHT WEBGL & BOOT GAME ENGINE SAFELY
// ============================================================
bootEngine(params.get('forceLow') === '1');
