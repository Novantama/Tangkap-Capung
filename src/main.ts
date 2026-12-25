import './style.css';
import { GameEngine } from './game/GameEngine';
import { getOptionalEl, getRequiredEl, installGlobalErrorBoundary } from './game/kit/domSafe';
import { getDiscoveredCount, loadSave, writeSave, type SaveDataV1 } from './game/SaveStore';
import { downloadEndCard } from './game/ShareCard';
import { SPECIES_LIST, type GraphicsQuality, type HudSnapshot } from './game/types';
import { assetUrl, checkWebGLSupport } from './game/WebGLPreflight';

document.documentElement.style.setProperty(
  '--kit-buku-pattern',
  `url("${assetUrl('assets/kit/buku-catatan-pattern.svg')}")`,
);

const canvas = getRequiredEl<HTMLCanvasElement>('game-canvas');
const startScreen = getRequiredEl('start-screen');
const hud = getRequiredEl('hud');
const bookModal = getRequiredEl('book-modal');
const pauseModal = getRequiredEl('pause-modal');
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
const startBtnAudio = getRequiredEl('start-btn-audio');
const startSelectQuality = getRequiredEl<HTMLSelectElement>('start-select-quality');

const elScore = getRequiredEl('hud-score');
const elComboBlock = getRequiredEl('hud-combo-block');
const elComboDivider = getRequiredEl('hud-combo-divider');
const elCombo = getRequiredEl('hud-combo');
const elSpecies = getRequiredEl('hud-species');
const elTimePhase = getRequiredEl('hud-time-phase');
const elClock = getRequiredEl('hud-clock');
const elTimeFill = getRequiredEl<HTMLElement>('hud-time-fill');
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

let engine: GameEngine | null = null;
const fallbackSave: SaveDataV1 = loadSave();
let bookOpen = false;
let pauseOpen = false;
let photoModeActive = false;
let lastSnapshot: HudSnapshot | null = null;
let hintFadeTimer: number | null = null;

function showToast(text: string, variant: 'normal' | 'rainbow' | 'warn' = 'normal'): void {
  const el = document.createElement('div');
  el.className = `toast ${variant === 'normal' ? '' : variant}`.trim();
  el.textContent = text;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 2600);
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
  startBtnAudio.textContent = s.settings.muted ? '🔇 Bisu' : '🔊 Suara';
  startSelectQuality.value = s.settings.quality;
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

function renderBook(): void {
  const save = getActiveSave();
  elBookGrid.innerHTML = '';
  SPECIES_LIST.forEach((sp, idx) => {
    const entry = save.species[sp.id];
    const count = entry?.count ?? 0;
    const discovered = Boolean(entry?.discovered || count > 0);
    const num = idx + 1;
    const iconUrl = assetUrl(
      discovered
        ? `assets/ultimate/species/capung_color_${num}.svg`
        : `assets/ultimate/species/capung_silhouette_${num}.svg`,
    );
    const card = document.createElement('div');
    card.className = `species-card ${discovered ? '' : 'locked'}`;
    card.innerHTML = `
      <div class="species-head">
        <div style="display:flex;align-items:center;gap:8px;">
          <img class="species-silhouette ${discovered ? 'discovered' : ''}" src="${iconUrl}" alt="${discovered ? sp.name : `Siluet ${sp.name}`}" />
          <span class="species-name">${discovered ? sp.name : 'Siluet Misterius'}</span>
        </div>
        <span class="species-count">${discovered ? `×${count}` : sp.rarityLabel}</span>
      </div>
      <div class="species-meta">${discovered ? `${sp.rarityLabel} • +${sp.points} poin` : `Jam ideal: ${sp.timeWindowLabel}`}</div>
      <div class="species-desc">${discovered ? `${sp.note1997 || sp.behaviorDesc}${entry?.bestQuality ? ` • Terbaik: ${entry.bestQuality}` : ''}` : sp.clueText}</div>
    `;
    elBookGrid.appendChild(card);
  });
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

  const showCombo = snap.combo >= 2;
  elComboBlock.classList.toggle('hidden', !showCombo);
  elComboDivider.classList.toggle('hidden', !showCombo);
  elCombo.textContent = `x${snap.combo}`;

  elSpecies.textContent = String(snap.totalCaught);

  elTimePhase.textContent = snap.phaseLabel;
  elClock.textContent = snap.clockText;
  elTimeFill.style.width = `${(snap.dayProgress * 100).toFixed(1)}%`;
  elQuest.textContent = snap.questText;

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
  } else if (snap.sapCharges <= 3) {
    elSapLabel.textContent = 'Mulai Kering';
    elSapLabel.className = 'sap-status';
  } else {
    elSapLabel.textContent = 'Getah Segar';
    elSapLabel.className = 'sap-status';
  }

  const drops = elSapDrops.children;
  for (let i = 0; i < drops.length; i++) {
    drops[i].classList.toggle('active', i < snap.sapCharges);
  }

  elTouchDip.classList.toggle('glow-active', snap.nearTree || snap.sapCharges === 0);

  if (snap.focusActive) {
    elFocusWrap.classList.remove('hidden');
    const scale = Math.max(0.28, 1.35 - snap.focusProgress * 1.0);
    elFocusInner.style.transform = `scale(${scale.toFixed(3)})`;
    elFocusWrap.classList.toggle('locked', snap.aimTargetStatus === 'locked');
    elFocusWrap.classList.toggle('too-far', snap.aimTargetStatus === 'too_far');
    elFocusWrap.classList.toggle('sweet', snap.focusInSweetSpot);
    if (snap.aimTargetStatus === 'locked' && snap.focusInSweetSpot) {
      elFocusLabel.textContent = '✨ LEPAS! (Sempurna 2x & Getah Utuh)';
    } else if (snap.aimTargetStatus === 'locked') {
      elFocusLabel.textContent = `🎯 Terkunci: ${snap.aimTargetName ?? 'Capung'} — tunggu emas!`;
    } else if (snap.aimTargetStatus === 'too_far') {
      elFocusLabel.textContent = `${snap.aimTargetName ?? 'Capung'} terlalu jauh — dekati pelan!`;
    } else {
      elFocusLabel.textContent = 'Arahkan titik tengah ke capung!';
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

function toggleBook(force?: boolean): void {
  const next = force !== undefined ? force : !bookOpen;
  bookOpen = next;
  if (bookOpen && pauseOpen) togglePause(false);
  bookModal.classList.toggle('hidden', !bookOpen);
  if (startScreen.classList.contains('hidden')) {
    engine?.setPaused(bookOpen || pauseOpen);
  }
  if (bookOpen) renderBook();
}

function togglePause(force?: boolean): void {
  if (!startScreen.classList.contains('hidden') || !endScreen.classList.contains('hidden')) {
    if (bookOpen && force === undefined) toggleBook(false);
    return;
  }
  if (photoModeActive && force === undefined) {
    const active = engine?.togglePortraitCamera() ?? false;
    setPhotoModeUI(active);
    return;
  }
  if (bookOpen && force === undefined) {
    toggleBook(false);
    return;
  }
  const next = force !== undefined ? force : !pauseOpen;
  pauseOpen = next;
  pauseModal.classList.toggle('hidden', !pauseOpen);
  engine?.setPaused(pauseOpen || bookOpen);
  if (pauseOpen) syncSettingsUI();
}

function toggleDebug(): void {
  debugPanel.classList.toggle('hidden');
}

function showEndScreen(snap: HudSnapshot): void {
  const discoveredCount = Object.values(snap.speciesCaught).filter((n) => n > 0).length;
  const endScore = getOptionalEl('end-score');
  const endTotal = getOptionalEl('end-total');
  const endSpecies = getOptionalEl('end-species');
  const endCombo = getOptionalEl('end-combo');
  const endRecordBadge = getOptionalEl('end-record-badge');

  if (endScore) endScore.textContent = snap.score.toLocaleString('id-ID');
  if (endTotal) endTotal.textContent = String(snap.totalCaught);
  if (endSpecies) endSpecies.textContent = `${discoveredCount}/${SPECIES_LIST.length}`;
  if (endCombo) endCombo.textContent = `x${snap.bestCombo}`;
  endRecordBadge?.classList.toggle('hidden', !snap.isNewRecord);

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
        onDayEnd: showEndScreen,
        onToggleBook: () => toggleBook(),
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
  togglePause(false);
  setPhotoModeUI(false);
  scheduleHintFade();
  engine?.restart();
});

getOptionalEl('btn-pause-menu')?.addEventListener('click', () => {
  pauseOpen = false;
  bookOpen = false;
  pauseModal.classList.add('hidden');
  bookModal.classList.add('hidden');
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

getOptionalEl('btn-photo-snap')?.addEventListener('click', () => {
  const url = engine?.captureAnalogPhoto();
  if (url) showToast('📸 Foto kenangan 1997 berhasil diunduh!');
});
getOptionalEl('btn-photo-exit')?.addEventListener('click', () => {
  const active = engine?.togglePortraitCamera() ?? false;
  setPhotoModeUI(active);
});

getOptionalEl('btn-download-card')?.addEventListener('click', () => {
  if (lastSnapshot) {
    downloadEndCard(lastSnapshot);
    showToast('🖼️ Kartu hasil sore berhasil diunduh!');
  }
});
getOptionalEl('btn-end-book')?.addEventListener('click', () => {
  renderBook();
  bookModal.classList.remove('hidden');
  bookOpen = true;
});
getOptionalEl('btn-restart')?.addEventListener('click', () => {
  endScreen.classList.add('hidden');
  bookModal.classList.add('hidden');
  bookOpen = false;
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
