import { ESPLoader, Transport } from 'esptool-js';
import type { IEspLoaderTerminal } from 'esptool-js';

export type LogFn = (line: string) => void;
export type ProgressFn = (pct: number) => void;

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

// ============================================================
// 1. ESP32 / ESP8266 Direct USB Bootloader Flasher (esptool-js)
// ============================================================

export interface EspFlashFile {
  data: Uint8Array;
  address: number;
  label: string;
}

export async function flashEspOverUsb(
  files: EspFlashFile[],
  baudrate: number,
  eraseAll: boolean,
  onLog: LogFn,
  onProgress: ProgressFn
): Promise<void> {
  if (!isWebSerialSupported()) {
    throw new Error('Web Serial API is not supported in this browser. Please use Chrome, Edge, or Opera.');
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navSerial = (navigator as any).serial;
  onLog('Select your ESP32 / ESP8266 USB serial port...');
  const port = await navSerial.requestPort();

  const transport = new Transport(port, false);
  const terminal: IEspLoaderTerminal = {
    clean: () => {},
    writeLine: (data: string) => onLog(data),
    write: (data: string) => {
      const trimmed = data.replace(/\r/g, '').trim();
      if (trimmed) onLog(trimmed);
    },
  };

  const loader = new ESPLoader({
    transport,
    baudrate,
    romBaudrate: 115200,
    terminal,
  });

  try {
    onProgress(3);
    onLog(`Connecting to ESP bootloader at ${baudrate} baud... (hold BOOT button if needed)`);
    const chip = await loader.main();
    onLog(`Connected! Detected chip: ${chip}`);
    onProgress(12);

    const totalBytes = files.reduce((acc, f) => acc + f.data.length, 0);
    let completedBefore = 0;

    await loader.writeFlash({
      fileArray: files.map((f) => ({ data: f.data, address: f.address })),
      flashSize: 'keep',
      flashMode: 'keep',
      flashFreq: 'keep',
      eraseAll,
      compress: true,
      reportProgress: (fileIndex: number, written: number, total: number) => {
        if (fileIndex > 0) {
          completedBefore = files
            .slice(0, fileIndex)
            .reduce((acc, f) => acc + f.data.length, 0);
        }
        const overall = (completedBefore + written) / Math.max(1, totalBytes);
        onProgress(Math.min(96, Math.round(12 + overall * 84)));
        if (written === total) {
          onLog(`Flashed ${files[fileIndex]?.label ?? 'file'} (${total} bytes)`);
        }
      },
    });

    onLog('Resetting board to run firmware...');
    await loader.after('hard_reset');
    onProgress(100);
    onLog('Done! Flash completed successfully.');
  } finally {
    try {
      await transport.disconnect();
    } catch {
      // ignore cleanup error
    }
  }
}

// ============================================================
// 2. MicroPython Direct USB Upload via Raw REPL (Pico / ESP32 / ESP8266)
// ============================================================

function uint8ToBase64Chunks(bytes: Uint8Array, chunkBytes = 384): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkBytes) {
    const slice = bytes.subarray(i, Math.min(i + chunkBytes, bytes.length));
    let bin = '';
    for (let k = 0; k < slice.length; k++) bin += String.fromCharCode(slice[k]);
    chunks.push(btoa(bin));
  }
  return chunks;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function uploadMicroPythonUsb(
  binBytes: Uint8Array,
  binFilename: string,
  playerPyCode: string | null,
  autoRunMain: boolean,
  onLog: LogFn,
  onProgress: ProgressFn
): Promise<void> {
  if (!isWebSerialSupported()) {
    throw new Error('Web Serial API is not supported in this browser. Please use Chrome, Edge, or Opera.');
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navSerial = (navigator as any).serial;
  onLog('Select your MicroPython board USB port (Raspberry Pi Pico / ESP32 / ESP8266)...');
  const port = await navSerial.requestPort();

  await port.open({ baudRate: 115200 });
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const writer = port.writable.getWriter();
  const reader = port.readable.getReader();

  let readBuffer = '';
  let reading = true;

  const readPump = (async () => {
    try {
      while (reading) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) readBuffer += decoder.decode(value, { stream: true });
      }
    } catch {
      // reader closed on disconnect
    }
  })();

  const writeStr = async (s: string) => {
    await writer.write(encoder.encode(s));
  };

  const waitForToken = async (token: string, timeoutMs = 4000): Promise<string> => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const idx = readBuffer.indexOf(token);
      if (idx !== -1) {
        const out = readBuffer.slice(0, idx + token.length);
        readBuffer = readBuffer.slice(idx + token.length);
        return out;
      }
      await sleep(20);
    }
    throw new Error(`Timed out waiting for MicroPython REPL (${token}). Make sure MicroPython firmware is installed.`);
  };

  const execRaw = async (pyCmd: string, timeoutMs = 5000): Promise<string> => {
    readBuffer = '';
    await writeStr(pyCmd + '\x04');
    await waitForToken('OK', timeoutMs);
    const result = await waitForToken('\x04>', timeoutMs);
    const parts = result.split('\x04');
    const errOut = (parts[1] || '').trim();
    if (errOut) {
      throw new Error(`MicroPython error: ${errOut}`);
    }
    return (parts[0] || '').trim();
  };

  try {
    onProgress(5);
    onLog('Interrupting board & entering MicroPython Raw REPL...');
    await writeStr('\x03\x03');
    await sleep(150);
    readBuffer = '';
    await writeStr('\x01'); // Ctrl+A = Enter Raw REPL
    await waitForToken('raw REPL; CTRL-B to exit', 3500);
    onLog('Entered MicroPython Raw REPL successfully.');
    onProgress(12);

    // Upload binary animation file in base64 chunks
    onLog(`Writing "${binFilename}" (${binBytes.length} bytes)...`);
    await execRaw(`import ubinascii\n_f = open("${binFilename}", "wb")`);

    const chunks = uint8ToBase64Chunks(binBytes, 384);
    for (let i = 0; i < chunks.length; i++) {
      await execRaw(`_f.write(ubinascii.a2b_base64("${chunks[i]}"))`);
      const pct = Math.round(12 + ((i + 1) / Math.max(1, chunks.length)) * (playerPyCode ? 68 : 83));
      onProgress(pct);
    }
    await execRaw(`_f.close()`);
    onLog(`Saved "${binFilename}" to board flash!`);

    // Optionally upload player script as main.py (or dispforge_player.py)
    if (playerPyCode) {
      const targetPy = autoRunMain ? 'main.py' : 'dispforge_player.py';
      onLog(`Writing "${targetPy}"...`);
      const pyBytes = encoder.encode(playerPyCode);
      const pyChunks = uint8ToBase64Chunks(pyBytes, 384);
      await execRaw(`_f = open("${targetPy}", "wb")`);
      for (let i = 0; i < pyChunks.length; i++) {
        await execRaw(`_f.write(ubinascii.a2b_base64("${pyChunks[i]}"))`);
        onProgress(Math.round(80 + ((i + 1) / Math.max(1, pyChunks.length)) * 16));
      }
      await execRaw(`_f.close()`);
      onLog(`Saved "${targetPy}"!`);
    }

    // Exit Raw REPL & soft reboot
    await writeStr('\x02'); // Ctrl+B normal REPL
    await sleep(80);
    if (autoRunMain) {
      onLog('Soft-rebooting board to play animation...');
      await writeStr('\x04'); // Ctrl+D soft reset
    }
    onProgress(100);
    onLog('Upload complete! Your MicroPython board is ready.');
  } finally {
    reading = false;
    try {
      await reader.cancel();
    } catch {
      // ignore
    }
    try {
      reader.releaseLock();
      writer.releaseLock();
    } catch {
      // ignore
    }
    await readPump;
    try {
      await port.close();
    } catch {
      // ignore
    }
  }
}

// ============================================================
// 3. Universal USB Serial Upload to DispForge Receiver Sketch
//    Protocol: 'D','F','U','S' + uint32 len(LE) + uint8 nameLen + name + payload
// ============================================================

export async function uploadDispForgeUsbSerial(
  binBytes: Uint8Array,
  filename: string,
  baudRate: number,
  onLog: LogFn,
  onProgress: ProgressFn
): Promise<void> {
  if (!isWebSerialSupported()) {
    throw new Error('Web Serial API is not supported in this browser. Please use Chrome, Edge, or Opera.');
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navSerial = (navigator as any).serial;
  onLog(`Select your board USB port (${baudRate} baud)...`);
  const port = await navSerial.requestPort();

  await port.open({ baudRate });
  const writer = port.writable.getWriter();
  const reader = port.readable.getReader();
  const decoder = new TextDecoder();
  let keepReading = true;

  const readLoop = (async () => {
    try {
      while (keepReading) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          const txt = decoder.decode(value).trim();
          if (txt) onLog(`[BOARD] ${txt}`);
        }
      }
    } catch {
      // closed
    }
  })();

  try {
    onProgress(5);
    onLog('Waiting 1.2s for board USB serial ready...');
    await sleep(1200);

    const nameBytes = new TextEncoder().encode(filename.slice(0, 60));
    const header = new Uint8Array(9 + nameBytes.length);
    const dv = new DataView(header.buffer);
    header[0] = 0x44; // D
    header[1] = 0x46; // F
    header[2] = 0x55; // U
    header[3] = 0x53; // S
    dv.setUint32(4, binBytes.length, true);
    header[8] = nameBytes.length;
    header.set(nameBytes, 9);

    onLog(`Sending DFUS packet: ${filename} (${binBytes.length} bytes)...`);
    await writer.write(header);
    await sleep(40);

    const chunkSize = 512;
    for (let offset = 0; offset < binBytes.length; offset += chunkSize) {
      const slice = binBytes.subarray(offset, Math.min(offset + chunkSize, binBytes.length));
      await writer.write(slice);
      onProgress(Math.round(10 + ((offset + slice.length) / Math.max(1, binBytes.length)) * 88));
      await sleep(12);
    }

    onLog('Waiting for board confirmation...');
    await sleep(500);
    onProgress(100);
    onLog('Transfer finished! Animation sent over USB.');
  } finally {
    keepReading = false;
    try {
      await reader.cancel();
    } catch {
      // ignore
    }
    try {
      reader.releaseLock();
      writer.releaseLock();
    } catch {
      // ignore
    }
    await readLoop;
    try {
      await port.close();
    } catch {
      // ignore
    }
  }
}

// ============================================================
// 4. Wi-Fi / Internet HTTP OTA Animation Push (ESP32 / ESP8266 / Pico W)
// ============================================================

export interface WifiDeviceInfo {
  ok: boolean;
  board?: string;
  display?: string;
  freeBytes?: number;
  rawText?: string;
}

export function normalizeBaseUrl(rawUrl: string): string {
  let clean = rawUrl.trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (!/^https?:\/\//i.test(clean)) {
    clean = `http://${clean}`;
  }
  return clean;
}

export async function testWifiDevice(
  rawUrl: string,
  token?: string
): Promise<WifiDeviceInfo> {
  const base = normalizeBaseUrl(rawUrl);
  if (!base) throw new Error('Enter device IP or URL (e.g. http://192.168.1.45)');

  const headers: Record<string, string> = {};
  if (token?.trim()) headers['X-DispForge-Token'] = token.trim();

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${base}/api/info`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
    try {
      const json = JSON.parse(text);
      return {
        ok: true,
        board: json.board || 'DispForge Receiver',
        display: json.display || '',
        freeBytes: typeof json.freeBytes === 'number' ? json.freeBytes : undefined,
        rawText: text,
      };
    } catch {
      return { ok: true, rawText: text };
    }
  } finally {
    window.clearTimeout(timeout);
  }
}

export function uploadOverWifiHttp(
  rawUrl: string,
  binBytes: Uint8Array,
  filename: string,
  token: string,
  onLog: LogFn,
  onProgress: ProgressFn
): Promise<string> {
  const base = normalizeBaseUrl(rawUrl);
  if (!base) {
    return Promise.reject(new Error('Enter device IP or URL (e.g. http://192.168.1.45)'));
  }

  return new Promise((resolve, reject) => {
    const url = `${base}/api/upload?file=${encodeURIComponent(filename)}`;
    onLog(`Uploading ${filename} (${binBytes.length} bytes) to ${url}...`);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    if (token.trim()) {
      xhr.setRequestHeader('X-DispForge-Token', token.trim());
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.round((ev.loaded / ev.total) * 95));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        onLog(`Success! Board responded: ${xhr.responseText || 'OK'}`);
        resolve(xhr.responseText || 'OK');
      } else {
        reject(new Error(`HTTP ${xhr.status}: ${xhr.responseText || xhr.statusText}`));
      }
    };

    xhr.onerror = () => {
      const isMixed =
        typeof window !== 'undefined' &&
        window.location.protocol === 'https:' &&
        base.startsWith('http://');
      reject(
        new Error(
          isMixed
            ? 'Blocked by browser Mixed Content (HTTPS page → HTTP local IP). Use an HTTPS tunnel (Cloudflare Tunnel / ngrok), allow insecure content in Chrome site settings, or open DispForge locally.'
            : 'Network error reaching device. Check Wi-Fi IP, firewall, and Receiver firmware.'
        )
      );
    };

    const copy = new Uint8Array(binBytes.length);
    copy.set(binBytes);
    xhr.send(new Blob([copy.buffer], { type: 'application/octet-stream' }));
  });
}
