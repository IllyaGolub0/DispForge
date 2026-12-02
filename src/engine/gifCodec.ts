/**
 * Self-contained pure TypeScript GIF87a/GIF89a Decoder & Encoder
 * Works 100% client-side in all browsers with full transparency & disposal method support.
 */

export interface DecodedGifFrame {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  delayMs: number;
}

export interface DecodedGif {
  width: number;
  height: number;
  frames: DecodedGifFrame[];
}

function lzwDecode(minCodeSize: number, data: Uint8Array, expectedPixels: number): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  const maxDictSize = 4096;

  const prefix = new Int32Array(maxDictSize);
  const suffix = new Uint8Array(maxDictSize);
  const stack = new Uint8Array(maxDictSize);

  const resetDict = () => {
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
    for (let i = 0; i < clearCode; i++) {
      prefix[i] = -1;
      suffix[i] = i;
    }
  };
  resetDict();

  const out = new Uint8Array(expectedPixels);
  let outPos = 0;
  let bitPos = 0;

  const readCode = (): number => {
    let code = 0;
    for (let i = 0; i < codeSize; i++) {
      const byteIdx = bitPos >> 3;
      if (byteIdx >= data.length) return eoiCode;
      if ((data[byteIdx] >> (bitPos & 7)) & 1) {
        code |= 1 << i;
      }
      bitPos++;
    }
    return code;
  };

  let prevCode = -1;
  let firstChar = 0;

  while (outPos < expectedPixels) {
    const code = readCode();
    if (code === eoiCode) break;
    if (code === clearCode) {
      resetDict();
      prevCode = -1;
      continue;
    }

    let inCode = code;
    let stackTop = 0;

    if (code >= nextCode) {
      if (prevCode === -1) break;
      stack[stackTop++] = firstChar;
      inCode = prevCode;
    }

    while (inCode >= clearCode && stackTop < maxDictSize) {
      stack[stackTop++] = suffix[inCode];
      inCode = prefix[inCode];
    }

    firstChar = suffix[inCode] ?? inCode;
    stack[stackTop++] = firstChar;

    while (stackTop > 0 && outPos < expectedPixels) {
      out[outPos++] = stack[--stackTop];
    }

    if (prevCode !== -1 && nextCode < maxDictSize) {
      prefix[nextCode] = prevCode;
      suffix[nextCode] = firstChar;
      nextCode++;
      if (nextCode >= 1 << codeSize && codeSize < 12) {
        codeSize++;
      }
    }

    prevCode = code;
  }

  return out;
}

export function decodeGif(buffer: ArrayBuffer): DecodedGif {
  const bytes = new Uint8Array(buffer);
  let pos = 0;

  const sig = String.fromCharCode(...bytes.subarray(0, 6));
  if (sig !== 'GIF87a' && sig !== 'GIF89a') {
    throw new Error('Invalid GIF header');
  }
  pos = 6;

  const width = bytes[pos] | (bytes[pos + 1] << 8);
  const height = bytes[pos + 2] | (bytes[pos + 3] << 8);
  const packed = bytes[pos + 4];
  // const bgColorIndex = bytes[pos + 5];
  pos += 7;

  const hasGct = (packed & 0x80) !== 0;
  const gctSize = hasGct ? 1 << ((packed & 0x07) + 1) : 0;
  const gct = hasGct ? bytes.subarray(pos, pos + gctSize * 3) : null;
  pos += gctSize * 3;

  const readSubBlocks = (): Uint8Array => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (pos < bytes.length) {
      const size = bytes[pos++];
      if (size === 0) break;
      const chunk = bytes.subarray(pos, pos + size);
      chunks.push(chunk);
      total += chunk.length;
      pos += size;
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }
    return merged;
  };

  const skipSubBlocks = () => {
    while (pos < bytes.length) {
      const size = bytes[pos++];
      if (size === 0) break;
      pos += size;
    }
  };

  const frames: DecodedGifFrame[] = [];
  const canvas = new Uint8ClampedArray(width * height * 4);
  let previousSnapshot: Uint8ClampedArray | null = null;

  let delayMs = 100;
  let transparentIndex = -1;
  let disposalMethod = 0;

  while (pos < bytes.length) {
    const blockId = bytes[pos++];
    if (blockId === 0x3b) break; // Trailer

    if (blockId === 0x21) {
      // Extension
      const label = bytes[pos++];
      if (label === 0xf9) {
        // Graphic Control Extension
        const blockSize = bytes[pos++];
        const gcePacked = bytes[pos];
        disposalMethod = (gcePacked >> 2) & 0x07;
        const hasTransparent = (gcePacked & 0x01) !== 0;
        const delayCs = bytes[pos + 1] | (bytes[pos + 2] << 8);
        delayMs = delayCs <= 1 ? 80 : delayCs * 10;
        transparentIndex = hasTransparent ? bytes[pos + 3] : -1;
        pos += blockSize;
        if (bytes[pos] === 0) pos++; // terminator
      } else {
        skipSubBlocks();
      }
      continue;
    }

    if (blockId === 0x2c) {
      // Image Descriptor
      const left = bytes[pos] | (bytes[pos + 1] << 8);
      const top = bytes[pos + 2] | (bytes[pos + 3] << 8);
      const imgW = bytes[pos + 4] | (bytes[pos + 5] << 8);
      const imgH = bytes[pos + 6] | (bytes[pos + 7] << 8);
      const imgPacked = bytes[pos + 8];
      pos += 9;

      const hasLct = (imgPacked & 0x80) !== 0;
      const interlaced = (imgPacked & 0x40) !== 0;
      const lctSize = hasLct ? 1 << ((imgPacked & 0x07) + 1) : 0;
      const colorTable = hasLct ? bytes.subarray(pos, pos + lctSize * 3) : gct;
      pos += lctSize * 3;

      const minCodeSize = bytes[pos++];
      const compressed = readSubBlocks();
      const indices = lzwDecode(minCodeSize, compressed, imgW * imgH);

      if (disposalMethod === 3) {
        previousSnapshot = new Uint8ClampedArray(canvas);
      }

      // De-interlace row mapping if needed
      const rowMap = new Int32Array(imgH);
      if (interlaced) {
        let idx = 0;
        const passes = [
          [0, 8],
          [4, 8],
          [2, 4],
          [1, 2],
        ];
        for (const [start, step] of passes) {
          for (let r = start; r < imgH; r += step) {
            rowMap[idx++] = r;
          }
        }
      } else {
        for (let r = 0; r < imgH; r++) rowMap[r] = r;
      }

      if (colorTable) {
        for (let y = 0; y < imgH; y++) {
          const dstY = top + rowMap[y];
          if (dstY < 0 || dstY >= height) continue;
          for (let x = 0; x < imgW; x++) {
            const dstX = left + x;
            if (dstX < 0 || dstX >= width) continue;
            const cIdx = indices[y * imgW + x];
            if (cIdx === transparentIndex) continue;
            const dOff = (dstY * width + dstX) * 4;
            canvas[dOff] = colorTable[cIdx * 3] ?? 0;
            canvas[dOff + 1] = colorTable[cIdx * 3 + 1] ?? 0;
            canvas[dOff + 2] = colorTable[cIdx * 3 + 2] ?? 0;
            canvas[dOff + 3] = 255;
          }
        }
      }

      frames.push({
        rgba: new Uint8ClampedArray(canvas),
        width,
        height,
        delayMs,
      });

      // Handle disposal for next frame
      if (disposalMethod === 2) {
        for (let y = top; y < Math.min(height, top + imgH); y++) {
          for (let x = left; x < Math.min(width, left + imgW); x++) {
            const dOff = (y * width + x) * 4;
            canvas[dOff] = 0;
            canvas[dOff + 1] = 0;
            canvas[dOff + 2] = 0;
            canvas[dOff + 3] = 0;
          }
        }
      } else if (disposalMethod === 3 && previousSnapshot) {
        canvas.set(previousSnapshot);
      }

      // Reset GCE state
      delayMs = 100;
      transparentIndex = -1;
      disposalMethod = 0;
    }
  }

  return { width, height, frames };
}

// ============================================================
// Pure TypeScript Animated GIF89a Encoder
// ============================================================

function lzwEncode(indices: Uint8Array, minCodeSize: number): number[] {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  let dict = new Map<number, number>();
  const bytesOut: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const emit = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      bytesOut.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  emit(clearCode);

  if (indices.length > 0) {
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      const found = dict.get(key);
      if (found !== undefined) {
        prefix = found;
      } else {
        emit(prefix);
        if (nextCode < 4096) {
          dict.set(key, nextCode++);
          if (nextCode > 1 << codeSize && codeSize < 12) {
            codeSize++;
          }
        } else {
          emit(clearCode);
          dict = new Map();
          codeSize = minCodeSize + 1;
          nextCode = eoiCode + 1;
        }
        prefix = k;
      }
    }
    emit(prefix);
  }

  emit(eoiCode);
  if (bitCount > 0) {
    bytesOut.push(bitBuf & 0xff);
  }
  return bytesOut;
}

export function encodeAnimatedGif(
  frames: Array<{ rgba: Uint8ClampedArray; delayMs: number }>,
  width: number,
  height: number,
  scale = 1
): Blob {
  const outW = width * scale;
  const outH = height * scale;

  // Build global 256-color palette from unique colors (up to 256) or 6x6x6 web-safe + gray ramp
  const uniqueMap = new Map<number, number>();
  const palette: Array<[number, number, number]> = [];

  let overflow = false;
  for (const f of frames) {
    for (let i = 0; i < f.rgba.length; i += 4) {
      const key = (f.rgba[i] << 16) | (f.rgba[i + 1] << 8) | f.rgba[i + 2];
      if (!uniqueMap.has(key)) {
        if (palette.length >= 256) {
          overflow = true;
          break;
        }
        uniqueMap.set(key, palette.length);
        palette.push([f.rgba[i], f.rgba[i + 1], f.rgba[i + 2]]);
      }
    }
    if (overflow) break;
  }

  if (overflow) {
    // 6x6x6 RGB cube (216) + 40 grayscale shades = 256 colors
    palette.length = 0;
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 6; g++) {
        for (let b = 0; b < 6; b++) {
          palette.push([Math.round(r * 51), Math.round(g * 51), Math.round(b * 51)]);
        }
      }
    }
    for (let i = 0; i < 40; i++) {
      const v = Math.round((i / 39) * 255);
      palette.push([v, v, v]);
    }
  }

  // Pad palette to power of 2 (at least 4 entries)
  let colorBits = 2;
  while (1 << colorBits < palette.length && colorBits < 8) colorBits++;
  const tableSize = 1 << colorBits;
  while (palette.length < tableSize) palette.push([0, 0, 0]);

  const out: number[] = [];
  const pushStr = (s: string) => {
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
  };
  const push16 = (v: number) => {
    out.push(v & 0xff, (v >> 8) & 0xff);
  };

  // Header
  pushStr('GIF89a');
  push16(outW);
  push16(outH);
  out.push(0x80 | ((colorBits - 1) << 4) | (colorBits - 1));
  out.push(0); // bg index
  out.push(0); // pixel aspect

  // Global Color Table
  for (let i = 0; i < tableSize; i++) {
    out.push(palette[i][0], palette[i][1], palette[i][2]);
  }

  // NETSCAPE2.0 Infinite Loop Application Extension
  out.push(0x21, 0xff, 0x0b);
  pushStr('NETSCAPE2.0');
  out.push(0x03, 0x01, 0x00, 0x00, 0x00);

  const findNearest = (r: number, g: number, b: number): number => {
    if (!overflow) {
      const key = (r << 16) | (g << 8) | b;
      return uniqueMap.get(key) ?? 0;
    }
    const ri = Math.round(r / 51);
    const gi = Math.round(g / 51);
    const bi = Math.round(b / 51);
    return ri * 36 + gi * 6 + bi;
  };

  const minCodeSize = Math.max(2, colorBits);

  for (const frame of frames) {
    const delayCs = Math.max(2, Math.round(frame.delayMs / 10));
    // Graphic Control Extension
    out.push(0x21, 0xf9, 0x04, 0x04);
    push16(delayCs);
    out.push(0x00, 0x00);

    // Image Descriptor
    out.push(0x2c);
    push16(0);
    push16(0);
    push16(outW);
    push16(outH);
    out.push(0x00);

    // Map pixels (with integer nearest scaling)
    const indices = new Uint8Array(outW * outH);
    for (let y = 0; y < outH; y++) {
      const sy = Math.floor(y / scale);
      for (let x = 0; x < outW; x++) {
        const sx = Math.floor(x / scale);
        const idx = (sy * width + sx) * 4;
        indices[y * outW + x] = findNearest(frame.rgba[idx], frame.rgba[idx + 1], frame.rgba[idx + 2]);
      }
    }

    out.push(minCodeSize);
    const encoded = lzwEncode(indices, minCodeSize);
    for (let i = 0; i < encoded.length; i += 255) {
      const chunk = encoded.slice(i, Math.min(i + 255, encoded.length));
      out.push(chunk.length, ...chunk);
    }
    out.push(0x00); // Block terminator
  }

  out.push(0x3b); // Trailer
  return new Blob([new Uint8Array(out)], { type: 'image/gif' });
}
