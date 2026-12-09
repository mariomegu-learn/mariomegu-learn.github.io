import { Muxer, ArrayBufferTarget } from '../vendor/mp4-muxer.mjs';
import { renderWaveformFrame } from './renderer.js';

const H264_CODECS = [
  'avc1.4d002a', // Main Profile Level 4.2 (1080p60)
  'avc1.42002a', // Baseline Level 4.2
  'avc1.4d001f', // Main Level 3.1 (720p30)
  'avc1.42001f', // Baseline Level 3.1
  'avc1.42E01E', // Constrained Baseline
];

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
  const targetRate = 48000;
  if (audioBuffer.sampleRate === targetRate && audioBuffer.numberOfChannels === 2) {
    return audioBuffer;
  }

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
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<{blob: Blob, totalFrames: number, duration: number}>}
 */
export async function exportToMp4({
  audioBuffer,
  analyzer,
  config,
  width,
  height,
  fps,
  onProgress,
  signal,
}) {
  const support = await checkExportSupport(width, height, fps);
  if (!support.supported) {
    throw new Error(support.reason);
  }

  if (signal?.aborted) {
    throw new DOMException('Exportación cancelada', 'AbortError');
  }

  onProgress?.({ phase: 'Preparando audio (48 kHz)...', progress: 0.02, frame: 0, totalFrames: 0 });
  const stereoBuffer = await resampleToStereo48k(audioBuffer);
  const sampleRate = stereoBuffer.sampleRate;
  const duration = stereoBuffer.duration;
  const totalFrames = Math.max(1, Math.ceil(duration * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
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
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let encoderError = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = err;
    },
  });

  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      encoderError = err;
    },
  });

  const bitrate = width >= 1920 ? 6_000_000 : width >= 1280 ? 4_000_000 : 3_000_000;

  videoEncoder.configure({
    codec: support.videoCodec,
    width,
    height,
    bitrate,
    framerate: fps,
  });

  audioEncoder.configure({
    codec: support.audioCodec,
    numberOfChannels: 2,
    sampleRate,
    bitrate: 192_000,
  });

  try {
    // 1. Encode all audio chunks first (fast, deterministic timestamps)
    onProgress?.({ phase: 'Codificando pista de audio...', progress: 0.05, frame: 0, totalFrames });
    const left = stereoBuffer.getChannelData(0);
    const right = stereoBuffer.getChannelData(1);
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
        await new Promise((r) => setTimeout(r, 4));
      }
    }

    // 2. Render and encode video frames 1-by-1 at exact timestamps
    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(width, height)
        : Object.assign(document.createElement('canvas'), { width, height });
    const ctx = canvas.getContext('2d', { alpha: false });

    const barCount = config.barCount || 64;
    const smoothingState = new Float32Array(barCount);
    const keyFrameInterval = fps * 2;

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (signal?.aborted) throw new DOMException('Exportación cancelada', 'AbortError');
      if (encoderError) throw encoderError;

      const timeSec = frameIdx / fps;
      renderWaveformFrame(ctx, width, height, analyzer, timeSec, config, smoothingState);

      const timestampUs = Math.round((frameIdx / fps) * 1_000_000);
      const videoFrame = new VideoFrame(canvas, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });

      videoEncoder.encode(videoFrame, {
        keyFrame: frameIdx % keyFrameInterval === 0,
      });
      videoFrame.close();

      // Backpressure & UI responsiveness
      if (videoEncoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 8));
      } else if (frameIdx % 6 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }

      if (frameIdx % 4 === 0 || frameIdx === totalFrames - 1) {
        const pct = 0.08 + 0.88 * ((frameIdx + 1) / totalFrames);
        onProgress?.({
          phase: `Renderizando video (${frameIdx + 1}/${totalFrames} fotogramas)...`,
          progress: pct,
          frame: frameIdx + 1,
          totalFrames,
        });
      }
    }

    // 3. Flush and finalize MP4
    onProgress?.({ phase: 'Empaquetando archivo MP4...', progress: 0.97, frame: totalFrames, totalFrames });
    await videoEncoder.flush();
    await audioEncoder.flush();

    if (encoderError) throw encoderError;

    muxer.finalize();
    const { buffer } = muxer.target;
    const blob = new Blob([buffer], { type: 'video/mp4' });

    onProgress?.({ phase: 'Completado', progress: 1, frame: totalFrames, totalFrames });
    return { blob, totalFrames, duration };
  } finally {
    if (videoEncoder.state !== 'closed') videoEncoder.close();
    if (audioEncoder.state !== 'closed') audioEncoder.close();
  }
}
