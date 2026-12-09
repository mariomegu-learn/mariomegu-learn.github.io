import { Muxer, ArrayBufferTarget, StreamTarget } from '../vendor/mp4-muxer.mjs';
import { renderWaveformFrame } from './renderer.js';

const H264_CODECS = [
  'avc1.4d002a', // Main Profile Level 4.2 (1080p60)
  'avc1.42002a', // Baseline Level 4.2
  'avc1.4d001f', // Main Level 3.1 (720p30)
  'avc1.42001f', // Baseline Level 3.1
  'avc1.42E01E', // Constrained Baseline
];

/**
 * Fast, unthrottled event-loop yield using MessageChannel (avoids setTimeout's
 * 4ms clamp and 1000ms background-tab throttling during 30+ min exports).
 */
const yieldChannel = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null;
function yieldToUI() {
  if (!yieldChannel) {
    return new Promise((r) => setTimeout(r, 0));
  }
  return new Promise((resolve) => {
    yieldChannel.port1.onmessage = () => resolve();
    yieldChannel.port2.postMessage(null);
  });
}

/** Multiplicadores de bitrate por nivel de calidad de video. */
export const QUALITY_FACTORS = { high: 1.25, standard: 1, light: 0.65 };

/** Bitrate objetivo (bps) según resolución, fluidez y calidad. */
export function computeVideoBitrate(width, height, fps, quality = 'standard') {
  const base = width >= 1920 ? 6_000_000 : width >= 1280 ? 4_000_000 : 3_000_000;
  const fpsFactor = fps > 30 ? 1.6 : Math.min(1, fps / 30);
  return Math.round(base * fpsFactor * (QUALITY_FACTORS[quality] ?? 1));
}

/**
 * Checks browser WebCodecs support for H.264 + AAC/Opus MP4 export and picks the best
 * video encoder configuration (hardware + variable bitrate when available).
 * @param {number} width
 * @param {number} height
 * @param {number} fps
 * @param {number} audioRate
 * @param {'high'|'standard'|'light'} quality
 */
export async function checkExportSupport(width = 1280, height = 720, fps = 30, audioRate = 48000, quality = 'standard') {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof AudioEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof AudioData === 'undefined'
  ) {
    return {
      supported: false,
      reason: 'Tu navegador no soporta WebCodecs (usa Chrome, Edge, Opera o Safari reciente).',
    };
  }

  const bitrate = computeVideoBitrate(width, height, fps, quality);
  const tiers = [
    { hardwareAcceleration: 'prefer-hardware', bitrateMode: 'variable' },
    { hardwareAcceleration: 'prefer-hardware', bitrateMode: 'constant' },
    { hardwareAcceleration: 'no-preference', bitrateMode: 'variable' },
    { hardwareAcceleration: 'no-preference', bitrateMode: 'constant' },
  ];

  let videoCodec = null;
  let videoConfig = null;
  outer: for (const codec of H264_CODECS) {
    for (const tier of tiers) {
      const cfg = { codec, width, height, bitrate, framerate: fps, latencyMode: 'quality', ...tier };
      try {
        const res = await VideoEncoder.isConfigSupported(cfg);
        if (res.supported) {
          videoCodec = codec;
          videoConfig = cfg;
          break outer;
        }
      } catch {
        // Probar la siguiente combinación
      }
    }
  }

  if (!videoCodec) {
    return {
      supported: false,
      reason: `No se encontró un codificador H.264 compatible para ${width}×${height} @ ${fps}fps.`,
    };
  }

  let audioCodec = null;
  let muxerAudioCodec = null;

  for (const [codec, muxName] of [
    ['mp4a.40.2', 'aac'],
    ['opus', 'opus'],
  ]) {
    try {
      const res = await AudioEncoder.isConfigSupported({
        codec,
        numberOfChannels: 2,
        sampleRate: audioRate,
        bitrate: 192_000,
      });
      if (res.supported) {
        audioCodec = codec;
        muxerAudioCodec = muxName;
        break;
      }
    } catch {
      // Probar siguiente códec de audio
    }
  }

  if (!audioCodec) {
    return {
      supported: false,
      reason: 'Tu navegador no soporta codificación de audio AAC ni Opus mediante WebCodecs.',
    };
  }

  return { supported: true, videoCodec, videoConfig, audioCodec, muxerAudioCodec };
}

/**
 * Escritor a disco con puntos de control: cierra y reabre el archivo cada cierto tiempo
 * para que lo ya escrito quede guardado de forma permanente aunque la pestaña se cierre
 * o el navegador falle (File System Access solo confirma los datos al cerrar el stream).
 */
class FileSink {
  constructor(handle) {
    this.handle = handle;
    this.cur = null;
    this.queue = [];
    this.busy = false;
    this.error = null;
    this.lastCheckpoint = performance.now();
    this.checkpoints = 0;
  }

  async open() {
    this.cur = await this.handle.createWritable();
  }

  write(data, position) {
    if (this.busy) {
      this.queue.push({ type: 'write', data: data.slice(), position });
      return;
    }
    this.cur.write({ type: 'write', data, position }).catch((e) => {
      this.error = e;
    });
  }

  async checkpoint() {
    this.busy = true;
    try {
      await this.cur.close();
      this.cur = await this.handle.createWritable({ keepExistingData: true });
      while (this.queue.length) await this.cur.write(this.queue.shift());
      this.checkpoints++;
      this.lastCheckpoint = performance.now();
    } finally {
      this.busy = false;
    }
  }

  /** Confirma lo escrito (archivo completo o parcial recuperable). */
  async commit() {
    while (this.queue.length) await this.cur.write(this.queue.shift());
    await this.cur.close();
  }

  /** Descarta: cancelación del usuario o archivo parcial no recuperable. */
  async discard() {
    try {
      await this.cur?.abort();
    } catch {
      /* ya cerrado */
    }
    try {
      if (typeof this.handle.remove === 'function') await this.handle.remove();
      else {
        const w = await this.handle.createWritable();
        await w.close();
      }
    } catch {
      /* sin permiso para borrar: queda lo ya confirmado */
    }
  }
}

const CHECKPOINT_INTERVAL_MS = 120_000;

/**
 * Resamples an AudioBuffer to 48000 Hz stereo for universal AAC/MP4 compatibility.
 * @param {AudioBuffer} audioBuffer
 * @returns {Promise<AudioBuffer>}
 */
async function resampleToStereo48k(audioBuffer) {
  // 44.1 kHz and 48 kHz are natively supported by AAC/Opus — skip OfflineAudioContext
  // to avoid allocating ~700MB–1GB of extra RAM on 30+ minute podcasts.
  if (audioBuffer.sampleRate === 48000 || audioBuffer.sampleRate === 44100) {
    return audioBuffer;
  }

  const targetRate = 48000;
  const targetLength = Math.ceil(audioBuffer.duration * targetRate);
  const offlineCtx = new OfflineAudioContext(2, targetLength, targetRate);
  const source = offlineCtx.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(offlineCtx.destination);
  source.start(0);
  return await offlineCtx.startRendering();
}

/**
 * Exports the audio + animated waveform to an MP4 Blob with sample-accurate sync.
 * @param {object} params
 * @param {AudioBuffer} params.audioBuffer
 * @param {import('./fft.js').AudioAnalyzer} params.analyzer
 * @param {object} params.config
 * @param {number} params.width
 * @param {number} params.height
 * @param {number} params.fps
 * @param {(info: {phase: string, progress: number, frame: number, totalFrames: number}) => void} params.onProgress
 * @param {FileSystemFileHandle|null} [params.fileHandle] Guardar directo a disco (en vez de memoria)
 * @param {'high'|'standard'|'light'} [params.quality]
 * @param {boolean} [params.recoverable] MP4 fragmentado: un corte deja un archivo parcial reproducible
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<{blob: Blob|null, streamedToDisk: boolean, totalFrames: number, duration: number}>}
 */
export async function exportToMp4({
  audioBuffer,
  analyzer,
  config,
  width,
  height,
  fps,
  onProgress,
  fileHandle = null,
  quality = 'standard',
  recoverable = true,
  signal,
}) {
  const support = await checkExportSupport(
    width,
    height,
    fps,
    audioBuffer.sampleRate === 44100 ? 44100 : 48000,
    quality
  );
  if (!support.supported) {
    console.error('[AudioWave] Codecs no soportados:', support.reason);
    throw new Error(support.reason);
  }
  console.info('[AudioWave] Codecs verificados:', support);

  if (signal?.aborted) {
    throw new DOMException('Exportación cancelada', 'AbortError');
  }

  onProgress?.({ phase: 'Preparando audio (48 kHz)...', progress: 0.02, frame: 0, totalFrames: 0 });
  const stereoBuffer = await resampleToStereo48k(audioBuffer);
  const sampleRate = stereoBuffer.sampleRate;
  const duration = stereoBuffer.duration;
  const totalFrames = Math.max(1, Math.ceil(duration * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);

  let sink = null;
  let target;
  if (fileHandle) {
    sink = new FileSink(fileHandle);
    await sink.open();
    target = new StreamTarget({
      onData: (data, position) => sink.write(data, position),
      chunked: true,
      chunkSize: 2 ** 20,
    });
  } else {
    target = new ArrayBufferTarget();
  }

  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
    },
    audio: {
      codec: support.muxerAudioCodec,
      numberOfChannels: 2,
      sampleRate,
    },
    fastStart: sink ? (recoverable ? 'fragmented' : false) : 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let encoderError = null;
  let lastFrameTime = 0;
  let audioEncoder = null;
  let videoEncoder = null;

  try {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        console.error('[AudioWave] AudioEncoder error:', err);
        encoderError = err;
      },
    });
    audioEncoder.configure({
      codec: support.audioCodec,
      numberOfChannels: 2,
      sampleRate,
      bitrate: 192_000,
    });

    console.info('[AudioWave] Configurando VideoEncoder:', { ...support.videoConfig, totalFrames, recoverable: Boolean(sink && recoverable) });
    videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        console.error('[AudioWave] VideoEncoder error:', err);
        encoderError = err;
      },
    });
    videoEncoder.configure(support.videoConfig);

    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(width, height)
        : Object.assign(document.createElement('canvas'), { width, height });
    // Canvas acelerado por GPU: el VideoFrame se crea directo del canvas (sin getImageData).
    const ctx = canvas.getContext('2d', { alpha: false });

    // Audio intercalado con el video: ambos codificadores trabajan todo el tiempo
    // (sin "codec reclaimed") y el MP4 queda correctamente intercalado.
    const left = stereoBuffer.getChannelData(0);
    const right = stereoBuffer.numberOfChannels > 1 ? stereoBuffer.getChannelData(1) : left;
    const totalSamples = stereoBuffer.length;
    const audioChunk = 4096;
    const planar = new Float32Array(audioChunk * 2);
    let audioOffset = 0;

    const pumpAudio = (untilSample) => {
      const limit = Math.min(totalSamples, untilSample);
      while (audioOffset < limit) {
        const n = Math.min(audioChunk, limit - audioOffset);
        planar.set(left.subarray(audioOffset, audioOffset + n), 0);
        planar.set(right.subarray(audioOffset, audioOffset + n), n);
        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate,
          numberOfFrames: n,
          numberOfChannels: 2,
          timestamp: Math.round((audioOffset / sampleRate) * 1_000_000),
          data: planar.subarray(0, n * 2),
        });
        audioEncoder.encode(audioData);
        audioData.close();
        audioOffset += n;
      }
    };

    const barCount = config.barCount || 64;
    const smoothingState = new Float32Array(barCount);
    const keyFrameInterval = fps * 2;
    const renderStartMs = performance.now();
    let useCanvasFrames = true;
    let lastYield = performance.now();

    const makeFrame = (timestampUs) => {
      if (useCanvasFrames) {
        try {
          return new VideoFrame(canvas, { timestamp: timestampUs, duration: frameDurationUs });
        } catch (e) {
          console.warn('[AudioWave] VideoFrame(canvas) no disponible, usando getImageData:', e);
          useCanvasFrames = false;
        }
      }
      const imageData = ctx.getImageData(0, 0, width, height);
      return new VideoFrame(imageData.data, {
        format: 'RGBA',
        codedWidth: width,
        codedHeight: height,
        timestamp: timestampUs,
        duration: frameDurationUs,
      });
    };

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (signal?.aborted) throw new DOMException('Exportación cancelada', 'AbortError');
      if (encoderError) throw encoderError;

      const timeSec = frameIdx / fps;
      lastFrameTime = timeSec;
      renderWaveformFrame(ctx, width, height, analyzer, timeSec, config, smoothingState);

      const videoFrame = makeFrame(Math.round(timeSec * 1_000_000));
      videoEncoder.encode(videoFrame, { keyFrame: frameIdx % keyFrameInterval === 0 });
      videoFrame.close();

      pumpAudio(Math.ceil(((frameIdx + 1) / fps) * sampleRate));

      if (sink) {
        if (sink.error) throw sink.error;
        if (recoverable && performance.now() - sink.lastCheckpoint > CHECKPOINT_INTERVAL_MS) {
          await sink.checkpoint();
          console.info(`[AudioWave] Punto de control #${sink.checkpoints} guardado en disco (${timeSec.toFixed(0)} s).`);
        }
      }

      // Contrapresión: nunca dejar crecer las colas (limita la RAM)
      while (videoEncoder.encodeQueueSize > 8 || audioEncoder.encodeQueueSize > 64) {
        if (signal?.aborted) throw new DOMException('Exportación cancelada', 'AbortError');
        if (encoderError) throw encoderError;
        await yieldToUI();
      }
      // Ceder el hilo ~cada 50 ms para mantener la UI fluida
      const now = performance.now();
      if (now - lastYield > 50) {
        lastYield = now;
        await yieldToUI();
      }

      if (frameIdx % 15 === 0 || frameIdx === totalFrames - 1) {
        onProgress?.({
          phase: `Renderizando video (${frameIdx + 1}/${totalFrames} fotogramas)...`,
          progress: 0.05 + 0.91 * ((frameIdx + 1) / totalFrames),
          frame: frameIdx + 1,
          totalFrames,
        });
      }
      if ((frameIdx + 1) % 300 === 0 || frameIdx === totalFrames - 1) {
        const elapsedSec = Math.max(0.001, (performance.now() - renderStartMs) / 1000);
        console.info(
          `[AudioWave] Progreso: ${frameIdx + 1}/${totalFrames} (${((frameIdx + 1) / elapsedSec).toFixed(1)} fps)`
        );
      }
    }

    // Audio restante (si el último fotograma no cubre todo)
    pumpAudio(totalSamples);

    onProgress?.({ phase: 'Empaquetando archivo MP4...', progress: 0.97, frame: totalFrames, totalFrames });
    await Promise.all([videoEncoder.flush(), audioEncoder.flush()]);
    if (encoderError) throw encoderError;

    muxer.finalize();
    let blob = null;
    if (sink) {
      await sink.commit();
      if (sink.error) throw sink.error;
    } else {
      const { buffer } = muxer.target;
      blob = new Blob([buffer], { type: 'video/mp4' });
    }

    onProgress?.({ phase: 'Completado', progress: 1, frame: totalFrames, totalFrames });
    return { blob, streamedToDisk: Boolean(sink), totalFrames, duration };
  } catch (err) {
    if (err?.name !== 'AbortError') console.error('[AudioWave] exportToMp4 falló:', err);
    if (sink) {
      const cancelled = err?.name === 'AbortError';
      if (!cancelled && recoverable) {
        // Error inesperado: conservar lo escrito (MP4 fragmentado = parcial reproducible)
        try {
          // Cierra el fragmento en curso y vacía los buffers del muxer antes de confirmar
          try {
            muxer.finalize();
          } catch {
            /* ya finalizado o sin muestras */
          }
          await sink.commit();
          err.partialSaved = true;
          err.partialSeconds = lastFrameTime;
        } catch {
          await sink.discard();
        }
      } else {
        await sink.discard();
      }
    }
    throw err;
  } finally {
    if (videoEncoder && videoEncoder.state !== 'closed') videoEncoder.close();
    if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
  }
}
