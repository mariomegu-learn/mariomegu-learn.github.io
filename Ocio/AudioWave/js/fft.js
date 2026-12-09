/**
 * Deterministic audio spectrum & waveform analyzer using radix-2 FFT.
 * Produces identical frequency/time-domain data for both live preview
 * and offline frame-by-frame MP4 rendering at any timestamp.
 */

export class AudioAnalyzer {
  /**
   * @param {AudioBuffer} audioBuffer
   * @param {number} [fftSize=2048] Must be a power of 2
   */
  constructor(audioBuffer, fftSize = 2048) {
    this.sampleRate = audioBuffer.sampleRate;
    this.duration = audioBuffer.duration;
    this.length = audioBuffer.length;
    this.fftSize = fftSize;

    // Mezcla a mono "al vuelo": no se duplica el audio en memoria
    // (en 30 min estéreo a 44.1 kHz ahorra ~320 MB). Acepta un AudioBuffer
    // o cualquier objeto con getChannelData / numberOfChannels.
    const numChannels = audioBuffer.numberOfChannels;
    const chs = [];
    for (let ch = 0; ch < numChannels; ch++) chs.push(audioBuffer.getChannelData(ch));
    if (numChannels === 1) {
      const c0 = chs[0];
      this.mixAt = (i) => c0[i];
    } else if (numChannels === 2) {
      const c0 = chs[0];
      const c1 = chs[1];
      this.mixAt = (i) => (c0[i] + c1[i]) * 0.5;
    } else {
      const inv = 1 / numChannels;
      this.mixAt = (i) => {
        let sum = 0;
        for (let k = 0; k < numChannels; k++) sum += chs[k][i];
        return sum * inv;
      };
    }

    // Precompute Hann window
    this.window = new Float32Array(fftSize);
    for (let i = 0; i < fftSize; i++) {
      this.window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
    }

    // Precompute bit-reversal indices
    this.bitRev = new Uint32Array(fftSize);
    const bits = Math.log2(fftSize);
    for (let i = 0; i < fftSize; i++) {
      let rev = 0;
      for (let j = 0; j < bits; j++) {
        if ((i >> j) & 1) {
          rev |= 1 << (bits - 1 - j);
        }
      }
      this.bitRev[i] = rev;
    }

    // Precompute twiddle factors
    this.cosTable = new Float32Array(fftSize / 2);
    this.sinTable = new Float32Array(fftSize / 2);
    for (let i = 0; i < fftSize / 2; i++) {
      const angle = (-2 * Math.PI * i) / fftSize;
      this.cosTable[i] = Math.cos(angle);
      this.sinTable[i] = Math.sin(angle);
    }

    // Reusable buffers to avoid GC pressure during 60fps rendering/export
    this.real = new Float32Array(fftSize);
    this.imag = new Float32Array(fftSize);
    this.power = new Float32Array(fftSize / 2);
    this._bands = null;
  }

  _getBands(numBins) {
    if (this._bands && this._bands.numBins === numBins) return this._bands;
    const n = this.fftSize;
    const half = n >> 1;
    const minFreq = 45;
    const maxFreq = Math.min(15000, this.sampleRate * 0.45);
    const freqRatio = maxFreq / minFreq;
    const binHz = this.sampleRate / n;
    const i0 = new Uint16Array(numBins);
    const i1 = new Uint16Array(numBins);
    let lo = half;
    let hi = 0;
    for (let b = 0; b < numBins; b++) {
      const f0 = minFreq * Math.pow(freqRatio, b / numBins);
      const f1 = minFreq * Math.pow(freqRatio, (b + 1) / numBins);
      const a = Math.max(1, Math.floor(f0 / binHz));
      const c = Math.min(half - 1, Math.max(a, Math.ceil(f1 / binHz)));
      i0[b] = a;
      i1[b] = c;
      if (a < lo) lo = a;
      if (c > hi) hi = c;
    }
    this._bands = { numBins, i0, i1, lo, hi };
    return this._bands;
  }

  /**
   * Computes normalized logarithmic-frequency spectrum [0..1] at `timeSeconds`.
   * @param {number} timeSeconds
   * @param {number} numBins
   * @param {Float32Array|null} prevBins Optional previous state for temporal smoothing
   * @param {number} [smoothing=0.68] Decay smoothing factor (0 = raw, 0.9 = very smooth)
   * @param {number} [sensitivity=1.0] Gain multiplier
   * @returns {Float32Array}
   */
  getSpectrumAt(timeSeconds, numBins, prevBins = null, smoothing = 0.68, sensitivity = 1.0) {
    const centerSample = Math.floor(timeSeconds * this.sampleRate);
    const half = this.fftSize >> 1;
    const startSample = centerSample - half;

    const real = this.real;
    const imag = this.imag;
    const win = this.window;
    const mixAt = this.mixAt;
    const bitRev = this.bitRev;
    const n = this.fftSize;

    // Load windowed samples in bit-reversed order
    for (let i = 0; i < n; i++) {
      const idx = startSample + i;
      const sample = idx >= 0 && idx < this.length ? mixAt(idx) : 0;
      const rev = bitRev[i];
      real[rev] = sample * win[i];
      imag[rev] = 0;
    }

    // Iterative Cooley-Tukey FFT
    for (let size = 2; size <= n; size <<= 1) {
      const halfSize = size >> 1;
      const step = n / size;
      for (let i = 0; i < n; i += size) {
        let tableIdx = 0;
        for (let j = 0; j < halfSize; j++) {
          const k = i + j;
          const l = k + halfSize;
          const cos = this.cosTable[tableIdx];
          const sin = this.sinTable[tableIdx];
          const tReal = real[l] * cos - imag[l] * sin;
          const tImag = real[l] * sin + imag[l] * cos;
          real[l] = real[k] - tReal;
          imag[l] = imag[k] - tImag;
          real[k] += tReal;
          imag[k] += tImag;
          tableIdx += step;
        }
      }
    }

    // Bandas logarítmicas (45 Hz .. 15000 Hz) precalculadas por numBins
    const bands = this._getBands(numBins);
    const out = prevBins && prevBins.length === numBins ? prevBins : new Float32Array(numBins);

    // Potencia |X|^2 solo en el rango de bins usado (sin sqrt ni log por bin)
    const pow = this.power;
    for (let k = bands.lo; k <= bands.hi; k++) {
      pow[k] = real[k] * real[k] + imag[k] * imag[k];
    }

    const minDb = -78;
    const maxDb = -16;
    const dbRange = maxDb - minDb;
    const normFactor = 2 / n;

    for (let b = 0; b < numBins; b++) {
      const i0 = bands.i0[b];
      const i1 = bands.i1[b];
      let maxPow = 0;
      for (let k = i0; k <= i1; k++) {
        if (pow[k] > maxPow) maxPow = pow[k];
      }
      // log y clamp son monótonos: el máximo de la banda se convierte una sola vez
      const mag = Math.sqrt(maxPow) * normFactor;
      const db = 20 * Math.log10(mag + 1e-7);
      let peak = (db - minDb) / dbRange;
      if (peak < 0) peak = 0;
      if (peak > 1) peak = 1;

      let val = Math.min(1, peak * sensitivity);
      // Slight curve for visual punch
      val = Math.pow(val, 1.15);

      if (prevBins) {
        // Fast attack, smooth decay
        if (val > out[b]) {
          out[b] = out[b] * 0.25 + val * 0.75;
        } else {
          out[b] = out[b] * smoothing + val * (1 - smoothing);
        }
      } else {
        out[b] = val;
      }
    }

    return out;
  }

  /**
   * Computes time-domain waveform samples [-1..1] around `timeSeconds`.
   * @param {number} timeSeconds
   * @param {number} numPoints
   * @param {number} [windowMs=45]
   * @param {number} [sensitivity=1.0]
   * @returns {Float32Array}
   */
  getWaveformAt(timeSeconds, numPoints, windowMs = 45, sensitivity = 1.0) {
    const out = new Float32Array(numPoints);
    const totalSamples = Math.max(numPoints, Math.floor((windowMs / 1000) * this.sampleRate));
    const startSample = Math.floor(timeSeconds * this.sampleRate) - (totalSamples >> 1);
    const step = totalSamples / numPoints;

    for (let i = 0; i < numPoints; i++) {
      const idx = Math.floor(startSample + i * step);
      const sample = idx >= 0 && idx < this.length ? this.mixAt(idx) : 0;
      out[i] = Math.max(-1, Math.min(1, sample * sensitivity));
    }
    return out;
  }

  /**
   * Computes static overview peaks [0..1] across the entire audio for the timeline scrubber.
   * @param {number} numBuckets
   * @returns {Float32Array}
   */
  getOverviewPeaks(numBuckets) {
    const peaks = new Float32Array(numBuckets);
    const samplesPerBucket = Math.max(1, Math.floor(this.length / numBuckets));
    let globalMax = 0.001;

    for (let b = 0; b < numBuckets; b++) {
      const start = b * samplesPerBucket;
      const end = Math.min(this.length, start + samplesPerBucket);
      let max = 0;
      const stride = Math.max(1, Math.floor((end - start) / 64));
      for (let i = start; i < end; i += stride) {
        const abs = Math.abs(this.mixAt(i));
        if (abs > max) max = abs;
      }
      peaks[b] = max;
      if (max > globalMax) globalMax = max;
    }

    for (let b = 0; b < numBuckets; b++) {
      peaks[b] = Math.min(1, peaks[b] / globalMax);
    }
    return peaks;
  }
}
