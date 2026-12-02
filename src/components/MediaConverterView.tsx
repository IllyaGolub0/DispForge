import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Film,
  FolderOpen,
  Grid,
  Image as ImageIcon,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Upload,
} from 'lucide-react';
import {
  DitherAlgorithm,
  DisplayConfig,
  DisplayInterface,
  FrameData,
  Language,
  MediaConvertSettings,
  MediaFitMode,
  StaticPhotoMotion,
} from '../types/studio';
import { convertMediaSourceToBuffer } from '../engine/dithering';
import { renderHardwareSimulator } from '../engine/hardwareRenderer';
import { decodeGif, DecodedGif } from '../engine/gifCodec';
import {
  convertGifToFrames,
  convertSpriteSheetToFrames,
  convertStaticImageToFrames,
  extractVideoToFrames,
} from '../engine/videoImporter';
import { getTranslations } from '../i18n/translations';

interface MediaConverterViewProps {
  lang: Language;
  display: DisplayConfig;
  interfaceType: DisplayInterface;
  onApplyFrames: (
    frames: FrameData[],
    mode: 'replace' | 'append',
    suggestedFps?: number,
    goToTab?: 'editor' | 'export'
  ) => void;
}

type MediaKind = 'none' | 'image' | 'gif' | 'video';

function buildDefaultSettings(display: DisplayConfig): MediaConvertSettings {
  return {
    dither: display.colorMode === 'rgb565' ? 'floyd-steinberg' : 'atkinson',
    threshold: 128,
    brightness: 0,
    contrast: 10,
    gamma: 1.0,
    saturation: 0,
    sharpen: 0.2,
    invert: false,
    fitMode: 'contain',
    matteColor: display.colorMode === 'epaper3' ? '#ffffff' : '#000000',
    panX: 0,
    panY: 0,
    scale: 1,
    targetFps: 12,
    maxFrames: 40,
    trimStartSec: 0,
    trimEndSec: 4,
    staticMotion: 'none',
    staticMotionFrames: 16,
    spriteCols: 4,
    spriteRows: 1,
  };
}

export const MediaConverterView: React.FC<MediaConverterViewProps> = ({
  lang,
  display,
  interfaceType,
  onApplyFrames,
}) => {
  const t = getTranslations(lang);
  const [settings, setSettings] = useState<MediaConvertSettings>(() =>
    buildDefaultSettings(display)
  );
  const [mediaKind, setMediaKind] = useState<MediaKind>('none');
  const [fileName, setFileName] = useState('');
  const [isSpriteMode, setIsSpriteMode] = useState(false);
  const [videoDuration, setVideoDuration] = useState(0);
  const [previewTimeSec, setPreviewTimeSec] = useState(0);
  const [gifData, setGifData] = useState<{ raw: ArrayBuffer; decoded: DecodedGif } | null>(null);
  const [gifPreviewIdx, setGifPreviewIdx] = useState(0);
  const [motionPreviewIdx, setMotionPreviewIdx] = useState(0);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewSpeed, setPreviewSpeed] = useState<number>(1);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hwPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const gifWorkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const [sourceVersion, setSourceVersion] = useState(0);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const updateSetting = <K extends keyof MediaConvertSettings>(k: K, v: MediaConvertSettings[K]) => {
    setSettings((prev) => ({ ...prev, [k]: v }));
  };

  const loadFile = async (file: File) => {
    setErrorMsg(null);
    setFileName(file.name);
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;

    const mime = file.type.toLowerCase();
    const lowerName = file.name.toLowerCase();

    try {
      if (mime === 'image/gif' || lowerName.endsWith('.gif')) {
        const buf = await file.arrayBuffer();
        const decoded = decodeGif(buf);
        if (decoded.frames.length === 0)
          throw new Error(lang === 'uk' ? 'GIF не містить кадрів' : 'No frames found in GIF');
        setGifData({ raw: buf, decoded });
        setGifPreviewIdx(0);
        setMediaKind('gif');
        setIsPreviewPlaying(decoded.frames.length > 1);
        setSettings((prev) => ({
          ...prev,
          dither: display.colorMode === 'mono1' ? 'bayer4' : prev.dither,
          maxFrames: Math.min(60, Math.max(12, decoded.frames.length)),
        }));
        setSourceVersion((v) => v + 1);
      } else if (mime.startsWith('video/') || /\.(mp4|webm|mov|ogg|m4v)$/.test(lowerName)) {
        setGifData(null);
        setMediaKind('video');
        setIsPreviewPlaying(true);
        if (videoRef.current) {
          videoRef.current.src = url;
          videoRef.current.load();
        }
        setSettings((prev) => ({
          ...prev,
          dither: display.colorMode === 'mono1' ? 'bayer4' : prev.dither,
        }));
      } else if (mime.startsWith('image/') || /\.(png|jpe?g|webp|bmp|svg)$/.test(lowerName)) {
        setGifData(null);
        setIsPreviewPlaying(false);
        const img = new Image();
        img.onload = () => {
          imgRef.current = img;
          setMediaKind('image');
          setMotionPreviewIdx(0);
          setSourceVersion((v) => v + 1);
        };
        img.onerror = () =>
          setErrorMsg(
            lang === 'uk' ? 'Не вдалося відкрити зображення.' : 'Failed to load image file.'
          );
        img.src = url;
      } else {
        setErrorMsg(
          lang === 'uk'
            ? 'Непідтримуваний формат файлу. Оберіть фото, GIF або відео.'
            : 'Unsupported file format. Please pick an image, GIF, or video.'
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'uk'
            ? 'Помилка завантаження файлу'
            : 'Failed to load file'
      );
    }
  };

  // Sample photo generator (clean mountain sunset illustration)
  const loadDemoPhoto = () => {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 200;
    const ctx = c.getContext('2d')!;

    const sky = ctx.createLinearGradient(0, 0, 0, 150);
    sky.addColorStop(0, '#1e3a8a');
    sky.addColorStop(0.55, '#f97316');
    sky.addColorStop(1, '#fde047');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 320, 200);

    // Sun
    ctx.beginPath();
    ctx.arc(165, 92, 34, 0, Math.PI * 2);
    ctx.fillStyle = '#fffbeb';
    ctx.fill();

    // Distant mountains
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.moveTo(0, 150);
    ctx.lineTo(65, 88);
    ctx.lineTo(130, 130);
    ctx.lineTo(220, 72);
    ctx.lineTo(320, 138);
    ctx.lineTo(320, 200);
    ctx.lineTo(0, 200);
    ctx.closePath();
    ctx.fill();

    // Foreground hills
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(0, 158);
    ctx.lineTo(95, 118);
    ctx.lineTo(185, 162);
    ctx.lineTo(270, 112);
    ctx.lineTo(320, 145);
    ctx.lineTo(320, 200);
    ctx.lineTo(0, 200);
    ctx.closePath();
    ctx.fill();

    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setFileName('sample_sunset.png');
      setMediaKind('image');
      setGifData(null);
      setSourceVersion((v) => v + 1);
    };
    img.src = c.toDataURL('image/png');
  };

  // Reusable helper to draw both Original and Hardware Display canvases right now
  const renderCurrentPreview = useCallback(() => {
    const srcCanvas = sourceCanvasRef.current;
    const hwCanvas = hwPreviewCanvasRef.current;
    if (!srcCanvas || !hwCanvas || mediaKind === 'none') return;

    const sCtx = srcCanvas.getContext('2d')!;
    let sourceEl: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | null = null;
    let sw = 0;
    let sh = 0;

    if (mediaKind === 'image' && imgRef.current) {
      sourceEl = imgRef.current;
      sw = imgRef.current.naturalWidth;
      sh = imgRef.current.naturalHeight;
    } else if (mediaKind === 'gif' && gifData) {
      const gf = gifData.decoded.frames[gifPreviewIdx] ?? gifData.decoded.frames[0];
      let temp = gifWorkCanvasRef.current;
      if (!temp || temp.width !== gf.width || temp.height !== gf.height) {
        temp = document.createElement('canvas');
        temp.width = gf.width;
        temp.height = gf.height;
        gifWorkCanvasRef.current = temp;
      }
      const tCtx = temp.getContext('2d')!;
      const tImg = tCtx.createImageData(gf.width, gf.height);
      tImg.data.set(gf.rgba);
      tCtx.putImageData(tImg, 0, 0);
      sourceEl = temp;
      sw = gf.width;
      sh = gf.height;
    } else if (mediaKind === 'video' && videoRef.current && videoRef.current.readyState >= 2) {
      sourceEl = videoRef.current;
      sw = videoRef.current.videoWidth;
      sh = videoRef.current.videoHeight;
    }

    if (!sourceEl || sw === 0 || sh === 0) return;

    // 1. Draw Original Source
    sCtx.clearRect(0, 0, srcCanvas.width, srcCanvas.height);
    sCtx.fillStyle = '#12151b';
    sCtx.fillRect(0, 0, srcCanvas.width, srcCanvas.height);
    const sScale = Math.min(srcCanvas.width / sw, srcCanvas.height / sh);
    const sdw = sw * sScale;
    const sdh = sh * sScale;
    const sdx = (srcCanvas.width - sdw) / 2;
    const sdy = (srcCanvas.height - sdh) / 2;
    sCtx.drawImage(sourceEl, sdx, sdy, sdw, sdh);

    if (mediaKind === 'image' && isSpriteMode) {
      const totalCells = Math.max(1, settings.spriteCols * settings.spriteRows);
      const activeCell = motionPreviewIdx % totalCells;
      const activeCol = activeCell % settings.spriteCols;
      const activeRow = Math.floor(activeCell / settings.spriteCols);

      sCtx.strokeStyle = 'rgba(59,130,246,0.75)';
      sCtx.lineWidth = 1;
      for (let c = 1; c < settings.spriteCols; c++) {
        const x = sdx + (sdw * c) / settings.spriteCols;
        sCtx.beginPath();
        sCtx.moveTo(x, sdy);
        sCtx.lineTo(x, sdy + sdh);
        sCtx.stroke();
      }
      for (let r = 1; r < settings.spriteRows; r++) {
        const y = sdy + (sdh * r) / settings.spriteRows;
        sCtx.beginPath();
        sCtx.moveTo(sdx, y);
        sCtx.lineTo(sdx + sdw, y);
        sCtx.stroke();
      }
      // Highlight currently previewed sprite cell
      const cw = sdw / settings.spriteCols;
      const ch = sdh / settings.spriteRows;
      sCtx.strokeStyle = '#38bdf8';
      sCtx.lineWidth = 2;
      sCtx.strokeRect(sdx + activeCol * cw + 1, sdy + activeRow * ch + 1, cw - 2, ch - 2);
    }

    // 2. Convert & Draw Display Hardware Preview
    let previewSource = sourceEl;
    let pw = sw;
    let ph = sh;
    let extraTransform: Parameters<typeof convertMediaSourceToBuffer>[8] | undefined;

    if (mediaKind === 'image' && isSpriteMode && imgRef.current) {
      const totalCells = Math.max(1, settings.spriteCols * settings.spriteRows);
      const activeCell = motionPreviewIdx % totalCells;
      const activeCol = activeCell % settings.spriteCols;
      const activeRow = Math.floor(activeCell / settings.spriteCols);
      const cellW = Math.max(1, Math.floor(sw / settings.spriteCols));
      const cellH = Math.max(1, Math.floor(sh / settings.spriteRows));
      const cellC = document.createElement('canvas');
      cellC.width = cellW;
      cellC.height = cellH;
      cellC
        .getContext('2d')!
        .drawImage(imgRef.current, activeCol * cellW, activeRow * cellH, cellW, cellH, 0, 0, cellW, cellH);
      previewSource = cellC;
      pw = cellW;
      ph = cellH;
    } else if (mediaKind === 'image' && settings.staticMotion !== 'none') {
      const count = Math.max(4, Math.min(60, settings.staticMotionFrames));
      const idx = motionPreviewIdx % count;
      const tNorm = idx / count;
      const sinT = Math.sin(tNorm * Math.PI * 2);
      switch (settings.staticMotion) {
        case 'pan-left':
          extraTransform = { panXOffset: 0.7 - tNorm * 1.4, scaleMult: 1.25 };
          break;
        case 'pan-right':
          extraTransform = { panXOffset: -0.7 + tNorm * 1.4, scaleMult: 1.25 };
          break;
        case 'zoom-in':
          extraTransform = { scaleMult: 1.0 + tNorm * 0.65 };
          break;
        case 'bounce':
          extraTransform = { panYOffset: sinT * 0.25 };
          break;
        case 'pulse':
          extraTransform = { scaleMult: 0.9 + (Math.sin(tNorm * Math.PI * 2) * 0.5 + 0.5) * 0.28 };
          break;
        case 'glitch':
          extraTransform = { glitchSeed: idx % 3 === 0 ? 1337 + idx * 97 : undefined };
          break;
        case 'wipe-reveal':
          extraTransform = { wipeProgress: Math.min(1, (idx + 1) / count) };
          break;
      }
    }

    const converted = convertMediaSourceToBuffer(
      previewSource,
      pw,
      ph,
      display.width,
      display.height,
      display.colorMode,
      display.visual.epaperAccent,
      settings,
      extraTransform
    );

    renderHardwareSimulator(hwCanvas, converted, display, interfaceType);
  }, [
    mediaKind,
    settings,
    display,
    interfaceType,
    gifData,
    gifPreviewIdx,
    isSpriteMode,
    motionPreviewIdx,
  ]);

  // Trigger render on static changes
  useEffect(() => {
    renderCurrentPreview();
  }, [renderCurrentPreview, sourceVersion]);

  // Synchronized Live Playback Loop: GIFs
  useEffect(() => {
    if (!isPreviewPlaying || mediaKind !== 'gif' || !gifData || gifData.decoded.frames.length <= 1) {
      return;
    }
    const curFrame = gifData.decoded.frames[gifPreviewIdx] ?? gifData.decoded.frames[0];
    const delay = Math.max(20, Math.round((curFrame.delayMs || 80) / previewSpeed));
    const timer = window.setTimeout(() => {
      setGifPreviewIdx((prev) => (prev + 1) % gifData.decoded.frames.length);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [isPreviewPlaying, mediaKind, gifData, gifPreviewIdx, previewSpeed]);

  // Synchronized Live Playback Loop: Videos (MP4/WebM/MOV) synced with Hardware Display!
  useEffect(() => {
    const video = videoRef.current;
    if (!video || mediaKind !== 'video') return;

    if (!isPreviewPlaying) {
      if (!video.paused) video.pause();
      return;
    }

    const start = Math.max(0, settings.trimStartSec);
    const end = Math.max(start + 0.1, settings.trimEndSec || video.duration || 5);
    if (video.currentTime < start || video.currentTime >= end) {
      video.currentTime = start;
    }
    video.playbackRate = previewSpeed;
    video.play().catch(() => {
      setIsPreviewPlaying(false);
    });

    let rafId = 0;
    let lastDrawTs = 0;
    const minFrameMs = Math.max(16, Math.round(1000 / Math.max(1, settings.targetFps)));

    const tick = (now: number) => {
      if (video.currentTime >= end || video.ended) {
        video.currentTime = start;
      }
      if (now - lastDrawTs >= minFrameMs) {
        lastDrawTs = now;
        setPreviewTimeSec(video.currentTime);
        renderCurrentPreview();
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (!video.paused) video.pause();
    };
  }, [
    isPreviewPlaying,
    mediaKind,
    videoDuration,
    settings.trimStartSec,
    settings.trimEndSec,
    settings.targetFps,
    previewSpeed,
    renderCurrentPreview,
  ]);

  // Synchronized Live Playback Loop: Static Photo Motion FX & Sprite Sheet Preview
  useEffect(() => {
    if (!isPreviewPlaying || mediaKind !== 'image') return;
    if (!isSpriteMode && settings.staticMotion === 'none') {
      setIsPreviewPlaying(false);
      return;
    }
    const delay = Math.max(40, Math.round(80 / previewSpeed));
    const timer = window.setTimeout(() => {
      setMotionPreviewIdx((i) => i + 1);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [isPreviewPlaying, mediaKind, isSpriteMode, settings.staticMotion, previewSpeed, motionPreviewIdx]);

  // Spacebar toggles Play/Pause inside Media Converter
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.code === 'Space' && mediaKind !== 'none') {
        const canPlay =
          mediaKind === 'gif' ||
          mediaKind === 'video' ||
          isSpriteMode ||
          settings.staticMotion !== 'none';
        if (canPlay) {
          e.preventDefault();
          setIsPreviewPlaying((p) => !p);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mediaKind, isSpriteMode, settings.staticMotion]);

  const handleApply = async (mode: 'replace' | 'append', goToTab: 'editor' | 'export') => {
    if (mediaKind === 'none') return;
    setIsPreviewPlaying(false);
    setIsProcessing(true);
    setProgressPct(5);
    setErrorMsg(null);

    try {
      let resultFrames: FrameData[] = [];
      let suggestedFps: number | undefined;

      if (mediaKind === 'image' && imgRef.current) {
        if (isSpriteMode) {
          resultFrames = convertSpriteSheetToFrames(imgRef.current, display, settings);
        } else {
          resultFrames = convertStaticImageToFrames(
            imgRef.current,
            imgRef.current.naturalWidth,
            imgRef.current.naturalHeight,
            display,
            settings
          );
          if (settings.staticMotion !== 'none') suggestedFps = 14;
        }
        setProgressPct(100);
      } else if (mediaKind === 'gif' && gifData) {
        resultFrames = convertGifToFrames(gifData.raw, display, settings, (pct) =>
          setProgressPct(pct)
        );
      } else if (mediaKind === 'video' && videoRef.current) {
        resultFrames = await extractVideoToFrames(videoRef.current, display, settings, (pct) =>
          setProgressPct(pct)
        );
        suggestedFps = settings.targetFps;
      }

      if (resultFrames.length === 0)
        throw new Error(lang === 'uk' ? 'Не вдалося створити кадри' : 'Could not generate frames');
      onApplyFrames(resultFrames, mode, suggestedFps, goToTab);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'uk'
            ? 'Помилка конвертації'
            : 'Conversion error'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#f4f5f7] dark:bg-[#181a1f] overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*,.gif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) loadFile(f);
        }}
      />

      <video
        ref={videoRef}
        muted
        playsInline
        crossOrigin="anonymous"
        className="hidden"
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          const dur = Number.isFinite(v.duration) ? v.duration : 5;
          setVideoDuration(dur);
          setSettings((prev) => ({
            ...prev,
            trimStartSec: 0,
            trimEndSec: Number(Math.min(dur, 4).toFixed(2)),
          }));
          v.currentTime = 0;
        }}
        onLoadedData={() => setSourceVersion((v) => v + 1)}
        onSeeked={() => setSourceVersion((v) => v + 1)}
      />

      {/* Empty State: Friendly Full-Width Upload Dropzone */}
      {mediaKind === 'none' ? (
        <div className="flex-1 flex items-center justify-center p-6 overflow-y-auto">
          <div className="max-w-xl w-full space-y-5 text-center">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
                {t.mediaPageTitle}
              </h1>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1.5">{t.mediaPageSub}</p>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) loadFile(f);
              }}
              className={`rounded-2xl border-2 border-dashed p-10 transition-all bg-white dark:bg-[#1f2228] shadow-sm ${
                isDragging
                  ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
                  : 'border-gray-300 dark:border-[#343945] hover:border-blue-400'
              }`}
            >
              <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 mx-auto flex items-center justify-center mb-4">
                <Upload className="w-6 h-6" />
              </div>
              <div className="text-base font-semibold text-gray-900 dark:text-white">
                {t.mediaDropPrompt}
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5 max-w-md mx-auto">
                {t.mediaDropSub}
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer transition-colors"
                >
                  {t.chooseFile}
                </button>
                <button
                  onClick={loadDemoPhoto}
                  className="px-4 py-2.5 rounded-xl bg-gray-100 dark:bg-[#2a2f3a] hover:bg-gray-200 dark:hover:bg-[#343a47] text-gray-700 dark:text-gray-200 text-sm font-medium cursor-pointer transition-colors"
                >
                  {t.tryDemoPhoto}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-600 dark:text-red-400">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 text-left">
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b]">
                <ImageIcon className="w-4 h-4 text-blue-600 mb-1.5" />
                <div className="text-xs font-semibold text-gray-900 dark:text-white">
                  {lang === 'uk' ? 'Фото → Дисплей' : 'Photo → Display'}
                </div>
                <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                  {lang === 'uk' ? 'PNG, JPG, WebP + анімація фото' : 'PNG, JPG, WebP + photo motion FX'}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b]">
                <Film className="w-4 h-4 text-blue-600 mb-1.5" />
                <div className="text-xs font-semibold text-gray-900 dark:text-white">
                  {lang === 'uk' ? 'Відео та GIF' : 'Video & GIF'}
                </div>
                <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                  {lang === 'uk' ? 'MP4, WebM, GIF з обрізкою й FPS' : 'MP4, WebM, GIF with trim & FPS'}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b]">
                <Grid className="w-4 h-4 text-blue-600 mb-1.5" />
                <div className="text-xs font-semibold text-gray-900 dark:text-white">
                  {lang === 'uk' ? 'Спрайт-листи' : 'Sprite Sheets'}
                </div>
                <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                  {lang === 'uk' ? 'Автонарізка сітки на кадри' : 'Auto grid slicing into frames'}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Active Converter Workspace */
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left/Center: Big Side-by-Side Comparison + Video/GIF Timeline */}
          <div className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 space-y-4">
            {/* Top file bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-xl px-4 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Film className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                  {fileName}
                </span>
                <span className="text-xs font-mono text-gray-500 dark:text-gray-400 shrink-0">
                  → {display.name} ({display.width}×{display.height})
                </span>
              </div>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-[#2a2f3a] hover:bg-gray-200 dark:hover:bg-[#353b48] text-xs font-medium text-gray-700 dark:text-gray-200 flex items-center gap-1.5 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>{t.changeFile}</span>
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-600 dark:text-red-400">
                {errorMsg}
              </div>
            )}

            {/* Comparison Cards */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <div className="bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-2xl overflow-hidden flex flex-col">
                <div className="px-4 py-2.5 border-b border-gray-100 dark:border-[#2b2f38] flex items-center justify-between text-xs font-semibold text-gray-700 dark:text-gray-200">
                  <span>{t.sourceOriginal}</span>
                  {mediaKind === 'gif' && gifData && (
                    <span className="font-mono text-gray-500">
                      {gifData.decoded.frames.length} {lang === 'uk' ? 'кадрів' : 'frames'}
                    </span>
                  )}
                  {mediaKind === 'video' && (
                    <span className="font-mono text-gray-500">
                      {videoDuration.toFixed(1)} {lang === 'uk' ? 'сек' : 'sec'}
                    </span>
                  )}
                </div>
                <div className="bg-[#12151b] p-4 flex items-center justify-center min-h-[260px]">
                  <canvas
                    ref={sourceCanvasRef}
                    width={420}
                    height={280}
                    className="max-w-full max-h-[280px] rounded"
                  />
                </div>
              </div>

              <div className="bg-white dark:bg-[#1f2228] border-2 border-blue-500/40 rounded-2xl overflow-hidden flex flex-col">
                <div className="px-4 py-2.5 border-b border-gray-100 dark:border-[#2b2f38] flex items-center justify-between text-xs font-semibold text-blue-700 dark:text-blue-400">
                  <span>{t.convertedResult}</span>
                  <span className="font-mono text-[11px] text-gray-500 dark:text-gray-400">
                    {display.width}×{display.height} • {display.colorMode.toUpperCase()}
                  </span>
                </div>
                <div className="bg-[#12151b] p-4 flex items-center justify-center min-h-[260px]">
                  <canvas
                    ref={hwPreviewCanvasRef}
                    width={460}
                    height={300}
                    className="max-w-full max-h-[280px]"
                  />
                </div>
              </div>
            </div>

            {/* Video Trim + Live Synced Play/Pause Bar */}
            {mediaKind === 'video' && (
              <div className="bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setIsPreviewPlaying((p) => !p)}
                      className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        isPreviewPlaying
                          ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900'
                          : 'bg-blue-600 hover:bg-blue-700 text-white'
                      }`}
                    >
                      {isPreviewPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isPreviewPlaying ? t.pause : t.play}</span>
                    </button>
                    <button
                      onClick={() => {
                        setIsPreviewPlaying(false);
                        const next = Math.max(0, previewTimeSec - 1 / Math.max(1, settings.targetFps));
                        setPreviewTimeSec(next);
                        if (videoRef.current) videoRef.current.currentTime = next;
                      }}
                      className="p-1.5 rounded-lg bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#323845] text-gray-700 dark:text-gray-200 cursor-pointer"
                      title="-1 frame"
                    >
                      <SkipBack className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => {
                        setIsPreviewPlaying(false);
                        const next = Math.min(videoDuration, previewTimeSec + 1 / Math.max(1, settings.targetFps));
                        setPreviewTimeSec(next);
                        if (videoRef.current) videoRef.current.currentTime = next;
                      }}
                      className="p-1.5 rounded-lg bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#323845] text-gray-700 dark:text-gray-200 cursor-pointer"
                      title="+1 frame"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                    </button>
                    <div className="flex items-center bg-gray-100 dark:bg-[#17191e] rounded-lg p-0.5 text-[11px] font-mono">
                      {[0.5, 1, 1.5].map((sp) => (
                        <button
                          key={sp}
                          onClick={() => setPreviewSpeed(sp)}
                          className={`px-2 py-0.5 rounded-md cursor-pointer ${
                            previewSpeed === sp
                              ? 'bg-white dark:bg-[#2a2f3a] text-blue-600 dark:text-blue-400 font-semibold shadow-sm'
                              : 'text-gray-500 dark:text-gray-400'
                          }`}
                        >
                          {sp}×
                        </button>
                      ))}
                    </div>
                  </div>
                  <span className="text-xs font-mono text-gray-900 dark:text-white">
                    {previewTimeSec.toFixed(2)}s / {videoDuration.toFixed(2)}s
                  </span>
                </div>

                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, videoDuration)}
                  step={0.05}
                  value={previewTimeSec}
                  onChange={(e) => {
                    const sec = Number(e.target.value);
                    setIsPreviewPlaying(false);
                    setPreviewTimeSec(sec);
                    if (videoRef.current) videoRef.current.currentTime = sec;
                  }}
                  className="w-full"
                />

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <label className="space-y-1">
                    <span className="text-xs text-gray-500 dark:text-gray-400">{t.trimStart}</span>
                    <input
                      type="number"
                      min={0}
                      max={Math.max(0, videoDuration - 0.1)}
                      step={0.1}
                      value={settings.trimStartSec}
                      onChange={(e) => updateSetting('trimStartSec', Math.max(0, Number(e.target.value)))}
                      className="w-full bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#343945] rounded-lg px-2.5 py-1.5 text-xs font-mono text-gray-900 dark:text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs text-gray-500 dark:text-gray-400">{t.trimEnd}</span>
                    <input
                      type="number"
                      min={0.1}
                      max={videoDuration}
                      step={0.1}
                      value={settings.trimEndSec}
                      onChange={(e) => updateSetting('trimEndSec', Math.min(videoDuration, Number(e.target.value)))}
                      className="w-full bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#343945] rounded-lg px-2.5 py-1.5 text-xs font-mono text-gray-900 dark:text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs text-gray-500 dark:text-gray-400">{t.targetFps}</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={settings.targetFps}
                      onChange={(e) => updateSetting('targetFps', Math.max(1, Math.min(30, Number(e.target.value))))}
                      className="w-full bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#343945] rounded-lg px-2.5 py-1.5 text-xs font-mono text-gray-900 dark:text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs text-gray-500 dark:text-gray-400">{t.maxFrames}</span>
                    <input
                      type="number"
                      min={2}
                      max={150}
                      value={settings.maxFrames}
                      onChange={(e) => updateSetting('maxFrames', Math.max(2, Math.min(150, Number(e.target.value))))}
                      className="w-full bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#343945] rounded-lg px-2.5 py-1.5 text-xs font-mono text-gray-900 dark:text-white"
                    />
                  </label>
                </div>
              </div>
            )}

            {mediaKind === 'gif' && gifData && (
              <div className="bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setIsPreviewPlaying((p) => !p)}
                      className={`px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        isPreviewPlaying
                          ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900'
                          : 'bg-blue-600 hover:bg-blue-700 text-white'
                      }`}
                    >
                      {isPreviewPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isPreviewPlaying ? t.pause : t.play}</span>
                    </button>
                    <button
                      onClick={() => {
                        setIsPreviewPlaying(false);
                        setGifPreviewIdx((i) => (i - 1 + gifData.decoded.frames.length) % gifData.decoded.frames.length);
                      }}
                      className="p-1.5 rounded-lg bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#323845] text-gray-700 dark:text-gray-200 cursor-pointer"
                    >
                      <SkipBack className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => {
                        setIsPreviewPlaying(false);
                        setGifPreviewIdx((i) => (i + 1) % gifData.decoded.frames.length);
                      }}
                      className="p-1.5 rounded-lg bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#323845] text-gray-700 dark:text-gray-200 cursor-pointer"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                    </button>
                    <div className="flex items-center bg-gray-100 dark:bg-[#17191e] rounded-lg p-0.5 text-[11px] font-mono">
                      {[0.5, 1, 2].map((sp) => (
                        <button
                          key={sp}
                          onClick={() => setPreviewSpeed(sp)}
                          className={`px-2 py-0.5 rounded-md cursor-pointer ${
                            previewSpeed === sp
                              ? 'bg-white dark:bg-[#2a2f3a] text-blue-600 dark:text-blue-400 font-semibold shadow-sm'
                              : 'text-gray-500 dark:text-gray-400'
                          }`}
                        >
                          {sp}×
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono text-gray-900 dark:text-white">
                      #{gifPreviewIdx + 1} / {gifData.decoded.frames.length}
                    </span>
                    <label className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                      <span>{t.maxFrames}:</span>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={settings.maxFrames}
                        onChange={(e) => updateSetting('maxFrames', Math.max(1, Math.min(200, Number(e.target.value))))}
                        className="w-16 bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#343945] rounded-lg px-2 py-1 text-xs font-mono text-gray-900 dark:text-white"
                      />
                    </label>
                  </div>
                </div>

                <input
                  type="range"
                  min={0}
                  max={Math.max(0, gifData.decoded.frames.length - 1)}
                  value={gifPreviewIdx}
                  onChange={(e) => {
                    setIsPreviewPlaying(false);
                    setGifPreviewIdx(Number(e.target.value));
                  }}
                  className="w-full"
                />
              </div>
            )}

            {mediaKind === 'image' && (
              <div className="bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#2e323b] rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs font-bold text-gray-800 dark:text-gray-100">
                      {t.staticPhotoAnim}
                    </span>
                    {(isSpriteMode || settings.staticMotion !== 'none') && (
                      <button
                        onClick={() => setIsPreviewPlaying((p) => !p)}
                        className={`px-3 py-1 rounded-lg flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          isPreviewPlaying
                            ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900'
                            : 'bg-blue-600 hover:bg-blue-700 text-white'
                        }`}
                      >
                        {isPreviewPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{isPreviewPlaying ? t.pause : t.play}</span>
                      </button>
                    )}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isSpriteMode}
                      onChange={(e) => {
                        setIsSpriteMode(e.target.checked);
                        setMotionPreviewIdx(0);
                        setIsPreviewPlaying(e.target.checked);
                      }}
                      className="accent-blue-600"
                    />
                    <span>{t.spriteSheetMode}</span>
                  </label>
                </div>

                {isSpriteMode ? (
                  <div className="grid grid-cols-2 gap-3 max-w-sm">
                    <label className="space-y-1">
                      <span className="text-xs text-gray-500 dark:text-gray-400">{t.spriteCols}</span>
                      <input
                        type="number"
                        min={1}
                        max={32}
                        value={settings.spriteCols}
                        onChange={(e) => updateSetting('spriteCols', Math.max(1, Number(e.target.value)))}
                        className="w-full bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#343945] rounded-lg px-2.5 py-1.5 text-xs font-mono text-gray-900 dark:text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-xs text-gray-500 dark:text-gray-400">{t.spriteRows}</span>
                      <input
                        type="number"
                        min={1}
                        max={32}
                        value={settings.spriteRows}
                        onChange={(e) => updateSetting('spriteRows', Math.max(1, Number(e.target.value)))}
                        className="w-full bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#343945] rounded-lg px-2.5 py-1.5 text-xs font-mono text-gray-900 dark:text-white"
                      />
                    </label>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg">
                    <select
                      value={settings.staticMotion}
                      onChange={(e) => {
                        const val = e.target.value as StaticPhotoMotion;
                        updateSetting('staticMotion', val);
                        setMotionPreviewIdx(0);
                        setIsPreviewPlaying(val !== 'none');
                      }}
                      className="bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#343945] rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-white"
                    >
                      <option value="none">
                        {lang === 'uk' ? 'Без анімації (1 статичне фото)' : 'No animation (1 static frame)'}
                      </option>
                      <option value="pan-left">
                        {lang === 'uk' ? 'Плавний проїзд вліво' : 'Smooth Pan Left'}
                      </option>
                      <option value="pan-right">
                        {lang === 'uk' ? 'Плавний проїзд вправо' : 'Smooth Pan Right'}
                      </option>
                      <option value="zoom-in">
                        {lang === 'uk' ? 'Плавне наближення (Zoom)' : 'Ken Burns Zoom In'}
                      </option>
                      <option value="bounce">
                        {lang === 'uk' ? 'Плавне погойдування' : 'Gentle Bounce'}
                      </option>
                      <option value="pulse">
                        {lang === 'uk' ? 'Пульсація' : 'Beat Pulse'}
                      </option>
                      <option value="glitch">
                        {lang === 'uk' ? 'Ефект перешкод (Glitch)' : 'Glitch Scanline FX'}
                      </option>
                      <option value="wipe-reveal">
                        {lang === 'uk' ? 'Поступова поява зліва направо' : 'Wipe Reveal'}
                      </option>
                    </select>
                    {settings.staticMotion !== 'none' && (
                      <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                        <span>{t.motionFrames}:</span>
                        <input
                          type="number"
                          min={4}
                          max={48}
                          value={settings.staticMotionFrames}
                          onChange={(e) =>
                            updateSetting('staticMotionFrames', Math.max(4, Math.min(48, Number(e.target.value))))
                          }
                          className="w-20 bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#343945] rounded-lg px-2.5 py-1.5 text-xs font-mono text-gray-900 dark:text-white"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Clean Adjustments & Apply Buttons */}
          <aside className="w-full lg:w-[340px] shrink-0 bg-white dark:bg-[#1f2228] border-t lg:border-t-0 lg:border-l border-gray-200 dark:border-[#2e323b] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-200 dark:border-[#2e323b] flex items-center justify-between">
              <span className="text-xs font-bold text-gray-900 dark:text-white">{t.stepAdjust}</span>
              <button
                onClick={() => setSettings(buildDefaultSettings(display))}
                className="text-xs text-gray-500 hover:text-gray-900 dark:hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t.resetAdjust}</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Dithering */}
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                  {t.ditherAlgorithm}
                </span>
                <select
                  value={settings.dither}
                  onChange={(e) => updateSetting('dither', e.target.value as DitherAlgorithm)}
                  className="w-full bg-gray-50 dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-white outline-none focus:border-blue-500"
                >
                  <option value="atkinson">
                    {lang === 'uk'
                      ? 'Atkinson (чіткі деталі — найкраще для фото)'
                      : 'Atkinson (crisp details — best for photos)'}
                  </option>
                  <option value="floyd-steinberg">
                    {lang === 'uk'
                      ? 'Floyd-Steinberg (мʼякі переходи)'
                      : 'Floyd-Steinberg (smooth shading)'}
                  </option>
                  <option value="bayer4">
                    {lang === 'uk'
                      ? 'Bayer 4×4 (без мерехтіння — найкраще для відео)'
                      : 'Ordered Bayer 4×4 (flicker-free — best for video)'}
                  </option>
                  <option value="bayer8">
                    {lang === 'uk'
                      ? 'Bayer 8×8 (дрібна сітка для відео)'
                      : 'Ordered Bayer 8×8 (fine video pattern)'}
                  </option>
                  <option value="bayer2">
                    {lang === 'uk'
                      ? 'Bayer 2×2 (великий ретро-піксель)'
                      : 'Ordered Bayer 2×2 (retro chunky grid)'}
                  </option>
                  <option value="stucki">
                    {lang === 'uk' ? 'Stucki (висока деталізація)' : 'Stucki (high detail diffusion)'}
                  </option>
                  <option value="threshold">
                    {lang === 'uk' ? 'Простий поріг (іконки та логотипи)' : 'Simple Threshold (icons & logos)'}
                  </option>
                  <option value="edge-sobel">
                    {lang === 'uk' ? 'Тільки контури (малюнок лініями)' : 'Edge Outline (Sobel wireframe)'}
                  </option>
                </select>
              </label>

              {/* Sliders */}
              <div className="space-y-3 text-xs">
                {(display.colorMode === 'mono1' || settings.dither === 'edge-sobel') && (
                  <div>
                    <div className="flex justify-between text-gray-600 dark:text-gray-300 mb-1">
                      <span>{t.threshold}</span>
                      <span className="font-mono">{settings.threshold}</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={245}
                      value={settings.threshold}
                      onChange={(e) => updateSetting('threshold', Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                )}

                <div>
                  <div className="flex justify-between text-gray-600 dark:text-gray-300 mb-1">
                    <span>{t.brightness}</span>
                    <span className="font-mono">{settings.brightness}</span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={settings.brightness}
                    onChange={(e) => updateSetting('brightness', Number(e.target.value))}
                    className="w-full"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-gray-600 dark:text-gray-300 mb-1">
                    <span>{t.contrast}</span>
                    <span className="font-mono">{settings.contrast}</span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={settings.contrast}
                    onChange={(e) => updateSetting('contrast', Number(e.target.value))}
                    className="w-full"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-gray-600 dark:text-gray-300 mb-1">
                    <span>{t.gamma}</span>
                    <span className="font-mono">{settings.gamma.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={2.6}
                    step={0.05}
                    value={settings.gamma}
                    onChange={(e) => updateSetting('gamma', Number(e.target.value))}
                    className="w-full"
                  />
                </div>

                {display.colorMode !== 'mono1' && display.colorMode !== 'gray4' && (
                  <div>
                    <div className="flex justify-between text-gray-600 dark:text-gray-300 mb-1">
                      <span>{t.saturation}</span>
                      <span className="font-mono">{settings.saturation}</span>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={settings.saturation}
                      onChange={(e) => updateSetting('saturation', Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                )}

                <div>
                  <div className="flex justify-between text-gray-600 dark:text-gray-300 mb-1">
                    <span>{t.sharpen}</span>
                    <span className="font-mono">{Math.round(settings.sharpen * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.sharpen}
                    onChange={(e) => updateSetting('sharpen', Number(e.target.value))}
                    className="w-full"
                  />
                </div>
              </div>

              {/* Framing & Zoom */}
              <div className="pt-3 border-t border-gray-100 dark:border-[#2c303a] space-y-3 text-xs">
                <span className="font-semibold text-gray-700 dark:text-gray-200 block">
                  {t.fitMode}
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['contain', t.fitContain],
                      ['cover', t.fitCover],
                      ['stretch', t.fitStretch],
                      ['pixel', t.fitPixel],
                    ] as Array<[MediaFitMode, string]>
                  ).map(([fm, lbl]) => (
                    <button
                      key={fm}
                      onClick={() => updateSetting('fitMode', fm)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border cursor-pointer ${
                        settings.fitMode === fm
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 text-blue-700 dark:text-blue-300'
                          : 'bg-gray-50 dark:bg-[#252932] border-gray-200 dark:border-[#343945] text-gray-600 dark:text-gray-300'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <div>
                  <div className="flex justify-between text-gray-600 dark:text-gray-300 mb-1">
                    <span>{t.zoomScale}</span>
                    <span className="font-mono">{settings.scale.toFixed(1)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.8}
                    step={0.1}
                    value={settings.scale}
                    onChange={(e) => updateSetting('scale', Number(e.target.value))}
                    className="w-full"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-[11px] text-gray-500 dark:text-gray-400">{t.panX}</span>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={settings.panX}
                      onChange={(e) => updateSetting('panX', Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <span className="text-[11px] text-gray-500 dark:text-gray-400">{t.panY}</span>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={settings.panY}
                      onChange={(e) => updateSetting('panY', Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={settings.invert}
                    onChange={(e) => updateSetting('invert', e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>{t.invertColors}</span>
                </label>
              </div>
            </div>

            {/* Bottom Apply Actions */}
            <div className="p-4 border-t border-gray-200 dark:border-[#2e323b] bg-gray-50 dark:bg-[#1a1d23] space-y-2">
              {isProcessing && (
                <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400 pb-1">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {t.converting} {progressPct}%
                  </span>
                </div>
              )}

              <button
                onClick={() => handleApply('replace', 'editor')}
                disabled={isProcessing}
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer transition-colors"
              >
                {t.replaceTimeline}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => handleApply('append', 'editor')}
                  disabled={isProcessing}
                  className="py-2 rounded-xl bg-white dark:bg-[#272b34] hover:bg-gray-100 dark:hover:bg-[#313642] border border-gray-300 dark:border-[#363c48] text-xs font-medium text-gray-700 dark:text-gray-200 disabled:opacity-40 cursor-pointer"
                >
                  {t.appendTimeline}
                </button>
                <button
                  onClick={() => handleApply('replace', 'export')}
                  disabled={isProcessing}
                  className="py-2 rounded-xl bg-gray-900 dark:bg-gray-100 hover:bg-gray-800 dark:hover:bg-white text-white dark:text-gray-900 text-xs font-semibold flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
                >
                  <span>{t.applyAndGoCode.replace(' →', '')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
