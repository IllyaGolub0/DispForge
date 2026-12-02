import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FileCode2,
  FolderOpen,
  Globe,
  Loader2,
  Terminal,
  Trash2,
  Upload,
  Usb,
  Wifi,
} from 'lucide-react';
import {
  BoardConfig,
  BoardPins,
  DisplayConfig,
  DisplayInterface,
  FrameData,
  Language,
} from '../types/studio';
import { getDefaultBitLayout, toCodeIdentifier } from '../engine/codeGenerator';
import { BinCompressionMode, buildBinaryExport } from '../engine/binExporter';
import {
  flashEspOverUsb,
  isWebSerialSupported,
  testWifiDevice,
  uploadDispForgeUsbSerial,
  uploadMicroPythonUsb,
  uploadOverWifiHttp,
} from '../engine/boardFlasher';
import { generateWifiReceiverSketch } from '../engine/receiverSketches';

interface FlashViewProps {
  lang: Language;
  projectName: string;
  frames: FrameData[];
  fps: number;
  display: DisplayConfig;
  board: BoardConfig;
  pins: BoardPins;
  interfaceType: DisplayInterface;
}

type FlashMethod = 'wifi' | 'micropython_usb' | 'usb_serial' | 'esp_esptool';

const WIFI_URL_KEY = 'dispforge_wifi_url_v1';

export const FlashView: React.FC<FlashViewProps> = ({
  lang,
  projectName,
  frames,
  fps,
  display,
  board,
  pins,
  interfaceType,
}) => {
  const uk = lang === 'uk';
  const serialSupported = isWebSerialSupported();

  const [method, setMethod] = useState<FlashMethod>(() =>
    board.id === 'rpi-pico' ? 'micropython_usb' : 'wifi'
  );
  const [compression, setCompression] = useState<BinCompressionMode>('delta_rle');
  const [isBusy, setIsBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusOk, setStatusOk] = useState<string | null>(null);
  const [statusErr, setStatusErr] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([
    uk
      ? 'Готово до підключення. Оберіть спосіб прошивки ліворуч.'
      : 'Ready to connect. Choose an upload method on the left.',
  ]);

  // Wi-Fi settings
  const [wifiUrl, setWifiUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(WIFI_URL_KEY) || 'http://192.168.1.45';
    } catch {
      return 'http://192.168.1.45';
    }
  });
  const [wifiToken, setWifiToken] = useState('');
  const [wifiTestInfo, setWifiTestInfo] = useState<string | null>(null);
  const [showReceiverCode, setShowReceiverCode] = useState(false);
  const [copiedSketch, setCopiedSketch] = useState(false);

  // MicroPython USB settings
  const [mpyIncludePlayer, setMpyIncludePlayer] = useState(true);
  const [mpyAutoRun, setMpyAutoRun] = useState(true);

  // USB Serial Receiver settings
  const [usbBaud, setUsbBaud] = useState(115200);

  // ESP esptool-js settings
  const [espSource, setEspSource] = useState<'anim_bin' | 'custom_firmware'>('custom_firmware');
  const [espAddressHex, setEspAddressHex] = useState('0x10000');
  const [espBaud, setEspBaud] = useState(460800);
  const [espEraseAll, setEspEraseAll] = useState(false);
  const [customFwFile, setCustomFwFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const fwInputRef = useRef<HTMLInputElement | null>(null);

  const bitLayout = useMemo(
    () => getDefaultBitLayout(display.colorMode, board.defaultFramework),
    [display.colorMode, board.defaultFramework]
  );

  const binExport = useMemo(
    () =>
      buildBinaryExport(frames, fps, display, board, pins, interfaceType, {
        bitLayout,
        container: 'dfan',
        compression,
        playerTarget: 'micropython_fs',
        fileName: toCodeIdentifier(projectName),
        invertOutputBits: false,
        loopAnimation: true,
      }),
    [frames, fps, display, board, pins, interfaceType, bitLayout, compression, projectName]
  );

  const receiverSketch = useMemo(
    () => generateWifiReceiverSketch(display, board, pins, bitLayout),
    [display, board, pins, bitLayout]
  );

  const appendLog = (msg: string) => {
    const time = new Date().toLocaleTimeString([], { hour12: false });
    setLogs((prev) => [...prev.slice(-120), `[${time}] ${msg}`]);
  };

  const resetRunState = () => {
    setStatusOk(null);
    setStatusErr(null);
    setProgress(0);
  };

  const fmtBytes = (b: number) =>
    b >= 1024 * 1024
      ? `${(b / (1024 * 1024)).toFixed(2)} MB`
      : b >= 1024
        ? `${(b / 1024).toFixed(1)} KB`
        : `${b} B`;

  // Action: Test Wi-Fi Device
  const handleTestWifi = async () => {
    resetRunState();
    setWifiTestInfo(null);
    setIsBusy(true);
    try {
      localStorage.setItem(WIFI_URL_KEY, wifiUrl);
    } catch {
      // ignore
    }
    appendLog(`Checking ${wifiUrl}/api/info ...`);
    try {
      const info = await testWifiDevice(wifiUrl, wifiToken);
      const summary = `${info.board || 'Device'} ${info.display ? `(${info.display})` : ''}`.trim();
      setWifiTestInfo(summary);
      setStatusOk(uk ? `Підключено: ${summary}` : `Connected: ${summary}`);
      appendLog(`Online: ${summary}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusErr(msg);
      appendLog(`ERROR: ${msg}`);
    } finally {
      setIsBusy(false);
    }
  };

  // Action: Upload Animation over Wi-Fi / Internet
  const handleWifiUpload = async () => {
    resetRunState();
    setIsBusy(true);
    try {
      localStorage.setItem(WIFI_URL_KEY, wifiUrl);
    } catch {
      // ignore
    }
    try {
      const reply = await uploadOverWifiHttp(
        wifiUrl,
        binExport.bytes,
        binExport.binFilename,
        wifiToken,
        appendLog,
        setProgress
      );
      setStatusOk(
        uk
          ? `Успішно надіслано ${binExport.binFilename} (${fmtBytes(binExport.bytes.length)})! Відповідь: ${reply}`
          : `Sent ${binExport.binFilename} (${fmtBytes(binExport.bytes.length)})! Board: ${reply}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusErr(msg);
      appendLog(`ERROR: ${msg}`);
    } finally {
      setIsBusy(false);
    }
  };

  // Action: MicroPython Direct USB Upload
  const handleMicroPythonUpload = async () => {
    resetRunState();
    setIsBusy(true);
    try {
      await uploadMicroPythonUsb(
        binExport.bytes,
        binExport.binFilename,
        mpyIncludePlayer ? binExport.playerCode : null,
        mpyAutoRun,
        appendLog,
        setProgress
      );
      setStatusOk(
        uk
          ? `Записано ${binExport.binFilename} на MicroPython плату по USB!`
          : `Uploaded ${binExport.binFilename} to MicroPython board over USB!`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusErr(msg);
      appendLog(`ERROR: ${msg}`);
    } finally {
      setIsBusy(false);
    }
  };

  // Action: USB Serial Receiver Upload
  const handleUsbSerialUpload = async () => {
    resetRunState();
    setIsBusy(true);
    try {
      await uploadDispForgeUsbSerial(
        binExport.bytes,
        binExport.binFilename,
        usbBaud,
        appendLog,
        setProgress
      );
      setStatusOk(
        uk
          ? `Анімацію ${binExport.binFilename} передано на плату по USB!`
          : `Animation ${binExport.binFilename} sent to board over USB!`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusErr(msg);
      appendLog(`ERROR: ${msg}`);
    } finally {
      setIsBusy(false);
    }
  };

  // Action: ESP32 / ESP8266 Direct esptool-js Flash
  const handleEspFlash = async () => {
    resetRunState();
    const addr = parseInt(espAddressHex.trim(), 16);
    if (!Number.isFinite(addr) || addr < 0) {
      setStatusErr(uk ? 'Некоректна hex-адреса Flash (напр. 0x10000)' : 'Invalid hex flash address (e.g. 0x10000)');
      return;
    }

    const targetBytes =
      espSource === 'anim_bin' ? binExport.bytes : customFwFile?.bytes ?? null;
    const targetName =
      espSource === 'anim_bin' ? binExport.binFilename : customFwFile?.name ?? '';

    if (!targetBytes) {
      setStatusErr(
        uk
          ? 'Оберіть .bin файл прошивки або перемкніть на «Поточна анімація .BIN».'
          : 'Select a firmware .bin file or switch to "Current Animation .BIN".'
      );
      return;
    }

    setIsBusy(true);
    try {
      await flashEspOverUsb(
        [{ data: targetBytes, address: addr, label: targetName }],
        espBaud,
        espEraseAll,
        appendLog,
        setProgress
      );
      setStatusOk(
        uk
          ? `Прошито ${targetName} за адресою 0x${addr.toString(16).toUpperCase()}!`
          : `Flashed ${targetName} at 0x${addr.toString(16).toUpperCase()}!`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusErr(msg);
      appendLog(`ERROR: ${msg}`);
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopySketch = async () => {
    try {
      await navigator.clipboard.writeText(receiverSketch.code);
      setCopiedSketch(true);
      setTimeout(() => setCopiedSketch(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownloadSketch = () => {
    const blob = new Blob([receiverSketch.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = receiverSketch.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const methodCards: Array<{
    id: FlashMethod;
    title: string;
    sub: string;
    badge: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'wifi',
      title: uk ? 'Wi-Fi / Інтернет (OTA)' : 'Wi-Fi / Internet (OTA)',
      sub: uk ? 'Бездротова передача на ESP32 / ESP8266' : 'Wireless push to ESP32 / ESP8266',
      badge: 'HTTP',
      icon: <Wifi className="w-4 h-4" />,
    },
    {
      id: 'micropython_usb',
      title: uk ? 'USB → MicroPython' : 'USB → MicroPython',
      sub: uk ? 'Прямий запис у Pico / ESP32 без програм' : 'Direct upload to Pico / ESP32 via REPL',
      badge: 'USB',
      icon: <Usb className="w-4 h-4" />,
    },
    {
      id: 'usb_serial',
      title: uk ? 'USB → Приймач (Serial)' : 'USB → Serial Receiver',
      sub: uk ? 'Передача .BIN по кабелю на Arduino / ESP' : 'Stream .BIN over USB to Receiver sketch',
      badge: 'USB',
      icon: <Upload className="w-4 h-4" />,
    },
    {
      id: 'esp_esptool',
      title: uk ? 'USB → ESP32 / ESP8266 Flash' : 'USB → ESP32 / ESP8266 Flash',
      sub: uk ? 'Пряма прошивка .bin через esptool-js' : 'Direct ROM bootloader flasher (esptool-js)',
      badge: 'ESPTOOL',
      icon: <Cpu className="w-4 h-4" />,
    },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row bg-[#f4f5f7] dark:bg-[#181a1f] overflow-hidden">
      {/* LEFT SIDEBAR: Method Selector + Current Animation Payload */}
      <aside className="w-full lg:w-[340px] xl:w-[360px] shrink-0 bg-white dark:bg-[#1f2228] border-b lg:border-b-0 lg:border-r border-gray-200 dark:border-[#2e323b] overflow-y-auto p-5 space-y-5">
        <div>
          <h2 className="text-sm font-bold text-gray-900 dark:text-white">
            {uk ? 'Спосіб прошивки плати' : 'Upload / Flash Method'}
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            {uk
              ? 'Надсилайте анімацію напряму з браузера по USB або через Wi-Fi / Інтернет'
              : 'Send animations straight from your browser via USB or over Wi-Fi / Internet'}
          </p>
        </div>

        <div className="space-y-2">
          {methodCards.map((card) => {
            const active = method === card.id;
            return (
              <button
                key={card.id}
                onClick={() => {
                  setMethod(card.id);
                  resetRunState();
                }}
                className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/35 border-blue-500 ring-1 ring-blue-500/20'
                    : 'bg-gray-50 dark:bg-[#252932] hover:bg-gray-100 dark:hover:bg-[#2c313c] border-gray-200 dark:border-[#343945]'
                }`}
              >
                <div
                  className={`p-2 rounded-lg shrink-0 ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'bg-white dark:bg-[#1a1d23] text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-[#343945]'
                  }`}
                >
                  {card.icon}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-gray-900 dark:text-white truncate">
                      {card.title}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white dark:bg-[#17191e] border border-gray-200 dark:border-[#343945] text-gray-500 dark:text-gray-400 shrink-0">
                      {card.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 leading-snug">
                    {card.sub}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Animation Payload Summary */}
        <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-[#242830] border border-gray-200 dark:border-[#323742] space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-gray-800 dark:text-gray-100">
              {uk ? 'Файл для відправки' : 'Animation Payload'}
            </span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
              {fmtBytes(binExport.bytes.length)}
            </span>
          </div>
          <div className="text-[11px] font-mono text-gray-500 dark:text-gray-400">
            {binExport.binFilename} • {frames.length}f • {display.width}×{display.height}
          </div>
          <div className="grid grid-cols-3 gap-1 pt-1">
            {(
              [
                ['delta_rle', 'Delta+RLE'],
                ['rle', 'RLE'],
                ['raw', 'RAW'],
              ] as Array<[BinCompressionMode, string]>
            ).map(([c, lbl]) => (
              <button
                key={c}
                onClick={() => setCompression(c)}
                className={`py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                  compression === c
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-[#1a1d23] border-gray-200 dark:border-[#343945] text-gray-600 dark:text-gray-300'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {!serialSupported && method !== 'wifi' && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {uk
                ? 'Цей браузер не підтримує Web Serial (USB). Для USB-прошивки відкрийте сайт у Chrome, Edge або Opera. Wi-Fi працює у всіх браузерах.'
                : 'Web Serial (USB) is not available in this browser. Open DispForge in Chrome, Edge, or Opera for USB flashing. Wi-Fi works in all browsers.'}
            </span>
          </div>
        )}
      </aside>

      {/* RIGHT WORKSPACE: Active Method Panel + Receiver Sketch + Live Console */}
      <div className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 space-y-4">
        {/* ================= METHOD 1: WI-FI / INTERNET ================= */}
        {method === 'wifi' && (
          <div className="bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-2xl p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Globe className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <div>
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                    {uk ? 'Бездротова передача по Wi-Fi або Інтернету' : 'Wireless Upload via Wi-Fi / Internet'}
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {uk
                      ? 'Вкажіть локальну IP-адресу ESP32/ESP8266 або HTTPS-адресу тунелю (Cloudflare Tunnel / ngrok)'
                      : 'Enter your ESP32/ESP8266 local IP or an HTTPS tunnel URL (Cloudflare Tunnel / ngrok)'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowReceiverCode((s) => !s)}
                className="px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-[#2a2f3a] hover:bg-gray-200 dark:hover:bg-[#353b48] text-xs font-semibold text-gray-800 dark:text-gray-100 flex items-center gap-1.5 cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>
                  {showReceiverCode
                    ? uk
                      ? 'Сховати скетч-приймач'
                      : 'Hide Receiver Sketch'
                    : uk
                      ? 'Скетч-приймач для плати (.ino)'
                      : 'Get Receiver Sketch (.ino)'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="sm:col-span-2 space-y-1">
                <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                  {uk ? 'IP-адреса або URL плати' : 'Board IP or Internet URL'}
                </span>
                <input
                  type="text"
                  value={wifiUrl}
                  onChange={(e) => setWifiUrl(e.target.value)}
                  placeholder={
                    uk
                      ? 'http://192.168.1.45 або https://my-esp.trycloudflare.com'
                      : 'http://192.168.1.45 or https://my-esp.trycloudflare.com'
                  }
                  className="w-full bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] focus:border-blue-500 rounded-xl px-3 py-2 text-xs font-mono text-gray-900 dark:text-white outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                  {uk ? 'Пароль / Token (опціонально)' : 'Token / Password (optional)'}
                </span>
                <input
                  type="password"
                  value={wifiToken}
                  onChange={(e) => setWifiToken(e.target.value)}
                  placeholder={uk ? 'Необовʼязково' : 'Optional'}
                  className="w-full bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] focus:border-blue-500 rounded-xl px-3 py-2 text-xs font-mono text-gray-900 dark:text-white outline-none"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                onClick={handleTestWifi}
                disabled={isBusy}
                className="px-4 py-2.5 rounded-xl bg-gray-100 dark:bg-[#2a2f3a] hover:bg-gray-200 dark:hover:bg-[#353b48] text-xs font-semibold text-gray-800 dark:text-gray-100 disabled:opacity-40 cursor-pointer"
              >
                {uk ? 'Перевірити зʼєднання' : 'Test Connection'}
              </button>
              <button
                onClick={handleWifiUpload}
                disabled={isBusy}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 disabled:opacity-40 cursor-pointer"
              >
                {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wifi className="w-4 h-4" />}
                <span>
                  {uk
                    ? `Надіслати на плату (${fmtBytes(binExport.bytes.length)})`
                    : `Send to Board (${fmtBytes(binExport.bytes.length)})`}
                </span>
              </button>
              {wifiTestInfo && (
                <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                  ● {wifiTestInfo}
                </span>
              )}
            </div>

            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              {uk
                ? 'Порада: якщо сайт відкрито по HTTPS (GitHub Pages), браузер блокує локальні HTTP IP через Mixed Content — використовуйте HTTPS-тунель (Cloudflare Tunnel / ngrok), дозвольте локальний HTTP у налаштуваннях сайту або запустіть DispForge локально.'
                : 'Tip: When opened over HTTPS (GitHub Pages), browsers block plain HTTP LAN IPs due to Mixed Content. Use an HTTPS tunnel (Cloudflare Tunnel / ngrok), allow insecure content for this site, or run DispForge locally.'}
            </p>
          </div>
        )}

        {/* ================= METHOD 2: MICROPYTHON USB ================= */}
        {method === 'micropython_usb' && (
          <div className="bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-2xl p-5 space-y-4 shadow-sm">
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                {uk
                  ? 'Пряма USB-прошивка на MicroPython (Raspberry Pi Pico / ESP32 / ESP8266)'
                  : 'Direct USB Upload to MicroPython (Raspberry Pi Pico / ESP32 / ESP8266)'}
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {uk
                  ? 'Працює напряму по USB-кабелю через MicroPython Raw REPL — додаткові програми чи Thonny не потрібні! Закрийте Thonny/Serial Monitor перед підключенням.'
                  : 'Writes straight over USB using MicroPython Raw REPL — no Thonny or extra firmware needed! Close Thonny or any Serial Monitor before connecting.'}
              </p>
            </div>

            <div className="space-y-2 text-xs text-gray-700 dark:text-gray-200">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mpyIncludePlayer}
                  onChange={(e) => setMpyIncludePlayer(e.target.checked)}
                  className="accent-blue-600"
                />
                <span>
                  {uk
                    ? `Також записати скрипт плеєра (${mpyAutoRun ? 'main.py' : 'dispforge_player.py'})`
                    : `Also upload Python player script (${mpyAutoRun ? 'main.py' : 'dispforge_player.py'})`}
                </span>
              </label>
              {mpyIncludePlayer && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mpyAutoRun}
                    onChange={(e) => setMpyAutoRun(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>
                    {uk
                      ? 'Записати як main.py і перезапустити плату після завантаження'
                      : 'Save as main.py and soft-reboot board immediately after upload'}
                  </span>
                </label>
              )}
            </div>

            <button
              onClick={handleMicroPythonUpload}
              disabled={isBusy || !serialSupported}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 disabled:opacity-40 cursor-pointer"
            >
              {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Usb className="w-4 h-4" />}
              <span>
                {uk
                  ? `Підключити USB і записати (${fmtBytes(binExport.bytes.length)})`
                  : `Connect USB & Upload (${fmtBytes(binExport.bytes.length)})`}
              </span>
            </button>
          </div>
        )}

        {/* ================= METHOD 3: USB SERIAL RECEIVER ================= */}
        {method === 'usb_serial' && (
          <div className="bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-2xl p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                  {uk
                    ? 'Передача .BIN по USB на універсальний скетч-приймач'
                    : 'Send .BIN over USB to DispForge Receiver Sketch'}
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  {uk
                    ? 'Прошийте наш скетч-приймач на ESP32 / ESP8266 один раз — і далі оновлюйте анімацію по USB-кабелю за секунду без Arduino IDE.'
                    : 'Flash our Receiver sketch to your ESP32 / ESP8266 once — then push new animations over USB in 1 second without recompiling.'}
                </p>
              </div>
              <button
                onClick={() => setShowReceiverCode((s) => !s)}
                className="px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-[#2a2f3a] hover:bg-gray-200 dark:hover:bg-[#353b48] text-xs font-semibold text-gray-800 dark:text-gray-100 flex items-center gap-1.5 cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{uk ? 'Скетч-приймач (.ino)' : 'Receiver Sketch (.ino)'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <label className="space-y-1">
                <span className="text-xs text-gray-600 dark:text-gray-300">Baud Rate</span>
                <select
                  value={usbBaud}
                  onChange={(e) => setUsbBaud(Number(e.target.value))}
                  className="bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] rounded-xl px-3 py-2 text-xs font-mono text-gray-900 dark:text-white"
                >
                  <option value={115200}>115200</option>
                  <option value={230400}>230400</option>
                  <option value={460800}>460800</option>
                  <option value={921600}>921600</option>
                </select>
              </label>

              <button
                onClick={handleUsbSerialUpload}
                disabled={isBusy || !serialSupported}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 disabled:opacity-40 cursor-pointer"
              >
                {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Usb className="w-4 h-4" />}
                <span>
                  {uk
                    ? `Підключити USB і надіслати (${fmtBytes(binExport.bytes.length)})`
                    : `Connect USB & Send (${fmtBytes(binExport.bytes.length)})`}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* ================= METHOD 4: ESP32 / ESP8266 RAW FLASHER (esptool-js) ================= */}
        {method === 'esp_esptool' && (
          <div className="bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-2xl p-5 space-y-4 shadow-sm">
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                {uk
                  ? 'Прямий USB-прошивальник ESP32 / ESP32-S3 / ESP32-C3 / ESP8266 (esptool-js)'
                  : 'Direct ESP32 / ESP32-S3 / ESP32-C3 / ESP8266 Bootloader Flasher (esptool-js)'}
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {uk
                  ? 'Записує будь-яку скомпільовану прошивку (.bin) або файл анімації прямо у Flash-памʼять чипа через Web Serial.'
                  : 'Flashes any compiled firmware .bin image or animation data straight to chip Flash over Web Serial.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                onClick={() => {
                  setEspSource('custom_firmware');
                  setEspAddressHex('0x10000');
                }}
                className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                  espSource === 'custom_firmware'
                    ? 'bg-blue-50 dark:bg-blue-950/35 border-blue-500 text-blue-900 dark:text-blue-200 font-semibold'
                    : 'bg-gray-50 dark:bg-[#252932] border-gray-200 dark:border-[#343945] text-gray-700 dark:text-gray-300'
                }`}
              >
                {uk ? 'Прошити готовий файл прошивки (.bin)' : 'Flash a compiled firmware file (.bin)'}
              </button>
              <button
                onClick={() => {
                  setEspSource('anim_bin');
                  setEspAddressHex('0x290000');
                }}
                className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                  espSource === 'anim_bin'
                    ? 'bg-blue-50 dark:bg-blue-950/35 border-blue-500 text-blue-900 dark:text-blue-200 font-semibold'
                    : 'bg-gray-50 dark:bg-[#252932] border-gray-200 dark:border-[#343945] text-gray-700 dark:text-gray-300'
                }`}
              >
                {uk
                  ? `Прошити поточну анімацію (${binExport.binFilename})`
                  : `Flash current animation (${binExport.binFilename})`}
              </button>
            </div>

            {espSource === 'custom_firmware' && (
              <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-gray-50 dark:bg-[#17191e] border border-gray-200 dark:border-[#343945]">
                <input
                  ref={fwInputRef}
                  type="file"
                  accept=".bin"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const arr = new Uint8Array(await f.arrayBuffer());
                    setCustomFwFile({ name: f.name, bytes: arr });
                  }}
                />
                <button
                  onClick={() => fwInputRef.current?.click()}
                  className="px-3.5 py-1.5 rounded-lg bg-white dark:bg-[#272b34] border border-gray-300 dark:border-[#383e4b] text-xs font-semibold text-gray-800 dark:text-gray-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>{uk ? 'Обрати .bin файл' : 'Choose .bin file'}</span>
                </button>
                <span className="text-xs font-mono text-gray-600 dark:text-gray-300">
                  {customFwFile
                    ? `${customFwFile.name} (${fmtBytes(customFwFile.bytes.length)})`
                    : uk
                      ? 'Файл не обрано (напр. firmware.bin або MicroPython.bin)'
                      : 'No file selected (e.g. firmware.bin or MicroPython.bin)'}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-end gap-3">
              <label className="space-y-1">
                <span className="text-xs text-gray-600 dark:text-gray-300">
                  {uk ? 'Адреса Flash (Hex)' : 'Flash Address (Hex)'}
                </span>
                <input
                  type="text"
                  value={espAddressHex}
                  onChange={(e) => setEspAddressHex(e.target.value)}
                  className="w-32 bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] rounded-xl px-3 py-2 text-xs font-mono text-gray-900 dark:text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="text-xs text-gray-600 dark:text-gray-300">Baud Rate</span>
                <select
                  value={espBaud}
                  onChange={(e) => setEspBaud(Number(e.target.value))}
                  className="bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] rounded-xl px-3 py-2 text-xs font-mono text-gray-900 dark:text-white"
                >
                  <option value={115200}>115200</option>
                  <option value={460800}>460800</option>
                  <option value={921600}>921600</option>
                </select>
              </label>

              <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200 pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={espEraseAll}
                  onChange={(e) => setEspEraseAll(e.target.checked)}
                  className="accent-red-600"
                />
                <span>{uk ? 'Очистити всю Flash' : 'Erase all flash'}</span>
              </label>

              <button
                onClick={handleEspFlash}
                disabled={isBusy || !serialSupported}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 disabled:opacity-40 cursor-pointer ml-auto"
              >
                {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cpu className="w-4 h-4" />}
                <span>{uk ? 'Підключити USB і прошити' : 'Connect USB & Flash'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Progress & Status Feedback */}
        {(isBusy || progress > 0 || statusOk || statusErr) && (
          <div className="bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-2xl p-4 space-y-2.5">
            {(isBusy || progress > 0) && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-mono text-gray-600 dark:text-gray-300">
                  <span>{isBusy ? (uk ? 'Завантаження...' : 'Uploading...') : (uk ? 'Завершено' : 'Finished')}</span>
                  <span>{progress}%</span>
                </div>
                <div className="h-2 rounded-full bg-gray-100 dark:bg-[#17191e] overflow-hidden">
                  <div
                    className="h-full bg-blue-600 rounded-full transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            {statusOk && (
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{statusOk}</span>
              </div>
            )}

            {statusErr && (
              <div className="flex items-start gap-2 text-xs font-medium text-red-600 dark:text-red-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{statusErr}</span>
              </div>
            )}
          </div>
        )}

        {/* Optional One-Time Wi-Fi + USB Receiver Firmware Sketch */}
        {showReceiverCode && (method === 'wifi' || method === 'usb_serial') && (
          <div className="bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-2xl overflow-hidden shadow-sm">
            <div className="px-4 py-2.5 border-b border-gray-200 dark:border-[#2e323b] flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-mono font-semibold text-gray-900 dark:text-white">
                {receiverSketch.filename}
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleCopySketch}
                  className="px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-[#2a2f3a] hover:bg-gray-200 dark:hover:bg-[#353b48] text-xs font-semibold text-gray-800 dark:text-gray-100 flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedSketch ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSketch ? (uk ? 'Скопійовано!' : 'Copied!') : uk ? 'Копіювати' : 'Copy'}</span>
                </button>
                <button
                  onClick={handleDownloadSketch}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{uk ? 'Завантажити .ino' : 'Download .ino'}</span>
                </button>
              </div>
            </div>
            <pre className="max-h-[280px] overflow-auto p-4 bg-[#161920] text-[#e5e9f0] text-xs font-mono leading-relaxed select-text">
              <code>{receiverSketch.code}</code>
            </pre>
          </div>
        )}

        {/* Live Console Log */}
        <div className="bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-2xl overflow-hidden shadow-sm flex flex-col">
          <div className="px-4 py-2.5 border-b border-gray-200 dark:border-[#2e323b] flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-800 dark:text-gray-100 flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5 text-gray-500" />
              <span>{uk ? 'Журнал прошивки (Консоль)' : 'Upload & Flash Console'}</span>
            </span>
            <button
              onClick={() => setLogs([])}
              className="text-xs text-gray-500 hover:text-gray-900 dark:hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{uk ? 'Очистити' : 'Clear'}</span>
            </button>
          </div>
          <div className="h-[210px] overflow-y-auto p-3.5 bg-[#12151b] font-mono text-[11.5px] text-gray-300 space-y-1 select-text">
            {logs.length === 0 ? (
              <div className="text-gray-600">—</div>
            ) : (
              logs.map((line, i) => (
                <div
                  key={i}
                  className={
                    line.includes('ERROR')
                      ? 'text-red-400'
                      : line.includes('Done!') || line.includes('Success!') || line.includes('complete!')
                        ? 'text-emerald-400'
                        : 'text-gray-300'
                  }
                >
                  {line}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
