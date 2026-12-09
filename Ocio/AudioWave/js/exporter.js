import { Muxer, ArrayBufferTarget, FileSystemWritableFileStreamTarget } from '../vendor/mp4-muxer.mjs';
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

/**
 * Checks browser WebCodecs support for H.264 + AAC/Opus MP4 export.
 * @param {number} width
 * @param {number} height
 * @param {number} fps
 */
export async function checkExportSupport(width = 1280, height = 720, fps = 30) {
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

  let videoCodec = null;
  for (const codec of H264_CODECS) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate: width >= 1920 ? 6_000_000 : 3_500_000,
        framerate: fps,
      });
      if (res.supported) {
        videoCodec = codec;
        break;
      }
    } catch {
      // Try next codec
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

  try {
    const aacRes = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      numberOfChannels: 2,
      sampleRate: 48000,
      bitrate: 192_000,
    });
    if (aacRes.supported) {
      audioCodec = 'mp4a.40.2';
      muxerAudioCodec = 'aac';
    }
  } catch {
    // Fallback to opus
  }

  if (!audioCodec) {
    try {
      const opusRes = await AudioEncoder.isConfigSupported({
        codec: 'opus',
        numberOfChannels: 2,
        sampleRate: 48000,
        bitrate: 192_000,
      });
      if (opusRes.supported) {
        audioCodec = 'opus';
        muxerAudioCodec = 'opus';
      }
    } catch {
      // No audio encoder
    }
  }

  if (!audioCodec) {
    return {
      supported: false,
      reason: 'Tu navegador no soporta codificación de audio AAC ni Opus mediante WebCodecs.',
    };
  }

  return {
    supported: true,
    videoCodec,
    audioCodec,
    muxerAudioCodec,
  };
}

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
 * @param {FileSystemWritableFileStream|null} [params.fileWritableStream]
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
  fileWritableStream = null,
  signal,
}) {
  const support = await checkExportSupport(width, height, fps);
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

  const target = fileWritableStream
    ? new FileSystemWritableFileStreamTarget(fileWritableStream)
    : new ArrayBufferTarget();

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
    fastStart: fileWritableStream ? false : 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let encoderError = null;
  let audioEncoder = null;
  let videoEncoder = null;

  try {
    // 1. Create, encode, flush and close AudioEncoder FIRST so it never sits
    // idle during a long video encode ("Codec reclaimed due to inactivity").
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

    onProgress?.({ phase: 'Codificando pista de audio...', progress: 0.05, frame: 0, totalFrames });
    const left = stereoBuffer.getChannelData(0);
    const right = stereoBuffer.numberOfChannels > 1 ? stereoBuffer.getChannelData(1) : left;
    const totalSamples = stereoBuffer.length;
    const chunkSize = 1024;

    for (let offset = 0; offset < totalSamples; offset += chunkSize) {
      if (signal?.aborted) throw new DOMException('Exportación cancelada', 'AbortError');
      if (encoderError) throw encoderError;

      const framesInChunk = Math.min(chunkSize, totalSamples - offset);
      const planarData = new Float32Array(framesInChunk * 2);
      planarData.set(left.subarray(offset, offset + framesInChunk), 0);
      planarData.set(right.subarray(offset, offset + framesInChunk), framesInChunk);

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: framesInChunk,
        numberOfChannels: 2,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planarData,
      });

      audioEncoder.encode(audioData);
      audioData.close();

      if (audioEncoder.encodeQueueSize > 32) {
        await yieldToUI();
      } else if ((offset / chunkSize) % 256 === 0) {
        await yieldToUI();
      }
    }
    await audioEncoder.flush();
    audioEncoder.close();
    audioEncoder = null;
    console.info('[AudioWave] Pista de audio codificada y cerrada.');

    if (encoderError) throw encoderError;

    // 2. Now create and configure VideoEncoder right when frame rendering starts
    const bitrate = width >= 1920 ? 6_000_000 : width >= 1280 ? 4_000_000 : 3_000_000;
    console.info('[AudioWave] Configurando VideoEncoder:', {
      codec: support.videoCodec,
      width,
      height,
      fps,
      bitrate,
      totalFrames,
    });
    videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        console.error('[AudioWave] VideoEncoder error:', err);
        encoderError = err;
      },
    });

    videoEncoder.configure({
      codec: support.videoCodec,
      width,
      height,
      bitrate,
      framerate: fps,
    });

    // Use willReadFrequently + explicit RGBA VideoFrame to prevent GPU texture
    // "Unexpected frame format" errors on hardware H.264 encoders.
    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(width, height)
        : Object.assign(document.createElement('canvas'), { width, height });
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });

    const barCount = config.barCount || 64;
    const smoothingState = new Float32Array(barCount);
    const keyFrameInterval = fps * 2;
    const renderStartMs = performance.now();

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (signal?.aborted) throw new DOMException('Exportación cancelada', 'AbortError');
      if (encoderError) throw encoderError;

      const timeSec = frameIdx / fps;
      renderWaveformFrame(ctx, width, height, analyzer, timeSec, config, smoothingState);

      const timestampUs = Math.round((frameIdx / fps) * 1_000_000);
      const imageData = ctx.getImageData(0, 0, width, height);
      const videoFrame = new VideoFrame(imageData.data, {
        format: 'RGBA',
        codedWidth: width,
        codedHeight: height,
        timestamp: timestampUs,
        duration: frameDurationUs,
      });

      videoEncoder.encode(videoFrame, {
        keyFrame: frameIdx % keyFrameInterval === 0,
      });
      videoFrame.close();

      // Backpressure & UI responsiveness without timer throttling
      while (videoEncoder.encodeQueueSize > 12) {
        if (signal?.aborted) throw new DOMException('Exportación cancelada', 'AbortError');
        if (encoderError) throw encoderError;
        await yieldToUI();
      }
      if (frameIdx % 24 === 0) {
        await yieldToUI();
      }

      if (frameIdx % 6 === 0 || frameIdx === totalFrames - 1) {
        const pct = 0.08 + 0.88 * ((frameIdx + 1) / totalFrames);
        onProgress?.({
          phase: `Renderizando video (${frameIdx + 1}/${totalFrames} fotogramas)...`,
          progress: pct,
          frame: frameIdx + 1,
          totalFrames,
        });
      }
      if ((frameIdx + 1) % 300 === 0 || frameIdx === totalFrames - 1) {
        const elapsedSec = Math.max(0.001, (performance.now() - renderStartMs) / 1000);
        const fpsAvg = ((frameIdx + 1) / elapsedSec).toFixed(2);
        console.info(
          `[AudioWave] Progreso video: ${frameIdx + 1}/${totalFrames} (${fpsAvg} fps, queue=${videoEncoder.encodeQueueSize})`
        );
      }
    }

    // 3. Flush and finalize MP4
    onProgress?.({ phase: 'Empaquetando archivo MP4...', progress: 0.97, frame: totalFrames, totalFrames });
    await videoEncoder.flush();

    if (encoderError) throw encoderError;

    muxer.finalize();
    let blob = null;
    if (fileWritableStream) {
      await fileWritableStream.close();
    } else {
      const { buffer } = muxer.target;
      blob = new Blob([buffer], { type: 'video/mp4' });
    }

    onProgress?.({ phase: 'Completado', progress: 1, frame: totalFrames, totalFrames });
    return { blob, streamedToDisk: Boolean(fileWritableStream), totalFrames, duration };
  } catch (err) {
    console.error('[AudioWave] exportToMp4 falló:', err);
    if (fileWritableStream) {
      await fileWritableStream.abort().catch(() => {});
    }
    throw err;
  } finally {
    if (videoEncoder && videoEncoder.state !== 'closed') videoEncoder.close();
    if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
  }
}
