import './style.css';
import { GameEngine } from './game/GameEngine';
import { SPECIES_LIST, type HudSnapshot } from './game/types';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const startScreen = document.getElementById('start-screen')!;
const hud = document.getElementById('hud')!;
const bookModal = document.getElementById('book-modal')!;
const endScreen = document.getElementById('end-screen')!;
const debugPanel = document.getElementById('debug-panel')!;
const toastContainer = document.getElementById('toast-container')!;
const actionPrompt = document.getElementById('action-prompt')!;

const elScore = document.getElementById('hud-score')!;
const elCombo = document.getElementById('hud-combo')!;
const elSpecies = document.getElementById('hud-species')!;
const elTimePhase = document.getElementById('hud-time-phase')!;
const elClock = document.getElementById('hud-clock')!;
const elTimeFill = document.getElementById('hud-time-fill') as HTMLElement;
const elQuest = document.getElementById('hud-quest')!;
const elStance = document.getElementById('hud-stance')!;
const elSapLabel = document.getElementById('hud-sap-label')!;
const elSapDrops = document.getElementById('hud-sap-drops')!;
const elBookGrid = document.getElementById('book-grid')!;

const elDbgFps = document.getElementById('dbg-fps')!;
const elDbgQuality = document.getElementById('dbg-quality')!;
const elDbgModels = document.getElementById('dbg-models')!;
const elDbgCalls = document.getElementById('dbg-calls')!;
const elDbgTris = document.getElementById('dbg-tris')!;
const elDbgDpr = document.getElementById('dbg-dpr')!;
const elDbgBugs = document.getElementById('dbg-bugs')!;
const elQualityLabel = document.getElementById('hud-quality-label')!;
const elFocusWrap = document.getElementById('focus-ring-wrap')!;
const elFocusInner = document.getElementById('focus-ring-inner') as HTMLElement;
const elFocusLabel = document.getElementById('focus-ring-label')!;

const QUALITY_LABELS = {
  ultra: 'Ultra',
  high: 'Tinggi',
  medium: 'Imbang',
  low: 'Hemat',
} as const;

let bookOpen = false;
let lastSnapshot: HudSnapshot | null = null;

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

function renderBook(snapshot: HudSnapshot): void {
  elBookGrid.innerHTML = '';
  for (const sp of SPECIES_LIST) {
    const count = snapshot.allTimeSpeciesCaught[sp.id] ?? 0;
    const discovered = count > 0;
    const card = document.createElement('div');
    card.className = `species-card ${discovered ? '' : 'locked'}`;
    card.innerHTML = `
      <div class="species-head">
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="species-swatch" style="background:${sp.swatchCss};"></span>
          <span class="species-name">${discovered ? sp.name : '???'}</span>
        </div>
        <span class="species-count">${discovered ? `Total ×${count}` : 'Belum'}</span>
      </div>
      <div class="species-meta">${sp.habitat} • +${sp.points} poin</div>
      <div class="species-desc">${sp.behaviorDesc}</div>
    `;
    elBookGrid.appendChild(card);
  }
}

function renderHud(snap: HudSnapshot): void {
  lastSnapshot = snap;
  elScore.textContent = snap.score.toLocaleString('id-ID');
  elCombo.textContent = `x${snap.combo}`;

  const discoveredCount = Object.values(snap.allTimeSpeciesCaught).filter((n) => n > 0).length;
  elSpecies.textContent = `${discoveredCount}/${SPECIES_LIST.length}`;

  elTimePhase.textContent = snap.phaseLabel;
  elClock.textContent = snap.clockText;
  elTimeFill.style.width = `${(snap.dayProgress * 100).toFixed(1)}%`;
  elQuest.textContent = snap.questText;

  // Stance badge
  elStance.className = `stance-badge ${snap.stance}`;
  if (snap.stance === 'crouch') {
    elStance.textContent = '🤫 Mengendap';
  } else if (snap.stance === 'run') {
    elStance.textContent = '🏃 Lari (Berisik!)';
  } else {
    elStance.textContent = '🚶 Jalan';
  }

  // Sap status & 5 drops
  if (snap.sapCharges === 0) {
    elSapLabel.textContent = 'Getah Kering!';
    elSapLabel.className = 'sap-status dry';
  } else if (snap.sapCharges <= 2) {
    elSapLabel.textContent = 'Getah Menipis';
    elSapLabel.className = 'sap-status';
  } else {
    elSapLabel.textContent = 'Getah Segar';
    elSapLabel.className = 'sap-status';
  }

  const drops = elSapDrops.children;
  for (let i = 0; i < drops.length; i++) {
    drops[i].classList.toggle('active', i < snap.sapCharges);
  }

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

  // Contextual prompt
  if (snap.promptText) {
    actionPrompt.textContent = snap.promptText;
    actionPrompt.classList.remove('hidden');
  } else {
    actionPrompt.classList.add('hidden');
  }

  // Debug info & quality label
  elQualityLabel.textContent = QUALITY_LABELS[snap.quality];
  elDbgFps.textContent = String(snap.fps);
  elDbgQuality.textContent = snap.quality;
  elDbgModels.textContent = String(snap.loadedModels);
  elDbgCalls.textContent = String(snap.drawCalls);
  elDbgTris.textContent = snap.triangles.toLocaleString('id-ID');
  elDbgDpr.textContent = snap.dpr.toFixed(2);
  elDbgBugs.textContent = String(snap.activeDragonflies);
}

function toggleBook(force?: boolean): void {
  const next = force !== undefined ? force : !bookOpen;
  bookOpen = next;
  bookModal.classList.toggle('hidden', !bookOpen);
  engine.setPaused(bookOpen);
  if (bookOpen && lastSnapshot) {
    renderBook(lastSnapshot);
  }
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
  endScreen.classList.remove('hidden');
}

const engine = new GameEngine(canvas, {
  onHudUpdate: renderHud,
  onToast: showToast,
  onDayEnd: showEndScreen,
  onToggleBook: () => {
    if (!startScreen.classList.contains('hidden')) return;
    toggleBook();
  },
  onToggleDebug: toggleDebug,
});

// Wire UI buttons
document.getElementById('btn-start')!.addEventListener('click', () => {
  startScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  engine.start();
  showToast('Mengendaplah pelan [C/Ctrl] untuk mendekati capung!');
});

document.getElementById('btn-quality')!.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur();
  const next = engine.cycleQuality();
  elQualityLabel.textContent = QUALITY_LABELS[next];
});

document.getElementById('btn-book')!.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur();
  toggleBook();
});
document.getElementById('btn-close-book')!.addEventListener('click', () => toggleBook(false));

const btnCam = document.getElementById('btn-cam')!;
btnCam.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur();
  const active = engine.togglePortraitCamera();
  btnCam.style.opacity = active ? '1' : '0.8';
  showToast(
    active ? '📷 Kamera Potret Wajah aktif (tekan V untuk kembali)' : '🎥 Kamera Berburu aktif',
  );
});

const btnBloom = document.getElementById('btn-bloom')!;
btnBloom.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur();
  const enabled = engine.toggleBloom();
  btnBloom.style.opacity = enabled ? '1' : '0.45';
  showToast(enabled ? 'Selective Bloom aktif ✨' : 'Mode Performa Hemat (Bloom off)');
});

const btnAudio = document.getElementById('btn-audio')!;
btnAudio.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur();
  const muted = engine.toggleMute();
  btnAudio.textContent = muted ? '🔇' : '🔊';
});

document.getElementById('btn-debug')!.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur();
  toggleDebug();
});

document.getElementById('btn-end-book')!.addEventListener('click', () => {
  if (lastSnapshot) renderBook(lastSnapshot);
  bookModal.classList.remove('hidden');
});

document.getElementById('btn-restart')!.addEventListener('click', () => {
  endScreen.classList.add('hidden');
  bookModal.classList.add('hidden');
  bookOpen = false;
  engine.restart();
});
