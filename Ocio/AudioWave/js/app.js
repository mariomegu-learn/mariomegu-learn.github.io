import { AudioAnalyzer } from './fft.js';
import { COLOR_PRESETS, clearRenderCaches, formatTimeShort, renderWaveformFrame } from './renderer.js';
import { checkExportSupport, exportToMp4 } from './exporter.js';

const state = {
  audioCtx: null,
  gainNode: null,
  sourceNode: null,
  audioBuffer: null,
  analyzer: null,
  overviewPeaks: null,
  fileName: '',

  isPlaying: false,
  playOffset: 0,
  playStartCtxTime: 0,
  rafId: null,
  smoothingState: new Float32Array(64),

  width: 1280,
  height: 720,
  fps: 30,
  quality: 'standard',
  recoverable: true,

  config: {
    style: 'ribbon',
    barCount: 64,
    sensitivity: 1.15,
    smoothing: 0.68,
    thickness: 1.0,
    waveWidthPct: 0.42,
    waveCenterYPct: 0.46,
    glow: true,
    showProgress: true,
    draft: false,
    bgGradient: true,
    bgImage: null,
    bgColor: COLOR_PRESETS[0].bgColor,
    bgColor2: COLOR_PRESETS[0].bgColor2,
    waveColor1: COLOR_PRESETS[0].waveColor1,
    waveColor2: COLOR_PRESETS[0].waveColor2,
    textColor: COLOR_PRESETS[0].textColor,
    titleText: '',
    textCues: [
      { id: 1, startSec: 1, durationSec: 5, tag: 'PODCAST', title: 'Título del Podcast', subtitle: 'Episodio 01' },
      { id: 2, startSec: 7, durationSec: 5, tag: 'PRESENTA', title: 'Tu Nombre', subtitle: 'Host / Conducción' },
    ],
  },
  nextCueId: 3,

  exportAbort: null,
  lastExportUrl: null,
};

// DOM Elements
const els = {
  audioInput: document.getElementById('audioInput'),
  loadBtnLabel: document.getElementById('loadBtnLabel'),
  audioInfoPill: document.getElementById('audioInfoPill'),
  audioFileName: document.getElementById('audioFileName'),
  audioMetaText: document.getElementById('audioMetaText'),

  dropzone: document.getElementById('dropzone'),
  stageContainer: document.getElementById('stageContainer'),
  previewCanvas: document.getElementById('previewCanvas'),

  playPauseBtn: document.getElementById('playPauseBtn'),
  iconPlay: document.getElementById('iconPlay'),
  iconPause: document.getElementById('iconPause'),
  timelineWrap: document.querySelector('.timeline-wrap'),
  timelineCanvas: document.getElementById('timelineCanvas'),
  timelinePlayhead: document.getElementById('timelinePlayhead'),
  currentTimeLabel: document.getElementById('currentTimeLabel'),
  totalTimeLabel: document.getElementById('totalTimeLabel'),
  volumeSlider: document.getElementById('volumeSlider'),

  styleButtons: document.querySelectorAll('.style-btn'),
  barCountInput: document.getElementById('barCountInput'),
  barCountVal: document.getElementById('barCountVal'),
  sensitivityInput: document.getElementById('sensitivityInput'),
  sensitivityVal: document.getElementById('sensitivityVal'),
  thicknessInput: document.getElementById('thicknessInput'),
  thicknessVal: document.getElementById('thicknessVal'),
  waveWidthInput: document.getElementById('waveWidthInput'),
  waveWidthVal: document.getElementById('waveWidthVal'),
  wavePosYInput: document.getElementById('wavePosYInput'),
  wavePosYVal: document.getElementById('wavePosYVal'),
  glowToggle: document.getElementById('glowToggle'),
  showProgressToggle: document.getElementById('showProgressToggle'),

  presetSwatches: document.getElementById('presetSwatches'),
  waveColor1Input: document.getElementById('waveColor1Input'),
  waveColor2Input: document.getElementById('waveColor2Input'),
  bgColorInput: document.getElementById('bgColorInput'),
  bgColor2Input: document.getElementById('bgColor2Input'),
  textColorInput: document.getElementById('textColorInput'),
  bgGradientToggle: document.getElementById('bgGradientToggle'),
  bgImageInput: document.getElementById('bgImageInput'),
  defaultBgBtn: document.getElementById('defaultBgBtn'),
  clearBgBtn: document.getElementById('clearBgBtn'),

  titleTextInput: document.getElementById('titleTextInput'),
  resolutionSelect: document.getElementById('resolutionSelect'),
  fpsSelect: document.getElementById('fpsSelect'),
  qualitySelect: document.getElementById('qualitySelect'),
  draftToggle: document.getElementById('draftToggle'),
  recoverableToggle: document.getElementById('recoverableToggle'),
  addCueBtn: document.getElementById('addCueBtn'),
  cuesList: document.getElementById('cuesList'),

  codecNotice: document.getElementById('codecNotice'),
  exportBtn: document.getElementById('exportBtn'),
  exportProgressBox: document.getElementById('exportProgressBox'),
  exportPhaseText: document.getElementById('exportPhaseText'),
  exportPctText: document.getElementById('exportPctText'),
  exportTimeText: document.getElementById('exportTimeText'),
  exportStartText: document.getElementById('exportStartText'),
  exportEndText: document.getElementById('exportEndText'),
  exportTotalText: document.getElementById('exportTotalText'),
  exportSpeedText: document.getElementById('exportSpeedText'),
  exportProgressBar: document.getElementById('exportProgressBar'),
  cancelExportBtn: document.getElementById('cancelExportBtn'),

  exportResultBox: document.getElementById('exportResultBox'),
  exportResultText: document.getElementById('exportResultText'),
  downloadMp4Link: document.getElementById('downloadMp4Link'),
  previewMp4Btn: document.getElementById('previewMp4Btn'),

  videoModal: document.getElementById('videoModal'),
  closeModalBtn: document.getElementById('closeModalBtn'),
  exportedVideoPlayer: document.getElementById('exportedVideoPlayer'),
};

const STORAGE_KEY = 'audiowave_settings_v1';

const previewCtx = els.previewCanvas.getContext('2d', { alpha: false });
const timelineCtx = els.timelineCanvas.getContext('2d');

function init() {
  document.fonts?.addEventListener?.('loadingdone', () => {
    clearRenderCaches();
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  });
  buildPresetSwatches();
  loadSettings();
  syncUIFromState();
  renderCuesList();
  bindEvents();
  if (state.bgImageMode === 'custom') {
    restoreCustomBackground();
  } else if (state.bgImageMode !== 'none') {
    loadBackgroundImage('assets/fondo-entrevista.jpg');
  }
  drawPreviewFrame(0);
  verifyCodecSupport();
  startIdleLoop();
}

function saveSettings() {
  try {
    const payload = {
      width: state.width,
      height: state.height,
      fps: state.fps,
      quality: state.quality,
      recoverable: state.recoverable,
      nextCueId: state.nextCueId,
      bgImageMode: state.bgImageMode || 'default',
      config: {
        style: state.config.style,
        barCount: state.config.barCount,
        sensitivity: state.config.sensitivity,
        thickness: state.config.thickness,
        waveWidthPct: state.config.waveWidthPct,
        waveCenterYPct: state.config.waveCenterYPct,
        glow: state.config.glow,
        showProgress: state.config.showProgress,
        draft: state.config.draft,
        bgGradient: state.config.bgGradient,
        bgColor: state.config.bgColor,
        bgColor2: state.config.bgColor2,
        waveColor1: state.config.waveColor1,
        waveColor2: state.config.waveColor2,
        textColor: state.config.textColor,
        titleText: state.config.titleText,
        textCues: state.config.textCues,
      },
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  return Number.isFinite(n) && v !== null && v !== '' ? Math.min(max, Math.max(min, n)) : fallback;
}

function validHex(v) {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    const SIZES = ['1280x720', '1920x1080', '1080x1080', '1080x1920'];
    if (SIZES.includes(`${data.width}x${data.height}`)) {
      state.width = Number(data.width);
      state.height = Number(data.height);
    }
    if ([24, 30, 60].includes(Number(data.fps))) state.fps = Number(data.fps);
    if (['high', 'standard', 'light'].includes(data.quality)) state.quality = data.quality;
    if (typeof data.recoverable === 'boolean') state.recoverable = data.recoverable;
    if (data.nextCueId) state.nextCueId = Number(data.nextCueId);
    if (data.bgImageMode) state.bgImageMode = data.bgImageMode;
    if (data.config) {
      const c = data.config;
      Object.assign(state.config, {
        style: c.style || state.config.style,
        barCount: clampNum(c.barCount, 16, 128, state.config.barCount),
        sensitivity: clampNum(c.sensitivity, 0.2, 3, state.config.sensitivity),
        thickness: clampNum(c.thickness, 0.2, 3, state.config.thickness),
        waveWidthPct: clampNum(c.waveWidthPct, 0.1, 1, state.config.waveWidthPct),
        waveCenterYPct: clampNum(c.waveCenterYPct, 0.1, 0.9, state.config.waveCenterYPct),
        glow: typeof c.glow === 'boolean' ? c.glow : state.config.glow,
        showProgress: typeof c.showProgress === 'boolean' ? c.showProgress : state.config.showProgress,
        draft: typeof c.draft === 'boolean' ? c.draft : state.config.draft,
        bgGradient: typeof c.bgGradient === 'boolean' ? c.bgGradient : state.config.bgGradient,
        bgColor: validHex(c.bgColor) ? c.bgColor : state.config.bgColor,
        bgColor2: validHex(c.bgColor2) ? c.bgColor2 : state.config.bgColor2,
        waveColor1: validHex(c.waveColor1) ? c.waveColor1 : state.config.waveColor1,
        waveColor2: validHex(c.waveColor2) ? c.waveColor2 : state.config.waveColor2,
        textColor: validHex(c.textColor) ? c.textColor : state.config.textColor,
        titleText: typeof c.titleText === 'string' ? c.titleText : state.config.titleText,
      });
      if (Array.isArray(c.textCues)) {
        state.config.textCues = c.textCues.map((cue, idx) => ({
          id: cue.id ?? idx + 1,
          startSec: Number(cue.startSec) || 0,
          durationSec: Math.max(1, Number(cue.durationSec) || 5),
          tag: String(cue.tag || ''),
          title: String(cue.title || ''),
          subtitle: String(cue.subtitle || ''),
        }));
      }
      state.smoothingState = new Float32Array(state.config.barCount);
    }
  } catch {
    // Ignore malformed saved settings
  }
}

function syncUIFromState() {
  els.previewCanvas.width = state.width;
  els.previewCanvas.height = state.height;
  els.resolutionSelect.value = `${state.width}x${state.height}`;
  els.fpsSelect.value = String(state.fps);
  els.qualitySelect.value = state.quality;
  els.draftToggle.checked = state.config.draft;
  els.recoverableToggle.checked = state.recoverable;

  els.styleButtons.forEach((b) => {
    b.classList.toggle('active', b.dataset.style === state.config.style);
  });

  els.barCountInput.value = String(state.config.barCount);
  els.barCountVal.textContent = String(state.config.barCount);
  els.sensitivityInput.value = String(state.config.sensitivity);
  els.sensitivityVal.textContent = `${state.config.sensitivity.toFixed(2)}×`;
  els.thicknessInput.value = String(state.config.thickness);
  els.thicknessVal.textContent = `${state.config.thickness.toFixed(2)}×`;

  const wPct = Math.round((state.config.waveWidthPct ?? 0.42) * 100);
  els.waveWidthInput.value = String(wPct);
  els.waveWidthVal.textContent = `${wPct}%`;

  const yPct = Math.round((state.config.waveCenterYPct ?? 0.46) * 100);
  els.wavePosYInput.value = String(yPct);
  els.wavePosYVal.textContent = `${yPct}%`;

  els.glowToggle.checked = state.config.glow;
  els.showProgressToggle.checked = state.config.showProgress;
  els.bgGradientToggle.checked = state.config.bgGradient;

  els.bgColorInput.value = state.config.bgColor;
  els.bgColor2Input.value = state.config.bgColor2;
  els.waveColor1Input.value = state.config.waveColor1;
  els.waveColor2Input.value = state.config.waveColor2;
  els.textColorInput.value = state.config.textColor;
  els.titleTextInput.value = state.config.titleText || '';
}

function parseTimeInput(str) {
  const clean = String(str || '').trim();
  if (!clean) return 0;
  if (clean.includes(':')) {
    const parts = clean.split(':').map((p) => parseFloat(p) || 0);
    if (parts.length === 2) return Math.max(0, parts[0] * 60 + parts[1]);
    if (parts.length === 3) return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }
  return Math.max(0, parseFloat(clean) || 0);
}

function renderCuesList() {
  els.cuesList.innerHTML = '';
  state.config.textCues.forEach((cue) => {
    const card = document.createElement('div');
    card.className = 'cue-card';

    const topRow = document.createElement('div');
    topRow.className = 'cue-top-row';

    const timeInput = document.createElement('input');
    timeInput.type = 'text';
    timeInput.className = 'cue-time-input';
    timeInput.value = formatTimeShort(cue.startSec);
    timeInput.title = 'Minuto de entrada (mm:ss)';
    timeInput.setAttribute('aria-label', 'Inicio mm:ss');
    timeInput.addEventListener('change', () => {
      cue.startSec = parseTimeInput(timeInput.value);
      timeInput.value = formatTimeShort(cue.startSec);
      saveSettings();
      if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
    });

    const durInput = document.createElement('input');
    durInput.type = 'number';
    durInput.min = '1';
    durInput.max = '120';
    durInput.step = '0.5';
    durInput.value = String(cue.durationSec);
    durInput.title = 'Duración en segundos';
    durInput.setAttribute('aria-label', 'Duración en segundos');
    durInput.addEventListener('input', () => {
      cue.durationSec = Math.max(1, parseFloat(durInput.value) || 5);
      saveSettings();
      if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
    });

    const tagInput = document.createElement('input');
    tagInput.type = 'text';
    tagInput.maxLength = 20;
    tagInput.placeholder = 'Etiqueta';
    tagInput.value = cue.tag || '';
    tagInput.setAttribute('aria-label', 'Etiqueta');
    tagInput.addEventListener('input', () => {
      cue.tag = tagInput.value;
      saveSettings();
      if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
    });

    const jumpBtn = document.createElement('button');
    jumpBtn.type = 'button';
    jumpBtn.className = 'cue-mini-btn';
    jumpBtn.textContent = 'Ver';
    jumpBtn.title = 'Ir a este momento en la vista previa';
    jumpBtn.addEventListener('click', () => {
      const targetTime = cue.startSec + Math.min(1, cue.durationSec * 0.4);
      if (state.audioBuffer) {
        seekTo(Math.min(state.audioBuffer.duration, targetTime));
      } else {
        drawPreviewFrame(targetTime);
      }
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'cue-mini-btn cue-del-btn';
    delBtn.textContent = '✕';
    delBtn.title = 'Eliminar entrada';
    delBtn.addEventListener('click', () => {
      state.config.textCues = state.config.textCues.filter((c) => c.id !== cue.id);
      saveSettings();
      renderCuesList();
      if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
    });

    topRow.append(timeInput, durInput, tagInput, jumpBtn, delBtn);

    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.maxLength = 60;
    titleInput.placeholder = 'Texto principal (ej. Título o Nombre)';
    titleInput.value = cue.title || '';
    titleInput.addEventListener('input', () => {
      cue.title = titleInput.value;
      saveSettings();
      if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
    });

    const subInput = document.createElement('input');
    subInput.type = 'text';
    subInput.maxLength = 70;
    subInput.placeholder = 'Subtítulo opcional (ej. Episodio o Cargo)';
    subInput.value = cue.subtitle || '';
    subInput.addEventListener('input', () => {
      cue.subtitle = subInput.value;
      saveSettings();
      if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
    });

    card.append(topRow, titleInput, subInput);
    els.cuesList.appendChild(card);
  });
}

/* ---- Fondo personalizado persistente (IndexedDB) ---- */
const IDB_NAME = 'audiowave';
const IDB_STORE = 'kv';

function idbOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbRun(mode, fn) {
  try {
    const db = await idbOpen();
    const result = await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, mode);
      const req = fn(tx.objectStore(IDB_STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return result;
  } catch (err) {
    console.warn('[AudioWave] IndexedDB no disponible:', err);
    return undefined;
  }
}

const idbSet = (key, value) => idbRun('readwrite', (st) => st.put(value, key));
const idbGet = (key) => idbRun('readonly', (st) => st.get(key));
const idbDelete = (key) => idbRun('readwrite', (st) => st.delete(key));

async function restoreCustomBackground() {
  const blob = await idbGet('customBg');
  if (blob instanceof Blob) {
    if (state.customBgUrl) URL.revokeObjectURL(state.customBgUrl);
    state.customBgUrl = URL.createObjectURL(blob);
    loadBackgroundImage(state.customBgUrl);
  } else {
    state.bgImageMode = 'default';
    saveSettings();
    loadBackgroundImage('assets/fondo-entrevista.jpg');
  }
}

function loadBackgroundImage(src) {
  const img = new Image();
  img.onload = () => {
    state.config.bgImage = img;
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  };
  img.onerror = () => console.warn('[AudioWave] No se pudo cargar la imagen de fondo:', src);
  img.src = src;
}

async function verifyCodecSupport() {
  const res = await checkExportSupport(state.width, state.height, state.fps, 48000, state.quality);
  if (!res.supported) {
    els.codecNotice.textContent = res.reason;
    els.codecNotice.classList.remove('hidden');
  } else {
    els.codecNotice.classList.add('hidden');
  }
}

function buildPresetSwatches() {
  els.presetSwatches.innerHTML = '';
  COLOR_PRESETS.forEach((preset, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `preset-chip${idx === 0 ? ' active' : ''}`;
    btn.title = preset.name;
    btn.setAttribute('aria-label', `Paleta ${preset.name}`);
    btn.style.background = `linear-gradient(135deg, ${preset.bgColor} 0%, ${preset.waveColor1} 55%, ${preset.waveColor2} 100%)`;
    btn.addEventListener('click', () => {
      document.querySelectorAll('.preset-chip').forEach((el) => el.classList.remove('active'));
      btn.classList.add('active');
      applyColorPreset(preset);
    });
    els.presetSwatches.appendChild(btn);
  });
}

function applyColorPreset(preset) {
  state.config.bgColor = preset.bgColor;
  state.config.bgColor2 = preset.bgColor2;
  state.config.waveColor1 = preset.waveColor1;
  state.config.waveColor2 = preset.waveColor2;
  state.config.textColor = preset.textColor;

  els.bgColorInput.value = preset.bgColor;
  els.bgColor2Input.value = preset.bgColor2;
  els.waveColor1Input.value = preset.waveColor1;
  els.waveColor2Input.value = preset.waveColor2;
  els.textColorInput.value = preset.textColor;

  saveSettings();
  drawTimelineOverview();
  if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
}

function clearActivePreset() {
  document.querySelectorAll('.preset-chip').forEach((el) => el.classList.remove('active'));
}

function bindEvents() {
  // File loading
  els.audioInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) loadAudioFile(file);
  });

  els.dropzone.addEventListener('click', () => els.audioInput.click());
  els.dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      els.audioInput.click();
    }
  });

  // Drag & drop
  ['dragenter', 'dragover'].forEach((evt) => {
    els.stageContainer.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      els.dropzone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    els.stageContainer.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      els.dropzone.classList.remove('drag-over');
    });
  });

  els.stageContainer.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) loadAudioFile(file);
  });

  // Playback controls
  els.playPauseBtn.addEventListener('click', togglePlayback);

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(document.activeElement?.tagName)) {
      if (state.audioBuffer && !state.exportAbort) {
        e.preventDefault();
        togglePlayback();
      }
    }
  });

  // Modo "solo vista previa" (16:9 centrado, pantalla completa si el navegador lo permite)
  const focusBtn = document.getElementById('focusModeBtn');
  const focusExit = document.getElementById('focusExitBtn');
  let focusIdleTimer = 0;
  const wakeFocusUi = () => {
    document.body.classList.add('focus-active');
    document.body.classList.remove('focus-idle');
    clearTimeout(focusIdleTimer);
    focusIdleTimer = setTimeout(() => {
      document.body.classList.remove('focus-active');
      document.body.classList.add('focus-idle');
    }, 2500);
  };
  const setFocusMode = async (on) => {
    const body = document.body;
    if (on === body.classList.contains('focus-mode')) return;
    body.classList.toggle('focus-mode', on);
    if (on) {
      wakeFocusUi();
      try { await document.documentElement.requestFullscreen?.(); } catch { /* sin pantalla completa: queda el modo ocupando la ventana */ }
    } else {
      clearTimeout(focusIdleTimer);
      body.classList.remove('focus-active', 'focus-idle');
      if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch { /* ignorar */ } }
    }
  };
  focusBtn.addEventListener('click', () => setFocusMode(true));
  focusExit.addEventListener('click', () => setFocusMode(false));
  document.addEventListener('fullscreenchange', () => {
    // Esc en pantalla completa sale del modo también
    if (!document.fullscreenElement) setFocusMode(false);
  });
  window.addEventListener('mousemove', () => {
    if (document.body.classList.contains('focus-mode')) wakeFocusUi();
  });
  els.previewCanvas.addEventListener('click', () => {
    if (document.body.classList.contains('focus-mode') && state.audioBuffer && !state.exportAbort) togglePlayback();
  });
  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'Escape') setFocusMode(false);
    else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      setFocusMode(!document.body.classList.contains('focus-mode'));
    }
  });

  els.volumeSlider.addEventListener('input', (e) => {
    const vol = parseFloat(e.target.value);
    if (state.gainNode && state.audioCtx) {
      state.gainNode.gain.setValueAtTime(vol, state.audioCtx.currentTime);
    }
  });

  // Timeline scrubbing
  let isScrubbing = false;
  const scrubToClientX = (clientX) => {
    if (!state.audioBuffer) return;
    const rect = els.timelineWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    seekTo(ratio * state.audioBuffer.duration);
  };

  els.timelineWrap.addEventListener('pointerdown', (e) => {
    if (!state.audioBuffer || state.exportAbort) return;
    isScrubbing = true;
    els.timelineWrap.setPointerCapture(e.pointerId);
    scrubToClientX(e.clientX);
  });

  els.timelineWrap.addEventListener('pointermove', (e) => {
    if (isScrubbing) scrubToClientX(e.clientX);
  });

  els.timelineWrap.addEventListener('pointerup', () => {
    isScrubbing = false;
  });

  // Style buttons
  els.styleButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      els.styleButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.config.style = btn.dataset.style;
      saveSettings();
      if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
    });
  });

  // Sliders
  els.barCountInput.addEventListener('input', (e) => {
    const val = parseInt(e.target.value, 10);
    state.config.barCount = val;
    state.smoothingState = new Float32Array(val);
    els.barCountVal.textContent = String(val);
    saveSettings();
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  });

  els.sensitivityInput.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    state.config.sensitivity = val;
    els.sensitivityVal.textContent = `${val.toFixed(2)}×`;
    saveSettings();
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  });

  els.thicknessInput.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    state.config.thickness = val;
    els.thicknessVal.textContent = `${val.toFixed(2)}×`;
    saveSettings();
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  });

  els.waveWidthInput.addEventListener('input', (e) => {
    const pct = parseInt(e.target.value, 10);
    state.config.waveWidthPct = pct / 100;
    els.waveWidthVal.textContent = `${pct}%`;
    saveSettings();
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  });

  els.wavePosYInput.addEventListener('input', (e) => {
    const pct = parseInt(e.target.value, 10);
    state.config.waveCenterYPct = pct / 100;
    els.wavePosYVal.textContent = `${pct}%`;
    saveSettings();
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  });

  els.bgImageInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (state.customBgUrl) URL.revokeObjectURL(state.customBgUrl);
    state.customBgUrl = URL.createObjectURL(file);
    state.bgImageMode = 'custom';
    idbSet('customBg', file);
    saveSettings();
    loadBackgroundImage(state.customBgUrl);
  });

  els.defaultBgBtn.addEventListener('click', () => {
    state.bgImageMode = 'default';
    idbDelete('customBg');
    saveSettings();
    loadBackgroundImage('assets/fondo-entrevista.jpg');
  });

  els.clearBgBtn.addEventListener('click', () => {
    state.bgImageMode = 'none';
    idbDelete('customBg');
    state.config.bgImage = null;
    els.bgImageInput.value = '';
    saveSettings();
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  });

  els.glowToggle.addEventListener('change', (e) => {
    state.config.glow = e.target.checked;
    saveSettings();
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  });

  els.showProgressToggle.addEventListener('change', (e) => {
    state.config.showProgress = e.target.checked;
    saveSettings();
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  });

  // Color pickers
  const bindColor = (input, key, redrawTimeline = false) => {
    input.addEventListener('input', (e) => {
      clearActivePreset();
      state.config[key] = e.target.value;
      saveSettings();
      if (redrawTimeline) drawTimelineOverview();
      if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
    });
  };

  bindColor(els.waveColor1Input, 'waveColor1', true);
  bindColor(els.waveColor2Input, 'waveColor2', true);
  bindColor(els.bgColorInput, 'bgColor', false);
  bindColor(els.bgColor2Input, 'bgColor2', false);
  bindColor(els.textColorInput, 'textColor', false);

  els.bgGradientToggle.addEventListener('change', (e) => {
    state.config.bgGradient = e.target.checked;
    saveSettings();
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  });

  // Title & format
  els.titleTextInput.addEventListener('input', (e) => {
    state.config.titleText = e.target.value;
    saveSettings();
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  });

  els.resolutionSelect.addEventListener('change', (e) => {
    const [w, h] = e.target.value.split('x').map(Number);
    state.width = w;
    state.height = h;
    els.previewCanvas.width = w;
    els.previewCanvas.height = h;
    saveSettings();
    verifyCodecSupport();
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  });

  els.fpsSelect.addEventListener('change', (e) => {
    state.fps = parseInt(e.target.value, 10);
    saveSettings();
    verifyCodecSupport();
  });

  els.qualitySelect.addEventListener('change', (e) => {
    state.quality = e.target.value;
    saveSettings();
  });

  els.draftToggle.addEventListener('change', (e) => {
    state.config.draft = e.target.checked;
    saveSettings();
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  });

  els.recoverableToggle.addEventListener('change', (e) => {
    state.recoverable = e.target.checked;
    saveSettings();
  });

  els.addCueBtn.addEventListener('click', () => {
    const cues = state.config.textCues;
    const last = cues[cues.length - 1];
    const nextStart = last ? Math.round(last.startSec + last.durationSec + 2) : 1;
    cues.push({
      id: state.nextCueId++,
      startSec: nextStart,
      durationSec: 5,
      tag: 'TEMA',
      title: 'Nueva entrada de texto',
      subtitle: '',
    });
    saveSettings();
    renderCuesList();
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  });

  // Export
  els.exportBtn.addEventListener('click', startExport);
  els.cancelExportBtn.addEventListener('click', () => {
    state.exportAbort?.abort();
  });

  els.previewMp4Btn.addEventListener('click', () => {
    if (!state.lastExportUrl) return;
    els.exportedVideoPlayer.src = state.lastExportUrl;
    els.videoModal.showModal();
  });

  els.closeModalBtn.addEventListener('click', () => {
    els.exportedVideoPlayer.pause();
    els.videoModal.close();
  });

  els.videoModal.addEventListener('close', () => {
    els.exportedVideoPlayer.pause();
  });

  window.addEventListener('resize', () => {
    if (state.overviewPeaks) drawTimelineOverview();
  });
}

async function loadAudioFile(file) {
  if (state.exportAbort) return; // no cambiar audio durante la exportación
  stopPlayback();

  try {
    if (!state.audioCtx) {
      state.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      state.gainNode = state.audioCtx.createGain();
      state.gainNode.gain.value = parseFloat(els.volumeSlider.value);
      state.gainNode.connect(state.audioCtx.destination);
    }

    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await state.audioCtx.decodeAudioData(arrayBuffer);

    state.audioBuffer = audioBuffer;
    console.info('[AudioWave] Audio decodificado:', {
      file: file.name,
      durationSec: Number(audioBuffer.duration.toFixed(2)),
      sampleRate: audioBuffer.sampleRate,
      channels: audioBuffer.numberOfChannels,
    });
    state.analyzer = new AudioAnalyzer(audioBuffer, 2048);
    state.overviewPeaks = state.analyzer.getOverviewPeaks(160);
    state.fileName = file.name.replace(/\.[^.]+$/, '');
    state.playOffset = 0;
    state.smoothingState = new Float32Array(state.config.barCount);

    // Update UI
    els.dropzone.classList.add('hidden');
    els.audioInfoPill.classList.remove('hidden');
    els.audioFileName.textContent = file.name;
    els.audioMetaText.textContent = `${formatTimeShort(audioBuffer.duration)} · ${Math.round(audioBuffer.sampleRate / 1000)}kHz`;
    els.loadBtnLabel.textContent = 'Cambiar audio';
    els.totalTimeLabel.textContent = formatTimeShort(audioBuffer.duration);
    els.currentTimeLabel.textContent = '00:00';
    els.playPauseBtn.disabled = false;
    els.exportBtn.disabled = false;
    els.exportResultBox.classList.add('hidden');

    if (!els.titleTextInput.value) {
      els.titleTextInput.value = state.fileName;
      state.config.titleText = state.fileName;
    }

    drawTimelineOverview();
    updateTimelinePlayhead(0);
    drawPreviewFrame(0);
  } catch (err) {
    console.error('Error decoding audio:', err);
    alert('No se pudo decodificar este archivo de audio. Prueba con MP3, WAV, OGG o M4A.');
  }
}

function getCurrentTime() {
  if (!state.audioBuffer) return 0;
  if (!state.isPlaying || !state.audioCtx) return state.playOffset;
  const elapsed = state.audioCtx.currentTime - state.playStartCtxTime;
  return Math.min(state.audioBuffer.duration, state.playOffset + elapsed);
}

function togglePlayback() {
  if (!state.audioBuffer) return;
  if (state.isPlaying) {
    pausePlayback();
  } else {
    startPlayback();
  }
}

async function startPlayback() {
  if (!state.audioBuffer || !state.audioCtx) return;
  if (state.audioCtx.state === 'suspended') {
    await state.audioCtx.resume();
  }

  if (state.playOffset >= state.audioBuffer.duration - 0.02) {
    state.playOffset = 0;
  }

  const source = state.audioCtx.createBufferSource();
  source.buffer = state.audioBuffer;
  source.connect(state.gainNode);

  state.playStartCtxTime = state.audioCtx.currentTime;
  source.start(0, state.playOffset);
  state.sourceNode = source;
  state.isPlaying = true;

  els.iconPlay.classList.add('hidden');
  els.iconPause.classList.remove('hidden');

  source.onended = () => {
    if (state.sourceNode === source && state.isPlaying) {
      state.isPlaying = false;
      state.playOffset = 0;
      els.iconPlay.classList.remove('hidden');
      els.iconPause.classList.add('hidden');
      updateTimelinePlayhead(0);
      drawPreviewFrame(0);
    }
  };

  cancelAnimationFrame(state.rafId);
  tickPlayback();
}

function pausePlayback() {
  if (!state.isPlaying) return;
  state.playOffset = getCurrentTime();
  stopSourceNode();
  state.isPlaying = false;
  els.iconPlay.classList.remove('hidden');
  els.iconPause.classList.add('hidden');
}

function stopPlayback() {
  stopSourceNode();
  state.isPlaying = false;
  state.playOffset = 0;
  els.iconPlay.classList.remove('hidden');
  els.iconPause.classList.add('hidden');
}

function stopSourceNode() {
  if (state.sourceNode) {
    try {
      state.sourceNode.onended = null;
      state.sourceNode.stop();
      state.sourceNode.disconnect();
    } catch {
      // Already stopped
    }
    state.sourceNode = null;
  }
}

function seekTo(timeSec) {
  if (!state.audioBuffer) return;
  const clamped = Math.max(0, Math.min(state.audioBuffer.duration, timeSec));
  const wasPlaying = state.isPlaying;
  if (wasPlaying) {
    stopSourceNode();
    state.isPlaying = false;
  }
  state.playOffset = clamped;
  state.smoothingState.fill(0);
  updateTimelinePlayhead(clamped);
  drawPreviewFrame(clamped);
  if (wasPlaying) {
    startPlayback();
  }
}

function tickPlayback() {
  if (!state.isPlaying) return;
  const t = getCurrentTime();
  updateTimelinePlayhead(t);
  drawPreviewFrame(t);
  state.rafId = requestAnimationFrame(tickPlayback);
}

function startIdleLoop() {
  let idleTime = 0;
  const loop = () => {
    if (!state.audioBuffer) {
      idleTime += 0.016;
      drawPreviewFrame(idleTime);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

function drawPreviewFrame(timeSec) {
  renderWaveformFrame(
    previewCtx,
    state.width,
    state.height,
    state.analyzer,
    timeSec,
    state.config,
    state.analyzer ? state.smoothingState : null
  );
}

function updateTimelinePlayhead(timeSec) {
  els.currentTimeLabel.textContent = formatTimeShort(timeSec);
  const dur = state.audioBuffer?.duration || 1;
  const pct = Math.max(0, Math.min(100, (timeSec / dur) * 100));
  els.timelinePlayhead.style.left = `${pct}%`;
}

function drawTimelineOverview() {
  if (!state.overviewPeaks) return;
  const rect = els.timelineWrap.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(100, Math.floor(rect.width * dpr));
  const h = Math.max(30, Math.floor(rect.height * dpr));
  els.timelineCanvas.width = w;
  els.timelineCanvas.height = h;

  timelineCtx.clearRect(0, 0, w, h);
  const peaks = state.overviewPeaks;
  const slotW = w / peaks.length;
  const barW = Math.max(1.5 * dpr, slotW * 0.65);

  const grad = timelineCtx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, state.config.waveColor1);
  grad.addColorStop(1, state.config.waveColor2);
  timelineCtx.fillStyle = grad;

  for (let i = 0; i < peaks.length; i++) {
    const barH = Math.max(3 * dpr, peaks[i] * (h * 0.78));
    const x = i * slotW + (slotW - barW) * 0.5;
    const y = (h - barH) * 0.5;
    timelineCtx.fillRect(x, y, barW, barH);
  }
}

function setExportLock(locked) {
  const scrollPane = document.querySelector('.controls-scroll');
  if (scrollPane) {
    scrollPane.classList.toggle('is-exporting', locked);
    scrollPane.querySelectorAll('input, select, button').forEach((el) => {
      el.disabled = locked;
    });
  }
  els.audioInput.disabled = locked;
  els.playPauseBtn.disabled = locked || !state.audioBuffer;
}

/** Fuentes web (Plus Jakarta Sans) como binarios, para que el worker dibuje igual que la página. */
async function getFontBuffers() {
  if (state.fontBuffers) return state.fontBuffers;
  const list = [];
  try {
    const link = document.querySelector('link[href*="fonts.googleapis.com/css2"]');
    if (link) {
      const css = await (await fetch(link.href)).text();
      const blocks = [...css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]+)\}/g)];
      await Promise.all(
        blocks
          .filter(([, subset]) => subset === 'latin' || subset === 'latin-ext')
          .map(async ([, , body]) => {
            const url = body.match(/url\(([^)]+)\)/)?.[1]?.replace(/["']/g, '');
            if (!url) return;
            const weight = body.match(/font-weight:\s*(\d+)/)?.[1] || '400';
            const unicodeRange = body.match(/unicode-range:\s*([^;]+)/)?.[1]?.trim();
            const data = await (await fetch(url)).arrayBuffer();
            list.push({ family: 'Plus Jakarta Sans', weight, unicodeRange, data });
          })
      );
    }
  } catch (err) {
    console.warn('[AudioWave] No se pudieron obtener las fuentes para el worker:', err);
  }
  state.fontBuffers = list;
  return list;
}

/** Copia de los canales a exportar (máx. 2) a 44.1/48 kHz; remuestrea aquí porque el worker no tiene OfflineAudioContext. */
async function prepareExportChannels() {
  let buf = state.audioBuffer;
  if (buf.sampleRate !== 48000 && buf.sampleRate !== 44100) {
    const off = new OfflineAudioContext(2, Math.ceil(buf.duration * 48000), 48000);
    const src = off.createBufferSource();
    src.buffer = buf;
    src.connect(off.destination);
    src.start(0);
    buf = await off.startRendering();
  }
  const count = Math.min(2, buf.numberOfChannels);
  const channels = [];
  for (let ch = 0; ch < count; ch++) channels.push(buf.getChannelData(ch).slice());
  return { channels, sampleRate: buf.sampleRate };
}

/**
 * Exporta en un Worker (render + codificación fuera del hilo principal).
 * Rechaza con { fallback: true } si el entorno no lo permite, para usar el hilo principal.
 */
async function exportInWorker({ frozenConfig, fileHandle, signal, onProgress }) {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    throw Object.assign(new Error('Worker/OffscreenCanvas no soportados'), { fallback: true });
  }

  const { channels, sampleRate } = await prepareExportChannels();
  const fonts = (await getFontBuffers()).map((f) => ({ ...f, data: f.data.slice(0) }));
  const bgBitmap = frozenConfig.bgImage ? await createImageBitmap(frozenConfig.bgImage) : null;
  const { bgImage, ...config } = frozenConfig;

  let worker;
  try {
    worker = new Worker(new URL('./export-worker.js', import.meta.url), { type: 'module' });
  } catch (err) {
    throw Object.assign(err, { fallback: true });
  }

  return new Promise((resolve, reject) => {
    let started = false;
    const finish = (fn, value) => {
      signal.removeEventListener('abort', onAbort);
      worker.terminate();
      fn(value);
    };
    const onAbort = () => worker.postMessage({ type: 'abort' });
    signal.addEventListener('abort', onAbort);

    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') {
        started = true;
        onProgress(m);
      } else if (m.type === 'done') {
        finish(resolve, m);
      } else if (m.type === 'error') {
        if (m.name === 'AbortError') finish(reject, new DOMException('Exportación cancelada', 'AbortError'));
        else
          finish(
            reject,
            Object.assign(new Error(m.message), {
              name: m.name,
              fallback: !started && m.name === 'DataCloneError',
              partialSaved: m.partialSaved,
              partialSeconds: m.partialSeconds,
            })
          );
      }
    };
    worker.onerror = (e) => {
      e.preventDefault?.();
      finish(reject, Object.assign(new Error(e.message || 'Error en el worker'), { fallback: !started }));
    };

    try {
      worker.postMessage(
        {
          type: 'start',
          channels,
          sampleRate,
          config,
          bgBitmap,
          fonts,
          fileHandle,
          width: state.width,
          height: state.height,
          fps: state.fps,
          quality: state.quality,
          recoverable: state.recoverable,
        },
        [...channels.map((c) => c.buffer), ...(bgBitmap ? [bgBitmap] : []), ...fonts.map((f) => f.data)]
      );
    } catch (err) {
      finish(reject, Object.assign(err, { fallback: true }));
    }
  });
}

function fmtClock(date) {
  return date.toLocaleTimeString('es', { hour12: false });
}

function fmtDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min ${String(s).padStart(2, '0')} s`;
  if (m > 0) return `${m} min ${String(s).padStart(2, '0')} s`;
  return `${s} s`;
}

function describeExportError(err) {
  let msg;
  if (err?.name === 'QuotaExceededError') msg = 'No hay espacio suficiente en el disco para guardar el video.';
  else if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') msg = 'El navegador no permitió escribir el archivo. Vuelve a elegir la ubicación de guardado.';
  else if (err?.name === 'EncodingError' || /encod/i.test(err?.message || '')) msg = `Falló el codificador de video del navegador (${err.message}). Prueba con menor resolución, 30 fps o calidad Ligera.`;
  else msg = err?.message || 'Error al generar el video MP4.';
  if (err?.partialSaved) {
    const sec = Math.round(err.partialSeconds || 0);
    msg += ` Se conservó un MP4 parcial reproducible (hasta ~${formatTimeShort(sec)}) en la ubicación elegida.`;
  }
  return msg;
}

async function startExport() {
  if (!state.audioBuffer || !state.analyzer) return;

  if (state.isPlaying) pausePlayback();

  const outName = `${state.fileName || 'audiowave'}-wave.mp4`;
  let fileHandle = null;
  let pickerNotice = '';
  const useSavePicker = !new URLSearchParams(window.location.search).has('noSavePicker');
  if (useSavePicker && state.audioBuffer.duration >= 60 && typeof window.showSaveFilePicker === 'function') {
    try {
      fileHandle = await window.showSaveFilePicker({
        suggestedName: outName,
        types: [{ description: 'Video MP4', accept: { 'video/mp4': ['.mp4'] } }],
      });
      console.info('[AudioWave] Escritura directa a disco activada:', outName);
    } catch (pickerErr) {
      if (pickerErr?.name === 'AbortError') {
        console.warn('[AudioWave] Diálogo de guardado cancelado por el usuario.');
        return;
      }
      console.warn('[AudioWave] showSaveFilePicker falló, usando memoria:', pickerErr);
      pickerNotice = 'No se pudo abrir el diálogo de guardado: el video se generará en memoria y se descargará al terminar.';
    }
  }

  console.info('[AudioWave] Iniciando exportación MP4:', {
    outName,
    width: state.width,
    height: state.height,
    fps: state.fps,
    durationSec: Number(state.audioBuffer.duration.toFixed(2)),
    streamedToDisk: Boolean(fileHandle),
  });

  state.exportAbort = new AbortController();
  const startedAt = new Date();
  let lastProgress = 0;
  const renderTimes = () => {
    const elapsed = Date.now() - startedAt.getTime();
    let text = `Inicio ${fmtClock(startedAt)} · Transcurrido ${fmtDuration(elapsed)}`;
    if (lastProgress > 0.08 && lastProgress < 1) {
      text += ` · Restante ~${fmtDuration((elapsed * (1 - lastProgress)) / lastProgress)}`;
    }
    els.exportTimeText.textContent = text;
  };
  renderTimes();
  const timeTicker = setInterval(renderTimes, 1000);
  setExportLock(true);
  els.exportBtn.disabled = true;
  els.exportResultBox.classList.add('hidden');
  els.codecNotice.classList.add('hidden');
  if (pickerNotice) {
    els.codecNotice.textContent = pickerNotice;
    els.codecNotice.classList.remove('hidden');
  }
  els.exportProgressBox.classList.remove('hidden');
  els.exportProgressBar.style.width = '0%';
  els.exportPctText.textContent = '0%';
  els.exportPhaseText.textContent = 'Iniciando...';

  const frozenConfig = {
    ...state.config,
    textCues: state.config.textCues.map((c) => ({ ...c })),
  };

  try {
    const onProgress = ({ phase, progress }) => {
      lastProgress = progress;
      const pct = Math.round(progress * 100);
      els.exportPhaseText.textContent = phase;
      els.exportPctText.textContent = `${pct}%`;
      els.exportProgressBar.style.width = `${pct}%`;
    };
    const signal = state.exportAbort.signal;

    let result;
    try {
      result = await exportInWorker({ frozenConfig, fileHandle, signal, onProgress });
    } catch (workerErr) {
      if (!workerErr?.fallback) throw workerErr;
      console.warn('[AudioWave] Worker no disponible, exportando en el hilo principal:', workerErr.message);
      result = await exportToMp4({
        audioBuffer: state.audioBuffer,
        analyzer: state.analyzer,
        config: frozenConfig,
        width: state.width,
        height: state.height,
        fps: state.fps,
        fileHandle,
        quality: state.quality,
        recoverable: state.recoverable,
        signal,
        onProgress,
      });
    }
    const { blob, streamedToDisk } = result;
    const finishedAt = new Date();
    const totalMs = finishedAt.getTime() - startedAt.getTime();
    els.exportStartText.textContent = fmtClock(startedAt);
    els.exportEndText.textContent = fmtClock(finishedAt);
    els.exportTotalText.textContent = fmtDuration(totalMs);
    els.exportSpeedText.textContent = `${(state.audioBuffer.duration / Math.max(0.001, totalMs / 1000)).toFixed(1)}× tiempo real`;
    console.info(`[AudioWave] Conversión: inicio ${fmtClock(startedAt)}, fin ${fmtClock(finishedAt)}, total ${fmtDuration(totalMs)}`);

    els.exportProgressBox.classList.add('hidden');
    console.info('[AudioWave] Exportación finalizada:', {
      streamedToDisk,
      sizeBytes: blob?.size ?? null,
    });

    if (streamedToDisk) {
      els.exportResultText.textContent = 'MP4 guardado en disco';
      els.downloadMp4Link.classList.add('hidden');
      els.previewMp4Btn.classList.add('hidden');
      els.exportResultBox.classList.remove('hidden');
    } else {
      if (state.lastExportUrl) {
        URL.revokeObjectURL(state.lastExportUrl);
      }
      state.lastExportUrl = URL.createObjectURL(blob);

      const sizeMb = (blob.size / (1024 * 1024)).toFixed(1);
      els.downloadMp4Link.classList.remove('hidden');
      els.previewMp4Btn.classList.remove('hidden');
      els.downloadMp4Link.href = state.lastExportUrl;
      els.downloadMp4Link.download = outName;
      els.exportResultText.textContent = `MP4 listo (${sizeMb} MB)`;
      els.exportResultBox.classList.remove('hidden');

      // Trigger automatic download
      els.downloadMp4Link.click();
    }
  } catch (err) {
    els.exportProgressBox.classList.add('hidden');
    if (err?.name === 'AbortError') {
      console.warn('[AudioWave] Exportación cancelada.');
    } else {
      console.error('[AudioWave] Error en exportación MP4:', err);
      els.codecNotice.textContent = describeExportError(err);
      els.codecNotice.classList.remove('hidden');
    }
  } finally {
    clearInterval(timeTicker);
    state.exportAbort = null;
    setExportLock(false);
    els.exportBtn.disabled = false;
  }
}

init();
