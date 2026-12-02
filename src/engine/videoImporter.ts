import { DisplayConfig, FrameData, MediaConvertSettings } from '../types/studio';
import { convertMediaSourceToBuffer } from './dithering';
import { decodeGif } from './gifCodec';

function makeFrameId(): string {
  return `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Convert a single static photo into either 1 frame or a procedural multi-frame animation (pan/zoom/glitch/wipe/bounce/pulse).
 */
export function convertStaticImageToFrames(
  img: HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  display: DisplayConfig,
  settings: MediaConvertSettings
): FrameData[] {
  const mode = settings.staticMotion;
  if (mode === 'none') {
    const pixels = convertMediaSourceToBuffer(
      img,
      srcW,
      srcH,
      display.width,
      display.height,
      display.colorMode,
      display.visual.epaperAccent,
      settings
    );
    return [{ id: makeFrameId(), pixels, durationMs: null }];
  }

  const count = Math.max(4, Math.min(60, settings.staticMotionFrames));
  const frames: FrameData[] = [];

  for (let i = 0; i < count; i++) {
    const t = i / count; // 0..1
    const sinT = Math.sin(t * Math.PI * 2);
    let extra: Parameters<typeof convertMediaSourceToBuffer>[8] = {};

    switch (mode) {
      case 'pan-left':
        extra = { panXOffset: 0.7 - t * 1.4, scaleMult: 1.25 };
        break;
      case 'pan-right':
        extra = { panXOffset: -0.7 + t * 1.4, scaleMult: 1.25 };
        break;
      case 'zoom-in':
        extra = { scaleMult: 1.0 + t * 0.65 };
        break;
      case 'bounce':
        extra = { panYOffset: sinT * 0.25 };
        break;
      case 'pulse':
        extra = { scaleMult: 0.9 + (Math.sin(t * Math.PI * 2) * 0.5 + 0.5) * 0.28 };
        break;
      case 'glitch':
        extra = { glitchSeed: i % 3 === 0 ? 1337 + i * 97 : undefined };
        break;
      case 'wipe-reveal':
        extra = { wipeProgress: Math.min(1, (i + 1) / count) };
        break;
    }

    const pixels = convertMediaSourceToBuffer(
      img,
      srcW,
      srcH,
      display.width,
      display.height,
      display.colorMode,
      display.visual.epaperAccent,
      settings,
      extra
    );
    frames.push({ id: makeFrameId(), pixels, durationMs: null });
  }

  return frames;
}

/**
 * Slice a sprite sheet image into grid frames (cols x rows).
 */
export function convertSpriteSheetToFrames(
  img: HTMLImageElement,
  display: DisplayConfig,
  settings: MediaConvertSettings
): FrameData[] {
  const cols = Math.max(1, Math.min(64, settings.spriteCols));
  const rows = Math.max(1, Math.min(64, settings.spriteRows));
  const cellW = Math.max(1, Math.floor(img.naturalWidth / cols));
  const cellH = Math.max(1, Math.floor(img.naturalHeight / rows));

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = cellW;
  tempCanvas.height = cellH;
  const ctx = tempCanvas.getContext('2d')!;

  const frames: FrameData[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (frames.length >= settings.maxFrames) break;
      ctx.clearRect(0, 0, cellW, cellH);
      ctx.drawImage(img, c * cellW, r * cellH, cellW, cellH, 0, 0, cellW, cellH);
      const pixels = convertMediaSourceToBuffer(
        tempCanvas,
        cellW,
        cellH,
        display.width,
        display.height,
        display.colorMode,
        display.visual.epaperAccent,
        settings
      );
      frames.push({ id: makeFrameId(), pixels, durationMs: null });
    }
  }
  return frames;
}

/**
 * Decode an animated GIF ArrayBuffer and convert frames to target display.
 */
export function convertGifToFrames(
  buffer: ArrayBuffer,
  display: DisplayConfig,
  settings: MediaConvertSettings,
  onProgress?: (pct: number) => void
): FrameData[] {
  const decoded = decodeGif(buffer);
  const total = decoded.frames.length;
  if (total === 0) return [];

  const step = total > settings.maxFrames ? total / settings.maxFrames : 1;
  const count = Math.min(total, settings.maxFrames);
  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = decoded.width;
  tempCanvas.height = decoded.height;
  const ctx = tempCanvas.getContext('2d')!;

  const frames: FrameData[] = [];
  for (let i = 0; i < count; i++) {
    const srcIndex = Math.min(total - 1, Math.floor(i * step));
    const gf = decoded.frames[srcIndex];
    const imgData = ctx.createImageData(gf.width, gf.height);
    imgData.data.set(gf.rgba);
    ctx.putImageData(imgData, 0, 0);
    const pixels = convertMediaSourceToBuffer(
      tempCanvas,
      gf.width,
      gf.height,
      display.width,
      display.height,
      display.colorMode,
      display.visual.epaperAccent,
      settings
    );
    frames.push({
      id: makeFrameId(),
      pixels,
      durationMs: Math.max(20, Math.round(gf.delayMs * step)),
    });
    onProgress?.(Math.round(((i + 1) / count) * 100));
  }
  return frames;
}

/**
 * Extract frames from an HTMLVideoElement between trimStartSec and trimEndSec at targetFps.
 */
export async function extractVideoToFrames(
  video: HTMLVideoElement,
  display: DisplayConfig,
  settings: MediaConvertSettings,
  onProgress?: (pct: number) => void,
  signal?: AbortSignal
): Promise<FrameData[]> {
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
  const start = Math.max(0, Math.min(duration, settings.trimStartSec));
  const end = Math.max(start + 0.05, Math.min(duration, settings.trimEndSec || duration));
  const span = end - start;
  const fps = Math.max(1, Math.min(60, settings.targetFps));
  const rawCount = Math.max(1, Math.floor(span * fps));
  const frameCount = Math.min(settings.maxFrames, rawCount);
  const dt = frameCount > 1 ? span / frameCount : 0;

  const frames: FrameData[] = [];
  const origTime = video.currentTime;
  const wasPlaying = !video.paused;
  if (wasPlaying) video.pause();

  const seekTo = (t: number) =>
    new Promise<void>((resolve) => {
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        resolve();
      };
      video.addEventListener('seeked', onSeeked, { once: true });
      video.currentTime = Math.min(duration - 0.001, Math.max(0, t));
    });

  for (let i = 0; i < frameCount; i++) {
    if (signal?.aborted) break;
    const t = start + i * dt;
    await seekTo(t);
    const pixels = convertMediaSourceToBuffer(
      video,
      video.videoWidth || 320,
      video.videoHeight || 240,
      display.width,
      display.height,
      display.colorMode,
      display.visual.epaperAccent,
      settings
    );
    frames.push({
      id: makeFrameId(),
      pixels,
      durationMs: Math.round(1000 / fps),
    });
    onProgress?.(Math.round(((i + 1) / frameCount) * 100));
  }

  try {
    video.currentTime = origTime;
  } catch {
    // ignore seek error on cleanup
  }

  return frames;
}
