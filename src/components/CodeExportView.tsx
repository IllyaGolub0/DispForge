import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileArchive,
  FileJson,
  Film,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
} from 'lucide-react';
import {
  BitLayout,
  BoardConfig,
  BoardPins,
  DisplayConfig,
  DisplayInterface,
  ExportConfig,
  FrameData,
  FrameworkId,
  Language,
} from '../types/studio';
import { BOARD_PRESETS } from '../data/boards';
import { generateCode, getDefaultBitLayout, toCodeIdentifier } from '../engine/codeGenerator';
import {
  BinCompressionMode,
  BinContainerMode,
  BinPlayerTarget,
  buildBinaryExport,
} from '../engine/binExporter';
import { encodeAnimatedGif } from '../engine/gifCodec';
import { buildMappedDisplayCanvas } from '../engine/hardwareRenderer';
import { getTranslations } from '../i18n/translations';

interface CodeExportViewProps {
  lang: Language;
  projectName: string;
  frames: FrameData[];
  currentFrameIndex: number;
  fps: number;
  display: DisplayConfig;
  board: BoardConfig;
  onSelectBoard: (b: BoardConfig) => void;
  customFlashKB: number | null;
  setCustomFlashKB: (kb: number | null) => void;
  interfaceType: DisplayInterface;
  setInterfaceType: (iface: DisplayInterface) => void;
  pins: BoardPins;
  setPins: (pins: BoardPins) => void;
  onExportProjectJson: () => void;
  onImportProjectJson: (file: File) => void;
}

const FRAMEWORKS: Array<{ id: FrameworkId; label: string; subUk: string; subEn: string }> = [
  { id: 'adafruit_gfx', label: 'Adafruit GFX', subUk: 'Arduino OLED/TFT', subEn: 'Arduino OLED/TFT' },
  { id: 'u8g2', label: 'U8g2', subUk: 'Монохром OLED', subEn: 'Monochrome OLED' },
  { id: 'tft_espi', label: 'TFT_eSPI', subUk: 'Швидкий ESP32 TFT', subEn: 'Fast ESP32 TFT' },
  { id: 'lvgl', label: 'LVGL v9', subUk: 'C інтерфейси', subEn: 'C UI Engine' },
  { id: 'micropython', label: 'MicroPython', subUk: 'Pico / ESP32', subEn: 'Pico / ESP32' },
  { id: 'circuitpython', label: 'CircuitPython', subUk: 'Python', subEn: 'Python' },
  { id: 'esp_idf_hal', label: 'ESP-IDF / STM32', subUk: 'Чистий C', subEn: 'Pure C' },
  { id: 'raw_c', label: 'Raw C Header', subUk: 'Файл .h', subEn: '.h Header' },
  { id: 'flipper_zero', label: 'Flipper Zero', subUk: 'Furi XBM', subEn: 'Furi XBM' },
];

const BIN_PLAYERS: Array<{ id: BinPlayerTarget; label: string; subUk: string; subEn: string }> = [
  { id: 'esp32_littlefs', label: 'ESP32 LittleFS', subUk: 'Вбудована Flash', subEn: 'Onboard Flash' },
  { id: 'arduino_sd', label: 'Arduino / SD', subUk: 'SD-карта (.ino)', subEn: 'SD Card (.ino)' },
  { id: 'micropython_fs', label: 'MicroPython', subUk: 'Pico / ESP (.py)', subEn: 'Pico / ESP (.py)' },
  { id: 'stm32_c', label: 'STM32 / ESP-IDF', subUk: 'Чистий C (.h)', subEn: 'Pure C (.h)' },
];

export const CodeExportView: React.FC<CodeExportViewProps> = ({
  lang,
  projectName,
  frames,
  currentFrameIndex,
  fps,
  display,
  board,
  onSelectBoard,
  customFlashKB,
  setCustomFlashKB,
  interfaceType,
  setInterfaceType,
  pins,
  setPins,
  onExportProjectJson,
  onImportProjectJson,
}) => {
  const t = getTranslations(lang);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [exportMode, setExportMode] = useState<'code' | 'bin'>('code');

  const [config, setConfig] = useState<ExportConfig>(() => {
    const fw = board.defaultFramework;
    return {
      framework: fw,
      interfaceType,
      bitLayout: getDefaultBitLayout(display.colorMode, fw),
      arrayName: toCodeIdentifier(projectName),
      useRleCompression: board.flashKB <= 64 && frames.length > 4,
      includeFullSketch: true,
      includeWiringComments: true,
      loopAnimation: true,
      invertOutputBits: false,
    };
  });

  // Binary .BIN state
  const [binContainer, setBinContainer] = useState<BinContainerMode>('dfan');
  const [binCompression, setBinCompression] = useState<BinCompressionMode>('delta_rle');
  const [binPlayerTarget, setBinPlayerTarget] = useState<BinPlayerTarget>(() =>
    board.id === 'rpi-pico'
      ? 'micropython_fs'
      : board.id === 'stm32-f411'
        ? 'stm32_c'
        : board.id.startsWith('arduino')
          ? 'arduino_sd'
          : 'esp32_littlefs'
  );

  const handleBoardChange = (b: BoardConfig) => {
    onSelectBoard(b);
    setConfig((prev) => ({
      ...prev,
      framework: b.defaultFramework,
      bitLayout: getDefaultBitLayout(display.colorMode, b.defaultFramework),
      useRleCompression: b.flashKB <= 64 && frames.length > 4 ? true : prev.useRleCompression,
    }));
    setBinPlayerTarget(
      b.id === 'rpi-pico'
        ? 'micropython_fs'
        : b.id === 'stm32-f411'
          ? 'stm32_c'
          : b.id.startsWith('arduino')
            ? 'arduino_sd'
            : 'esp32_littlefs'
    );
  };

  const handleSelectFramework = (fw: FrameworkId) => {
    setConfig((prev) => ({
      ...prev,
      framework: fw,
      bitLayout: getDefaultBitLayout(display.colorMode, fw),
    }));
  };

  const syncedConfig = useMemo<ExportConfig>(
    () => ({ ...config, interfaceType }),
    [config, interfaceType]
  );

  const codeResult = useMemo(
    () => generateCode(frames, fps, display, board, pins, syncedConfig),
    [frames, fps, display, board, pins, syncedConfig]
  );

  const binResult = useMemo(
    () =>
      buildBinaryExport(frames, fps, display, board, pins, interfaceType, {
        bitLayout: config.bitLayout,
        container: binContainer,
        compression: binCompression,
        playerTarget: binPlayerTarget,
        fileName: config.arrayName || projectName,
        invertOutputBits: config.invertOutputBits,
        loopAnimation: config.loopAnimation,
      }),
    [
      frames,
      fps,
      display,
      board,
      pins,
      interfaceType,
      config.bitLayout,
      config.arrayName,
      config.invertOutputBits,
      config.loopAnimation,
      binContainer,
      binCompression,
      binPlayerTarget,
      projectName,
    ]
  );

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const fmtBytes = (b: number) => {
    if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
    if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${b} B`;
  };

  const activeCodeText = exportMode === 'bin' ? binResult.playerCode : codeResult.code;
  const activeCodeFilename =
    exportMode === 'bin' ? binResult.playerFilename : codeResult.filename;
  const MAX_PREVIEW_CHARS = 65000;
  const isPreviewTruncated = activeCodeText.length > MAX_PREVIEW_CHARS;
  const displayedCodeText = isPreviewTruncated
    ? `${activeCodeText.slice(0, MAX_PREVIEW_CHARS)}\n\n// ... [${fmtBytes(activeCodeText.length)} total — use Copy or Download to get the full file, or switch to .BIN for 10–50x smaller size!]`
    : activeCodeText;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCodeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownloadCode = () => {
    triggerDownload(
      new Blob([activeCodeText], { type: 'text/plain;charset=utf-8' }),
      activeCodeFilename
    );
  };

  const handleDownloadBin = () => {
    const copy = new Uint8Array(binResult.bytes.length);
    copy.set(binResult.bytes);
    triggerDownload(new Blob([copy.buffer], { type: 'application/octet-stream' }), binResult.binFilename);
  };

  const handleExportGif = () => {
    const scale = display.width <= 128 ? 4 : display.width <= 240 ? 2 : 1;
    const mappedFrames = frames.map((f) => {
      const c = buildMappedDisplayCanvas(f.pixels, display);
      const ctx = c.getContext('2d')!;
      return {
        rgba: ctx.getImageData(0, 0, display.width, display.height).data,
        delayMs: f.durationMs ?? Math.round(1000 / Math.max(1, fps)),
      };
    });
    const gifBlob = encodeAnimatedGif(mappedFrames, display.width, display.height, scale);
    triggerDownload(gifBlob, `${config.arrayName || 'animation'}.gif`);
  };

  const handleExportSpritePng = () => {
    const cols = Math.min(frames.length, 8);
    const rows = Math.ceil(frames.length / cols);
    const sheet = document.createElement('canvas');
    sheet.width = cols * display.width;
    sheet.height = rows * display.height;
    const ctx = sheet.getContext('2d')!;
    frames.forEach((f, i) => {
      const mapped = buildMappedDisplayCanvas(f.pixels, display);
      ctx.drawImage(mapped, (i % cols) * display.width, Math.floor(i / cols) * display.height);
    });
    sheet.toBlob((b) => {
      if (b) triggerDownload(b, `${config.arrayName || 'spritesheet'}_${cols}x${rows}.png`);
    });
  };

  const handleExportFramePng = () => {
    const frame = frames[currentFrameIndex] ?? frames[0];
    const mapped = buildMappedDisplayCanvas(frame.pixels, display);
    mapped.toBlob((b) => {
      if (b) triggerDownload(b, `${config.arrayName || 'frame'}_${currentFrameIndex + 1}.png`);
    });
  };

  const effectiveFlashKB = customFlashKB ?? board.flashKB;
  const usedBytes =
    exportMode === 'bin'
      ? binResult.stats.selectedBytes
      : config.useRleCompression
        ? codeResult.stats.totalCompressedBytes
        : codeResult.stats.totalRawBytes;
  const flashPct = Math.min(100, (usedBytes / (effectiveFlashKB * 1024)) * 100);
  const overFlash = usedBytes >= effectiveFlashKB * 1024 * 0.85;

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row bg-[#f4f5f7] dark:bg-[#181a1f] overflow-hidden">
      {/* LEFT SIDEBAR: 3 Clear Numbered Steps */}
      <aside className="w-full lg:w-[410px] xl:w-[436px] shrink-0 bg-white dark:bg-[#1f2228] border-b lg:border-b-0 lg:border-r border-gray-200 dark:border-[#2e323b] overflow-y-auto p-5 space-y-6">
        {/* STEP 1: BOARD */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900 dark:text-white">{t.step1Board}</h2>
            <span className="text-xs font-mono text-gray-500 dark:text-gray-400">
              {board.voltage} • {effectiveFlashKB >= 1024 ? `${(effectiveFlashKB / 1024).toFixed(0)} MB` : `${effectiveFlashKB} KB`}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {BOARD_PRESETS.map((b) => {
              const selected = b.id === board.id;
              return (
                <button
                  key={b.id}
                  onClick={() => handleBoardChange(b)}
                  className={`text-left px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                    selected
                      ? 'bg-blue-50 dark:bg-blue-950/35 border-blue-500 text-blue-900 dark:text-blue-200'
                      : 'bg-gray-50 dark:bg-[#252932] hover:bg-gray-100 dark:hover:bg-[#2c313c] border-gray-200 dark:border-[#343945] text-gray-800 dark:text-gray-200'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{b.name}</div>
                  <div className="text-[10px] text-gray-500 dark:text-gray-400 flex justify-between mt-0.5">
                    <span className="truncate">{b.family}</span>
                    <span className="font-mono shrink-0 ml-1">
                      {b.flashKB >= 1024 ? `${b.flashKB / 1024}MB` : `${b.flashKB}KB`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Memory Budget Card */}
          <div
            className={`p-3 rounded-xl border space-y-2 ${
              overFlash
                ? 'bg-red-50 dark:bg-red-950/25 border-red-200 dark:border-red-900/50'
                : 'bg-gray-50 dark:bg-[#242830] border-gray-200 dark:border-[#323742]'
            }`}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-gray-800 dark:text-gray-100">{t.memoryBudget}</span>
              <span className="font-mono text-gray-600 dark:text-gray-300">
                {fmtBytes(usedBytes)} / {effectiveFlashKB} KB
              </span>
            </div>
            <div className="h-2 rounded-full bg-gray-200 dark:bg-[#17191e] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  overFlash ? 'bg-red-500' : flashPct > 65 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.max(3, flashPct)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400">
              <span>
                {t.rawSize}: <strong className="font-mono text-gray-800 dark:text-gray-200">{fmtBytes(codeResult.stats.totalRawBytes)}</strong>
              </span>
              <span>
                Delta .BIN: <strong className="font-mono text-emerald-600 dark:text-emerald-400">{fmtBytes(binResult.stats.deltaRleBytes)}</strong>
              </span>
            </div>
            <div className={`flex items-start gap-1.5 text-xs ${overFlash ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
              {overFlash ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="flex-1">
                <span>{overFlash ? t.flashWarning : t.fitsOk}</span>
                {overFlash && exportMode !== 'bin' && (
                  <button
                    onClick={() => setExportMode('bin')}
                    className="block mt-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {lang === 'uk'
                      ? `Перейти до компактного .BIN (${fmtBytes(binResult.stats.deltaRleBytes)}) →`
                      : `Switch to compact .BIN (${fmtBytes(binResult.stats.deltaRleBytes)}) →`}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-gray-600 dark:text-gray-300">
            <span>{t.customFlashLabel}</span>
            <input
              type="number"
              min={4}
              max={32768}
              value={effectiveFlashKB}
              onChange={(e) => setCustomFlashKB(Math.max(4, Number(e.target.value) || board.flashKB))}
              className="w-24 bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#343945] rounded-lg px-2.5 py-1 text-right font-mono text-gray-900 dark:text-white"
            />
          </div>
        </section>

        {/* STEP 2: WIRING & PINS */}
        <section className="space-y-3 pt-4 border-t border-gray-200 dark:border-[#2e323b]">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900 dark:text-white">{t.step2Wiring}</h2>
            <div className="flex bg-gray-100 dark:bg-[#17191e] p-0.5 rounded-lg">
              {(['i2c', 'spi', 'parallel'] as DisplayInterface[]).map((ifc) => (
                <button
                  key={ifc}
                  onClick={() => setInterfaceType(ifc)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono uppercase font-semibold cursor-pointer ${
                    interfaceType === ifc
                      ? 'bg-white dark:bg-[#2a2f3a] text-blue-600 dark:text-blue-400 shadow-sm'
                      : 'text-gray-500 dark:text-gray-400'
                  }`}
                >
                  {ifc}
                </button>
              ))}
            </div>
          </div>

          <p className="text-xs text-gray-500 dark:text-gray-400">{t.wiringTableNote}</p>

          <div className="rounded-xl border border-gray-200 dark:border-[#323742] overflow-hidden text-xs">
            <div className="grid grid-cols-2 bg-gray-50 dark:bg-[#252932] px-3 py-1.5 font-semibold text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-[#323742]">
              <span>{lang === 'uk' ? 'Контакт дисплея' : 'Display Pin'}</span>
              <span>
                {lang === 'uk'
                  ? `Пін плати (${board.name.split(' ')[0]})`
                  : `Board Pin (${board.name.split(' ')[0]})`}
              </span>
            </div>
            <div className="divide-y divide-gray-100 dark:divide-[#2b2f38]">
              <div className="grid grid-cols-2 items-center px-3 py-1.5 font-mono text-gray-600 dark:text-gray-300">
                <span>VCC / GND</span>
                <span>{board.voltage} / GND</span>
              </div>
              {(interfaceType === 'i2c'
                ? ([
                    ['sda', 'SDA'],
                    ['scl', 'SCL'],
                    ['i2cAddr', lang === 'uk' ? 'I2C Адреса' : 'I2C Address'],
                  ] as Array<[keyof BoardPins, string]>)
                : ([
                    ['mosi', 'MOSI / DIN'],
                    ['sclk', 'SCLK / CLK'],
                    ['cs', 'CS'],
                    ['dc', 'DC'],
                    ['rst', 'RST'],
                    ['bl', lang === 'uk' ? 'BL (підсвітка)' : 'BL (Backlight)'],
                  ] as Array<[keyof BoardPins, string]>)
              ).map(([k, lbl]) => (
                <div key={k} className="grid grid-cols-2 items-center px-3 py-1.5 gap-2">
                  <span className="font-mono text-gray-700 dark:text-gray-300">{lbl}</span>
                  <input
                    type="text"
                    value={pins[k]}
                    onChange={(e) => setPins({ ...pins, [k]: e.target.value })}
                    className="bg-gray-50 dark:bg-[#17191e] border border-gray-200 dark:border-[#343945] focus:border-blue-500 rounded-md px-2 py-1 font-mono text-xs text-gray-900 dark:text-white outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* STEP 3: FORMAT & OPTIONS (adapts to Code vs .BIN mode) */}
        <section className="space-y-3 pt-4 border-t border-gray-200 dark:border-[#2e323b]">
          <h2 className="text-sm font-bold text-gray-900 dark:text-white">{t.step3Format}</h2>

          {exportMode === 'code' ? (
            <div className="grid grid-cols-3 gap-1.5">
              {FRAMEWORKS.map((fw) => (
                <button
                  key={fw.id}
                  onClick={() => handleSelectFramework(fw.id)}
                  className={`text-left p-2 rounded-xl border transition-all cursor-pointer ${
                    config.framework === fw.id
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-gray-50 dark:bg-[#252932] hover:bg-gray-100 dark:hover:bg-[#2c313c] border-gray-200 dark:border-[#343945] text-gray-800 dark:text-gray-200'
                  }`}
                >
                  <div className="text-[11px] font-semibold truncate">{fw.label}</div>
                  <div
                    className={`text-[9px] truncate ${
                      config.framework === fw.id ? 'text-blue-100' : 'text-gray-500 dark:text-gray-400'
                    }`}
                  >
                    {lang === 'uk' ? fw.subUk : fw.subEn}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Binary Container Selector */}
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                  {t.binContainerLabel}
                </span>
                <div className="space-y-1.5">
                  <button
                    onClick={() => setBinContainer('dfan')}
                    className={`w-full text-left px-3 py-2 rounded-xl border text-xs transition-all cursor-pointer ${
                      binContainer === 'dfan'
                        ? 'bg-blue-50 dark:bg-blue-950/35 border-blue-500 text-blue-900 dark:text-blue-200 font-semibold'
                        : 'bg-gray-50 dark:bg-[#252932] border-gray-200 dark:border-[#343945] text-gray-700 dark:text-gray-300'
                    }`}
                  >
                    {t.binContainerDfan}
                  </button>
                  <button
                    onClick={() => setBinContainer('raw_headerless')}
                    className={`w-full text-left px-3 py-2 rounded-xl border text-xs transition-all cursor-pointer ${
                      binContainer === 'raw_headerless'
                        ? 'bg-blue-50 dark:bg-blue-950/35 border-blue-500 text-blue-900 dark:text-blue-200 font-semibold'
                        : 'bg-gray-50 dark:bg-[#252932] border-gray-200 dark:border-[#343945] text-gray-700 dark:text-gray-300'
                    }`}
                  >
                    {t.binContainerRaw}
                  </button>
                </div>
              </div>

              {/* Compression inside DFAN */}
              {binContainer === 'dfan' && (
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                    {t.binCompressionLabel}
                  </span>
                  <div className="grid grid-cols-1 gap-1.5">
                    {(
                      [
                        ['delta_rle', t.binCompDelta, binResult.stats.deltaRleBytes],
                        ['rle', t.binCompRle, binResult.stats.rleBytes],
                        ['raw', t.binCompRaw, binResult.stats.rawBytes],
                      ] as Array<[BinCompressionMode, string, number]>
                    ).map(([mode, lbl, sz]) => (
                      <button
                        key={mode}
                        onClick={() => setBinCompression(mode)}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs transition-all cursor-pointer ${
                          binCompression === mode
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-500 text-emerald-900 dark:text-emerald-200 font-semibold'
                            : 'bg-gray-50 dark:bg-[#252932] border-gray-200 dark:border-[#343945] text-gray-700 dark:text-gray-300'
                        }`}
                      >
                        <span>{lbl}</span>
                        <span className="font-mono">{fmtBytes(sz)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Player Code Target */}
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                  {t.binPlayerLabel}
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {BIN_PLAYERS.map((pl) => (
                    <button
                      key={pl.id}
                      onClick={() => setBinPlayerTarget(pl.id)}
                      className={`text-left p-2 rounded-xl border transition-all cursor-pointer ${
                        binPlayerTarget === pl.id
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-gray-50 dark:bg-[#252932] border-gray-200 dark:border-[#343945] text-gray-800 dark:text-gray-200'
                      }`}
                    >
                      <div className="text-[11px] font-semibold truncate">{pl.label}</div>
                      <div
                        className={`text-[9px] truncate ${
                          binPlayerTarget === pl.id ? 'text-blue-100' : 'text-gray-500 dark:text-gray-400'
                        }`}
                      >
                        {lang === 'uk' ? pl.subUk : pl.subEn}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Shared Pixel Format & Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="space-y-1">
              <span className="text-xs text-gray-600 dark:text-gray-300">{t.bitLayout}</span>
              <select
                value={config.bitLayout}
                onChange={(e) => setConfig({ ...config, bitLayout: e.target.value as BitLayout })}
                className="w-full bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] rounded-lg px-2.5 py-1.5 text-xs text-gray-900 dark:text-white"
              >
                <option value="horizontal_msb">1-bit Horiz MSB (Adafruit)</option>
                <option value="horizontal_lsb">1-bit Horiz LSB (U8g2/XBM)</option>
                <option value="vertical_page">1-bit Vert Pages (SSD1306)</option>
                <option value="gray4_packed">4-bit Grayscale</option>
                <option value="epaper_dual">3-Color E-Paper Dual</option>
                <option value="rgb332">8-bit RGB332</option>
                <option value="rgb565_be">16-bit RGB565 (Standard)</option>
                <option value="rgb565_le">16-bit RGB565 (Byte-Swapped)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-xs text-gray-600 dark:text-gray-300">{t.arrayName}</span>
              <input
                type="text"
                value={config.arrayName}
                onChange={(e) => setConfig({ ...config, arrayName: e.target.value })}
                className="w-full bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] rounded-lg px-2.5 py-1.5 text-xs font-mono text-gray-900 dark:text-white"
              />
            </label>
          </div>

          {/* Options */}
          <div className="space-y-2 text-xs text-gray-700 dark:text-gray-200 pt-1">
            {exportMode === 'code' && (
              <>
                <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900/50 cursor-pointer font-medium text-emerald-900 dark:text-emerald-200">
                  <input
                    type="checkbox"
                    checked={config.useRleCompression}
                    onChange={(e) => setConfig({ ...config, useRleCompression: e.target.checked })}
                    className="accent-emerald-600"
                  />
                  <span>{t.useRle}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includeFullSketch}
                    onChange={(e) => setConfig({ ...config, includeFullSketch: e.target.checked })}
                    className="accent-blue-600"
                  />
                  <span>{t.fullSketch}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includeWiringComments}
                    onChange={(e) => setConfig({ ...config, includeWiringComments: e.target.checked })}
                    className="accent-blue-600"
                  />
                  <span>{t.wiringComments}</span>
                </label>
              </>
            )}
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.loopAnimation}
                onChange={(e) => setConfig({ ...config, loopAnimation: e.target.checked })}
                className="accent-blue-600"
              />
              <span>{t.loopAnim}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.invertOutputBits}
                onChange={(e) => setConfig({ ...config, invertOutputBits: e.target.checked })}
                className="accent-blue-600"
              />
              <span>{t.invertBits}</span>
            </label>
          </div>
        </section>
      </aside>

      {/* RIGHT MAIN AREA: Mode Switcher + Output Card + Bottom Media Export Bar */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden p-4 sm:p-5 gap-4">
        {/* Top Export Mode Switcher: Sketch Code vs Binary .BIN */}
        <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="inline-flex bg-white dark:bg-[#1f2228] p-1 rounded-xl border border-gray-200 dark:border-[#2e323b] shadow-sm">
            <button
              onClick={() => setExportMode('code')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                exportMode === 'code'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <Code2 className="w-4 h-4" />
              <span>{t.exportModeCode}</span>
            </button>
            <button
              onClick={() => setExportMode('bin')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                exportMode === 'bin'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <HardDrive className="w-4 h-4" />
              <span>{t.exportModeBin}</span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                  exportMode === 'bin'
                    ? 'bg-white/20 text-white'
                    : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {fmtBytes(binResult.stats.selectedBytes)}
              </span>
            </button>
          </div>

          {exportMode === 'bin' && (
            <button
              onClick={handleDownloadBin}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              <FileArchive className="w-4 h-4" />
              <span>
                {t.binDownloadBtn}: {binResult.binFilename} ({fmtBytes(binResult.stats.selectedBytes)})
              </span>
            </button>
          )}
        </div>

        {/* Binary Size Comparison Strip (shown in .BIN mode) */}
        {exportMode === 'bin' && (
          <div className="bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-2xl p-4 shrink-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-gray-900 dark:text-white">{t.binTitle}</h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">{t.binSubtitle}</p>
              </div>
              <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/50">
                {binResult.stats.codecLabel} • -{Math.max(0, binResult.stats.savingsVsTextPct)}% vs .h
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-2.5 rounded-xl bg-gray-50 dark:bg-[#181a1f] border border-gray-200 dark:border-[#2e323b]">
                <div className="text-[11px] text-gray-500 dark:text-gray-400">{t.binVsTextLabel}</div>
                <div className="text-sm font-mono font-bold text-gray-500 line-through mt-0.5">
                  ~{fmtBytes(binResult.stats.asciiHeaderApproxBytes)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-gray-50 dark:bg-[#181a1f] border border-gray-200 dark:border-[#2e323b]">
                <div className="text-[11px] text-gray-500 dark:text-gray-400">{t.binRawSizeLabel}</div>
                <div className="text-sm font-mono font-bold text-gray-800 dark:text-gray-200 mt-0.5">
                  {fmtBytes(binResult.stats.rawBytes)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-gray-50 dark:bg-[#181a1f] border border-gray-200 dark:border-[#2e323b]">
                <div className="text-[11px] text-gray-500 dark:text-gray-400">{t.binRleSizeLabel}</div>
                <div className="text-sm font-mono font-bold text-blue-600 dark:text-blue-400 mt-0.5">
                  {fmtBytes(binResult.stats.rleBytes)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60">
                <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
                  {t.binDeltaSizeLabel}
                </div>
                <div className="text-sm font-mono font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {fmtBytes(binResult.stats.deltaRleBytes)}
                  <span className="text-[11px] font-normal ml-1">
                    (-{Math.max(0, Math.round((1 - binResult.stats.deltaRleBytes / Math.max(1, binResult.stats.rawBytes)) * 100))}%)
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Code / Player Code Card */}
        <div className="flex-1 min-h-0 bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-2xl shadow-sm flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200 dark:border-[#2e323b] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="text-sm font-mono font-semibold text-gray-900 dark:text-white">
                {activeCodeFilename}
              </span>
              <span className="text-xs px-2 py-0.5 rounded-md bg-gray-100 dark:bg-[#2a2f3a] text-gray-600 dark:text-gray-300 font-mono">
                {exportMode === 'bin'
                  ? lang === 'uk'
                    ? `Плеєр для ${binResult.binFilename}`
                    : `Player for ${binResult.binFilename}`
                  : lang === 'uk'
                    ? `${frames.length} кадрів • ${fmtBytes(usedBytes)}`
                    : `${frames.length} frames • ${fmtBytes(usedBytes)}`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleCopy}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gray-100 dark:bg-[#2a2f3a] hover:bg-gray-200 dark:hover:bg-[#353b48] text-xs font-semibold text-gray-800 dark:text-gray-100 cursor-pointer transition-colors"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? t.copied : t.copyCode}</span>
              </button>
              <button
                onClick={handleDownloadCode}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>{exportMode === 'bin' ? t.binDownloadPlayerBtn : t.downloadCode}</span>
              </button>
            </div>
          </div>

          <pre className="flex-1 overflow-auto p-4 sm:p-5 bg-[#161920] text-[#e5e9f0] text-xs leading-relaxed font-mono select-text">
            <code>{displayedCodeText}</code>
          </pre>
        </div>

        {/* Bottom Bar: Quick .BIN + GIF + PNG + Project JSON */}
        <div className="bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
            {t.otherExportsTitle}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleDownloadBin}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900/50 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>.BIN ({fmtBytes(binResult.stats.selectedBytes)})</span>
            </button>
            <button
              onClick={handleExportGif}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-[#2a2f3a] hover:bg-gray-200 dark:hover:bg-[#353b48] text-xs font-semibold text-gray-800 dark:text-gray-100 cursor-pointer"
            >
              <Film className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{t.exportGif}</span>
            </button>
            <button
              onClick={handleExportSpritePng}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-[#2a2f3a] hover:bg-gray-200 dark:hover:bg-[#353b48] text-xs font-medium text-gray-700 dark:text-gray-200 cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{t.exportSpritePng}</span>
            </button>
            <button
              onClick={handleExportFramePng}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-[#2a2f3a] hover:bg-gray-200 dark:hover:bg-[#353b48] text-xs font-medium text-gray-700 dark:text-gray-200 cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>{t.exportFramePng}</span>
            </button>
            <div className="w-px h-5 bg-gray-200 dark:bg-[#343945] hidden sm:block" />
            <button
              onClick={onExportProjectJson}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-[#343945] hover:bg-gray-50 dark:hover:bg-[#2a2f3a] text-xs font-medium text-gray-700 dark:text-gray-200 cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>{t.saveProjectJson}</span>
            </button>
            <button
              onClick={() => jsonInputRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-[#343945] hover:bg-gray-50 dark:hover:bg-[#2a2f3a] text-xs font-medium text-gray-700 dark:text-gray-200 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>{t.loadProjectJson}</span>
            </button>
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportProjectJson(f);
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
