/**
 * Canvas 2D Waveform Renderer
 * Renders identical frames for both live preview and offline MP4 export.
 */

export const COLOR_PRESETS = [
  {
    id: 'studio-cobalt',
    name: 'Studio Cobalto',
    bgColor: '#0E121B',
    bgColor2: '#162038',
    waveColor1: '#3B82F6',
    waveColor2: '#38BDF8',
    textColor: '#F1F5F9',
  },
  {
    id: 'amber-vinyl',
    name: 'Ámbar Vinilo',
    bgColor: '#120F0D',
    bgColor2: '#261A12',
    waveColor1: '#F59E0B',
    waveColor2: '#FB7185',
    textColor: '#FEF3C7',
  },
  {
    id: 'emerald-pulse',
    name: 'Pulso Esmeralda',
    bgColor: '#0A1312',
    bgColor2: '#102A26',
    waveColor1: '#10B981',
    waveColor2: '#2DD4BF',
    textColor: '#ECFDF5',
  },
  {
    id: 'violet-synth',
    name: 'Synth Violeta',
    bgColor: '#120E1A',
    bgColor2: '#231638',
    waveColor1: '#8B5CF6',
    waveColor2: '#EC4899',
    textColor: '#F5F3FF',
  },
  {
    id: 'monochrome',
    name: 'Monocromo',
    bgColor: '#111113',
    bgColor2: '#1E1E22',
    waveColor1: '#F4F4F5',
    waveColor2: '#A1A1AA',
    textColor: '#FFFFFF',
  },
];

/**
 * Formats seconds into MM:SS
 * @param {number} sec
 * @returns {string}
 */
export function formatTimeShort(sec) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const bgCache = {
  canvas: null,
  key: '',
};

function getCachedBackground(width, height, config) {
  const imgSrc = config.bgImage ? config.bgImage.currentSrc || config.bgImage.src || 'img' : '';
  const key = `${width}x${height}|${imgSrc}|${Boolean(config.bgGradient)}|${config.bgColor}|${config.bgColor2}`;
  if (bgCache.canvas && bgCache.key === key) {
    return bgCache.canvas;
  }

  const c =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement('canvas'), { width, height });
  if (c.width !== width) c.width = width;
  if (c.height !== height) c.height = height;
  const bctx = c.getContext('2d', { alpha: false });

  if (config.bgImage) {
    drawCoverImage(bctx, config.bgImage, width, height);
  } else if (config.bgGradient) {
    const grad = bctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      Math.min(width, height) * 0.05,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78
    );
    grad.addColorStop(0, config.bgColor2);
    grad.addColorStop(1, config.bgColor);
    bctx.fillStyle = grad;
    bctx.fillRect(0, 0, width, height);
  } else {
    bctx.fillStyle = config.bgColor;
    bctx.fillRect(0, 0, width, height);
  }

  bgCache.canvas = c;
  bgCache.key = key;
  return c;
}

/**
 * Draws a single video frame onto `ctx`.
 * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} ctx
 * @param {number} width
 * @param {number} height
 * @param {import('./fft.js').AudioAnalyzer|null} analyzer
 * @param {number} currentTime
 * @param {object} config
 * @param {Float32Array|null} smoothingState
 */
export function renderWaveformFrame(ctx, width, height, analyzer, currentTime, config, smoothingState) {
  ctx.save();

  // 1. Background (pre-rendered & cached for fast 30+ min exports)
  const bg = getCachedBackground(width, height, config);
  ctx.drawImage(bg, 0, 0);

  const minDim = Math.min(width, height);
  const barCount = config.barCount || 64;
  const sensitivity = config.sensitivity ?? 1.0;
  const smoothing = config.smoothing ?? 0.68;
  const thickness = config.thickness ?? 1.0;

  // Compute spectrum or waveform data
  let spectrum = null;
  if (analyzer) {
    spectrum = analyzer.getSpectrumAt(currentTime, barCount, smoothingState, smoothing, sensitivity);
  } else {
    // Idle preview wave when no audio is loaded
    spectrum = new Float32Array(barCount);
    for (let i = 0; i < barCount; i++) {
      const x = i / barCount;
      spectrum[i] = 0.12 + 0.14 * Math.sin(x * Math.PI * 3 + currentTime * 2) ** 2;
    }
  }

  // Create wave gradient
  const waveGrad = ctx.createLinearGradient(width * 0.1, height * 0.5, width * 0.9, height * 0.5);
  waveGrad.addColorStop(0, config.waveColor1);
  waveGrad.addColorStop(1, config.waveColor2);

  // Subtle glow if enabled
  if (config.glow) {
    ctx.shadowColor = config.waveColor1;
    ctx.shadowBlur = Math.round(minDim * 0.022);
  }

  const centerYPct = config.waveCenterYPct ?? (config.titleText ? 0.47 : 0.5);
  const centerY = height * centerYPct;

  // 2. Draw Wave Style
  switch (config.style) {
    case 'mirrored':
      drawMirroredBars(ctx, width, height, centerY, spectrum, waveGrad, thickness, minDim);
      break;
    case 'bars':
      drawClassicBars(ctx, width, height, spectrum, waveGrad, thickness, minDim, config);
      break;
    case 'radial':
      drawRadialWave(ctx, width, height, centerY, spectrum, waveGrad, thickness, minDim);
      break;
    case 'wave':
      drawSmoothWave(ctx, width, height, centerY, analyzer, currentTime, spectrum, waveGrad, thickness, sensitivity, minDim, config);
      break;
    case 'ribbon':
      drawRibbonMeshWave(ctx, width, height, centerY, analyzer, currentTime, spectrum, thickness, sensitivity, minDim, config);
      break;
    default:
      drawMirroredBars(ctx, width, height, centerY, spectrum, waveGrad, thickness, minDim);
  }

  // Reset shadow before drawing crisp text/progress
  ctx.shadowBlur = 0;

  // 3. Top Title Overlay
  if (config.titleText && config.titleText.trim()) {
    const titleStr = config.titleText.trim();
    const fontSize = Math.round(minDim * 0.032);
    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif`;
    const maxTextW = width * 0.78;
    const measuredW = Math.min(maxTextW, ctx.measureText(titleStr).width);
    const padX = Math.round(minDim * 0.03);
    const padY = Math.round(minDim * 0.014);
    const pillW = measuredW + padX * 2;
    const pillH = fontSize + padY * 2;
    const pillX = (width - pillW) * 0.5;
    const pillY = height * 0.055;

    ctx.fillStyle = 'rgba(10, 14, 24, 0.72)';
    roundRect(ctx, pillX, pillY, pillW, pillH, pillH * 0.5);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = Math.max(1, minDim * 0.0016);
    ctx.stroke();

    ctx.fillStyle = config.textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(titleStr, width * 0.5, pillY + pillH * 0.52, maxTextW);
  }

  // 3.5 Dynamic Broadcast Lower-Third Cues
  if (Array.isArray(config.textCues) && config.textCues.length > 0) {
    drawNewsLowerThirds(ctx, width, height, currentTime, config, minDim);
  }

  // 4. Optional Progress & Timecode in Video
  if (config.showProgress && analyzer) {
    const duration = analyzer.duration || 1;
    const progress = Math.max(0, Math.min(1, currentTime / duration));
    const barW = width * 0.68;
    const barH = Math.max(3, Math.round(minDim * 0.0045));
    const barX = (width - barW) * 0.5;
    const barY = height * 0.915;

    // Track
    ctx.fillStyle = withAlpha(config.textColor, 0.18);
    roundRect(ctx, barX, barY, barW, barH, barH / 2);
    ctx.fill();

    // Fill
    ctx.fillStyle = waveGrad;
    if (progress > 0) {
      roundRect(ctx, barX, barY, Math.max(barH, barW * progress), barH, barH / 2);
      ctx.fill();
    }

    // Time labels
    const timeSize = Math.round(minDim * 0.021);
    ctx.font = `500 ${timeSize}px "Plus Jakarta Sans", system-ui, monospace`;
    ctx.fillStyle = withAlpha(config.textColor, 0.72);
    ctx.textBaseline = 'middle';

    ctx.textAlign = 'right';
    ctx.fillText(formatTimeShort(currentTime), barX - minDim * 0.018, barY + barH * 0.5);

    ctx.textAlign = 'left';
    ctx.fillText(formatTimeShort(duration), barX + barW + minDim * 0.018, barY + barH * 0.5);
  }

  ctx.restore();
}

function drawMirroredBars(ctx, width, height, centerY, spectrum, fillStyle, thickness, minDim) {
  const count = spectrum.length;
  const areaWidth = width * 0.78;
  const startX = (width - areaWidth) * 0.5;
  const slotW = areaWidth / count;
  const barW = Math.max(2, slotW * 0.62 * thickness);
  const maxHalfH = height * 0.28;
  const minHalfH = Math.max(2, minDim * 0.004);
  const radius = Math.min(barW * 0.5, minDim * 0.01);

  ctx.fillStyle = fillStyle;
  for (let i = 0; i < count; i++) {
    const amp = spectrum[i];
    const halfH = Math.max(minHalfH, amp * maxHalfH);
    const x = startX + i * slotW + (slotW - barW) * 0.5;
    roundRect(ctx, x, centerY - halfH, barW, halfH * 2, radius);
    ctx.fill();
  }
}

function drawClassicBars(ctx, width, height, spectrum, fillStyle, thickness, minDim, config) {
  const count = spectrum.length;
  const areaWidth = width * 0.8;
  const startX = (width - areaWidth) * 0.5;
  const slotW = areaWidth / count;
  const barW = Math.max(2, slotW * 0.66 * thickness);
  const bottomY = config.showProgress ? height * 0.82 : height * 0.85;
  const maxH = height * 0.54;
  const minH = Math.max(3, minDim * 0.005);
  const radius = Math.min(barW * 0.45, minDim * 0.008);

  ctx.fillStyle = fillStyle;
  for (let i = 0; i < count; i++) {
    const h = Math.max(minH, spectrum[i] * maxH);
    const x = startX + i * slotW + (slotW - barW) * 0.5;
    roundRect(ctx, x, bottomY - h, barW, h, radius);
    ctx.fill();
  }
}

function drawRadialWave(ctx, width, height, centerY, spectrum, strokeStyle, thickness, minDim) {
  const count = spectrum.length;
  const cx = width * 0.5;
  const cy = centerY;

  // Bass energy pulse for inner ring
  let bass = 0;
  const bassBins = Math.max(1, Math.floor(count * 0.14));
  for (let i = 0; i < bassBins; i++) bass += spectrum[i];
  bass /= bassBins;

  const baseRadius = minDim * (0.19 + bass * 0.025);
  const maxBarLen = minDim * 0.21;

  // Subtle inner circle
  ctx.beginPath();
  ctx.arc(cx, cy, baseRadius * 0.92, 0, Math.PI * 2);
  ctx.strokeStyle = withAlpha('#ffffff', 0.14);
  ctx.lineWidth = Math.max(1.5, minDim * 0.003);
  ctx.stroke();

  ctx.strokeStyle = strokeStyle;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2, ((Math.PI * 2 * baseRadius) / count) * 0.52 * thickness);

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 - Math.PI * 0.5;
    const len = Math.max(minDim * 0.008, spectrum[i] * maxBarLen);
    const x1 = cx + Math.cos(angle) * baseRadius;
    const y1 = cy + Math.sin(angle) * baseRadius;
    const x2 = cx + Math.cos(angle) * (baseRadius + len);
    const y2 = cy + Math.sin(angle) * (baseRadius + len);

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
}

function drawSmoothWave(ctx, width, height, centerY, analyzer, currentTime, spectrum, strokeStyle, thickness, sensitivity, minDim, config) {
  const points = 160;
  const areaWidth = width * 0.82;
  const startX = (width - areaWidth) * 0.5;
  const maxAmp = height * 0.24;

  let samples;
  if (analyzer) {
    samples = analyzer.getWaveformAt(currentTime, points, 48, sensitivity);
  } else {
    samples = new Float32Array(points);
    for (let i = 0; i < points; i++) {
      const t = i / points;
      samples[i] = Math.sin(t * Math.PI * 6 + currentTime * 3) * Math.sin(t * Math.PI) * 0.45;
    }
  }

  // Taper edges smoothly
  const getPoint = (i) => {
    const t = i / (points - 1);
    const env = Math.sin(t * Math.PI); // 0 at ends, 1 in middle
    return {
      x: startX + t * areaWidth,
      y: centerY + samples[i] * env * maxAmp,
    };
  };

  // Draw soft filled mirror silhouette behind the main line
  ctx.beginPath();
  for (let i = 0; i < points; i++) {
    const p = getPoint(i);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else {
      const prev = getPoint(i - 1);
      const midX = (prev.x + p.x) * 0.5;
      const midY = (prev.y + p.y) * 0.5;
      ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
    }
  }
  ctx.lineWidth = Math.max(2.5, minDim * 0.0055 * thickness);
  ctx.strokeStyle = strokeStyle;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();

  // Secondary harmonic ribbon using spectrum energy
  let avgEnergy = 0;
  for (let i = 0; i < spectrum.length; i++) avgEnergy += spectrum[i];
  avgEnergy /= spectrum.length;

  ctx.beginPath();
  for (let i = 0; i < points; i++) {
    const t = i / (points - 1);
    const env = Math.sin(t * Math.PI);
    const x = startX + t * areaWidth;
    const y = centerY - samples[i] * env * maxAmp * (0.55 + avgEnergy * 0.5);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineWidth = Math.max(1.5, minDim * 0.0025 * thickness);
  ctx.strokeStyle = withAlpha(config.waveColor2, 0.42);
  ctx.stroke();
}

const _ribbonCache = new WeakMap();

function getRibbonCache(ctx, startX, centerY, areaWidth, layers, points, len, waveColor1, waveColor2) {
  let entry = _ribbonCache.get(ctx);
  if (
    entry &&
    entry.startX === startX &&
    entry.centerY === centerY &&
    entry.areaWidth === areaWidth &&
    entry.layers === layers &&
    entry.points === points &&
    entry.len === len &&
    entry.waveColor1 === waveColor1 &&
    entry.waveColor2 === waveColor2
  ) {
    return entry;
  }

  const axisGrad = ctx.createLinearGradient(startX, centerY, startX + areaWidth, centerY);
  axisGrad.addColorStop(0, 'rgba(255,255,255,0)');
  axisGrad.addColorStop(0.15, withAlpha(waveColor1, 0.35));
  axisGrad.addColorStop(0.5, 'rgba(255,255,255,0.65)');
  axisGrad.addColorStop(0.85, withAlpha(waveColor2, 0.35));
  axisGrad.addColorStop(1, 'rgba(255,255,255,0)');

  const layerGrads = new Array(layers);
  const layerScale = new Float32Array(layers);
  const freqShift = new Float32Array(layers);
  const depthArr = new Float32Array(layers);

  for (let l = 0; l < layers; l++) {
    const depth = l / (layers - 1);
    depthArr[l] = depth;
    layerScale[l] = 0.42 + 0.58 * Math.sin(depth * Math.PI * 0.78 + 0.22);
    freqShift[l] = 1 + (depth - 0.5) * 0.18;

    const isHighlight = l === layers - 1 || l === layers - 2;
    const alpha = isHighlight ? 0.85 : 0.07 + 0.22 * Math.sin(depth * Math.PI);

    const grad = ctx.createLinearGradient(startX, centerY, startX + areaWidth, centerY);
    if (l === layers - 1) {
      grad.addColorStop(0, withAlpha(waveColor1, 0.2));
      grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.92)');
      grad.addColorStop(1, withAlpha(waveColor2, 0.2));
    } else {
      grad.addColorStop(0, withAlpha(waveColor1, alpha * 0.35));
      grad.addColorStop(0.35, withAlpha(waveColor1, alpha));
      grad.addColorStop(0.65, withAlpha(waveColor2, alpha));
      grad.addColorStop(1, withAlpha(waveColor2, alpha * 0.35));
    }
    layerGrads[l] = grad;
  }

  const tArr = new Float32Array(points);
  const envArr = new Float32Array(points);
  const xPos = new Float32Array(points);
  const specIdx = new Uint16Array(points);
  for (let i = 0; i < points; i++) {
    const t = i / (points - 1);
    tArr[i] = t;
    envArr[i] = Math.pow(Math.sin(t * Math.PI), 1.65);
    xPos[i] = startX + t * areaWidth;
    specIdx[i] = Math.min(len - 1, Math.floor(t * len));
  }

  entry = {
    startX,
    centerY,
    areaWidth,
    layers,
    points,
    len,
    waveColor1,
    waveColor2,
    axisGrad,
    layerGrads,
    layerScale,
    freqShift,
    depthArr,
    tArr,
    envArr,
    xPos,
    specIdx,
  };
  _ribbonCache.set(ctx, entry);
  return entry;
}

function drawRibbonMeshWave(ctx, width, height, centerY, analyzer, currentTime, spectrum, thickness, sensitivity, minDim, config) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const widthPct = config.waveWidthPct ?? 0.88;
  const areaWidth = width * widthPct;
  const startX = (width - areaWidth) * 0.5;
  const points = 96;
  const layers = 14;
  const maxAmp = height * 0.27;

  // Extract 3 frequency bands from spectrum for organic multi-lobe motion
  const len = spectrum.length || 1;
  let low = 0, mid = 0, high = 0;
  const b1 = Math.max(1, Math.floor(len * 0.25));
  const b2 = Math.max(b1 + 1, Math.floor(len * 0.65));
  for (let i = 0; i < len; i++) {
    if (i < b1) low += spectrum[i];
    else if (i < b2) mid += spectrum[i];
    else high += spectrum[i];
  }
  low = (low / b1) * sensitivity;
  mid = (mid / (b2 - b1)) * sensitivity;
  high = (high / Math.max(1, len - b2)) * sensitivity;

  const lowAmp = 0.28 + low * 0.75;
  const midAmp = 0.18 + mid * 0.65;
  const highAmp = 0.08 + high * 0.45;

  const samples = analyzer
    ? analyzer.getWaveformAt(currentTime, points, 42, sensitivity)
    : null;

  const cache = getRibbonCache(
    ctx,
    startX,
    centerY,
    areaWidth,
    layers,
    points,
    len,
    config.waveColor1,
    config.waveColor2
  );

  // Subtle horizontal glowing axis
  ctx.beginPath();
  ctx.moveTo(startX, centerY);
  ctx.lineTo(startX + areaWidth, centerY);
  ctx.strokeStyle = cache.axisGrad;
  ctx.lineWidth = Math.max(1, minDim * 0.0022 * thickness);
  ctx.stroke();

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const baseLineW = Math.max(1, minDim * 0.0018 * thickness);
  const topLineW = Math.max(1, minDim * 0.003 * thickness);
  const { tArr, envArr, xPos, specIdx, layerGrads, layerScale, freqShift, depthArr } = cache;

  // Layered 3D mesh ribbons
  for (let l = 0; l < layers; l++) {
    const depth = depthArr[l];
    const phase = currentTime * 2.6 + depth * 1.45;
    const lScale = layerScale[l] * maxAmp;
    const fShift = freqShift[l];
    const k1 = Math.PI * 5 * fShift;
    const k2 = Math.PI * 9 * fShift;
    const p2 = -phase * 0.7 + depth * 2.1;
    const k3 = Math.PI * 14;
    const p3 = phase * 1.2;

    ctx.beginPath();
    for (let i = 0; i < points; i++) {
      const t = tArr[i];
      const localSpec = spectrum[specIdx[i]];

      const wave1 = Math.sin(t * k1 + phase) * lowAmp;
      const wave2 = Math.sin(t * k2 + p2) * midAmp;
      const wave3 = Math.cos(t * k3 + p3) * highAmp;
      const timeSample = samples ? samples[i] * 0.45 : 0;

      const combined = (wave1 + wave2 + wave3) * (0.45 + localSpec * 0.75) + timeSample;
      const y = centerY + combined * envArr[i] * lScale;

      if (i === 0) ctx.moveTo(xPos[i], y);
      else ctx.lineTo(xPos[i], y);
    }

    ctx.strokeStyle = layerGrads[l];
    ctx.lineWidth = l === layers - 1 ? topLineW : baseLineW;
    ctx.stroke();
  }

  ctx.restore();
}

function drawNewsLowerThirds(ctx, width, height, currentTime, config, minDim) {
  const cues = config.textCues;
  // Find active cue (last matching if overlapping)
  let activeCue = null;
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    const dur = Math.max(0.5, Number(c.durationSec) || 5);
    const start = Math.max(0, Number(c.startSec) || 0);
    if (c.title?.trim() && currentTime >= start && currentTime <= start + dur) {
      activeCue = { ...c, startSec: start, durationSec: dur };
    }
  }
  if (!activeCue) return;

  const elapsed = currentTime - activeCue.startSec;
  const remaining = activeCue.startSec + activeCue.durationSec - currentTime;
  const enterDur = Math.min(0.48, activeCue.durationSec * 0.25);
  const exitDur = Math.min(0.4, activeCue.durationSec * 0.25);

  const easeOut = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);

  let anim = 1;
  let slideDir = -1; // enter from left
  if (elapsed < enterDur) {
    anim = easeOut(elapsed / enterDur);
    slideDir = -1;
  } else if (remaining < exitDur) {
    anim = easeOut(remaining / exitDur);
    slideDir = -1;
  }

  if (anim <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = anim;

  const titleText = activeCue.title.trim();
  const subText = (activeCue.subtitle || '').trim();
  const tagText = (activeCue.tag || '').trim().toUpperCase();

  const titleSize = Math.round(minDim * 0.036);
  const subSize = Math.round(minDim * 0.022);
  const tagSize = Math.round(minDim * 0.017);

  ctx.font = `700 ${titleSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const titleW = ctx.measureText(titleText).width;

  ctx.font = `500 ${subSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const subW = subText ? ctx.measureText(subText).width : 0;

  const padX = Math.round(minDim * 0.028);
  const padY = Math.round(minDim * 0.018);
  const stripeW = Math.max(4, Math.round(minDim * 0.007));
  const maxBoxW = width * 0.64;
  const boxW = Math.min(maxBoxW, Math.max(titleW, subW) + padX * 2 + stripeW + minDim * 0.02);
  const boxH = subText ? padY * 2 + titleSize * 1.15 + subSize * 1.25 : padY * 2 + titleSize * 1.15;

  const baseX = width * 0.055;
  const slideOffset = (1 - anim) * minDim * 0.06 * slideDir;
  const boxX = baseX + slideOffset;
  const boxY = (config.showProgress ? height * 0.855 : height * 0.9) - boxH;

  // Optional broadcast tag pill above the plate
  if (tagText) {
    ctx.font = `700 ${tagSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const tagW = ctx.measureText(tagText).width + minDim * 0.026;
    const tagH = Math.round(tagSize * 1.7);
    const tagY = boxY - tagH - Math.round(minDim * 0.006);

    const tagGrad = ctx.createLinearGradient(boxX, tagY, boxX + tagW, tagY);
    tagGrad.addColorStop(0, config.waveColor1);
    tagGrad.addColorStop(1, config.waveColor2);
    ctx.fillStyle = tagGrad;
    roundRect(ctx, boxX, tagY, tagW, tagH, Math.round(minDim * 0.006));
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(tagText, boxX + minDim * 0.013, tagY + tagH * 0.52);
  }

  // Dark broadcast plate
  ctx.fillStyle = 'rgba(10, 14, 24, 0.86)';
  roundRect(ctx, boxX, boxY, boxW, boxH, Math.round(minDim * 0.01));
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = Math.max(1, minDim * 0.0018);
  ctx.stroke();

  // Left accent bar
  const stripeGrad = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
  stripeGrad.addColorStop(0, config.waveColor1);
  stripeGrad.addColorStop(1, config.waveColor2);
  ctx.fillStyle = stripeGrad;
  const stripeH = boxH * Math.min(1, anim * 1.15);
  roundRect(ctx, boxX, boxY + (boxH - stripeH) * 0.5, stripeW, stripeH, stripeW * 0.5);
  ctx.fill();

  // Headline & subtitle
  const textX = boxX + stripeW + padX;
  const maxTextW = boxW - stripeW - padX * 1.6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  ctx.font = `700 ${titleSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = config.textColor;
  ctx.fillText(titleText, textX, boxY + padY, maxTextW);

  if (subText) {
    ctx.font = `500 ${subSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = withAlpha(config.textColor, 0.78);
    ctx.fillText(subText, textX, boxY + padY + titleSize * 1.2, maxTextW);
  }

  ctx.restore();
}

function drawCoverImage(ctx, img, targetW, targetH) {
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  if (!imgW || !imgH) return;

  const scale = Math.max(targetW / imgW, targetH / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const dx = (targetW - drawW) * 0.5;
  const dy = (targetH - drawH) * 0.5;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function withAlpha(hex, alpha) {
  if (!hex || !hex.startsWith('#') || (hex.length !== 7 && hex.length !== 4)) {
    return `rgba(255,255,255,${alpha})`;
  }
  let r, g, b;
  if (hex.length === 4) {
    r = parseInt(hex[1] + hex[1], 16);
    g = parseInt(hex[2] + hex[2], 16);
    b = parseInt(hex[3] + hex[3], 16);
  } else {
    r = parseInt(hex.slice(1, 3), 16);
    g = parseInt(hex.slice(3, 5), 16);
    b = parseInt(hex.slice(5, 7), 16);
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
