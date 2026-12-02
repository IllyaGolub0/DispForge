import { ColorMode, PixelFontId, SymmetryMode } from '../types/studio';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

export function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 0,
      g: parseInt(clean[1] + clean[1], 16) || 0,
      b: parseInt(clean[2] + clean[2], 16) || 0,
    };
  }
  const num = parseInt(clean.slice(0, 6), 16) || 0;
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toH = (n: number) => clampByte(n).toString(16).padStart(2, '0');
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

export function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Quantize an arbitrary RGB color to the exact representable color of a target hardware color mode.
 */
export function quantizeRgb(
  r: number,
  g: number,
  b: number,
  mode: ColorMode,
  epaperAccent: 'red' | 'yellow' = 'red'
): RGB {
  switch (mode) {
    case 'mono1': {
      const lum = luminance(r, g, b);
      const v = lum >= 128 ? 255 : 0;
      return { r: v, g: v, b: v };
    }
    case 'gray4': {
      const lum = luminance(r, g, b);
      const level = Math.round((lum / 255) * 15);
      const v = Math.round((level / 15) * 255);
      return { r: v, g: v, b: v };
    }
    case 'epaper3': {
      const accent: RGB =
        epaperAccent === 'yellow' ? { r: 235, g: 195, b: 20 } : { r: 215, g: 30, b: 30 };
      const palette: RGB[] = [
        { r: 0, g: 0, b: 0 },
        { r: 255, g: 255, b: 255 },
        accent,
      ];
      let best = palette[0];
      let bestDist = Infinity;
      for (const c of palette) {
        const dr = r - c.r;
        const dg = g - c.g;
        const db = b - c.b;
        const d = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      return best;
    }
    case 'rgb332': {
      const r3 = Math.round((r / 255) * 7);
      const g3 = Math.round((g / 255) * 7);
      const b2 = Math.round((b / 255) * 3);
      return {
        r: Math.round((r3 / 7) * 255),
        g: Math.round((g3 / 7) * 255),
        b: Math.round((b2 / 3) * 255),
      };
    }
    case 'rgb565': {
      const r5 = (r >> 3) & 0x1f;
      const g6 = (g >> 2) & 0x3f;
      const b5 = (b >> 3) & 0x1f;
      return {
        r: (r5 << 3) | (r5 >> 2),
        g: (g6 << 2) | (g6 >> 4),
        b: (b5 << 3) | (b5 >> 2),
      };
    }
  }
}

export function createSolidBuffer(width: number, height: number, hex = '#000000'): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  const { r, g, b } = hexToRgb(hex);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = 255;
  }
  return buf;
}

export function cloneBuffer(buf: Uint8ClampedArray): Uint8ClampedArray {
  return new Uint8ClampedArray(buf);
}

export function getPixelRgb(buf: Uint8ClampedArray, width: number, x: number, y: number): RGB {
  const idx = (y * width + x) * 4;
  return { r: buf[idx], g: buf[idx + 1], b: buf[idx + 2] };
}

export function setPixelRaw(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  rgb: RGB
): void {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= width || iy >= height) return;
  const idx = (iy * width + ix) * 4;
  buf[idx] = rgb.r;
  buf[idx + 1] = rgb.g;
  buf[idx + 2] = rgb.b;
  buf[idx + 3] = 255;
}

export function plotBrush(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  rgb: RGB,
  brushSize: number,
  symmetry: SymmetryMode
): void {
  const points: Array<[number, number]> = [[cx, cy]];
  if (symmetry === 'horizontal' || symmetry === 'quad') {
    points.push([width - 1 - cx, cy]);
  }
  if (symmetry === 'vertical' || symmetry === 'quad') {
    points.push([cx, height - 1 - cy]);
  }
  if (symmetry === 'quad') {
    points.push([width - 1 - cx, height - 1 - cy]);
  }

  const half = Math.floor(brushSize / 2);
  for (const [px, py] of points) {
    if (brushSize <= 1) {
      setPixelRaw(buf, width, height, px, py, rgb);
    } else {
      for (let dy = -half; dy < brushSize - half; dy++) {
        for (let dx = -half; dx < brushSize - half; dx++) {
          if (brushSize >= 4 && dx * dx + dy * dy > (brushSize * 0.55) * (brushSize * 0.55)) {
            continue;
          }
          setPixelRaw(buf, width, height, px + dx, py + dy, rgb);
        }
      }
    }
  }
}

export function drawLine(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rgb: RGB,
  brushSize = 1,
  symmetry: SymmetryMode = 'none'
): void {
  let cx = Math.round(x0);
  let cy = Math.round(y0);
  const tx = Math.round(x1);
  const ty = Math.round(y1);
  const dx = Math.abs(tx - cx);
  const dy = Math.abs(ty - cy);
  const sx = cx < tx ? 1 : -1;
  const sy = cy < ty ? 1 : -1;
  let err = dx - dy;

  while (true) {
    plotBrush(buf, width, height, cx, cy, rgb, brushSize, symmetry);
    if (cx === tx && cy === ty) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }
}

export function drawRect(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rgb: RGB,
  filled: boolean,
  brushSize = 1,
  symmetry: SymmetryMode = 'none'
): void {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);

  if (filled) {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        plotBrush(buf, width, height, x, y, rgb, 1, symmetry);
      }
    }
  } else {
    drawLine(buf, width, height, minX, minY, maxX, minY, rgb, brushSize, symmetry);
    drawLine(buf, width, height, maxX, minY, maxX, maxY, rgb, brushSize, symmetry);
    drawLine(buf, width, height, maxX, maxY, minX, maxY, rgb, brushSize, symmetry);
    drawLine(buf, width, height, minX, maxY, minX, minY, rgb, brushSize, symmetry);
  }
}

export function drawEllipse(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rgb: RGB,
  filled: boolean,
  brushSize = 1,
  symmetry: SymmetryMode = 'none'
): void {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const rx = (maxX - minX) / 2;
  const ry = (maxY - minY) / 2;
  const cx = minX + rx;
  const cy = minY + ry;

  if (rx < 0.5 && ry < 0.5) {
    plotBrush(buf, width, height, Math.round(cx), Math.round(cy), rgb, brushSize, symmetry);
    return;
  }

  if (filled) {
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      for (let x = Math.floor(minX); x <= Math.ceil(maxX); x++) {
        const nx = rx > 0 ? (x - cx) / rx : 0;
        const ny = ry > 0 ? (y - cy) / ry : 0;
        if (nx * nx + ny * ny <= 1.04) {
          plotBrush(buf, width, height, x, y, rgb, 1, symmetry);
        }
      }
    }
  } else {
    const steps = Math.max(24, Math.ceil(Math.PI * 2 * Math.max(rx, ry) * 1.5));
    let prevX = Math.round(cx + rx);
    let prevY = Math.round(cy);
    for (let i = 1; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const px = Math.round(cx + Math.cos(a) * rx);
      const py = Math.round(cy + Math.sin(a) * ry);
      if (px !== prevX || py !== prevY) {
        drawLine(buf, width, height, prevX, prevY, px, py, rgb, brushSize, symmetry);
        prevX = px;
        prevY = py;
      }
    }
  }
}

export function floodFill(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  fillRgb: RGB
): void {
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return;

  const target = getPixelRgb(buf, width, sx, sy);
  if (target.r === fillRgb.r && target.g === fillRgb.g && target.b === fillRgb.b) return;

  const visited = new Uint8Array(width * height);
  const stack: number[] = [sy * width + sx];

  while (stack.length > 0) {
    const pos = stack.pop()!;
    if (visited[pos]) continue;
    visited[pos] = 1;

    const idx = pos * 4;
    if (buf[idx] !== target.r || buf[idx + 1] !== target.g || buf[idx + 2] !== target.b) {
      continue;
    }

    buf[idx] = fillRgb.r;
    buf[idx + 1] = fillRgb.g;
    buf[idx + 2] = fillRgb.b;
    buf[idx + 3] = 255;

    const x = pos % width;
    const y = (pos - x) / width;

    if (x > 0 && !visited[pos - 1]) stack.push(pos - 1);
    if (x < width - 1 && !visited[pos + 1]) stack.push(pos + 1);
    if (y > 0 && !visited[pos - width]) stack.push(pos - width);
    if (y < height - 1 && !visited[pos + width]) stack.push(pos + width);
  }
}

export function shiftBuffer(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  dx: number,
  dy: number,
  wrap = true,
  fillHex = '#000000'
): Uint8ClampedArray {
  const out = createSolidBuffer(width, height, fillHex);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sx = x - dx;
      let sy = y - dy;
      if (wrap) {
        sx = ((sx % width) + width) % width;
        sy = ((sy % height) + height) % height;
      } else if (sx < 0 || sy < 0 || sx >= width || sy >= height) {
        continue;
      }
      const srcIdx = (sy * width + sx) * 4;
      const dstIdx = (y * width + x) * 4;
      out[dstIdx] = buf[srcIdx];
      out[dstIdx + 1] = buf[srcIdx + 1];
      out[dstIdx + 2] = buf[srcIdx + 2];
      out[dstIdx + 3] = 255;
    }
  }
  return out;
}

export function flipBufferH(buf: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(buf.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = (y * width + (width - 1 - x)) * 4;
      out[dst] = buf[src];
      out[dst + 1] = buf[src + 1];
      out[dst + 2] = buf[src + 2];
      out[dst + 3] = 255;
    }
  }
  return out;
}

export function flipBufferV(buf: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(buf.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = ((height - 1 - y) * width + x) * 4;
      out[dst] = buf[src];
      out[dst + 1] = buf[src + 1];
      out[dst + 2] = buf[src + 2];
      out[dst + 3] = 255;
    }
  }
  return out;
}

export function invertBuffer(
  buf: Uint8ClampedArray,
  mode: ColorMode,
  epaperAccent: 'red' | 'yellow' = 'red'
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(buf.length);
  for (let i = 0; i < buf.length; i += 4) {
    const q = quantizeRgb(255 - buf[i], 255 - buf[i + 1], 255 - buf[i + 2], mode, epaperAccent);
    out[i] = q.r;
    out[i + 1] = q.g;
    out[i + 2] = q.b;
    out[i + 3] = 255;
  }
  return out;
}

export function resizeBufferCentered(
  buf: Uint8ClampedArray,
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
  mode: ColorMode,
  epaperAccent: 'red' | 'yellow' = 'red',
  scaleToFit = false
): Uint8ClampedArray {
  const out = createSolidBuffer(newW, newH, mode === 'epaper3' ? '#ffffff' : '#000000');
  if (scaleToFit) {
    const scale = Math.min(newW / oldW, newH / oldH);
    const drawW = Math.max(1, Math.round(oldW * scale));
    const drawH = Math.max(1, Math.round(oldH * scale));
    const offX = Math.floor((newW - drawW) / 2);
    const offY = Math.floor((newH - drawH) / 2);
    for (let y = 0; y < drawH; y++) {
      const sy = Math.min(oldH - 1, Math.floor((y / drawH) * oldH));
      for (let x = 0; x < drawW; x++) {
        const sx = Math.min(oldW - 1, Math.floor((x / drawW) * oldW));
        const sIdx = (sy * oldW + sx) * 4;
        const q = quantizeRgb(buf[sIdx], buf[sIdx + 1], buf[sIdx + 2], mode, epaperAccent);
        setPixelRaw(out, newW, newH, offX + x, offY + y, q);
      }
    }
    return out;
  }

  const offX = Math.floor((newW - oldW) / 2);
  const offY = Math.floor((newH - oldH) / 2);
  for (let y = 0; y < oldH; y++) {
    for (let x = 0; x < oldW; x++) {
      const sIdx = (y * oldW + x) * 4;
      const q = quantizeRgb(buf[sIdx], buf[sIdx + 1], buf[sIdx + 2], mode, epaperAccent);
      setPixelRaw(out, newW, newH, offX + x, offY + y, q);
    }
  }
  return out;
}

export function reQuantizeBuffer(
  buf: Uint8ClampedArray,
  mode: ColorMode,
  epaperAccent: 'red' | 'yellow' = 'red'
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(buf.length);
  for (let i = 0; i < buf.length; i += 4) {
    const q = quantizeRgb(buf[i], buf[i + 1], buf[i + 2], mode, epaperAccent);
    out[i] = q.r;
    out[i + 1] = q.g;
    out[i + 2] = q.b;
    out[i + 3] = 255;
  }
  return out;
}

// ============================================================
// Built-in Crisp Bitmap Pixel Fonts (5x7 Adafruit GFX style + 3x5 Micro)
// ============================================================

const FONT_5X7: Record<string, number[]> = {
  ' ': [0x00, 0x00, 0x00, 0x00, 0x00],
  '!': [0x00, 0x00, 0x5f, 0x00, 0x00],
  '"': [0x00, 0x07, 0x00, 0x07, 0x00],
  '#': [0x14, 0x7f, 0x14, 0x7f, 0x14],
  '$': [0x24, 0x2a, 0x7f, 0x2a, 0x12],
  '%': [0x23, 0x13, 0x08, 0x64, 0x62],
  '&': [0x36, 0x49, 0x55, 0x22, 0x50],
  "'": [0x00, 0x05, 0x03, 0x00, 0x00],
  '(': [0x00, 0x1c, 0x22, 0x41, 0x00],
  ')': [0x00, 0x41, 0x22, 0x1c, 0x00],
  '*': [0x14, 0x08, 0x3e, 0x08, 0x14],
  '+': [0x08, 0x08, 0x3e, 0x08, 0x08],
  ',': [0x00, 0x50, 0x30, 0x00, 0x00],
  '-': [0x08, 0x08, 0x08, 0x08, 0x08],
  '.': [0x00, 0x60, 0x60, 0x00, 0x00],
  '/': [0x20, 0x10, 0x08, 0x04, 0x02],
  '0': [0x3e, 0x51, 0x49, 0x45, 0x3e],
  '1': [0x00, 0x42, 0x7f, 0x40, 0x00],
  '2': [0x42, 0x61, 0x51, 0x49, 0x46],
  '3': [0x21, 0x41, 0x45, 0x4b, 0x31],
  '4': [0x18, 0x14, 0x12, 0x7f, 0x10],
  '5': [0x27, 0x45, 0x45, 0x45, 0x39],
  '6': [0x3c, 0x4a, 0x49, 0x49, 0x30],
  '7': [0x01, 0x71, 0x09, 0x05, 0x03],
  '8': [0x36, 0x49, 0x49, 0x49, 0x36],
  '9': [0x06, 0x49, 0x49, 0x29, 0x1e],
  ':': [0x00, 0x36, 0x36, 0x00, 0x00],
  ';': [0x00, 0x56, 0x36, 0x00, 0x00],
  '<': [0x08, 0x14, 0x22, 0x41, 0x00],
  '=': [0x14, 0x14, 0x14, 0x14, 0x14],
  '>': [0x00, 0x41, 0x22, 0x14, 0x08],
  '?': [0x02, 0x01, 0x51, 0x09, 0x06],
  '@': [0x32, 0x49, 0x79, 0x41, 0x3e],
  A: [0x7e, 0x11, 0x11, 0x11, 0x7e],
  B: [0x7f, 0x49, 0x49, 0x49, 0x36],
  C: [0x3e, 0x41, 0x41, 0x41, 0x22],
  D: [0x7f, 0x41, 0x41, 0x22, 0x1c],
  E: [0x7f, 0x49, 0x49, 0x49, 0x41],
  F: [0x7f, 0x09, 0x09, 0x09, 0x01],
  G: [0x3e, 0x41, 0x49, 0x49, 0x7a],
  H: [0x7f, 0x08, 0x08, 0x08, 0x7f],
  I: [0x00, 0x41, 0x7f, 0x41, 0x00],
  J: [0x20, 0x40, 0x41, 0x3f, 0x01],
  K: [0x7f, 0x08, 0x14, 0x22, 0x41],
  L: [0x7f, 0x40, 0x40, 0x40, 0x40],
  M: [0x7f, 0x02, 0x0c, 0x02, 0x7f],
  N: [0x7f, 0x04, 0x08, 0x10, 0x7f],
  O: [0x3e, 0x41, 0x41, 0x41, 0x3e],
  P: [0x7f, 0x09, 0x09, 0x09, 0x06],
  Q: [0x3e, 0x41, 0x51, 0x21, 0x5e],
  R: [0x7f, 0x09, 0x19, 0x29, 0x46],
  S: [0x46, 0x49, 0x49, 0x49, 0x31],
  T: [0x01, 0x01, 0x7f, 0x01, 0x01],
  U: [0x3f, 0x40, 0x40, 0x40, 0x3f],
  V: [0x1f, 0x20, 0x40, 0x20, 0x1f],
  W: [0x3f, 0x40, 0x38, 0x40, 0x3f],
  X: [0x63, 0x14, 0x08, 0x14, 0x63],
  Y: [0x07, 0x08, 0x70, 0x08, 0x07],
  Z: [0x61, 0x51, 0x49, 0x45, 0x43],
  '[': [0x00, 0x7f, 0x41, 0x41, 0x00],
  '\\': [0x02, 0x04, 0x08, 0x10, 0x20],
  ']': [0x00, 0x41, 0x41, 0x7f, 0x00],
  '^': [0x04, 0x02, 0x01, 0x02, 0x04],
  _: [0x40, 0x40, 0x40, 0x40, 0x40],
  a: [0x20, 0x54, 0x54, 0x54, 0x78],
  b: [0x7f, 0x48, 0x44, 0x44, 0x38],
  c: [0x38, 0x44, 0x44, 0x44, 0x20],
  d: [0x38, 0x44, 0x44, 0x48, 0x7f],
  e: [0x38, 0x54, 0x54, 0x54, 0x18],
  f: [0x08, 0x7e, 0x09, 0x01, 0x02],
  g: [0x0c, 0x52, 0x52, 0x52, 0x3e],
  h: [0x7f, 0x08, 0x04, 0x04, 0x78],
  i: [0x00, 0x44, 0x7d, 0x40, 0x00],
  j: [0x20, 0x40, 0x44, 0x3d, 0x00],
  k: [0x7f, 0x10, 0x28, 0x44, 0x00],
  l: [0x00, 0x41, 0x7f, 0x40, 0x00],
  m: [0x7c, 0x04, 0x18, 0x04, 0x78],
  n: [0x7c, 0x08, 0x04, 0x04, 0x78],
  o: [0x38, 0x44, 0x44, 0x44, 0x38],
  p: [0x7c, 0x14, 0x14, 0x14, 0x08],
  q: [0x08, 0x14, 0x14, 0x18, 0x7c],
  r: [0x7c, 0x08, 0x04, 0x04, 0x08],
  s: [0x48, 0x54, 0x54, 0x54, 0x20],
  t: [0x04, 0x3f, 0x44, 0x40, 0x20],
  u: [0x3c, 0x40, 0x40, 0x20, 0x7c],
  v: [0x1c, 0x20, 0x40, 0x20, 0x1c],
  w: [0x3c, 0x40, 0x30, 0x40, 0x3c],
  x: [0x44, 0x28, 0x10, 0x28, 0x44],
  y: [0x0c, 0x50, 0x50, 0x50, 0x3c],
  z: [0x44, 0x64, 0x54, 0x4c, 0x44],
  '°': [0x06, 0x09, 0x09, 0x06, 0x00],
  // Ukrainian / Cyrillic basics
  А: [0x7e, 0x11, 0x11, 0x11, 0x7e],
  Б: [0x7f, 0x49, 0x49, 0x49, 0x31],
  В: [0x7f, 0x49, 0x49, 0x49, 0x36],
  Г: [0x7f, 0x01, 0x01, 0x01, 0x01],
  Д: [0x60, 0x3f, 0x21, 0x3f, 0x60],
  Е: [0x7f, 0x49, 0x49, 0x49, 0x41],
  Є: [0x3e, 0x49, 0x49, 0x49, 0x22],
  Ж: [0x63, 0x14, 0x7f, 0x14, 0x63],
  З: [0x22, 0x41, 0x49, 0x49, 0x36],
  И: [0x7f, 0x10, 0x08, 0x04, 0x7f],
  І: [0x00, 0x41, 0x7f, 0x41, 0x00],
  Ї: [0x00, 0x45, 0x7c, 0x45, 0x00],
  Й: [0x7c, 0x10, 0x09, 0x04, 0x7c],
  К: [0x7f, 0x08, 0x14, 0x22, 0x41],
  Л: [0x40, 0x3e, 0x01, 0x01, 0x7f],
  М: [0x7f, 0x02, 0x0c, 0x02, 0x7f],
  Н: [0x7f, 0x08, 0x08, 0x08, 0x7f],
  О: [0x3e, 0x41, 0x41, 0x41, 0x3e],
  П: [0x7f, 0x01, 0x01, 0x01, 0x7f],
  Р: [0x7f, 0x09, 0x09, 0x09, 0x06],
  С: [0x3e, 0x41, 0x41, 0x41, 0x22],
  Т: [0x01, 0x01, 0x7f, 0x01, 0x01],
  У: [0x47, 0x48, 0x48, 0x30, 0x0f],
  Ф: [0x0e, 0x11, 0x7f, 0x11, 0x0e],
  Х: [0x63, 0x14, 0x08, 0x14, 0x63],
  Ц: [0x3f, 0x20, 0x20, 0x3f, 0x60],
  Ч: [0x07, 0x08, 0x08, 0x08, 0x7f],
  Ш: [0x7f, 0x40, 0x7f, 0x40, 0x7f],
  Щ: [0x3f, 0x20, 0x3f, 0x20, 0x7f],
  Ь: [0x7f, 0x48, 0x48, 0x48, 0x30],
  Ю: [0x7f, 0x08, 0x3e, 0x41, 0x3e],
  Я: [0x46, 0x29, 0x19, 0x09, 0x7f],
};

const FONT_3X5: Record<string, string[]> = {
  ' ': ['000', '000', '000', '000', '000'],
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  ':': ['000', '010', '000', '010', '000'],
  '.': ['000', '000', '000', '000', '010'],
  '-': ['000', '000', '111', '000', '000'],
  '+': ['000', '010', '111', '010', '000'],
  '%': ['101', '001', '010', '100', '101'],
  '!': ['010', '010', '010', '000', '010'],
  A: ['010', '101', '111', '101', '101'],
  B: ['110', '101', '110', '101', '110'],
  C: ['011', '100', '100', '100', '011'],
  D: ['110', '101', '101', '101', '110'],
  E: ['111', '100', '110', '100', '111'],
  F: ['111', '100', '110', '100', '100'],
  G: ['011', '100', '101', '101', '011'],
  H: ['101', '101', '111', '101', '101'],
  I: ['111', '010', '010', '010', '111'],
  J: ['001', '001', '001', '101', '010'],
  K: ['101', '101', '110', '101', '101'],
  L: ['100', '100', '100', '100', '111'],
  M: ['101', '111', '111', '101', '101'],
  N: ['110', '101', '101', '101', '101'],
  O: ['010', '101', '101', '101', '010'],
  P: ['110', '101', '110', '100', '100'],
  Q: ['010', '101', '101', '011', '001'],
  R: ['110', '101', '110', '101', '101'],
  S: ['011', '100', '010', '001', '110'],
  T: ['111', '010', '010', '010', '010'],
  U: ['101', '101', '101', '101', '111'],
  V: ['101', '101', '101', '101', '010'],
  W: ['101', '101', '111', '111', '101'],
  X: ['101', '101', '010', '101', '101'],
  Y: ['101', '101', '010', '010', '010'],
  Z: ['111', '001', '010', '100', '111'],
};

export function drawBitmapText(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  text: string,
  x: number,
  y: number,
  rgb: RGB,
  font: PixelFontId = '5x7',
  scale = 1
): void {
  const s = Math.max(1, Math.round(scale));
  let cursorX = Math.round(x);
  const startY = Math.round(y);

  if (font === '3x5') {
    const upper = text.toUpperCase();
    for (const ch of upper) {
      const glyph = FONT_3X5[ch] ?? FONT_3X5[' '];
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 3; col++) {
          if (glyph[row][col] === '1') {
            for (let sy = 0; sy < s; sy++) {
              for (let sx = 0; sx < s; sx++) {
                setPixelRaw(buf, width, height, cursorX + col * s + sx, startY + row * s + sy, rgb);
              }
            }
          }
        }
      }
      cursorX += 4 * s;
    }
    return;
  }

  // 5x7 or 8x8 (bold double-strike 5x7 + 1px)
  const bold = font === '8x8';
  for (const ch of text) {
    const glyph = FONT_5X7[ch] ?? FONT_5X7[ch.toUpperCase()] ?? FONT_5X7[' '];
    for (let col = 0; col < 5; col++) {
      const colBits = glyph[col];
      for (let row = 0; row < 7; row++) {
        if ((colBits >> row) & 1) {
          for (let sy = 0; sy < s; sy++) {
            for (let sx = 0; sx < s; sx++) {
              setPixelRaw(buf, width, height, cursorX + col * s + sx, startY + row * s + sy, rgb);
              if (bold) {
                setPixelRaw(
                  buf,
                  width,
                  height,
                  cursorX + (col + 1) * s + sx,
                  startY + row * s + sy,
                  rgb
                );
              }
            }
          }
        }
      }
    }
    cursorX += (bold ? 7 : 6) * s;
  }
}

export function uint8ToBase64(bytes: Uint8ClampedArray): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function base64ToUint8(b64: string): Uint8ClampedArray {
  const binary = atob(b64);
  const out = new Uint8ClampedArray(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}
