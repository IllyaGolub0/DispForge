import {
  BitLayout,
  BoardConfig,
  BoardPins,
  DisplayConfig,
  DisplayInterface,
  FrameData,
} from '../types/studio';
import { encodeFrameBytes, rleCompress, toCodeIdentifier } from './codeGenerator';

export type BinCompressionMode = 'raw' | 'rle' | 'delta_rle';
export type BinContainerMode = 'dfan' | 'raw_headerless';
export type BinPlayerTarget = 'esp32_littlefs' | 'arduino_sd' | 'micropython_fs' | 'stm32_c';

export interface BinExportOptions {
  bitLayout: BitLayout;
  container: BinContainerMode;
  compression: BinCompressionMode;
  playerTarget: BinPlayerTarget;
  fileName: string;
  invertOutputBits: boolean;
  loopAnimation: boolean;
}

export interface BinBuildStats {
  rawBytes: number;
  rleBytes: number;
  deltaRleBytes: number;
  selectedBytes: number;
  asciiHeaderApproxBytes: number;
  savingsVsRawPct: number;
  savingsVsTextPct: number;
  codecId: number;
  codecLabel: string;
  frameCount: number;
  frameRawBytes: number;
}

export interface BinExportResult {
  bytes: Uint8Array;
  binFilename: string;
  playerCode: string;
  playerFilename: string;
  stats: BinBuildStats;
}

const PIXEL_FORMAT_IDS: Record<BitLayout, number> = {
  horizontal_msb: 0,
  horizontal_lsb: 1,
  vertical_page: 2,
  gray4_packed: 3,
  epaper_dual: 4,
  rgb332: 5,
  rgb565_be: 6,
  rgb565_le: 7,
};

function is16BitLayout(layout: BitLayout): boolean {
  return layout === 'rgb565_be' || layout === 'rgb565_le';
}

/**
 * 16-bit Word-aligned PackBits RLE encoder — vastly outperforms 8-bit RLE on RGB565 TFT displays
 * because repeating 2-byte colored pixels (e.g. 0x07, 0xFF, 0x07, 0xFF) compress into runs!
 *
 * Control byte `c`:
 *  - if c & 0x80: repeat next 2 bytes `(c & 0x7F) + 2` times
 *  - else: copy next `((c & 0x7F) + 1) * 2` literal bytes
 */
export function rle16Compress(data: Uint8Array): Uint8Array {
  const wordCount = Math.floor(data.length / 2);
  const out: number[] = [];
  let i = 0;

  const sameWord = (a: number, b: number) =>
    data[a * 2] === data[b * 2] && data[a * 2 + 1] === data[b * 2 + 1];

  while (i < wordCount) {
    let runLen = 1;
    while (i + runLen < wordCount && sameWord(i, i + runLen) && runLen < 129) {
      runLen++;
    }
    if (runLen >= 2) {
      out.push(0x80 | (runLen - 2), data[i * 2], data[i * 2 + 1]);
      i += runLen;
    } else {
      const litStart = i;
      let litLen = 0;
      while (i < wordCount && litLen < 128) {
        if (i + 1 < wordCount && sameWord(i, i + 1)) {
          break;
        }
        i++;
        litLen++;
      }
      if (litLen === 0) {
        out.push(0x00, data[i * 2], data[i * 2 + 1]);
        i++;
      } else {
        out.push(litLen - 1);
        for (let k = 0; k < litLen; k++) {
          out.push(data[(litStart + k) * 2], data[(litStart + k) * 2 + 1]);
        }
      }
    }
  }

  // Handle odd trailing byte if ever present
  if (data.length % 2 === 1) {
    out.push(0x00, data[data.length - 1], 0x00);
  }
  return new Uint8Array(out);
}

function xorBuffers(curr: Uint8Array, prev: Uint8Array): Uint8Array {
  const out = new Uint8Array(curr.length);
  for (let i = 0; i < curr.length; i++) {
    out[i] = curr[i] ^ prev[i];
  }
  return out;
}

function compressPayload(data: Uint8Array, use16Bit: boolean): Uint8Array {
  return use16Bit ? rle16Compress(data) : rleCompress(data);
}

function buildDfanContainer(
  payloads: Array<{ data: Uint8Array; delayMs: number; isDelta: boolean }>,
  width: number,
  height: number,
  fps: number,
  layout: BitLayout,
  codecId: number,
  loopAnimation: boolean
): Uint8Array {
  const headerSize = 16;
  const tableEntrySize = 12; // uint32 offset, uint32 size, uint16 delayMs, uint8 frameType, uint8 reserved
  const tableSize = payloads.length * tableEntrySize;
  const dataStart = headerSize + tableSize;
  const totalDataBytes = payloads.reduce((acc, p) => acc + p.data.length, 0);

  const buf = new Uint8Array(dataStart + totalDataBytes);
  const view = new DataView(buf.buffer);

  // Magic 'DFAN'
  buf[0] = 0x44; // D
  buf[1] = 0x46; // F
  buf[2] = 0x41; // A
  buf[3] = 0x4e; // N
  buf[4] = 1; // Version 1
  buf[5] = PIXEL_FORMAT_IDS[layout] ?? 0;
  buf[6] = codecId;
  buf[7] = loopAnimation ? 0x01 : 0x00;
  view.setUint16(8, width, true);
  view.setUint16(10, height, true);
  view.setUint16(12, payloads.length, true);
  view.setUint16(14, Math.max(1, Math.min(65535, fps)), true);

  let cursor = dataStart;
  payloads.forEach((p, idx) => {
    const entryOff = headerSize + idx * tableEntrySize;
    view.setUint32(entryOff, cursor, true);
    view.setUint32(entryOff + 4, p.data.length, true);
    view.setUint16(entryOff + 8, Math.max(10, Math.min(65535, p.delayMs)), true);
    buf[entryOff + 10] = p.isDelta ? 1 : 0;
    buf[entryOff + 11] = 0;

    buf.set(p.data, cursor);
    cursor += p.data.length;
  });

  return buf;
}

function buildHeaderlessRaw(rawFrames: Uint8Array[]): Uint8Array {
  const total = rawFrames.reduce((acc, f) => acc + f.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const f of rawFrames) {
    out.set(f, offset);
    offset += f.length;
  }
  return out;
}

/**
 * Build a .bin binary animation file (either compact DFAN container with Raw / RLE / Delta+RLE
 * or headerless Raw stream) plus ready-to-run player code for the selected board.
 */
export function buildBinaryExport(
  frames: FrameData[],
  fps: number,
  display: DisplayConfig,
  board: BoardConfig,
  pins: BoardPins,
  interfaceType: DisplayInterface,
  options: BinExportOptions
): BinExportResult {
  const baseName = toCodeIdentifier(options.fileName || 'animation');
  const binFilename = `${baseName}.bin`;
  const use16 = is16BitLayout(options.bitLayout);

  const rawFrames = frames.map((f) =>
    encodeFrameBytes(f.pixels, display.width, display.height, options.bitLayout, options.invertOutputBits)
  );
  const delays = frames.map((f) => f.durationMs ?? Math.round(1000 / Math.max(1, fps)));
  const frameRawBytes = rawFrames[0]?.length ?? 0;

  // Compute all 3 compression sizes so user can compare live
  const rlePayloads = rawFrames.map((raw, i) => ({
    data: compressPayload(raw, use16),
    delayMs: delays[i],
    isDelta: false,
  }));

  const deltaPayloads = rawFrames.map((raw, i) => {
    if (i === 0) {
      return { data: compressPayload(raw, use16), delayMs: delays[i], isDelta: false };
    }
    const diff = xorBuffers(raw, rawFrames[i - 1]);
    const compDiff = compressPayload(diff, use16);
    const compKey = rlePayloads[i].data;
    // Automatically pick whichever is smaller per frame (delta vs keyframe)!
    if (compDiff.length < compKey.length) {
      return { data: compDiff, delayMs: delays[i], isDelta: true };
    }
    return { data: compKey, delayMs: delays[i], isDelta: false };
  });

  const containerOverhead = 16 + frames.length * 12;
  const rawTotal = rawFrames.reduce((a, b) => a + b.length, 0);
  const rleTotal = containerOverhead + rlePayloads.reduce((a, b) => a + b.data.length, 0);
  const deltaRleTotal = containerOverhead + deltaPayloads.reduce((a, b) => a + b.data.length, 0);

  let bytes: Uint8Array;
  let codecId = 0;
  let codecLabel = 'RAW';

  if (options.container === 'raw_headerless') {
    bytes = buildHeaderlessRaw(rawFrames);
    codecId = 0;
    codecLabel = 'Headerless RAW';
  } else if (options.compression === 'raw') {
    codecId = 0;
    codecLabel = 'DFAN RAW';
    bytes = buildDfanContainer(
      rawFrames.map((raw, i) => ({ data: raw, delayMs: delays[i], isDelta: false })),
      display.width,
      display.height,
      fps,
      options.bitLayout,
      codecId,
      options.loopAnimation
    );
  } else if (options.compression === 'rle') {
    codecId = use16 ? 3 : 1;
    codecLabel = use16 ? 'DFAN RLE16 (RGB565)' : 'DFAN RLE8';
    bytes = buildDfanContainer(
      rlePayloads,
      display.width,
      display.height,
      fps,
      options.bitLayout,
      codecId,
      options.loopAnimation
    );
  } else {
    codecId = use16 ? 4 : 2;
    codecLabel = use16 ? 'DFAN Delta+RLE16' : 'DFAN Delta+RLE8';
    bytes = buildDfanContainer(
      deltaPayloads,
      display.width,
      display.height,
      fps,
      options.bitLayout,
      codecId,
      options.loopAnimation
    );
  }

  // Approximate ASCII C header file size (~6 chars per byte: "0xFF, ")
  const asciiHeaderApproxBytes = rawTotal * 6 + frames.length * 48;
  const savingsVsRawPct =
    rawTotal > 0 ? Math.min(99, Math.round((1 - bytes.length / rawTotal) * 100)) : 0;
  const savingsVsTextPct =
    asciiHeaderApproxBytes > 0
      ? Math.min(99.9, Number(((1 - bytes.length / asciiHeaderApproxBytes) * 100).toFixed(1)))
      : 0;

  const { playerCode, playerFilename } = generateBinPlayerCode(
    baseName,
    binFilename,
    frames.length,
    frameRawBytes,
    fps,
    display,
    board,
    pins,
    interfaceType,
    options,
    use16
  );

  return {
    bytes,
    binFilename,
    playerCode,
    playerFilename,
    stats: {
      rawBytes: rawTotal,
      rleBytes: rleTotal,
      deltaRleBytes: deltaRleTotal,
      selectedBytes: bytes.length,
      asciiHeaderApproxBytes,
      savingsVsRawPct,
      savingsVsTextPct,
      codecId,
      codecLabel,
      frameCount: frames.length,
      frameRawBytes,
    },
  };
}

function generateBinPlayerCode(
  baseName: string,
  binFilename: string,
  frameCount: number,
  frameRawBytes: number,
  fps: number,
  display: DisplayConfig,
  board: BoardConfig,
  pins: BoardPins,
  interfaceType: DisplayInterface,
  options: BinExportOptions,
  use16: boolean
): { playerCode: string; playerFilename: string } {
  const isColor = display.colorMode === 'rgb565' || display.colorMode === 'rgb332';

  // ---------------- 1. MICROPYTHON (RP2040 Pico / ESP32 / ESP8266) ----------------
  if (options.playerTarget === 'micropython_fs') {
    const fbMode =
      display.colorMode === 'mono1'
        ? options.bitLayout === 'vertical_page'
          ? 'framebuf.MONO_VLSB'
          : 'framebuf.MONO_HMSB'
        : display.colorMode === 'gray4'
          ? 'framebuf.GS4_HMSB'
          : 'framebuf.RGB565';

    const code = `# DispForge Binary (.bin) Animation Player — MicroPython
# Copy "${binFilename}" to your ${board.name} filesystem (Thonny / mpremote)
# Display: ${display.name} (${display.width}x${display.height}) | Format: ${options.container === 'raw_headerless' ? 'Raw Headerless' : 'DFAN v1'}

import struct
import time
import framebuf

BIN_PATH = "${binFilename}"
WIDTH = ${display.width}
HEIGHT = ${display.height}
FRAME_BYTES = ${frameRawBytes}
${
  options.container === 'raw_headerless'
    ? `FRAME_COUNT = ${frameCount}
DELAY_MS = ${Math.round(1000 / Math.max(1, fps))}

def play_raw_bin(draw_fn):
    buf = bytearray(FRAME_BYTES)
    with open(BIN_PATH, "rb") as f:
        while True:
            f.seek(0)
            for _ in range(FRAME_COUNT):
                f.readinto(buf)
                draw_fn(buf, WIDTH, HEIGHT)
                time.sleep_ms(DELAY_MS)
${options.loopAnimation ? '' : '            break'}`
    : `
def _decode_rle(src, dst, is_16bit, xor_mode):
    si = 0
    di = 0
    n = len(src)
    max_len = len(dst)
    while si < n and di < max_len:
        ctrl = src[si]
        si += 1
        if ctrl & 0x80:
            cnt = (ctrl & 0x7F) + 2
            if is_16bit:
                b0, b1 = src[si], src[si + 1]
                si += 2
                for _ in range(cnt):
                    if di + 1 < max_len:
                        if xor_mode:
                            dst[di] ^= b0
                            dst[di + 1] ^= b1
                        else:
                            dst[di] = b0
                            dst[di + 1] = b1
                        di += 2
            else:
                val = src[si]
                si += 1
                for _ in range(cnt):
                    if di < max_len:
                        dst[di] = (dst[di] ^ val) if xor_mode else val
                        di += 1
        else:
            cnt = (ctrl & 0x7F) + 1
            step = cnt * 2 if is_16bit else cnt
            for _ in range(step):
                if si < n and di < max_len:
                    dst[di] = (dst[di] ^ src[si]) if xor_mode else src[si]
                    si += 1
                    di += 1

def play_dfan_bin(draw_fn):
    frame_buf = bytearray(FRAME_BYTES)
    with open(BIN_PATH, "rb") as f:
        hdr = f.read(16)
        magic, ver, pfmt, codec, flags, w, h, count, fps = struct.unpack("<4sBBBBHHHH", hdr)
        assert magic == b"DFAN", "Invalid DFAN file"
        is_16 = codec in (3, 4)

        table = []
        for _ in range(count):
            off, sz, delay_ms, ftype, _res = struct.unpack("<IIHBB", f.read(12))
            table.append((off, sz, delay_ms, ftype))

        while True:
            for off, sz, delay_ms, ftype in table:
                f.seek(off)
                payload = f.read(sz)
                if codec == 0:
                    frame_buf[:] = payload
                else:
                    _decode_rle(payload, frame_buf, is_16, ftype == 1)
                draw_fn(frame_buf, w, h)
                time.sleep_ms(delay_ms)
${options.loopAnimation ? '' : '            break'}`
}

${
  isColor || interfaceType === 'spi'
    ? `# Example usage with SPI ${display.controller} (${display.width}x${display.height} ${options.bitLayout}):
# from machine import Pin, SPI
# spi = SPI(0, baudrate=40000000, sck=Pin(${pins.sclk.replace(/\D/g, '') || '18'}), mosi=Pin(${pins.mosi.replace(/\D/g, '') || '19'}))
# # Initialize your ${display.controller} driver (e.g. gc9a01 / st7789 / ili9341), then:
# def show_frame(buf, w, h):
#     display_driver.blit_buffer(buf, 0, 0, w, h)
# ${options.container === 'raw_headerless' ? 'play_raw_bin(show_frame)' : 'play_dfan_bin(show_frame)'}`
    : `# Example usage with SSD1306 I2C:
# from machine import Pin, I2C
# import ssd1306
# i2c = I2C(0, scl=Pin(${pins.scl.replace(/\D/g, '') || '5'}), sda=Pin(${pins.sda.replace(/\D/g, '') || '4'}))
# oled = ssd1306.SSD1306_I2C(WIDTH, HEIGHT, i2c, addr=${pins.i2cAddr})
# def show_frame(buf, w, h):
#     fb = framebuf.FrameBuffer(buf, w, h, ${fbMode})
#     oled.fill(0); oled.blit(fb, 0, 0); oled.show()
# ${options.container === 'raw_headerless' ? 'play_raw_bin(show_frame)' : 'play_dfan_bin(show_frame)'}`
}
`;
    return { playerCode: code, playerFilename: `${baseName}_bin_player.py` };
  }

  // ---------------- 2. PURE C / STM32 / ESP-IDF (FatFS / POSIX FILE*) ----------------
  if (options.playerTarget === 'stm32_c') {
    const code = `// DispForge Binary (.bin) Animation Decoder — Pure C (STM32 / ESP-IDF / Pico SDK)
// File: "${binFilename}" | Display: ${display.width}x${display.height} (${options.bitLayout})
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>

#pragma pack(push, 1)
typedef struct {
  char     magic[4];   // "DFAN"
  uint8_t  version;    // 1
  uint8_t  pixelFmt;   // ${PIXEL_FORMAT_IDS[options.bitLayout]} (${options.bitLayout})
  uint8_t  codec;      // 0=RAW, 1=RLE8, 2=DELTA_RLE8, 3=RLE16, 4=DELTA_RLE16
  uint8_t  flags;      // bit0: loop
  uint16_t width;      // ${display.width}
  uint16_t height;     // ${display.height}
  uint16_t frameCount; // ${frameCount}
  uint16_t defaultFps; // ${fps}
} dfan_header_t;

typedef struct {
  uint32_t offset;
  uint32_t size;
  uint16_t delayMs;
  uint8_t  frameType;  // 0 = Keyframe, 1 = XOR Delta from previous frame
  uint8_t  reserved;
} dfan_frame_entry_t;
#pragma pack(pop)

// Decodes RLE8 / RLE16 (with optional XOR delta) into dst[dstMax]
static void dfan_decode_rle(const uint8_t* src, uint32_t srcLen,
                            uint8_t* dst, uint32_t dstMax,
                            uint8_t is16Bit, uint8_t isDelta) {
  uint32_t si = 0, di = 0;
  while (si < srcLen && di < dstMax) {
    uint8_t ctrl = src[si++];
    if (ctrl & 0x80) {
      uint8_t cnt = (ctrl & 0x7F) + 2;
      if (is16Bit) {
        uint8_t b0 = src[si++], b1 = src[si++];
        while (cnt-- && di + 1 < dstMax) {
          if (isDelta) { dst[di] ^= b0; dst[di + 1] ^= b1; }
          else         { dst[di]  = b0; dst[di + 1]  = b1; }
          di += 2;
        }
      } else {
        uint8_t v = src[si++];
        while (cnt-- && di < dstMax) {
          dst[di] = isDelta ? (dst[di] ^ v) : v;
          di++;
        }
      }
    } else {
      uint16_t bytes = ((ctrl & 0x7F) + 1) * (is16Bit ? 2 : 1);
      while (bytes-- && si < srcLen && di < dstMax) {
        dst[di] = isDelta ? (dst[di] ^ src[si]) : src[si];
        si++; di++;
      }
    }
  }
}
`;
    return { playerCode: code, playerFilename: `${baseName}_dfan_decoder.h` };
  }

  // ---------------- 3. ESP32 LittleFS OR ARDUINO SD CARD (.ino) ----------------
  const useSd = options.playerTarget === 'arduino_sd';
  const fsInclude = useSd ? '#include <SD.h>' : '#include <LittleFS.h>';
  const fsObj = useSd ? 'SD' : 'LittleFS';
  const fsMount = useSd
    ? `  if (!SD.begin(${pins.cs || '5'})) { Serial.println("SD init failed"); for(;;); }`
    : `  if (!LittleFS.begin(true)) { Serial.println("LittleFS mount failed"); for(;;); }`;

  const displayIncludes = isColor
    ? `#include <TFT_eSPI.h>\nTFT_eSPI tft = TFT_eSPI();`
    : `#include <Wire.h>\n#include <Adafruit_GFX.h>\n#include <Adafruit_SSD1306.h>\nAdafruit_SSD1306 display(${display.width}, ${display.height}, &Wire, -1);`;

  const displaySetup = isColor
    ? `  tft.init();\n  tft.fillScreen(TFT_BLACK);\n  tft.setSwapBytes(${options.bitLayout === 'rgb565_be' ? 'true' : 'false'});`
    : `  display.begin(SSD1306_SWITCHCAPVCC, ${pins.i2cAddr});\n  display.clearDisplay();`;

  const displayDraw = isColor
    ? `  tft.pushImage(0, 0, ${display.width}, ${display.height}, (uint16_t*)frameBuf);`
    : `  display.clearDisplay();\n  display.drawBitmap(0, 0, frameBuf, ${display.width}, ${display.height}, SSD1306_WHITE);\n  display.display();`;

  const code = `// ============================================================
// DispForge Binary (.bin) Animation Player — ${useSd ? 'SD Card' : 'ESP32 LittleFS'}
// 1. Upload "${binFilename}" to ${useSd ? 'your SD card root (/' + binFilename + ')' : 'LittleFS data/ folder (/' + binFilename + ')'}
// 2. Display: ${display.name} (${display.width}x${display.height}) | Bus: ${interfaceType.toUpperCase()}
// 3. Format : ${options.container === 'raw_headerless' ? 'Headerless RAW' : 'DFAN v1'} (${options.compression.toUpperCase()})
// ============================================================

#include <Arduino.h>
${fsInclude}
${displayIncludes}

#define ANIM_PATH   "/${binFilename}"
#define FRAME_BYTES ${frameRawBytes}

static uint8_t frameBuf[FRAME_BYTES];
${
  options.container === 'raw_headerless'
    ? `
void setup() {
  Serial.begin(115200);
${displaySetup}
${fsMount}
}

void loop() {
  File f = ${fsObj}.open(ANIM_PATH, "r");
  if (!f) { delay(1000); return; }
  for (uint16_t i = 0; i < ${frameCount}; i++) {
    if (f.read(frameBuf, FRAME_BYTES) != FRAME_BYTES) break;
${displayDraw}
    delay(${Math.round(1000 / Math.max(1, fps))});
  }
  f.close();
${options.loopAnimation ? '' : '  while (true) delay(1000);'}
}`
    : `
struct __attribute__((packed)) DfanHeader {
  char magic[4];
  uint8_t version, pixelFmt, codec, flags;
  uint16_t width, height, frameCount, defaultFps;
};

struct __attribute__((packed)) DfanEntry {
  uint32_t offset, size;
  uint16_t delayMs;
  uint8_t frameType, reserved;
};

static void decodeRle(const uint8_t* src, uint32_t srcLen, uint8_t* dst, uint32_t dstMax, bool is16, bool isDelta) {
  uint32_t si = 0, di = 0;
  while (si < srcLen && di < dstMax) {
    uint8_t ctrl = src[si++];
    if (ctrl & 0x80) {
      uint8_t cnt = (ctrl & 0x7F) + 2;
      if (is16) {
        uint8_t b0 = src[si++], b1 = src[si++];
        while (cnt-- && di + 1 < dstMax) {
          if (isDelta) { dst[di] ^= b0; dst[di + 1] ^= b1; }
          else         { dst[di]  = b0; dst[di + 1]  = b1; }
          di += 2;
        }
      } else {
        uint8_t v = src[si++];
        while (cnt-- && di < dstMax) {
          dst[di] = isDelta ? (dst[di] ^ v) : v;
          di++;
        }
      }
    } else {
      uint16_t bytes = ((ctrl & 0x7F) + 1) * (is16 ? 2 : 1);
      while (bytes-- && si < srcLen && di < dstMax) {
        dst[di] = isDelta ? (dst[di] ^ src[si]) : src[si];
        si++; di++;
      }
    }
  }
}

void setup() {
  Serial.begin(115200);
${displaySetup}
${fsMount}
}

void loop() {
  File f = ${fsObj}.open(ANIM_PATH, "r");
  if (!f) { delay(1000); return; }

  DfanHeader hdr;
  if (f.read((uint8_t*)&hdr, sizeof(hdr)) != sizeof(hdr) || memcmp(hdr.magic, "DFAN", 4) != 0) {
    f.close(); return;
  }

  const bool is16 = (hdr.codec == 3 || hdr.codec == 4);
  uint8_t* ioBuf = nullptr;
  uint32_t ioCap = 0;

  for (uint16_t i = 0; i < hdr.frameCount; i++) {
    DfanEntry entry;
    f.seek(sizeof(DfanHeader) + (uint32_t)i * sizeof(DfanEntry));
    f.read((uint8_t*)&entry, sizeof(entry));
    f.seek(entry.offset);

    if (hdr.codec == 0) {
      f.read(frameBuf, min((uint32_t)FRAME_BYTES, entry.size));
    } else {
      if (entry.size > ioCap) {
        free(ioBuf);
        ioBuf = (uint8_t*)malloc(entry.size);
        ioCap = entry.size;
      }
      if (!ioBuf) break;
      f.read(ioBuf, entry.size);
      decodeRle(ioBuf, entry.size, frameBuf, FRAME_BYTES, is16, entry.frameType == 1);
    }

${displayDraw}
    delay(entry.delayMs);
  }

  free(ioBuf);
  f.close();
${options.loopAnimation ? '' : '  while (true) delay(1000);'}
}`
}
`;

  return {
    playerCode: code,
    playerFilename: `${baseName}_${useSd ? 'sd' : 'littlefs'}_player.ino`,
  };
}
