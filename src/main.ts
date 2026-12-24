import './style.css';
import { GameEngine } from './game/GameEngine';
import { getDiscoveredCount, loadSave, writeSave, type SaveDataV1 } from './game/SaveStore';
import { downloadEndCard } from './game/ShareCard';
import { SPECIES_LIST, type GraphicsQuality, type HudSnapshot } from './game/types';
import { checkWebGLSupport } from './game/WebGLPreflight';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const startScreen = document.getElementById('start-screen')!;
const hud = document.getElementById('hud')!;
const bookModal = document.getElementById('book-modal')!;
const pauseModal = document.getElementById('pause-modal')!;
const photoOverlay = document.getElementById('photo-overlay')!;
const endScreen = document.getElementById('end-screen')!;
const debugPanel = document.getElementById('debug-panel')!;
const toastContainer = document.getElementById('toast-container')!;
const floatingLayer = document.getElementById('floating-score-layer')!;
const actionPrompt = document.getElementById('action-prompt')!;
const contextLostBanner = document.getElementById('context-lost-banner')!;

const startLoading = document.getElementById('start-loading')!;
const startLoadingFill = document.getElementById('start-loading-fill') as HTMLElement;
const startLoadingText = document.getElementById('start-loading-text')!;
const webglErrorPanel = document.getElementById('webgl-error-panel')!;
const webglErrorText = document.getElementById('webgl-error-text')!;
const btnStart = document.getElementById('btn-start') as HTMLButtonElement;
const startHighScore = document.getElementById('start-high-score')!;
const startSpeciesCount = document.getElementById('start-species-count')!;
const startBtnAudio = document.getElementById('start-btn-audio')!;
const startSelectQuality = document.getElementById('start-select-quality') as HTMLSelectElement;

const elScore = document.getElementById('hud-score')!;
const elComboBlock = document.getElementById('hud-combo-block')!;
const elComboDivider = document.getElementById('hud-combo-divider')!;
const elCombo = document.getElementById('hud-combo')!;
const elSpecies = document.getElementById('hud-species')!;
const elTimePhase = document.getElementById('hud-time-phase')!;
const elClock = document.getElementById('hud-clock')!;
const elTimeFill = document.getElementById('hud-time-fill') as HTMLElement;
const elQuest = document.getElementById('hud-quest')!;
const elStance = document.getElementById('hud-stance')!;
const elNoiseFill = document.getElementById('hud-noise-fill') as HTMLElement;
const elSapLabel = document.getElementById('hud-sap-label')!;
const elSapDrops = document.getElementById('hud-sap-drops')!;
const elHintBar = document.getElementById('hud-hint-bar')!;
const elTouchDip = document.getElementById('touch-dip')!;
const elBookGrid = document.getElementById('book-grid')!;

const elDbgFps = document.getElementById('dbg-fps')!;
const elDbgQuality = document.getElementById('dbg-quality')!;
const elDbgModels = document.getElementById('dbg-models')!;
const elDbgCalls = document.getElementById('dbg-calls')!;
const elDbgTris = document.getElementById('dbg-tris')!;
const elDbgDpr = document.getElementById('dbg-dpr')!;
const elDbgBugs = document.getElementById('dbg-bugs')!;
const elFocusWrap = document.getElementById('focus-ring-wrap')!;
const elFocusInner = document.getElementById('focus-ring-inner') as HTMLElement;
const elFocusLabel = document.getElementById('focus-ring-label')!;

// Pause modal settings inputs
const optBgm = document.getElementById('opt-bgm') as HTMLInputElement;
const optBgmVal = document.getElementById('opt-bgm-val')!;
const optSfx = document.getElementById('opt-sfx') as HTMLInputElement;
const optSfxVal = document.getElementById('opt-sfx-val')!;
const optMute = document.getElementById('opt-mute') as HTMLInputElement;
const optQuality = document.getElementById('opt-quality') as HTMLSelectElement;
const optBloom = document.getElementById('opt-bloom') as HTMLInputElement;
const optSens = document.getElementById('opt-sens') as HTMLInputElement;
const optSensVal = document.getElementById('opt-sens-val')!;
const optInvertY = document.getElementById('opt-invert-y') as HTMLInputElement;
const optShowHints = document.getElementById('opt-show-hints') as HTMLInputElement;

let engine: GameEngine | null = null;
let fallbackSave: SaveDataV1 = loadSave();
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
  document.getElementById('ctrl-panel-keyboard')!.classList.toggle('hidden', device !== 'keyboard');
  document.getElementById('ctrl-panel-touch')!.classList.toggle('hidden', device !== 'touch');
  document.getElementById('ctrl-panel-gamepad')!.classList.toggle('hidden', device !== 'gamepad');
}

function renderBook(): void {
  const save = getActiveSave();
  elBookGrid.innerHTML = '';
  for (const sp of SPECIES_LIST) {
    const entry = save.species[sp.id];
    const count = entry?.count ?? 0;
    const discovered = Boolean(entry?.discovered || count > 0);
    const card = document.createElement('div');
    card.className = `species-card ${discovered ? '' : 'locked'}`;
    card.innerHTML = `
      <div class="species-head">
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="species-swatch" style="background:${discovered ? sp.swatchCss : '#475569'};"></span>
          <span class="species-name">${discovered ? sp.name : 'Siluet Misterius'}</span>
        </div>
        <span class="species-count">${discovered ? `×${count}` : sp.rarityLabel}</span>
      </div>
      <div class="species-meta">${discovered ? `${sp.rarityLabel} • +${sp.points} poin` : `Jam ideal: ${sp.timeWindowLabel}`}</div>
      <div class="species-desc">${discovered ? `${sp.behaviorDesc}${entry?.bestQuality ? ` • Terbaik: ${entry.bestQuality}` : ''}` : sp.clueText}</div>
    `;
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
  if (showHints) {
    hintFadeTimer = window.setTimeout(() => {
      elHintBar.classList.add('faded');
    }, 15000);
  }
}

function renderHud(snap: HudSnapshot): void {
  lastSnapshot = snap;
  elScore.textContent = snap.score.toLocaleString('id-ID');

  const showCombo = snap.combo >= 2;
  elComboBlock.classList.toggle('hidden', !showCombo);
  elComboDivider.classList.toggle('hidden', !showCombo);
  elCombo.textContent = `x${snap.combo}`;

  const discoveredCount = Object.values(snap.allTimeSpeciesCaught).filter((n) => n > 0).length;
  elSpecies.textContent = `${discoveredCount}/${SPECIES_LIST.length}`;

  elTimePhase.textContent = snap.phaseLabel;
  elClock.textContent = snap.clockText;
  elTimeFill.style.width = `${(snap.dayProgress * 100).toFixed(1)}%`;
  elQuest.textContent = snap.questText;

  // Stance badge & stealth noise meter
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

  // Sap status & 5 drops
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

  // Hold-to-Stalk Focus Aim Ring
  if (snap.focusActive) {
    elFocusWrap.classList.remove('hidden');
    const scale = Math.max(0.28, 1.35 - snap.focusProgress * 1.0);
    elFocusInner.style.transform = `scale(${scale.toFixed(3)})`;
    elFocusWrap.classList.toggle('sweet', snap.focusInSweetSpot);
    elFocusLabel.textContent = snap.focusInSweetSpot
      ? '✨ LEPAS! (2x Skor & Getah Utuh)'
      : 'Tahan napas... tunggu cincin emas!';
  } else {
    elFocusWrap.classList.add('hidden');
  }

  if (snap.promptText && !photoModeActive) {
    actionPrompt.textContent = snap.promptText;
    actionPrompt.classList.remove('hidden');
  } else {
    actionPrompt.classList.add('hidden');
  }

  // Debug info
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
  document.getElementById('end-score')!.textContent = snap.score.toLocaleString('id-ID');
  document.getElementById('end-total')!.textContent = String(snap.totalCaught);
  document.getElementById('end-species')!.textContent = `${discoveredCount}/${SPECIES_LIST.length}`;
  document.getElementById('end-combo')!.textContent = `x${snap.bestCombo}`;
  document.getElementById('end-record-badge')!.classList.toggle('hidden', !snap.isNewRecord);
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

function applySettingUpdate(partial: Partial<SaveDataV1['settings']>): void {
  if (engine) {
    engine.updateSettings(partial);
  } else {
    fallbackSave.settings = { ...fallbackSave.settings, ...partial };
    writeSave(fallbackSave);
  }
  syncSettingsUI();
}

// ============================================================
// 1. WIRE ALL UI & KEYBOARD LISTENERS FIRST (NEVER SILENT FAIL)
// ============================================================
refreshStartBadges();
syncSettingsUI();

const initialTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
setControlTab(initialTouch ? 'touch' : 'keyboard');

// Open debug panel automatically only if URL has ?debug=1
if (new URLSearchParams(window.location.search).get('debug') === '1') {
  debugPanel.classList.remove('hidden');
}

document.querySelectorAll('.ctrl-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = (btn as HTMLElement).dataset.ctrlTab as 'keyboard' | 'touch' | 'gamepad';
    setControlTab(tab);
  });
});

document.getElementById('btn-retry-boot')!.addEventListener('click', () => {
  window.location.reload();
});

btnStart.addEventListener('click', () => {
  if (!engine) {
    showBootError('Mesin 3D belum siap. Silakan muat ulang halaman ini.');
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
  showToast('Mengendaplah pelan [C/Ctrl] untuk mendekati capung!');
});

document.getElementById('start-btn-book')!.addEventListener('click', () => toggleBook(true));

startBtnAudio.addEventListener('click', () => {
  const nextMuted = !getActiveSave().settings.muted;
  applySettingUpdate({ muted: nextMuted });
});

startSelectQuality.addEventListener('change', () => {
  applySettingUpdate({ quality: startSelectQuality.value as GraphicsQuality });
});

document.getElementById('btn-book')!.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur();
  toggleBook();
});
document.getElementById('btn-close-book')!.addEventListener('click', () => toggleBook(false));

document.getElementById('btn-cam')!.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur();
  const active = engine?.togglePortraitCamera() ?? false;
  setPhotoModeUI(active);
});

document.getElementById('btn-pause')!.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur();
  togglePause();
});

document.getElementById('btn-pause-close')!.addEventListener('click', () => togglePause(false));
document.getElementById('btn-pause-resume')!.addEventListener('click', () => togglePause(false));

document.getElementById('btn-pause-restart')!.addEventListener('click', () => {
  togglePause(false);
  setPhotoModeUI(false);
  scheduleHintFade();
  engine?.restart();
});

document.getElementById('btn-pause-menu')!.addEventListener('click', () => {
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

// Pause settings bindings
optBgm.addEventListener('input', () => {
  const v = Number(optBgm.value) / 100;
  applySettingUpdate({ bgmVolume: v });
});
optSfx.addEventListener('input', () => {
  const v = Number(optSfx.value) / 100;
  applySettingUpdate({ sfxVolume: v });
});
optMute.addEventListener('change', () => applySettingUpdate({ muted: optMute.checked }));
optQuality.addEventListener('change', () =>
  applySettingUpdate({ quality: optQuality.value as GraphicsQuality }),
);
optBloom.addEventListener('change', () => applySettingUpdate({ bloom: optBloom.checked }));
optSens.addEventListener('input', () => {
  applySettingUpdate({ sensitivity: Number(optSens.value) / 100 });
});
optInvertY.addEventListener('change', () => applySettingUpdate({ invertY: optInvertY.checked }));
optShowHints.addEventListener('change', () => {
  applySettingUpdate({ showHints: optShowHints.checked });
  scheduleHintFade();
});

// Photo mode 1997 buttons
document.getElementById('btn-photo-snap')!.addEventListener('click', () => {
  const url = engine?.captureAnalogPhoto();
  if (url) showToast('📸 Foto kenangan 1997 berhasil diunduh!');
});
document.getElementById('btn-photo-exit')!.addEventListener('click', () => {
  const active = engine?.togglePortraitCamera() ?? false;
  setPhotoModeUI(active);
});

// End screen buttons
document.getElementById('btn-download-card')!.addEventListener('click', () => {
  if (lastSnapshot) {
    downloadEndCard(lastSnapshot);
    showToast('🖼️ Kartu hasil sore berhasil diunduh!');
  }
});
document.getElementById('btn-end-book')!.addEventListener('click', () => {
  renderBook();
  bookModal.classList.remove('hidden');
  bookOpen = true;
});
document.getElementById('btn-restart')!.addEventListener('click', () => {
  endScreen.classList.add('hidden');
  bookModal.classList.add('hidden');
  bookOpen = false;
  setPhotoModeUI(false);
  scheduleHintFade();
  engine?.restart();
});

// Fallback keyboard shortcut binding if WebGL fails to boot (so B/F3/Esc always work!)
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
try {
  const caps = checkWebGLSupport();
  if (!caps.ok) {
    showBootError(caps.reason ?? 'WebGL tidak tersedia di perangkat ini.');
  } else {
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
    );
    refreshStartBadges();
    syncSettingsUI();
  }
} catch (err) {
  console.error('[Main] Fatal boot error:', err);
  showBootError(
    `Gagal memulai grafis 3D: ${err instanceof Error ? err.message : String(err)}`,
  );
}
