import { DisplayConfig, FrameData } from '../types/studio';
import {
  createSolidBuffer,
  drawBitmapText,
  drawEllipse,
  drawLine,
  drawRect,
  quantizeRgb,
  RGB,
  setPixelRaw,
} from '../engine/pixelBuffer';

export interface AnimationTemplate {
  id: string;
  nameUk: string;
  nameEn: string;
  descUk: string;
  descEn: string;
  tag: string;
  recommendedFps: number;
  generate: (display: DisplayConfig) => FrameData[];
}

function fid(prefix: string, i: number): string {
  return `tpl_${prefix}_${i}_${Math.random().toString(36).slice(2, 6)}`;
}

function c(r: number, g: number, b: number, display: DisplayConfig): RGB {
  return quantizeRgb(r, g, b, display.colorMode, display.visual.epaperAccent);
}

function bgHex(display: DisplayConfig): string {
  return display.colorMode === 'epaper3' ? '#ffffff' : '#000000';
}

function fgMain(display: DisplayConfig): RGB {
  if (display.colorMode === 'epaper3') return { r: 0, g: 0, b: 0 };
  if (display.colorMode === 'rgb565' || display.colorMode === 'rgb332') {
    return c(0, 232, 255, display);
  }
  return { r: 255, g: 255, b: 255 };
}

function fgAccent(display: DisplayConfig): RGB {
  if (display.colorMode === 'epaper3') {
    return display.visual.epaperAccent === 'yellow'
      ? { r: 235, g: 195, b: 20 }
      : { r: 215, g: 30, b: 30 };
  }
  if (display.colorMode === 'rgb565' || display.colorMode === 'rgb332') {
    return c(255, 190, 30, display);
  }
  return { r: 255, g: 255, b: 255 };
}

function fgSecondary(display: DisplayConfig): RGB {
  if (display.colorMode === 'epaper3') return { r: 0, g: 0, b: 0 };
  if (display.colorMode === 'gray4') return c(110, 110, 110, display);
  if (display.colorMode === 'rgb565' || display.colorMode === 'rgb332') {
    return c(168, 85, 247, display);
  }
  return { r: 255, g: 255, b: 255 };
}

export const ANIMATION_TEMPLATES: AnimationTemplate[] = [
  {
    id: 'robot-eyes',
    nameUk: 'Очі Робота (Emo / Cozmo)',
    nameEn: 'Expressive Robot Eyes',
    descUk: 'Класична жива OLED-анімація очей: кліпання, погляд по сторонах та усмішка.',
    descEn: 'Iconic expressive robot eyes: blinking, looking around, and happy arcs.',
    tag: 'OLED Hit',
    recommendedFps: 12,
    generate: (display) => {
      const { width: w, height: h } = display;
      const frames: FrameData[] = [];
      const eyeColor = fgMain(display);
      const shineColor = c(255, 255, 255, display);
      const bg = bgHex(display);

      // Keyframe timeline: idle -> blink -> look right -> look left -> happy
      const states: Array<{ dx: number; dy: number; open: number; happy?: boolean }> = [
        { dx: 0, dy: 0, open: 1 },
        { dx: 0, dy: 0, open: 1 },
        { dx: 0, dy: 0, open: 0.5 },
        { dx: 0, dy: 0, open: 0.1 },
        { dx: 0, dy: 0, open: 0.55 },
        { dx: 0, dy: 0, open: 1 },
        { dx: 0.1, dy: -0.02, open: 1 },
        { dx: 0.16, dy: -0.03, open: 0.95 },
        { dx: 0.16, dy: -0.03, open: 0.95 },
        { dx: 0.05, dy: 0, open: 1 },
        { dx: -0.1, dy: 0.02, open: 1 },
        { dx: -0.16, dy: 0.02, open: 0.95 },
        { dx: -0.16, dy: 0.02, open: 0.95 },
        { dx: 0, dy: 0, open: 1 },
        { dx: 0, dy: 0, open: 1, happy: true },
        { dx: 0, dy: 0, open: 1, happy: true },
        { dx: 0, dy: 0, open: 1, happy: true },
        { dx: 0, dy: 0, open: 1 },
      ];

      const eyeW = Math.max(4, Math.round(w * 0.24));
      const eyeHFull = Math.max(4, Math.round(h * 0.52));
      const gap = Math.max(4, Math.round(w * 0.14));

      states.forEach((st, idx) => {
        const buf = createSolidBuffer(w, h, bg);
        const cx = Math.round(w / 2 + st.dx * w);
        const cy = Math.round(h / 2 + st.dy * h);
        const curH = Math.max(2, Math.round(eyeHFull * st.open));

        const leftX = cx - Math.round(gap / 2) - eyeW;
        const rightX = cx + Math.round(gap / 2);
        const topY = cy - Math.round(curH / 2);

        const drawEye = (ex: number) => {
          if (st.happy) {
            // Happy upward arc
            const thickness = Math.max(2, Math.round(h * 0.09));
            for (let x = 0; x <= eyeW; x++) {
              const nx = (x / eyeW) * 2 - 1;
              const arcY = cy + Math.round((nx * nx - 0.5) * eyeHFull * 0.55);
              for (let t = 0; t < thickness; t++) {
                setPixelRaw(buf, w, h, ex + x, arcY + t, eyeColor);
              }
            }
          } else {
            // Rounded rectangle eye
            const rad = Math.min(Math.floor(eyeW * 0.28), Math.floor(curH * 0.35));
            for (let y = 0; y < curH; y++) {
              for (let x = 0; x < eyeW; x++) {
                let inside = true;
                if (x < rad && y < rad) {
                  inside = (x - rad) ** 2 + (y - rad) ** 2 <= rad * rad;
                } else if (x >= eyeW - rad && y < rad) {
                  inside = (x - (eyeW - 1 - rad)) ** 2 + (y - rad) ** 2 <= rad * rad;
                } else if (x < rad && y >= curH - rad) {
                  inside = (x - rad) ** 2 + (y - (curH - 1 - rad)) ** 2 <= rad * rad;
                } else if (x >= eyeW - rad && y >= curH - rad) {
                  inside = (x - (eyeW - 1 - rad)) ** 2 + (y - (curH - 1 - rad)) ** 2 <= rad * rad;
                }
                if (inside) {
                  setPixelRaw(buf, w, h, ex + x, topY + y, eyeColor);
                }
              }
            }
            // Cute specular highlight if color mode allows
            if (display.colorMode === 'rgb565' && curH > 12) {
              drawEllipse(
                buf,
                w,
                h,
                ex + Math.round(eyeW * 0.2),
                topY + Math.round(curH * 0.18),
                ex + Math.round(eyeW * 0.4),
                topY + Math.round(curH * 0.35),
                shineColor,
                true
              );
            }
          }
        };

        drawEye(leftX);
        drawEye(rightX);
        frames.push({ id: fid('eyes', idx), pixels: buf, durationMs: null });
      });

      return frames;
    },
  },

  {
    id: 'cube-3d',
    nameUk: '3D Куб, що обертається',
    nameEn: 'Rotating 3D Wireframe Cube',
    descUk: 'Математична 3D проекція куба з плавним зацикленим обертанням.',
    descEn: 'True 3D projected wireframe cube with seamless loop rotation.',
    tag: '3D Math',
    recommendedFps: 18,
    generate: (display) => {
      const { width: w, height: h } = display;
      const bg = bgHex(display);
      const col = fgMain(display);
      const col2 = fgAccent(display);
      const count = 24;
      const verts = [
        [-1, -1, -1],
        [1, -1, -1],
        [1, 1, -1],
        [-1, 1, -1],
        [-1, -1, 1],
        [1, -1, 1],
        [1, 1, 1],
        [-1, 1, 1],
      ];
      const edges: Array<[number, number]> = [
        [0, 1], [1, 2], [2, 3], [3, 0],
        [4, 5], [5, 6], [6, 7], [7, 4],
        [0, 4], [1, 5], [2, 6], [3, 7],
      ];

      const size = Math.min(w, h) * 0.36;
      const frames: FrameData[] = [];

      for (let f = 0; f < count; f++) {
        const buf = createSolidBuffer(w, h, bg);
        const angleY = (f / count) * Math.PI * 2;
        const angleX = Math.sin((f / count) * Math.PI * 2) * 0.65 + 0.4;

        const cosY = Math.cos(angleY);
        const sinY = Math.sin(angleY);
        const cosX = Math.cos(angleX);
        const sinX = Math.sin(angleX);

        const projected = verts.map(([vx, vy, vz]) => {
          const x1 = vx * cosY - vz * sinY;
          const z1 = vx * sinY + vz * cosY;
          const y2 = vy * cosX - z1 * sinX;
          const z2 = vy * sinX + z1 * cosX;
          const dist = 3.6 / (3.6 - z2 * 0.65);
          return [Math.round(w / 2 + x1 * size * dist), Math.round(h / 2 + y2 * size * dist)];
        });

        edges.forEach(([a, b], ei) => {
          const lineColor = ei < 4 ? col2 : col;
          drawLine(
            buf,
            w,
            h,
            projected[a][0],
            projected[a][1],
            projected[b][0],
            projected[b][1],
            lineColor,
            w >= 160 ? 2 : 1
          );
        });

        frames.push({ id: fid('cube', f), pixels: buf, durationMs: null });
      }
      return frames;
    },
  },

  {
    id: 'ecg-pulse',
    nameUk: 'Кардіограма / Пульс',
    nameEn: 'ECG Heartbeat Monitor',
    descUk: 'Медичний ЕКГ-графік із живим імпульсом та індикатором BPM.',
    descEn: 'Scrolling live ECG waveform with animated pulsing heart & BPM.',
    tag: 'HUD',
    recommendedFps: 15,
    generate: (display) => {
      const { width: w, height: h } = display;
      const bg = bgHex(display);
      const waveCol =
        display.colorMode === 'rgb565' ? c(16, 255, 140, display) : fgMain(display);
      const heartCol =
        display.colorMode === 'rgb565' ? c(255, 50, 90, display) : fgAccent(display);

      const wavePattern = (phase: number): number => {
        const p = ((phase % 1) + 1) % 1;
        if (p > 0.1 && p < 0.18) return -0.15 * Math.sin(((p - 0.1) / 0.08) * Math.PI);
        if (p >= 0.24 && p < 0.28) return 0.2;
        if (p >= 0.28 && p < 0.34) return -0.95;
        if (p >= 0.34 && p < 0.39) return 0.42;
        if (p >= 0.48 && p < 0.62) return -0.25 * Math.sin(((p - 0.48) / 0.14) * Math.PI);
        return 0;
      };

      const count = 20;
      const frames: FrameData[] = [];
      const midY = Math.round(h * 0.62);
      const amp = Math.round(h * 0.32);

      for (let f = 0; f < count; f++) {
        const buf = createSolidBuffer(w, h, bg);
        const shift = f / count;

        // Top HUD text if display fits
        if (w >= 64 && h >= 32) {
          drawBitmapText(buf, w, h, '72 BPM', 4, 3, heartCol, w >= 120 ? '5x7' : '3x5', 1);
          // Beating dot
          const beat = f % 10 < 3;
          drawEllipse(buf, w, h, w - 12, 3, w - (beat ? 4 : 6), beat ? 11 : 9, heartCol, true);
        }

        let prevY = midY;
        for (let x = 0; x < w; x++) {
          const val = wavePattern((x / w) * 1.6 - shift);
          const y = Math.round(midY + val * amp);
          if (x > 0) {
            drawLine(buf, w, h, x - 1, prevY, x, y, waveCol, w >= 200 ? 2 : 1);
          }
          prevY = y;
        }
        frames.push({ id: fid('ecg', f), pixels: buf, durationMs: null });
      }
      return frames;
    },
  },

  {
    id: 'audio-spectrum',
    nameUk: 'Аудіо Еквалайзер',
    nameEn: 'Audio Spectrum Analyzer',
    descUk: 'Динамічні стовпчики частотного спектра з утриманням піків.',
    descEn: 'Reactive frequency equalizer bars with floating peak-hold caps.',
    tag: 'Audio',
    recommendedFps: 14,
    generate: (display) => {
      const { width: w, height: h } = display;
      const bg = bgHex(display);
      const bars = Math.max(6, Math.min(20, Math.floor(w / 8)));
      const barW = Math.max(2, Math.floor((w - 6) / bars) - 2);
      const totalUsed = bars * (barW + 2) - 2;
      const startX = Math.floor((w - totalUsed) / 2);

      const count = 16;
      const frames: FrameData[] = [];
      const peaks = new Array(bars).fill(0);

      for (let f = 0; f < count; f++) {
        const buf = createSolidBuffer(w, h, bg);
        const t = (f / count) * Math.PI * 2;
        for (let b = 0; b < bars; b++) {
          const energy =
            0.45 +
            0.35 * Math.sin(t + b * 0.7) +
            0.2 * Math.cos(t * 2 - b * 1.3);
          const barH = Math.max(2, Math.round(energy * (h - 8)));
          peaks[b] = Math.max(barH + 2, peaks[b] - Math.max(1, Math.round(h * 0.05)));
          const peakY = Math.max(2, h - 3 - Math.min(h - 6, peaks[b]));

          const bx = startX + b * (barW + 2);
          const barColor =
            display.colorMode === 'rgb565'
              ? c(Math.round((b / bars) * 255), 210, 255 - Math.round((b / bars) * 180), display)
              : fgMain(display);

          // Segmented LED-style bar
          const segH = Math.max(2, Math.round(h / 16));
          for (let y = h - 2; y >= h - 2 - barH; y -= segH + 1) {
            drawRect(buf, w, h, bx, Math.max(2, y - segH + 1), bx + barW - 1, y, barColor, true);
          }
          // Peak cap
          drawRect(buf, w, h, bx, peakY, bx + barW - 1, peakY + 1, fgAccent(display), true);
        }
        frames.push({ id: fid('eq', f), pixels: buf, durationMs: null });
      }
      return frames;
    },
  },

  {
    id: 'matrix-rain',
    nameUk: 'Цифровий Дощ (Matrix)',
    nameEn: 'Matrix Digital Rain',
    descUk: 'Кіберпанк-дощ падаючих імпульсів — виглядає магічно на OLED та LED матрицях.',
    descEn: 'Cyberpunk falling code streams — looks awesome on OLED & LED Matrix.',
    tag: 'Cyber',
    recommendedFps: 14,
    generate: (display) => {
      const { width: w, height: h } = display;
      const bg = bgHex(display);
      const count = 16;
      const colStep = Math.max(2, Math.round(w / 24));
      const numCols = Math.floor(w / colStep);
      const offsets = Array.from({ length: numCols }, (_, i) => (i * 37 + 11) % h);
      const speeds = Array.from({ length: numCols }, (_, i) => 1 + (i % 3));

      const frames: FrameData[] = [];
      for (let f = 0; f < count; f++) {
        const buf = createSolidBuffer(w, h, bg);
        for (let col = 0; col < numCols; col++) {
          const x = col * colStep + 1;
          const headY = Math.floor((offsets[col] + (f * speeds[col] * h) / count) % h);
          const tailLen = Math.max(4, Math.round(h * 0.32));

          for (let t = 0; t < tailLen; t++) {
            const y = (headY - t + h) % h;
            const fade = 1 - t / tailLen;
            if (display.colorMode === 'mono1' && t % 2 === 1 && t > 2) continue;
            const colRgb =
              display.colorMode === 'rgb565'
                ? t === 0
                  ? c(220, 255, 230, display)
                  : c(0, Math.round(255 * fade), Math.round(90 * fade), display)
                : display.colorMode === 'gray4'
                  ? c(Math.round(255 * fade), Math.round(255 * fade), Math.round(255 * fade), display)
                  : fgMain(display);
            setPixelRaw(buf, w, h, x, y, colRgb);
            if (colStep >= 4) setPixelRaw(buf, w, h, x + 1, y, colRgb);
          }
        }
        frames.push({ id: fid('matrix', f), pixels: buf, durationMs: null });
      }
      return frames;
    },
  },

  {
    id: 'cyber-loader',
    nameUk: 'Орбітальний Лоадер',
    nameEn: 'Orbital Loading Core',
    descUk: 'Стильний інтерфейсний індикатор завантаження з орбітами та прогресом.',
    descEn: 'Sleek sci-fi boot spinner with orbiting arcs and progress bar.',
    tag: 'UI / Boot',
    recommendedFps: 16,
    generate: (display) => {
      const { width: w, height: h } = display;
      const bg = bgHex(display);
      const primary = fgMain(display);
      const accent = fgAccent(display);
      const secondary = fgSecondary(display);
      const count = 16;
      const frames: FrameData[] = [];

      const cx = Math.round(w / 2);
      const cy = Math.round(h * 0.42);
      const r1 = Math.max(5, Math.round(Math.min(w, h) * 0.28));
      const r2 = Math.max(3, Math.round(r1 * 0.62));

      for (let f = 0; f < count; f++) {
        const buf = createSolidBuffer(w, h, bg);
        const startA = (f / count) * Math.PI * 2;

        // Outer arc
        for (let a = 0; a < 22; a++) {
          const ang = startA + (a / 22) * Math.PI * 1.15;
          setPixelRaw(buf, w, h, Math.round(cx + Math.cos(ang) * r1), Math.round(cy + Math.sin(ang) * r1), primary);
        }
        // Inner counter-rotating arc
        for (let a = 0; a < 16; a++) {
          const ang = -startA * 1.5 + (a / 16) * Math.PI * 0.9;
          setPixelRaw(buf, w, h, Math.round(cx + Math.cos(ang) * r2), Math.round(cy + Math.sin(ang) * r2), accent);
        }
        // Center pulse core
        const coreR = f % 4 < 2 ? 2 : 1;
        drawEllipse(buf, w, h, cx - coreR, cy - coreR, cx + coreR, cy + coreR, secondary, true);

        // Bottom progress bar
        if (h >= 32) {
          const bw = Math.round(w * 0.72);
          const bx = Math.round((w - bw) / 2);
          const by = Math.round(h * 0.8);
          const bh = Math.max(4, Math.round(h * 0.09));
          drawRect(buf, w, h, bx, by, bx + bw, by + bh, primary, false);
          const fillW = Math.round(((f + 1) / count) * (bw - 2));
          drawRect(buf, w, h, bx + 1, by + 1, bx + 1 + fillW, by + bh - 1, accent, true);
        }

        frames.push({ id: fid('load', f), pixels: buf, durationMs: null });
      }
      return frames;
    },
  },

  {
    id: 'smartwatch-dial',
    nameUk: 'Циферблат Годинника (TFT)',
    nameEn: 'Smartwatch Analog Dial',
    descUk: 'Створено спеціально для круглих GC9A01 та квадратних TFT/OLED дисплеїв.',
    descEn: 'Designed for round GC9A01 and square OLED/TFT smartwatch projects.',
    tag: 'Round TFT',
    recommendedFps: 10,
    generate: (display) => {
      const { width: w, height: h } = display;
      const bg = bgHex(display);
      const ringCol = fgMain(display);
      const secCol = fgAccent(display);
      const handCol = c(255, 255, 255, display);
      const cx = Math.floor(w / 2);
      const cy = Math.floor(h / 2);
      const rad = Math.floor(Math.min(w, h) * 0.44);
      const count = 12;
      const frames: FrameData[] = [];

      for (let f = 0; f < count; f++) {
        const buf = createSolidBuffer(w, h, bg);
        // Outer bezel ring
        drawEllipse(buf, w, h, cx - rad, cy - rad, cx + rad, cy + rad, ringCol, false, w >= 180 ? 2 : 1);

        // 12 hour ticks
        for (let t = 0; t < 12; t++) {
          const ang = (t / 12) * Math.PI * 2 - Math.PI / 2;
          const inner = t % 3 === 0 ? rad * 0.78 : rad * 0.87;
          drawLine(
            buf,
            w,
            h,
            cx + Math.cos(ang) * inner,
            cy + Math.sin(ang) * inner,
            cx + Math.cos(ang) * (rad - 2),
            cy + Math.sin(ang) * (rad - 2),
            t % 3 === 0 ? secCol : ringCol,
            w >= 180 && t % 3 === 0 ? 2 : 1
          );
        }

        // Hour & minute hands
        drawLine(buf, w, h, cx, cy, cx + Math.cos(-1.1) * rad * 0.45, cy + Math.sin(-1.1) * rad * 0.45, handCol, w >= 160 ? 3 : 2);
        drawLine(buf, w, h, cx, cy, cx + Math.cos(0.4) * rad * 0.68, cy + Math.sin(0.4) * rad * 0.68, handCol, w >= 160 ? 2 : 1);

        // Animated second hand
        const secAng = (f / count) * Math.PI * 2 - Math.PI / 2;
        drawLine(
          buf,
          w,
          h,
          cx,
          cy,
          cx + Math.cos(secAng) * rad * 0.78,
          cy + Math.sin(secAng) * rad * 0.78,
          secCol,
          1
        );

        // Center hub
        drawEllipse(buf, w, h, cx - 2, cy - 2, cx + 2, cy + 2, secCol, true);

        if (w >= 96 && h >= 64) {
          drawBitmapText(buf, w, h, '10:10', cx - 15, cy + Math.round(rad * 0.35), ringCol, '5x7', 1);
        }

        frames.push({ id: fid('watch', f), pixels: buf, durationMs: 250 });
      }
      return frames;
    },
  },

  {
    id: 'weather-hud',
    nameUk: 'Метеостанція / IoT HUD',
    nameEn: 'Weather & IoT Dashboard',
    descUk: 'Готовий дашборд: анімоване сонце, температура та заряд батареї.',
    descEn: 'Ready-to-use IoT dashboard with animated sun rays, temperature & battery.',
    tag: 'IoT',
    recommendedFps: 8,
    generate: (display) => {
      const { width: w, height: h } = display;
      const bg = bgHex(display);
      const fg = fgMain(display);
      const sunCol = fgAccent(display);
      const count = 8;
      const frames: FrameData[] = [];

      const sunX = Math.round(w * 0.24);
      const sunY = Math.round(h * 0.52);
      const sunR = Math.max(4, Math.round(Math.min(w, h) * 0.16));

      for (let f = 0; f < count; f++) {
        const buf = createSolidBuffer(w, h, bg);

        // Top header bar (fits perfectly into Dual-Zone yellow area on 128x64!)
        if (h >= 40) {
          drawBitmapText(buf, w, h, 'KYIV', 4, 4, sunCol, '5x7', 1);
          // Battery icon top right
          drawRect(buf, w, h, w - 18, 4, w - 5, 11, sunCol, false);
          drawRect(buf, w, h, w - 4, 6, w - 3, 9, sunCol, true);
          const bars = (f % 4) + 1;
          drawRect(buf, w, h, w - 16, 6, w - 16 + bars * 2, 9, sunCol, true);
          drawLine(buf, w, h, 0, 15, w - 1, 15, fg, 1);
        }

        // Animated rotating sun rays
        drawEllipse(buf, w, h, sunX - sunR, sunY - sunR, sunX + sunR, sunY + sunR, sunCol, true);
        const rot = (f / count) * (Math.PI / 4);
        for (let r = 0; r < 8; r++) {
          const ang = rot + (r * Math.PI) / 4;
          drawLine(
            buf,
            w,
            h,
            sunX + Math.cos(ang) * (sunR + 3),
            sunY + Math.sin(ang) * (sunR + 3),
            sunX + Math.cos(ang) * (sunR + 7),
            sunY + Math.sin(ang) * (sunR + 7),
            sunCol,
            1
          );
        }

        // Temperature big readout
        const textScale = w >= 180 ? 3 : w >= 120 ? 2 : 1;
        drawBitmapText(buf, w, h, '24°C', Math.round(w * 0.48), Math.round(h * 0.42), fg, '5x7', textScale);
        if (h >= 56) {
          drawBitmapText(buf, w, h, 'HUM 48%', Math.round(w * 0.48), Math.round(h * 0.72), fg, '3x5', w >= 180 ? 2 : 1);
        }

        frames.push({ id: fid('weather', f), pixels: buf, durationMs: null });
      }
      return frames;
    },
  },
];
