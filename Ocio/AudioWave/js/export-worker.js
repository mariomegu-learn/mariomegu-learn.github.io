/**
 * Worker de exportación: render (OffscreenCanvas) + codificación (WebCodecs) + muxing
 * fuera del hilo principal, para que la interfaz siga fluida en exportaciones largas.
 *
 * Mensajes entrantes:
 *   { type: 'start', channels: Float32Array[], sampleRate, config, bgBitmap, fonts, fileHandle,
 *     width, height, fps, quality, recoverable }
 *   { type: 'abort' }
 * Mensajes salientes:
 *   { type: 'progress', phase, progress, frame, totalFrames }
 *   { type: 'done', blob, streamedToDisk, totalFrames, duration }
 *   { type: 'error', name, message }
 */
import { AudioAnalyzer } from './fft.js';
import { exportToMp4 } from './exporter.js';

let abortCtl = null;

async function loadFonts(fonts) {
  if (!fonts?.length || !self.fonts || typeof FontFace === 'undefined') return;
  await Promise.all(
    fonts.map(async (f) => {
      try {
        const face = new FontFace(f.family, f.data, {
          weight: f.weight,
          style: 'normal',
          unicodeRange: f.unicodeRange || 'U+0-10FFFF',
        });
        await face.load();
        self.fonts.add(face);
      } catch {
        // Si una fuente falla, el render usa la fuente del sistema
      }
    })
  );
}

self.onmessage = async (e) => {
  const msg = e.data;
  if (msg.type === 'abort') {
    abortCtl?.abort();
    return;
  }
  if (msg.type !== 'start') return;

  abortCtl = new AbortController();
  try {
    await loadFonts(msg.fonts);

    const channels = msg.channels;
    const length = channels[0].length;
    const audioLike = {
      sampleRate: msg.sampleRate,
      length,
      duration: length / msg.sampleRate,
      numberOfChannels: channels.length,
      getChannelData: (i) => channels[i],
    };
    const analyzer = new AudioAnalyzer(audioLike, 2048);
    const config = { ...msg.config, bgImage: msg.bgBitmap || null };

    const res = await exportToMp4({
      audioBuffer: audioLike,
      analyzer,
      config,
      width: msg.width,
      height: msg.height,
      fps: msg.fps,
      fileHandle: msg.fileHandle || null,
      quality: msg.quality,
      recoverable: msg.recoverable,
      signal: abortCtl.signal,
      onProgress: (p) => self.postMessage({ type: 'progress', ...p }),
    });

    self.postMessage({
      type: 'done',
      blob: res.blob,
      streamedToDisk: res.streamedToDisk,
      totalFrames: res.totalFrames,
      duration: res.duration,
    });
  } catch (err) {
    self.postMessage({
      type: 'error',
      name: err?.name || 'Error',
      message: err?.message || String(err),
      partialSaved: Boolean(err?.partialSaved),
      partialSeconds: err?.partialSeconds,
    });
  }
};
