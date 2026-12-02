import {
  BitLayout,
  BoardConfig,
  BoardPins,
  ColorMode,
  DisplayConfig,
  ExportConfig,
  FrameData,
} from '../types/studio';
import { luminance } from './pixelBuffer';

export interface EncodedAnimationStats {
  rawBytesPerFrame: number;
  totalRawBytes: number;
  totalCompressedBytes: number;
  compressionRatioPct: number;
  flashUsagePct: number;
  fitsInFlash: boolean;
  frameCount: number;
}

export interface GeneratedCodeResult {
  code: string;
  filename: string;
  language: string;
  stats: EncodedAnimationStats;
}

export function getDefaultBitLayout(colorMode: ColorMode, framework: ExportConfig['framework']): BitLayout {
  if (colorMode === 'mono1') {
    if (framework === 'u8g2' || framework === 'flipper_zero') return 'horizontal_lsb';
    if (framework === 'micropython') return 'horizontal_msb';
    return 'horizontal_msb';
  }
  if (colorMode === 'gray4') return 'gray4_packed';
  if (colorMode === 'epaper3') return 'epaper_dual';
  if (colorMode === 'rgb332') return 'rgb332';
  return 'rgb565_be';
}

/**
 * Encode a single RGBA frame buffer into target hardware byte array according to BitLayout.
 */
export function encodeFrameBytes(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  layout: BitLayout,
  invertBits = false
): Uint8Array {
  const isOn = (x: number, y: number): boolean => {
    const idx = (y * width + x) * 4;
    const lum = luminance(pixels[idx], pixels[idx + 1], pixels[idx + 2]);
    const on = lum >= 128;
    return invertBits ? !on : on;
  };

  switch (layout) {
    case 'horizontal_msb': {
      const rowBytes = Math.ceil(width / 8);
      const out = new Uint8Array(rowBytes * height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (isOn(x, y)) {
            out[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
          }
        }
      }
      return out;
    }

    case 'horizontal_lsb': {
      // XBM / U8g2 drawXBMP format
      const rowBytes = Math.ceil(width / 8);
      const out = new Uint8Array(rowBytes * height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (isOn(x, y)) {
            out[y * rowBytes + (x >> 3)] |= 1 << (x & 7);
          }
        }
      }
      return out;
    }

    case 'vertical_page': {
      // SSD1306 / SH1106 native vertical byte pages (8 vertical pixels per byte, LSB = top pixel)
      const pages = Math.ceil(height / 8);
      const out = new Uint8Array(width * pages);
      for (let page = 0; page < pages; page++) {
        for (let x = 0; x < width; x++) {
          let byte = 0;
          for (let bit = 0; bit < 8; bit++) {
            const y = page * 8 + bit;
            if (y < height && isOn(x, y)) {
              byte |= 1 << bit;
            }
          }
          out[page * width + x] = byte;
        }
      }
      return out;
    }

    case 'gray4_packed': {
      // 2 pixels per byte: high nibble = left pixel, low nibble = right pixel (0..15)
      const rowBytes = Math.ceil(width / 2);
      const out = new Uint8Array(rowBytes * height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const idx = (y * width + x) * 4;
          let level = Math.round((luminance(pixels[idx], pixels[idx + 1], pixels[idx + 2]) / 255) * 15);
          if (invertBits) level = 15 - level;
          const bIdx = y * rowBytes + (x >> 1);
          if ((x & 1) === 0) {
            out[bIdx] |= (level & 0x0f) << 4;
          } else {
            out[bIdx] |= level & 0x0f;
          }
        }
      }
      return out;
    }

    case 'epaper_dual': {
      // Two concatenated 1-bit planes: Plane 0 = Black/White, Plane 1 = Accent (Red/Yellow)
      const rowBytes = Math.ceil(width / 8);
      const planeSize = rowBytes * height;
      const out = new Uint8Array(planeSize * 2);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const idx = (y * width + x) * 4;
          const r = pixels[idx];
          const g = pixels[idx + 1];
          const b = pixels[idx + 2];
          const isAccent = r > 150 && b < 90 && Math.abs(r - b) > 90;
          const isWhite = !isAccent && luminance(r, g, b) > 128;

          const bytePos = y * rowBytes + (x >> 3);
          const bitMask = 0x80 >> (x & 7);
          // Plane 0: 1 = white, 0 = black (standard Waveshare EPD convention)
          if (invertBits ? !isWhite : isWhite) {
            out[bytePos] |= bitMask;
          }
          // Plane 1: 1 = accent pixel
          if (isAccent) {
            out[planeSize + bytePos] |= bitMask;
          }
        }
      }
      return out;
    }

    case 'rgb332': {
      const out = new Uint8Array(width * height);
      for (let i = 0; i < width * height; i++) {
        const r = pixels[i * 4];
        const g = pixels[i * 4 + 1];
        const b = pixels[i * 4 + 2];
        const val = ((r & 0xe0) | ((g & 0xe0) >> 3) | (b >> 6)) & 0xff;
        out[i] = invertBits ? ~val & 0xff : val;
      }
      return out;
    }

    case 'rgb565_be':
    case 'rgb565_le': {
      const out = new Uint8Array(width * height * 2);
      const le = layout === 'rgb565_le';
      for (let i = 0; i < width * height; i++) {
        const r = pixels[i * 4];
        const g = pixels[i * 4 + 1];
        const b = pixels[i * 4 + 2];
        let val = ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | (b >> 3);
        if (invertBits) val = ~val & 0xffff;
        if (le) {
          out[i * 2] = val & 0xff;
          out[i * 2 + 1] = (val >> 8) & 0xff;
        } else {
          out[i * 2] = (val >> 8) & 0xff;
          out[i * 2 + 1] = val & 0xff;
        }
      }
      return out;
    }
  }
}

/**
 * Simple, fast PackBits-style byte RLE encoder (ideal for embedded C decoders).
 * Control byte `c`:
 *  - if c & 0x80: repeat next byte `(c & 0x7F) + 2` times
 *  - else: copy next `(c & 0x7F) + 1` literal bytes
 */
export function rleCompress(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  const n = data.length;

  while (i < n) {
    // Check for run of >= 2 identical bytes
    let runLen = 1;
    while (i + runLen < n && data[i + runLen] === data[i] && runLen < 129) {
      runLen++;
    }
    if (runLen >= 3) {
      out.push(0x80 | (runLen - 2), data[i]);
      i += runLen;
    } else {
      // Collect literal bytes up to 128 until a run of >= 3 starts
      const litStart = i;
      let litLen = 0;
      while (i < n && litLen < 128) {
        if (i + 2 < n && data[i] === data[i + 1] && data[i] === data[i + 2]) {
          break;
        }
        i++;
        litLen++;
      }
      if (litLen === 0) {
        // Fallback single byte
        out.push(0x00, data[i++]);
      } else {
        out.push(litLen - 1);
        for (let k = 0; k < litLen; k++) {
          out.push(data[litStart + k]);
        }
      }
    }
  }

  return new Uint8Array(out);
}

function formatHexBytes(bytes: Uint8Array, perLine = 16, indent = '  '): string {
  const lines: string[] = [];
  for (let i = 0; i < bytes.length; i += perLine) {
    const slice = bytes.subarray(i, Math.min(i + perLine, bytes.length));
    const parts = Array.from(slice).map((b) => `0x${b.toString(16).padStart(2, '0')}`);
    lines.push(`${indent}${parts.join(', ')}${i + perLine < bytes.length ? ',' : ''}`);
  }
  return lines.join('\n');
}

function formatUint16Rgb565(bytes: Uint8Array, perLine = 12, indent = '  '): string {
  const words: string[] = [];
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const val = (bytes[i] << 8) | bytes[i + 1];
    words.push(`0x${val.toString(16).padStart(4, '0')}`);
  }
  const lines: string[] = [];
  for (let i = 0; i < words.length; i += perLine) {
    lines.push(
      `${indent}${words.slice(i, i + perLine).join(', ')}${i + perLine < words.length ? ',' : ''}`
    );
  }
  return lines.join('\n');
}

const CYR_MAP: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ye', ж: 'zh',
  з: 'z', и: 'y', і: 'i', ї: 'yi', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n',
  о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts',
  ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'yu', я: 'ya', ё: 'yo', э: 'e', ы: 'y', ъ: '',
};

export function toCodeIdentifier(name: string): string {
  const translit = name
    .toLowerCase()
    .split('')
    .map((ch) => (ch in CYR_MAP ? CYR_MAP[ch] : ch))
    .join('');
  const clean = translit
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^[0-9]/, '_$&');
  return clean.length > 0 ? clean : 'disp_anim';
}

function sanitizeIdentifier(name: string): string {
  return toCodeIdentifier(name);
}

export function computeAnimationStats(
  frames: FrameData[],
  display: DisplayConfig,
  board: BoardConfig,
  layout: BitLayout,
  invertBits = false
): { encodedFrames: Uint8Array[]; rleFrames: Uint8Array[]; stats: EncodedAnimationStats } {
  const encodedFrames = frames.map((f) =>
    encodeFrameBytes(f.pixels, display.width, display.height, layout, invertBits)
  );
  const rleFrames = encodedFrames.map((b) => rleCompress(b));

  const rawBytesPerFrame = encodedFrames[0]?.length ?? 0;
  const totalRawBytes = encodedFrames.reduce((acc, f) => acc + f.length, 0);
  const totalCompressedBytes = rleFrames.reduce((acc, f) => acc + f.length, 0);
  const compressionRatioPct =
    totalRawBytes > 0 ? Math.round((1 - totalCompressedBytes / totalRawBytes) * 100) : 0;

  const flashBytes = Math.max(1024, board.flashKB * 1024);
  const effectiveBytes = totalRawBytes;
  const flashUsagePct = Math.min(999, Number(((effectiveBytes / flashBytes) * 100).toFixed(1)));

  return {
    encodedFrames,
    rleFrames,
    stats: {
      rawBytesPerFrame,
      totalRawBytes,
      totalCompressedBytes,
      compressionRatioPct,
      flashUsagePct,
      fitsInFlash: effectiveBytes < flashBytes * 0.85,
      frameCount: frames.length,
    },
  };
}

function buildWiringHeader(
  display: DisplayConfig,
  board: BoardConfig,
  pins: BoardPins,
  iface: ExportConfig['interfaceType'],
  commentPrefix = '//'
): string {
  const lines = [
    `${commentPrefix} ============================================================`,
    `${commentPrefix} Generated by DispForge Studio`,
    `${commentPrefix} Display : ${display.name} (${display.controller}) ${display.width}x${display.height} [${display.colorMode}]`,
    `${commentPrefix} Board   : ${board.name} (${board.mcu}) | Bus: ${iface.toUpperCase()}`,
    `${commentPrefix} Wiring  :`,
    `${commentPrefix}   VCC  -> ${board.voltage}`,
    `${commentPrefix}   GND  -> GND`,
  ];

  if (iface === 'i2c') {
    lines.push(`${commentPrefix}   SDA  -> ${pins.sda}`);
    lines.push(`${commentPrefix}   SCL  -> ${pins.scl}`);
    lines.push(`${commentPrefix}   ADDR -> ${pins.i2cAddr}`);
  } else if (iface === 'spi') {
    lines.push(`${commentPrefix}   MOSI/DIN -> ${pins.mosi}`);
    lines.push(`${commentPrefix}   SCLK/CLK -> ${pins.sclk}`);
    lines.push(`${commentPrefix}   CS       -> ${pins.cs}`);
    lines.push(`${commentPrefix}   DC       -> ${pins.dc}`);
    lines.push(`${commentPrefix}   RST      -> ${pins.rst}`);
    if (pins.bl && pins.bl !== '-') lines.push(`${commentPrefix}   BL       -> ${pins.bl}`);
  }
  lines.push(`${commentPrefix} ============================================================`);
  return lines.join('\n');
}

const C_RLE_DECODER = `// Inline RLE Decoder (PackBits-style) — expands compressed frame from Flash into RAM buffer
static void dispforge_rle_decode(const uint8_t* src, uint16_t srcLen, uint8_t* dst, uint16_t dstMax) {
  uint16_t si = 0, di = 0;
  while (si < srcLen && di < dstMax) {
    uint8_t ctrl = pgm_read_byte(&src[si++]);
    if (ctrl & 0x80) {
      uint8_t count = (ctrl & 0x7F) + 2;
      uint8_t val = pgm_read_byte(&src[si++]);
      while (count-- && di < dstMax) dst[di++] = val;
    } else {
      uint8_t count = (ctrl & 0x7F) + 1;
      while (count-- && si < srcLen && di < dstMax) dst[di++] = pgm_read_byte(&src[si++]);
    }
  }
}`;

export function generateCode(
  frames: FrameData[],
  fps: number,
  display: DisplayConfig,
  board: BoardConfig,
  pins: BoardPins,
  config: ExportConfig
): GeneratedCodeResult {
  const id = sanitizeIdentifier(config.arrayName);
  const { encodedFrames, rleFrames, stats } = computeAnimationStats(
    frames,
    display,
    board,
    config.bitLayout,
    config.invertOutputBits
  );

  const effectiveBytes = config.useRleCompression ? stats.totalCompressedBytes : stats.totalRawBytes;
  const flashBytes = Math.max(1024, board.flashKB * 1024);
  stats.flashUsagePct = Math.min(999, Number(((effectiveBytes / flashBytes) * 100).toFixed(1)));
  stats.fitsInFlash = effectiveBytes < flashBytes * 0.85;

  const delays = frames.map((f) => f.durationMs ?? Math.round(1000 / Math.max(1, fps)));
  const progmemAttr = board.useProgmem ? ` ${board.progmemMacro}` : '';
  const wiringC = config.includeWiringComments
    ? buildWiringHeader(display, board, pins, config.interfaceType, '//') + '\n\n'
    : '';
  const wiringPy = config.includeWiringComments
    ? buildWiringHeader(display, board, pins, config.interfaceType, '#') + '\n\n'
    : '';

  // Helper to emit C arrays (raw or RLE)
  const emitCArrays = (asUint16Rgb565 = false): string => {
    const parts: string[] = [];
    parts.push(`#define ${id.toUpperCase()}_WIDTH  ${display.width}`);
    parts.push(`#define ${id.toUpperCase()}_HEIGHT ${display.height}`);
    parts.push(`#define ${id.toUpperCase()}_FRAMES ${frames.length}`);
    parts.push(`#define ${id.toUpperCase()}_FRAME_BYTES ${stats.rawBytesPerFrame}\n`);
    parts.push(`const uint16_t ${id}_delays[${frames.length}] = { ${delays.join(', ')} };\n`);

    if (config.useRleCompression) {
      rleFrames.forEach((arr, idx) => {
        parts.push(`const uint8_t ${id}_frame_${idx}[${arr.length}]${progmemAttr} = {`);
        parts.push(formatHexBytes(arr));
        parts.push(`};\n`);
      });
      parts.push(
        `const uint8_t* const ${id}_frames[${frames.length}]${progmemAttr} = {\n  ${rleFrames
          .map((_, i) => `${id}_frame_${i}`)
          .join(', ')}\n};`
      );
      parts.push(
        `const uint16_t ${id}_rle_sizes[${frames.length}] = { ${rleFrames
          .map((a) => a.length)
          .join(', ')} };\n`
      );
    } else if (asUint16Rgb565 && (config.bitLayout === 'rgb565_be' || config.bitLayout === 'rgb565_le')) {
      encodedFrames.forEach((arr, idx) => {
        parts.push(`const uint16_t ${id}_frame_${idx}[${display.width * display.height}]${progmemAttr} = {`);
        parts.push(formatUint16Rgb565(arr));
        parts.push(`};\n`);
      });
      parts.push(
        `const uint16_t* const ${id}_frames[${frames.length}] = {\n  ${encodedFrames
          .map((_, i) => `${id}_frame_${i}`)
          .join(', ')}\n};`
      );
    } else {
      encodedFrames.forEach((arr, idx) => {
        parts.push(`const uint8_t ${id}_frame_${idx}[${arr.length}]${progmemAttr} = {`);
        parts.push(formatHexBytes(arr));
        parts.push(`};\n`);
      });
      parts.push(
        `const uint8_t* const ${id}_frames[${frames.length}]${progmemAttr} = {\n  ${encodedFrames
          .map((_, i) => `${id}_frame_${i}`)
          .join(', ')}\n};`
      );
    }
    return parts.join('\n');
  };

  // ---------------- 1. MICROPYTHON ----------------
  if (config.framework === 'micropython') {
    const fbMode =
      display.colorMode === 'mono1'
        ? config.bitLayout === 'vertical_page'
          ? 'framebuf.MONO_VLSB'
          : 'framebuf.MONO_HMSB'
        : display.colorMode === 'gray4'
          ? 'framebuf.GS4_HMSB'
          : 'framebuf.RGB565';

    const pySourceFrames = config.useRleCompression ? rleFrames : encodedFrames;
    const pyFrames = pySourceFrames
      .map((arr, i) => {
        const hexStr = Array.from(arr)
          .map((b) => `\\x${b.toString(16).padStart(2, '0')}`)
          .join('');
        // Wrap long lines cleanly
        const chunks: string[] = [];
        for (let c = 0; c < hexStr.length; c += 64) {
          chunks.push(`    b"${hexStr.slice(c, c + 64)}"`);
        }
        return `FRAME_${i} = (\n${chunks.join('\n')}\n)`;
      })
      .join('\n\n');

    const pyRleDecoder = config.useRleCompression
      ? `
def rle_decode(src, dst_len):
    out = bytearray(dst_len)
    si = 0
    di = 0
    n = len(src)
    while si < n and di < dst_len:
        ctrl = src[si]
        si += 1
        if ctrl & 0x80:
            cnt = (ctrl & 0x7F) + 2
            val = src[si]
            si += 1
            for _ in range(cnt):
                if di < dst_len:
                    out[di] = val
                    di += 1
        else:
            cnt = (ctrl & 0x7F) + 1
            for _ in range(cnt):
                if si < n and di < dst_len:
                    out[di] = src[si]
                    si += 1
                    di += 1
    return out
`
      : '';

    const frameDecodeExpr = config.useRleCompression
      ? `rle_decode(raw, ${stats.rawBytesPerFrame})`
      : `bytearray(raw)`;

    const code = `${wiringPy}import time
import framebuf
from machine import Pin, ${config.interfaceType === 'i2c' ? 'I2C' : 'SPI'}

WIDTH = ${display.width}
HEIGHT = ${display.height}
FRAME_BYTES = ${stats.rawBytesPerFrame}
RLE_COMPRESSED = ${config.useRleCompression ? 'True' : 'False'}
DELAYS_MS = [${delays.join(', ')}]

${pyFrames}

FRAMES = [${pySourceFrames.map((_, i) => `FRAME_${i}`).join(', ')}]
${pyRleDecoder}${
  config.includeFullSketch
    ? `
# Initialize ${display.controller} (${config.interfaceType.toUpperCase()})
${
  config.interfaceType === 'i2c'
    ? `import ssd1306
i2c = I2C(0, scl=Pin(${pins.scl.replace(/\D/g, '') || '22'}), sda=Pin(${pins.sda.replace(/\D/g, '') || '21'}), freq=400000)
oled = ssd1306.SSD1306_I2C(WIDTH, HEIGHT, i2c, addr=${pins.i2cAddr})

def play():
    while True:
        for raw, delay_ms in zip(FRAMES, DELAYS_MS):
            buf = ${frameDecodeExpr}
            fb = framebuf.FrameBuffer(buf, WIDTH, HEIGHT, ${fbMode})
            oled.fill(0)
            oled.blit(fb, 0, 0)
            oled.show()
            time.sleep_ms(delay_ms)
${config.loopAnimation ? '' : '        break'}

play()`
    : `# Connect your SPI display driver (e.g. st7789 / ili9341 / ssd1306_spi)
spi = SPI(1, baudrate=40000000, sck=Pin(${pins.sclk.replace(/\D/g, '') || '18'}), mosi=Pin(${pins.mosi.replace(/\D/g, '') || '23'}))

def play(display_driver):
    while True:
        for raw, delay_ms in zip(FRAMES, DELAYS_MS):
            buf = ${frameDecodeExpr}
            display_driver.blit_buffer(buf, 0, 0, WIDTH, HEIGHT)
            time.sleep_ms(delay_ms)
${config.loopAnimation ? '' : '        break'}`
}
`
    : ''
}`;

    return { code, filename: `${id}_micropython.py`, language: 'python', stats };
  }

  // ---------------- 2. CIRCUITPYTHON ----------------
  if (config.framework === 'circuitpython') {
    const pyFrames = encodedFrames
      .map((arr, i) => `    bytes([${Array.from(arr).join(', ')}]), # Frame ${i}`)
      .join('\n');

    const code = `${wiringPy}import time
import board
import displayio

WIDTH = ${display.width}
HEIGHT = ${display.height}
DELAYS_MS = [${delays.join(', ')}]

FRAMES = [
${pyFrames}
]

def create_bitmap(frame_bytes):
    bmp = displayio.Bitmap(WIDTH, HEIGHT, ${display.colorMode === 'mono1' ? 2 : 16})
    row_bytes = (WIDTH + 7) // 8
    for y in range(HEIGHT):
        for x in range(WIDTH):
            byte = frame_bytes[y * row_bytes + (x >> 3)]
            bmp[x, y] = 1 if (byte & (0x80 >> (x & 7))) else 0
    return bmp

# Attach TileGrid to your board display group and iterate through FRAMES
`;
    return { code, filename: `${id}_circuitpython.py`, language: 'python', stats };
  }

  // ---------------- 3. LVGL v8/v9 C DESCRIPTOR ----------------
  if (config.framework === 'lvgl') {
    const cf =
      display.colorMode === 'mono1'
        ? 'LV_COLOR_FORMAT_I1'
        : display.colorMode === 'gray4'
          ? 'LV_COLOR_FORMAT_A4'
          : 'LV_COLOR_FORMAT_RGB565';

    const code = `${wiringC}#ifdef __has_include
  #if __has_include("lvgl.h")
    #include "lvgl.h"
  #else
    #include "lvgl/lvgl.h"
  #endif
#else
  #include "lvgl.h"
#endif

#ifndef LV_ATTRIBUTE_MEM_ALIGN
#define LV_ATTRIBUTE_MEM_ALIGN
#endif

${encodedFrames
  .map(
    (arr, i) => `const LV_ATTRIBUTE_MEM_ALIGN uint8_t ${id}_map_${i}[${arr.length}] = {
${formatHexBytes(arr)}
};

const lv_image_dsc_t ${id}_img_${i} = {
  .header = {
    .magic = LV_IMAGE_HEADER_MAGIC,
    .cf = ${cf},
    .flags = 0,
    .w = ${display.width},
    .h = ${display.height},
    .stride = ${Math.ceil(arr.length / display.height)},
  },
  .data_size = sizeof(${id}_map_${i}),
  .data = ${id}_map_${i},
};`
  )
  .join('\n\n')}

const lv_image_dsc_t* const ${id}_anim_imgs[${frames.length}] = {
  ${encodedFrames.map((_, i) => `&${id}_img_${i}`).join(', ')}
};

// Usage with lv_animimg:
// lv_obj_t * anim = lv_animimg_create(lv_screen_active());
// lv_animimg_set_src(anim, (const void **)${id}_anim_imgs, ${frames.length});
// lv_animimg_set_duration(anim, ${delays.reduce((a, b) => a + b, 0)});
// lv_animimg_set_repeat_count(anim, LV_ANIM_REPEAT_INFINITE);
// lv_animimg_start(anim);
`;
    return { code, filename: `${id}_lvgl.c`, language: 'c', stats };
  }

  // ---------------- 4. TFT_eSPI (ESP32 / RP2040 / ESP8266 Color TFT) ----------------
  if (config.framework === 'tft_espi') {
    const arrays = emitCArrays(true);
    const code = `${wiringC}#include <Arduino.h>
#include <TFT_eSPI.h>

TFT_eSPI tft = TFT_eSPI();

${arrays}
${config.useRleCompression ? `\n${C_RLE_DECODER}\nstatic uint8_t frameBuf[${stats.rawBytesPerFrame}];\n` : ''}
${
  config.includeFullSketch
    ? `void setup() {
  tft.init();
  tft.setRotation(0);
  tft.fillScreen(TFT_BLACK);
  tft.setSwapBytes(${config.bitLayout === 'rgb565_be' ? 'true' : 'false'});
}

void loop() {
  for (uint16_t i = 0; i < ${id.toUpperCase()}_FRAMES; i++) {
${
  config.useRleCompression
    ? `    const uint8_t* ptr = (const uint8_t*)pgm_read_ptr(&${id}_frames[i]);
    dispforge_rle_decode(ptr, ${id}_rle_sizes[i], frameBuf, ${id.toUpperCase()}_FRAME_BYTES);
    tft.pushImage(0, 0, ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT, (uint16_t*)frameBuf);`
    : display.colorMode === 'mono1'
      ? `    tft.fillScreen(TFT_BLACK);
    tft.drawBitmap(0, 0, ${id}_frames[i], ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT, TFT_CYAN);`
      : `    tft.pushImage(0, 0, ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT, ${id}_frames[i]);`
}
    delay(${id}_delays[i]);
  }
${config.loopAnimation ? '' : '  while (true) delay(1000);'}
}`
    : ''
}
`;
    return { code, filename: `${id}_tft_espi.ino`, language: 'cpp', stats };
  }

  // ---------------- 5. U8G2 (Monochrome OLED / LCD) ----------------
  if (config.framework === 'u8g2') {
    const ctrl = display.controller.toUpperCase();
    const u8g2Class =
      ctrl.includes('SH1106')
        ? config.interfaceType === 'i2c'
          ? 'U8G2_SH1106_128X64_NONAME_F_HW_I2C'
          : 'U8G2_SH1106_128X64_NONAME_F_4W_HW_SPI'
        : ctrl.includes('SH1107')
          ? 'U8G2_SH1107_128X128_F_HW_I2C'
          : display.height === 32
            ? 'U8G2_SSD1306_128X32_UNIVISION_F_HW_I2C'
            : config.interfaceType === 'i2c'
              ? 'U8G2_SSD1306_128X64_NONAME_F_HW_I2C'
              : 'U8G2_SSD1306_128X64_NONAME_F_4W_HW_SPI';

    const ctorArgs =
      config.interfaceType === 'i2c'
        ? `U8G2_R0, /* reset=*/ U8X8_PIN_NONE`
        : `U8G2_R0, /* cs=*/ ${pins.cs}, /* dc=*/ ${pins.dc}, /* reset=*/ ${pins.rst}`;

    const arrays = emitCArrays(false);
    const code = `${wiringC}#include <Arduino.h>
#include <U8g2lib.h>
${config.interfaceType === 'i2c' ? '#include <Wire.h>' : '#include <SPI.h>'}

${u8g2Class} u8g2(${ctorArgs});

${arrays}
${config.useRleCompression ? `\n${C_RLE_DECODER}\nstatic uint8_t frameBuf[${stats.rawBytesPerFrame}];\n` : ''}
${
  config.includeFullSketch
    ? `void setup() {
  u8g2.begin();
}

void loop() {
  for (uint16_t i = 0; i < ${id.toUpperCase()}_FRAMES; i++) {
    u8g2.clearBuffer();
${
  config.useRleCompression
    ? `    const uint8_t* ptr = (const uint8_t*)pgm_read_ptr(&${id}_frames[i]);
    dispforge_rle_decode(ptr, ${id}_rle_sizes[i], frameBuf, ${id.toUpperCase()}_FRAME_BYTES);
    u8g2.drawXBM(0, 0, ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT, frameBuf);`
    : `    const uint8_t* ptr = (const uint8_t*)pgm_read_ptr(&${id}_frames[i]);
    u8g2.drawXBMP(0, 0, ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT, ptr);`
}
    u8g2.sendBuffer();
    delay(${id}_delays[i]);
  }
${config.loopAnimation ? '' : '  while (true) delay(1000);'}
}`
    : ''
}
`;
    return { code, filename: `${id}_u8g2.ino`, language: 'cpp', stats };
  }

  // ---------------- 6. FLIPPER ZERO (Furi / XBM) ----------------
  if (config.framework === 'flipper_zero') {
    const arrays = emitCArrays(false);
    const code = `${wiringC}// Flipper Zero Canvas XBM Animation Asset (128x64 LSB-first)
#include <furi.h>
#include <gui/gui.h>

${arrays}

// Draw frame inside your Canvas draw_callback:
// canvas_draw_xbm(canvas, 0, 0, ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT, ${id}_frames[frame_idx]);
`;
    return { code, filename: `${id}_flipper.h`, language: 'c', stats };
  }

  // ---------------- 7. ESP-IDF / STM32 HAL PURE C ----------------
  if (config.framework === 'esp_idf_hal') {
    const arrays = emitCArrays(false);
    const code = `${wiringC}#pragma once
#include <stdint.h>
#include <stddef.h>

// Portable Pure C Asset for ESP-IDF / STM32 HAL / Pico SDK
${arrays}

typedef struct {
  uint16_t width;
  uint16_t height;
  uint16_t frame_count;
  const uint8_t* const* frames;
  const uint16_t* delays_ms;
} dispforge_anim_t;

static const dispforge_anim_t ${id}_asset = {
  .width = ${display.width},
  .height = ${display.height},
  .frame_count = ${frames.length},
  .frames = ${id}_frames,
  .delays_ms = ${id}_delays,
};
`;
    return { code, filename: `${id}_asset.h`, language: 'c', stats };
  }

  // ---------------- 8. RAW C/C++ HEADER ----------------
  if (config.framework === 'raw_c') {
    const arrays = emitCArrays(display.colorMode === 'rgb565');
    const code = `${wiringC}#ifndef ${id.toUpperCase()}_H
#define ${id.toUpperCase()}_H

#include <stdint.h>
${board.useProgmem ? '#include <avr/pgmspace.h>' : ''}

// Format: ${config.bitLayout} | Compression: ${config.useRleCompression ? 'RLE' : 'Raw'}
${arrays}
${config.useRleCompression ? `\n${C_RLE_DECODER}\n` : ''}
#endif // ${id.toUpperCase()}_H
`;
    return { code, filename: `${id}.h`, language: 'c', stats };
  }

  // ---------------- 9. ADAFRUIT GFX (Default Full Sketch for OLED & TFT) ----------------
  const ctrl = display.controller.toUpperCase();
  const isColor = display.colorMode === 'rgb565' || display.colorMode === 'rgb332';
  const arrays = emitCArrays(display.colorMode === 'rgb565');

  let includes = '#include <Arduino.h>\n#include <Adafruit_GFX.h>\n';
  let displayDecl = '';
  let displayInit = '';
  let drawCall = '';

  if (ctrl.includes('ST7789')) {
    includes += '#include <SPI.h>\n#include <Adafruit_ST7789.h>\n';
    displayDecl = `Adafruit_ST7789 display(${pins.cs}, ${pins.dc}, ${pins.rst});`;
    displayInit = `  display.init(${display.width}, ${display.height});\n  display.fillScreen(ST77XX_BLACK);`;
    drawCall = isColor
      ? `    display.drawRGBBitmap(0, 0, ${id}_frames[i], ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT);`
      : `    display.fillScreen(ST77XX_BLACK);\n    display.drawBitmap(0, 0, ${id}_frames[i], ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT, ST77XX_CYAN);`;
  } else if (ctrl.includes('ST7735')) {
    includes += '#include <SPI.h>\n#include <Adafruit_ST7735.h>\n';
    displayDecl = `Adafruit_ST7735 display(${pins.cs}, ${pins.dc}, ${pins.rst});`;
    displayInit = `  display.initR(INITR_BLACKTAB);\n  display.fillScreen(ST77XX_BLACK);`;
    drawCall = isColor
      ? `    display.drawRGBBitmap(0, 0, ${id}_frames[i], ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT);`
      : `    display.fillScreen(ST77XX_BLACK);\n    display.drawBitmap(0, 0, ${id}_frames[i], ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT, ST77XX_WHITE);`;
  } else if (ctrl.includes('ILI9341')) {
    includes += '#include <SPI.h>\n#include <Adafruit_ILI9341.h>\n';
    displayDecl = `Adafruit_ILI9341 display(${pins.cs}, ${pins.dc}, ${pins.rst});`;
    displayInit = `  display.begin();\n  display.fillScreen(ILI9341_BLACK);`;
    drawCall = isColor
      ? `    display.drawRGBBitmap(0, 0, ${id}_frames[i], ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT);`
      : `    display.fillScreen(ILI9341_BLACK);\n    display.drawBitmap(0, 0, ${id}_frames[i], ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT, ILI9341_WHITE);`;
  } else if (ctrl.includes('SSD1351')) {
    includes += '#include <SPI.h>\n#include <Adafruit_SSD1351.h>\n';
    displayDecl = `Adafruit_SSD1351 display(${display.width}, ${display.height}, &SPI, ${pins.cs}, ${pins.dc}, ${pins.rst});`;
    displayInit = `  display.begin();\n  display.fillScreen(0x0000);`;
    drawCall = `    display.drawRGBBitmap(0, 0, ${id}_frames[i], ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT);`;
  } else if (ctrl.includes('SH1106') || ctrl.includes('SH1107')) {
    includes += '#include <Wire.h>\n#include <Adafruit_SH110X.h>\n';
    displayDecl = `Adafruit_SH1106G display(${display.width}, ${display.height}, &Wire, -1);`;
    displayInit = `  display.begin(${pins.i2cAddr}, true);\n  display.clearDisplay();`;
    drawCall = config.useRleCompression
      ? `    const uint8_t* ptr = (const uint8_t*)pgm_read_ptr(&${id}_frames[i]);
    dispforge_rle_decode(ptr, ${id}_rle_sizes[i], frameBuf, ${id.toUpperCase()}_FRAME_BYTES);
    display.clearDisplay();
    display.drawBitmap(0, 0, frameBuf, ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT, SH110X_WHITE);
    display.display();`
      : `    const uint8_t* ptr = (const uint8_t*)pgm_read_ptr(&${id}_frames[i]);
    display.clearDisplay();
    display.drawBitmap(0, 0, ptr, ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT, SH110X_WHITE);
    display.display();`;
  } else {
    // Classic SSD1306 (I2C or SPI)
    includes +=
      config.interfaceType === 'i2c'
        ? '#include <Wire.h>\n#include <Adafruit_SSD1306.h>\n'
        : '#include <SPI.h>\n#include <Adafruit_SSD1306.h>\n';
    displayDecl =
      config.interfaceType === 'i2c'
        ? `Adafruit_SSD1306 display(${display.width}, ${display.height}, &Wire, -1);`
        : `Adafruit_SSD1306 display(${display.width}, ${display.height}, &SPI, ${pins.dc}, ${pins.rst}, ${pins.cs});`;
    displayInit =
      config.interfaceType === 'i2c'
        ? `  if (!display.begin(SSD1306_SWITCHCAPVCC, ${pins.i2cAddr})) { for (;;); }\n  display.clearDisplay();`
        : `  if (!display.begin(SSD1306_SWITCHCAPVCC)) { for (;;); }\n  display.clearDisplay();`;
    drawCall = config.useRleCompression
      ? `    const uint8_t* ptr = (const uint8_t*)pgm_read_ptr(&${id}_frames[i]);
    dispforge_rle_decode(ptr, ${id}_rle_sizes[i], frameBuf, ${id.toUpperCase()}_FRAME_BYTES);
    display.clearDisplay();
    display.drawBitmap(0, 0, frameBuf, ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT, SSD1306_WHITE);
    display.display();`
      : `    const uint8_t* ptr = (const uint8_t*)pgm_read_ptr(&${id}_frames[i]);
    display.clearDisplay();
    display.drawBitmap(0, 0, ptr, ${id.toUpperCase()}_WIDTH, ${id.toUpperCase()}_HEIGHT, SSD1306_WHITE);
    display.display();`;
  }

  const code = `${wiringC}${includes}
${displayDecl}

${arrays}
${config.useRleCompression ? `\n${C_RLE_DECODER}\nstatic uint8_t frameBuf[${stats.rawBytesPerFrame}];\n` : ''}
${
  config.includeFullSketch
    ? `void setup() {
${displayInit}
}

void loop() {
  for (uint16_t i = 0; i < ${id.toUpperCase()}_FRAMES; i++) {
${drawCall}
    delay(${id}_delays[i]);
  }
${config.loopAnimation ? '' : '  while (true) delay(1000);'}
}`
    : ''
}
`;
  return { code, filename: `${id}_adafruit.ino`, language: 'cpp', stats };
}
