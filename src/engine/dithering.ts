import { ColorMode, DitherAlgorithm, MediaConvertSettings } from '../types/studio';
import { clampByte, hexToRgb, luminance, quantizeRgb, RGB } from './pixelBuffer';

const BAYER_2X2 = [
  [0, 2],
  [3, 1],
];

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

const BAYER_8X8 = [
  [0, 32, 8, 40, 2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21],
];

function applyPreProcessing(
  data: Float32Array,
  width: number,
  height: number,
  settings: MediaConvertSettings
): void {
  const { brightness, contrast, gamma, saturation, sharpen, invert } = settings;
  const contrastFactor = (259 * (contrast + 255)) / (255 * (259 - contrast));
  const invGamma = 1 / Math.max(0.1, gamma);
  const satFactor = 1 + saturation / 100;

  // Color adjustments
  for (let i = 0; i < data.length; i += 3) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    // Brightness
    r += brightness * 2.55;
    g += brightness * 2.55;
    b += brightness * 2.55;

    // Contrast
    r = contrastFactor * (r - 128) + 128;
    g = contrastFactor * (g - 128) + 128;
    b = contrastFactor * (b - 128) + 128;

    // Clamp before gamma
    r = Math.max(0, Math.min(255, r));
    g = Math.max(0, Math.min(255, g));
    b = Math.max(0, Math.min(255, b));

    // Gamma
    if (Math.abs(gamma - 1) > 0.01) {
      r = 255 * Math.pow(r / 255, invGamma);
      g = 255 * Math.pow(g / 255, invGamma);
      b = 255 * Math.pow(b / 255, invGamma);
    }

    // Saturation
    if (Math.abs(saturation) > 0.5) {
      const lum = luminance(r, g, b);
      r = lum + (r - lum) * satFactor;
      g = lum + (g - lum) * satFactor;
      b = lum + (b - lum) * satFactor;
    }

    if (invert) {
      r = 255 - r;
      g = 255 - g;
      b = 255 - b;
    }

    data[i] = Math.max(0, Math.min(255, r));
    data[i + 1] = Math.max(0, Math.min(255, g));
    data[i + 2] = Math.max(0, Math.min(255, b));
  }

  // Optional sharpen kernel (unsharp 3x3)
  if (sharpen > 0.01) {
    const copy = new Float32Array(data);
    const amount = sharpen * 1.4;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = (y * width + x) * 3;
        for (let c = 0; c < 3; c++) {
          const center = copy[idx + c];
          const blur =
            (copy[idx - 3 + c] +
              copy[idx + 3 + c] +
              copy[idx - width * 3 + c] +
              copy[idx + width * 3 + c]) *
            0.25;
          data[idx + c] = Math.max(0, Math.min(255, center + (center - blur) * amount));
        }
      }
    }
  }
}

function quantizeWithThreshold(
  r: number,
  g: number,
  b: number,
  mode: ColorMode,
  threshold: number,
  epaperAccent: 'red' | 'yellow'
): RGB {
  if (mode === 'mono1') {
    const lum = luminance(r, g, b);
    const v = lum >= threshold ? 255 : 0;
    return { r: v, g: v, b: v };
  }
  return quantizeRgb(r, g, b, mode, epaperAccent);
}

/**
 * Process an RGBA ImageData into a quantized/dithered Uint8ClampedArray for the target display.
 */
export function ditherImageData(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  colorMode: ColorMode,
  epaperAccent: 'red' | 'yellow',
  settings: MediaConvertSettings
): Uint8ClampedArray {
  const pixelCount = width * height;
  const work = new Float32Array(pixelCount * 3);
  for (let i = 0; i < pixelCount; i++) {
    work[i * 3] = source[i * 4];
    work[i * 3 + 1] = source[i * 4 + 1];
    work[i * 3 + 2] = source[i * 4 + 2];
  }

  applyPreProcessing(work, width, height, settings);

  const out = new Uint8ClampedArray(pixelCount * 4);
  const algo: DitherAlgorithm = settings.dither;

  // Sobel edge-outline extraction mode (killer look on monochrome OLEDs!)
  if (algo === 'edge-sobel') {
    const gray = new Float32Array(pixelCount);
    for (let i = 0; i < pixelCount; i++) {
      gray[i] = luminance(work[i * 3], work[i * 3 + 1], work[i * 3 + 2]);
    }
    const cutoff = Math.max(12, settings.threshold * 0.9);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const xm = Math.max(0, x - 1);
        const xp = Math.min(width - 1, x + 1);
        const ym = Math.max(0, y - 1);
        const yp = Math.min(height - 1, y + 1);

        const tl = gray[ym * width + xm];
        const tc = gray[ym * width + x];
        const tr = gray[ym * width + xp];
        const ml = gray[y * width + xm];
        const mr = gray[y * width + xp];
        const bl = gray[yp * width + xm];
        const bc = gray[yp * width + x];
        const br = gray[yp * width + xp];

        const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
        const mag = Math.min(255, Math.sqrt(gx * gx + gy * gy));

        const idx = (y * width + x) * 4;
        if (colorMode === 'mono1') {
          const on = mag >= cutoff ? 255 : 0;
          out[idx] = on;
          out[idx + 1] = on;
          out[idx + 2] = on;
          out[idx + 3] = 255;
        } else {
          const srcIdx = (y * width + x) * 3;
          const factor = mag >= cutoff ? 1 : 0;
          const q = quantizeRgb(
            work[srcIdx] * factor,
            work[srcIdx + 1] * factor,
            work[srcIdx + 2] * factor,
            colorMode,
            epaperAccent
          );
          out[idx] = q.r;
          out[idx + 1] = q.g;
          out[idx + 2] = q.b;
          out[idx + 3] = 255;
        }
      }
    }
    return out;
  }

  // Ordered Bayer Matrix Dithering (flicker-free for video!)
  if (algo === 'bayer2' || algo === 'bayer4' || algo === 'bayer8') {
    const matrix = algo === 'bayer2' ? BAYER_2X2 : algo === 'bayer4' ? BAYER_4X4 : BAYER_8X8;
    const n = matrix.length;
    const denom = n * n;
    // Spread amplitude depends on color depth
    const spread =
      colorMode === 'mono1'
        ? 180
        : colorMode === 'gray4'
          ? 24
          : colorMode === 'epaper3'
            ? 140
            : colorMode === 'rgb332'
              ? 44
              : 14;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        const bVal = (matrix[y % n][x % n] + 0.5) / denom - 0.5;
        const offset = bVal * spread;
        const r = clampByte(work[p * 3] + offset);
        const g = clampByte(work[p * 3 + 1] + offset);
        const b = clampByte(work[p * 3 + 2] + offset);
        const q = quantizeWithThreshold(r, g, b, colorMode, settings.threshold, epaperAccent);
        out[p * 4] = q.r;
        out[p * 4 + 1] = q.g;
        out[p * 4 + 2] = q.b;
        out[p * 4 + 3] = 255;
      }
    }
    return out;
  }

  // Simple Threshold / Nearest
  if (algo === 'threshold') {
    for (let p = 0; p < pixelCount; p++) {
      const q = quantizeWithThreshold(
        work[p * 3],
        work[p * 3 + 1],
        work[p * 3 + 2],
        colorMode,
        settings.threshold,
        epaperAccent
      );
      out[p * 4] = q.r;
      out[p * 4 + 1] = q.g;
      out[p * 4 + 2] = q.b;
      out[p * 4 + 3] = 255;
    }
    return out;
  }

  // Error Diffusion Kernels: Floyd-Steinberg, Atkinson, Stucki
  const kernel: Array<[number, number, number]> =
    algo === 'atkinson'
      ? [
          [1, 0, 1 / 8],
          [2, 0, 1 / 8],
          [-1, 1, 1 / 8],
          [0, 1, 1 / 8],
          [1, 1, 1 / 8],
          [0, 2, 1 / 8],
        ]
      : algo === 'stucki'
        ? [
            [1, 0, 8 / 42],
            [2, 0, 4 / 42],
            [-2, 1, 2 / 42],
            [-1, 1, 4 / 42],
            [0, 1, 8 / 42],
            [1, 1, 4 / 42],
            [2, 1, 2 / 42],
            [-2, 2, 1 / 42],
            [-1, 2, 2 / 42],
            [0, 2, 4 / 42],
            [1, 2, 2 / 42],
            [2, 2, 1 / 42],
          ]
        : [
            // Floyd-Steinberg
            [1, 0, 7 / 16],
            [-1, 1, 3 / 16],
            [0, 1, 5 / 16],
            [1, 1, 1 / 16],
          ];

  for (let y = 0; y < height; y++) {
    // Serpentine scanning reduces directional artifacts
    const leftToRight = (y & 1) === 0;
    const xStart = leftToRight ? 0 : width - 1;
    const xEnd = leftToRight ? width : -1;
    const xStep = leftToRight ? 1 : -1;

    for (let x = xStart; x !== xEnd; x += xStep) {
      const p = y * width + x;
      const oldR = work[p * 3];
      const oldG = work[p * 3 + 1];
      const oldB = work[p * 3 + 2];

      const q = quantizeWithThreshold(oldR, oldG, oldB, colorMode, settings.threshold, epaperAccent);
      out[p * 4] = q.r;
      out[p * 4 + 1] = q.g;
      out[p * 4 + 2] = q.b;
      out[p * 4 + 3] = 255;

      const errR = oldR - q.r;
      const errG = oldG - q.g;
      const errB = oldB - q.b;

      for (const [kdx, kdy, weight] of kernel) {
        const nx = x + (leftToRight ? kdx : -kdx);
        const ny = y + kdy;
        if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
          const np = (ny * width + nx) * 3;
          work[np] = Math.max(0, Math.min(255, work[np] + errR * weight));
          work[np + 1] = Math.max(0, Math.min(255, work[np + 1] + errG * weight));
          work[np + 2] = Math.max(0, Math.min(255, work[np + 2] + errB * weight));
        }
      }
    }
  }

  return out;
}

/**
 * Draw any HTML image/video/canvas source into target display dimensions applying fitMode, pan, zoom, and dithering.
 */
export function convertMediaSourceToBuffer(
  source: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
  colorMode: ColorMode,
  epaperAccent: 'red' | 'yellow',
  settings: MediaConvertSettings,
  extraTransform?: { panXOffset?: number; panYOffset?: number; scaleMult?: number; glitchSeed?: number; wipeProgress?: number }
): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  const matte = hexToRgb(settings.matteColor);
  ctx.fillStyle = `rgb(${matte.r},${matte.g},${matte.b})`;
  ctx.fillRect(0, 0, targetW, targetH);

  let baseW = targetW;
  let baseH = targetH;
  const srcRatio = srcW / Math.max(1, srcH);
  const dstRatio = targetW / Math.max(1, targetH);

  if (settings.fitMode === 'contain') {
    if (srcRatio > dstRatio) {
      baseW = targetW;
      baseH = targetW / srcRatio;
    } else {
      baseH = targetH;
      baseW = targetH * srcRatio;
    }
  } else if (settings.fitMode === 'cover') {
    if (srcRatio > dstRatio) {
      baseH = targetH;
      baseW = targetH * srcRatio;
    } else {
      baseW = targetW;
      baseH = targetW / srcRatio;
    }
  } else if (settings.fitMode === 'pixel') {
    baseW = srcW;
    baseH = srcH;
  }

  const totalScale = settings.scale * (extraTransform?.scaleMult ?? 1);
  const drawW = baseW * totalScale;
  const drawH = baseH * totalScale;

  const panX = settings.panX + (extraTransform?.panXOffset ?? 0);
  const panY = settings.panY + (extraTransform?.panYOffset ?? 0);

  const dx = (targetW - drawW) / 2 + panX * targetW * 0.5;
  const dy = (targetH - drawH) / 2 + panY * targetH * 0.5;

  ctx.imageSmoothingEnabled = settings.fitMode !== 'pixel';
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, dx, dy, drawW, drawH);

  // Optional glitch scanline offsets
  if (extraTransform?.glitchSeed !== undefined) {
    const imgData = ctx.getImageData(0, 0, targetW, targetH);
    const glitched = new Uint8ClampedArray(imgData.data);
    let seed = extraTransform.glitchSeed;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const bands = Math.max(3, Math.floor(targetH / 12));
    for (let b = 0; b < bands; b++) {
      const by = Math.floor(rand() * targetH);
      const bh = Math.max(1, Math.floor(rand() * (targetH * 0.14)));
      const shift = Math.floor((rand() - 0.5) * targetW * 0.25);
      for (let y = by; y < Math.min(targetH, by + bh); y++) {
        for (let x = 0; x < targetW; x++) {
          const sx = ((x - shift) % targetW + targetW) % targetW;
          const sIdx = (y * targetW + sx) * 4;
          const dIdx = (y * targetW + x) * 4;
          glitched[dIdx] = imgData.data[sIdx];
          glitched[dIdx + 1] = imgData.data[sIdx + 1];
          glitched[dIdx + 2] = imgData.data[sIdx + 2];
          glitched[dIdx + 3] = 255;
        }
      }
    }
    ctx.putImageData(new ImageData(glitched, targetW, targetH), 0, 0);
  }

  // Optional wipe reveal
  if (extraTransform?.wipeProgress !== undefined) {
    const revealX = Math.floor(targetW * extraTransform.wipeProgress);
    ctx.fillStyle = `rgb(${matte.r},${matte.g},${matte.b})`;
    ctx.fillRect(revealX, 0, targetW - revealX, targetH);
  }

  const raw = ctx.getImageData(0, 0, targetW, targetH).data;
  return ditherImageData(raw, targetW, targetH, colorMode, epaperAccent, settings);
}
