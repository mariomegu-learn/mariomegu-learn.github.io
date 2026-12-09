import { AudioAnalyzer } from './fft.js';
import { COLOR_PRESETS, formatTimeShort, renderWaveformFrame } from './renderer.js';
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
  addCueBtn: document.getElementById('addCueBtn'),
  cuesList: document.getElementById('cuesList'),

  codecNotice: document.getElementById('codecNotice'),
  exportBtn: document.getElementById('exportBtn'),
  exportProgressBox: document.getElementById('exportProgressBox'),
  exportPhaseText: document.getElementById('exportPhaseText'),
  exportPctText: document.getElementById('exportPctText'),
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
  buildPresetSwatches();
  loadSettings();
  syncUIFromState();
  renderCuesList();
  bindEvents();
  if (state.bgImageMode !== 'none') {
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

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.width && data.height) {
      state.width = Number(data.width);
      state.height = Number(data.height);
    }
    if (data.fps) state.fps = Number(data.fps);
    if (data.nextCueId) state.nextCueId = Number(data.nextCueId);
    if (data.bgImageMode) state.bgImageMode = data.bgImageMode;
    if (data.config) {
      const c = data.config;
      Object.assign(state.config, {
        style: c.style || state.config.style,
        barCount: Number(c.barCount) || state.config.barCount,
        sensitivity: Number(c.sensitivity) || state.config.sensitivity,
        thickness: Number(c.thickness) || state.config.thickness,
        waveWidthPct: c.waveWidthPct ?? state.config.waveWidthPct,
        waveCenterYPct: c.waveCenterYPct ?? state.config.waveCenterYPct,
        glow: typeof c.glow === 'boolean' ? c.glow : state.config.glow,
        showProgress: typeof c.showProgress === 'boolean' ? c.showProgress : state.config.showProgress,
        bgGradient: typeof c.bgGradient === 'boolean' ? c.bgGradient : state.config.bgGradient,
        bgColor: c.bgColor || state.config.bgColor,
        bgColor2: c.bgColor2 || state.config.bgColor2,
        waveColor1: c.waveColor1 || state.config.waveColor1,
        waveColor2: c.waveColor2 || state.config.waveColor2,
        textColor: c.textColor || state.config.textColor,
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

function loadBackgroundImage(src) {
  const img = new Image();
  img.onload = () => {
    state.config.bgImage = img;
    if (!state.isPlaying) drawPreviewFrame(getCurrentTime());
  };
  img.src = src;
}

async function verifyCodecSupport() {
  const res = await checkExportSupport(state.width, state.height, state.fps);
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
      if (state.audioBuffer) {
        e.preventDefault();
        togglePlayback();
      }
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
    if (!state.audioBuffer) return;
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
    const url = URL.createObjectURL(file);
    state.bgImageMode = 'custom';
    loadBackgroundImage(url);
  });

  els.defaultBgBtn.addEventListener('click', () => {
    state.bgImageMode = 'default';
    saveSettings();
    loadBackgroundImage('assets/fondo-entrevista.jpg');
  });

  els.clearBgBtn.addEventListener('click', () => {
    state.bgImageMode = 'none';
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

async function startExport() {
  if (!state.audioBuffer || !state.analyzer) return;

  if (state.isPlaying) pausePlayback();

  const outName = `${state.fileName || 'audiowave'}-wave.mp4`;
  let fileWritableStream = null;
  const useSavePicker = !new URLSearchParams(window.location.search).has('noSavePicker');
  if (useSavePicker && state.audioBuffer.duration >= 180 && typeof window.showSaveFilePicker === 'function') {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: outName,
        types: [{ description: 'Video MP4', accept: { 'video/mp4': ['.mp4'] } }],
      });
      fileWritableStream = await handle.createWritable();
      console.info('[AudioWave] Escritura directa a disco activada:', outName);
    } catch (pickerErr) {
      if (pickerErr?.name === 'AbortError') {
        console.warn('[AudioWave] Diálogo de guardado cancelado por el usuario.');
        return;
      }
      console.warn('[AudioWave] showSaveFilePicker falló, usando memoria:', pickerErr);
    }
  }

  console.info('[AudioWave] Iniciando exportación MP4:', {
    outName,
    width: state.width,
    height: state.height,
    fps: state.fps,
    durationSec: Number(state.audioBuffer.duration.toFixed(2)),
    streamedToDisk: Boolean(fileWritableStream),
  });

  state.exportAbort = new AbortController();
  setExportLock(true);
  els.exportBtn.disabled = true;
  els.exportResultBox.classList.add('hidden');
  els.codecNotice.classList.add('hidden');
  els.exportProgressBox.classList.remove('hidden');
  els.exportProgressBar.style.width = '0%';
  els.exportPctText.textContent = '0%';
  els.exportPhaseText.textContent = 'Iniciando...';

  const frozenConfig = {
    ...state.config,
    textCues: state.config.textCues.map((c) => ({ ...c })),
  };

  try {
    const { blob, streamedToDisk } = await exportToMp4({
      audioBuffer: state.audioBuffer,
      analyzer: state.analyzer,
      config: frozenConfig,
      width: state.width,
      height: state.height,
      fps: state.fps,
      fileWritableStream,
      signal: state.exportAbort.signal,
      onProgress: ({ phase, progress }) => {
        const pct = Math.round(progress * 100);
        els.exportPhaseText.textContent = phase;
        els.exportPctText.textContent = `${pct}%`;
        els.exportProgressBar.style.width = `${pct}%`;
      },
    });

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
      els.codecNotice.textContent = err?.message || 'Error al generar el video MP4.';
      els.codecNotice.classList.remove('hidden');
    }
  } finally {
    state.exportAbort = null;
    setExportLock(false);
    els.exportBtn.disabled = false;
  }
}

init();
