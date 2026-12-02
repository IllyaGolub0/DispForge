import { DisplayConfig, OledTint, PcbColor } from '../types/studio';
import { luminance } from './pixelBuffer';

const PCB_THEMES: Record<PcbColor, { bg: string; border: string; silk: string; pad: string }> = {
  'pcb-blue': { bg: '#0c274d', border: '#1d4d8f', silk: '#b8d7ff', pad: '#e5c158' },
  'pcb-black': { bg: '#14171f', border: '#2a3142', silk: '#cbd5e1', pad: '#d4af37' },
  'pcb-teal': { bg: '#0b3b3c', border: '#17696b', silk: '#a7f3d0', pad: '#e5c158' },
  'pcb-red': { bg: '#4f1218', border: '#8c222d', silk: '#fecdd3', pad: '#f0c85a' },
  'pcb-purple': { bg: '#281347', border: '#52298f', silk: '#e9d5ff', pad: '#e5c158' },
  frameless: { bg: 'transparent', border: 'transparent', silk: '#94a3b8', pad: '#d4af37' },
};

export function getOledPixelColor(
  tint: OledTint,
  y: number,
  dualSplitRow: number,
  intensity: number
): [number, number, number] {
  const f = Math.max(0, Math.min(1, intensity));
  switch (tint) {
    case 'white':
      return [Math.round(238 * f), Math.round(246 * f), Math.round(255 * f)];
    case 'ice-blue':
      return [Math.round(80 * f), Math.round(212 * f), Math.round(255 * f)];
    case 'cyan':
      return [Math.round(0 * f), Math.round(240 * f), Math.round(255 * f)];
    case 'amber':
      return [Math.round(255 * f), Math.round(176 * f), Math.round(28 * f)];
    case 'green':
      return [Math.round(45 * f), Math.round(255 * f), Math.round(136 * f)];
    case 'dual-yellow-blue':
      if (y < dualSplitRow) {
        return [Math.round(255 * f), Math.round(216 * f), Math.round(40 * f)];
      }
      return [Math.round(62 * f), Math.round(200 * f), Math.round(255 * f)];
  }
}

/**
 * Render an RGBA pixel buffer mapped through the visual phosphor / tint characteristics of the display.
 * Returns an offscreen canvas at native pixel resolution (display.width x display.height).
 */
export function buildMappedDisplayCanvas(
  pixels: Uint8ClampedArray,
  display: DisplayConfig
): HTMLCanvasElement {
  const { width, height, colorMode, visual } = display;
  const off = document.createElement('canvas');
  off.width = width;
  off.height = height;
  const ctx = off.getContext('2d')!;
  const img = ctx.createImageData(width, height);
  const dst = img.data;

  const isEpaper = display.category === 'epaper' || colorMode === 'epaper3';

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];

      if (colorMode === 'mono1' && !isEpaper) {
        const on = luminance(r, g, b) >= 128;
        if (on) {
          const [pr, pg, pb] = getOledPixelColor(visual.oledTint, y, visual.dualZoneSplitRow, 1);
          dst[idx] = pr;
          dst[idx + 1] = pg;
          dst[idx + 2] = pb;
        } else {
          dst[idx] = 6;
          dst[idx + 1] = 8;
          dst[idx + 2] = 12;
        }
        dst[idx + 3] = 255;
      } else if (colorMode === 'gray4' && !isEpaper) {
        const lum = luminance(r, g, b) / 255;
        const [pr, pg, pb] = getOledPixelColor(visual.oledTint, y, visual.dualZoneSplitRow, lum);
        dst[idx] = Math.max(6, pr);
        dst[idx + 1] = Math.max(8, pg);
        dst[idx + 2] = Math.max(12, pb);
        dst[idx + 3] = 255;
      } else if (isEpaper) {
        // Warm paper white & deep matte ink look
        const isAccent = r > 150 && b < 90 && Math.abs(r - b) > 90;
        const lum = luminance(r, g, b);
        if (isAccent) {
          if (visual.epaperAccent === 'yellow') {
            dst[idx] = 222;
            dst[idx + 1] = 180;
            dst[idx + 2] = 35;
          } else {
            dst[idx] = 192;
            dst[idx + 1] = 36;
            dst[idx + 2] = 36;
          }
        } else if (lum >= 128) {
          dst[idx] = 224;
          dst[idx + 1] = 223;
          dst[idx + 2] = 214;
        } else {
          dst[idx] = 28;
          dst[idx + 1] = 30;
          dst[idx + 2] = 34;
        }
        dst[idx + 3] = 255;
      } else {
        dst[idx] = r;
        dst[idx + 1] = g;
        dst[idx + 2] = b;
        dst[idx + 3] = 255;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return off;
}

/**
 * Render a photorealistic hardware module preview (PCB, mounting holes, header pins, bezel, OLED bloom, pixel grid, circular mask).
 */
export function renderHardwareSimulator(
  canvas: HTMLCanvasElement,
  pixels: Uint8ClampedArray,
  display: DisplayConfig,
  iface: string
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const cw = canvas.width;
  const ch = canvas.height;
  ctx.clearRect(0, 0, cw, ch);

  const { width, height, shape, visual, category } = display;
  const showBezel = visual.showBezel && visual.pcbColor !== 'frameless';
  const pcb = PCB_THEMES[visual.pcbColor];

  // Calculate layout area
  const padX = showBezel ? Math.max(46, cw * 0.12) : 24;
  const padTop = showBezel ? (visual.showPins ? Math.max(66, ch * 0.16) : Math.max(44, ch * 0.12)) : 24;
  const padBottom = showBezel ? Math.max(48, ch * 0.13) : 24;

  const availW = Math.max(64, cw - padX * 2);
  const availH = Math.max(64, ch - padTop - padBottom);
  const scale = Math.min(availW / width, availH / height);

  const scrW = Math.round(width * scale);
  const scrH = Math.round(height * scale);
  const scrX = Math.round((cw - scrW) / 2);
  const scrY = Math.round(padTop + (availH - scrH) / 2);

  // 1. PCB Board & Bezel
  if (showBezel) {
    const pcbMarginX = Math.max(24, Math.round(scrW * 0.11));
    const pcbMarginTop = visual.showPins ? Math.max(38, Math.round(scrH * 0.18)) : Math.max(24, Math.round(scrH * 0.12));
    const pcbMarginBottom = Math.max(28, Math.round(scrH * 0.14));

    const bx = scrX - pcbMarginX;
    const by = scrY - pcbMarginTop;
    const bw = scrW + pcbMarginX * 2;
    const bh = scrH + pcbMarginTop + pcbMarginBottom;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;

    if (shape === 'circle') {
      const r = Math.max(scrW, scrH) / 2 + Math.max(22, scrW * 0.1);
      const cx = scrX + scrW / 2;
      const cy = scrY + scrH / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = pcb.bg;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = pcb.border;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 12);
      ctx.fillStyle = pcb.bg;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = pcb.border;
      ctx.stroke();
    }
    ctx.restore();

    // Subtle PCB copper trace pattern
    if (shape !== 'circle') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth = 1.5;
      for (let t = 0; t < 4; t++) {
        ctx.beginPath();
        ctx.moveTo(bx + 18 + t * 8, by + bh - 12);
        ctx.lineTo(bx + 36 + t * 10, by + bh - 22);
        ctx.lineTo(bx + bw - 36, by + bh - 22);
        ctx.stroke();
      }
      ctx.restore();

      // 4 Mounting holes with gold ring
      const holeInset = 13;
      const holes = [
        [bx + holeInset, by + holeInset],
        [bx + bw - holeInset, by + holeInset],
        [bx + holeInset, by + bh - holeInset],
        [bx + bw - holeInset, by + bh - holeInset],
      ];
      for (const [hx, hy] of holes) {
        ctx.beginPath();
        ctx.arc(hx, hy, 7, 0, Math.PI * 2);
        ctx.fillStyle = pcb.pad;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(hx, hy, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = '#090b10';
        ctx.fill();
      }

      // Header Pins along top edge
      if (visual.showPins) {
        const pinLabels =
          iface === 'i2c'
            ? ['GND', 'VCC', 'SCL', 'SDA']
            : ['GND', 'VCC', 'SCL', 'SDA', 'RES', 'DC', 'CS'];
        const pinGap = Math.min(24, (bw - 72) / Math.max(1, pinLabels.length));
        const startX = cw / 2 - ((pinLabels.length - 1) * pinGap) / 2;
        const pinY = by + 15;

        pinLabels.forEach((lbl, idx) => {
          const px = startX + idx * pinGap;
          // Gold via
          ctx.beginPath();
          ctx.arc(px, pinY, 5, 0, Math.PI * 2);
          ctx.fillStyle = pcb.pad;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(px, pinY, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = '#1e2430';
          ctx.fill();

          // Silkscreen pin label
          ctx.fillStyle = pcb.silk;
          ctx.font = '600 8px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(lbl, px, pinY + 14);
        });
      }

      // Bottom silkscreen label
      ctx.fillStyle = pcb.silk;
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      const silkText =
        visual.bezelLabel || `${display.controller} • ${width}×${height} • ${display.diagonalInch ?? ''}`;
      ctx.fillText(silkText, cw / 2, by + bh - 10);
    }

    // Inner dark glass frame
    const glassPad = 6;
    ctx.save();
    if (shape === 'circle') {
      ctx.beginPath();
      ctx.arc(scrX + scrW / 2, scrY + scrH / 2, Math.min(scrW, scrH) / 2 + glassPad, 0, Math.PI * 2);
    } else {
      ctx.beginPath();
      ctx.roundRect(
        scrX - glassPad,
        scrY - glassPad,
        scrW + glassPad * 2,
        scrH + glassPad * 2,
        shape === 'rounded' ? 12 : 4
      );
    }
    ctx.fillStyle = category === 'epaper' ? '#d4d2c7' : '#050609';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // 2. Clip screen area (rect / rounded / circle)
  ctx.save();
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(scrX + scrW / 2, scrY + scrH / 2, Math.min(scrW, scrH) / 2, 0, Math.PI * 2);
  } else if (shape === 'rounded') {
    ctx.roundRect(scrX, scrY, scrW, scrH, Math.min(20, Math.min(scrW, scrH) * 0.1));
  } else {
    ctx.rect(scrX, scrY, scrW, scrH);
  }
  ctx.clip();

  // Base screen surface
  ctx.fillStyle = category === 'epaper' ? '#e0dfd6' : '#04060a';
  ctx.fillRect(scrX, scrY, scrW, scrH);

  // Build native mapped display canvas
  const mapped = buildMappedDisplayCanvas(pixels, display);

  // LED Matrix special rendering (round LEDs)
  if (category === 'matrix') {
    const pitchX = scrW / width;
    const pitchY = scrH / height;
    const rad = Math.min(pitchX, pitchY) * 0.38;
    const mCtx = mapped.getContext('2d')!;
    const mData = mCtx.getImageData(0, 0, width, height).data;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const r = mData[idx];
        const g = mData[idx + 1];
        const b = mData[idx + 2];
        const cx = scrX + (x + 0.5) * pitchX;
        const cy = scrY + (y + 0.5) * pitchY;
        const lit = luminance(r, g, b) > 25;

        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        if (lit) {
          if (visual.bloomIntensity > 0.05) {
            ctx.shadowColor = `rgb(${r},${g},${b})`;
            ctx.shadowBlur = rad * (1.2 + visual.bloomIntensity * 2.4);
          }
          ctx.fillStyle = `rgb(${r},${g},${b})`;
        } else {
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#181c24';
        }
        ctx.fill();
      }
    }
    ctx.shadowBlur = 0;
  } else {
    // Draw crisp pixels
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(mapped, scrX, scrY, scrW, scrH);

    // Optional OLED / TFT Phosphor Bloom glow pass
    if (visual.bloomIntensity > 0.02 && category !== 'epaper') {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.min(0.85, visual.bloomIntensity * 0.72);
      ctx.filter = `blur(${Math.max(2, Math.round(scale * 1.15))}px)`;
      ctx.drawImage(mapped, scrX, scrY, scrW, scrH);
      ctx.restore();
    }

    // Optional physical subpixel / OLED pixel gap grid
    if (visual.showPixelGrid && scale >= 2.2) {
      ctx.save();
      ctx.strokeStyle =
        category === 'epaper' ? 'rgba(0,0,0,0.06)' : 'rgba(0,0,0,0.42)';
      ctx.lineWidth = scale >= 5 ? 1 : 0.65;
      ctx.beginPath();
      for (let x = 1; x < width; x++) {
        const lx = Math.round(scrX + x * scale) + 0.5;
        ctx.moveTo(lx, scrY);
        ctx.lineTo(lx, scrY + scrH);
      }
      for (let y = 1; y < height; y++) {
        const ly = Math.round(scrY + y * scale) + 0.5;
        ctx.moveTo(scrX, ly);
        ctx.lineTo(scrX + scrW, ly);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Dual-zone OLED subtle physical gap line between yellow & blue zones
    if (display.colorMode === 'mono1' && visual.oledTint === 'dual-yellow-blue') {
      const splitY = scrY + visual.dualZoneSplitRow * scale;
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(scrX, splitY - 1, scrW, Math.max(1.5, scale * 0.35));
    }

    // TFT Backlight Bleed / IPS Glow
    if (visual.backlightBleed && category === 'tft') {
      const grad = ctx.createRadialGradient(
        scrX + scrW * 0.5,
        scrY + scrH * 0.5,
        Math.min(scrW, scrH) * 0.1,
        scrX + scrW * 0.5,
        scrY + scrH * 0.5,
        Math.max(scrW, scrH) * 0.75
      );
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(1, 'rgba(130,170,255,0.13)');
      ctx.fillStyle = grad;
      ctx.fillRect(scrX, scrY, scrW, scrH);
    }

    // Subtle diagonal glass reflection sheen
    const sheen = ctx.createLinearGradient(scrX, scrY, scrX + scrW * 0.8, scrY + scrH * 0.6);
    sheen.addColorStop(0, 'rgba(255,255,255,0.07)');
    sheen.addColorStop(0.35, 'rgba(255,255,255,0.015)');
    sheen.addColorStop(0.36, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(scrX, scrY, scrW, scrH);
  }

  ctx.restore();
}
