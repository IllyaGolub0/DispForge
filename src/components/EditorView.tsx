import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Circle,
  Contrast,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Grid3X3,
  Layers,
  Maximize2,
  Minus,
  Move,
  PaintBucket,
  Pencil,
  Pipette,
  Redo2,
  SlidersHorizontal,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BoardConfig,
  DisplayConfig,
  DisplayInterface,
  DrawTool,
  FrameData,
  Language,
  OledTint,
  PixelFontId,
  SymmetryMode,
} from '../types/studio';
import {
  cloneBuffer,
  drawBitmapText,
  drawEllipse,
  drawLine,
  drawRect,
  floodFill,
  getPixelRgb,
  hexToRgb,
  plotBrush,
  quantizeRgb,
  rgbToHex,
  shiftBuffer,
} from '../engine/pixelBuffer';
import { buildMappedDisplayCanvas, renderHardwareSimulator } from '../engine/hardwareRenderer';
import { EncodedAnimationStats } from '../engine/codeGenerator';
import { getTranslations } from '../i18n/translations';

interface EditorViewProps {
  lang: Language;
  display: DisplayConfig;
  board: BoardConfig;
  interfaceType: DisplayInterface;
  stats: EncodedAnimationStats;
  frames: FrameData[];
  currentFrameIndex: number;
  activeTool: DrawTool;
  setActiveTool: (t: DrawTool) => void;
  activeColor: string;
  setActiveColor: (hex: string) => void;
  brushSize: number;
  setBrushSize: (s: number) => void;
  symmetry: SymmetryMode;
  setSymmetry: (s: SymmetryMode) => void;
  textString: string;
  setTextString: (s: string) => void;
  textFont: PixelFontId;
  setTextFont: (f: PixelFontId) => void;
  textScale: number;
  setTextScale: (s: number) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onCommitPixels: (newPixels: Uint8ClampedArray) => void;
  onPreviewPixels: (newPixels: Uint8ClampedArray) => void;
  onFlipH: () => void;
  onFlipV: () => void;
  onInvert: () => void;
  onClearFrame: () => void;
  onNudgeFrame: (dx: number, dy: number) => void;
  onUpdateDisplay: (next: DisplayConfig) => void;
  onOpenDisplayModal: () => void;
  onGoToExport: () => void;
}

const COLOR_SWATCHES = [
  '#ffffff', '#000000', '#ef4444', '#f97316', '#facc15', '#22c55e',
  '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#a855f7', '#ec4899',
  '#94a3b8', '#475569',
];

const QUICK_TINTS: Array<{ id: OledTint; bg: string; title: string }> = [
  { id: 'ice-blue', bg: '#50d4ff', title: 'Ice Blue' },
  { id: 'white', bg: '#f1f5f9', title: 'White' },
  { id: 'amber', bg: '#ffb01c', title: 'Amber' },
  { id: 'green', bg: '#2dff88', title: 'Green' },
  { id: 'dual-yellow-blue', bg: 'linear-gradient(180deg,#ffd828 45%,#3ec8ff 55%)', title: 'Yellow/Blue' },
];

export const EditorView: React.FC<EditorViewProps> = ({
  lang,
  display,
  board,
  interfaceType,
  stats,
  frames,
  currentFrameIndex,
  activeTool,
  setActiveTool,
  activeColor,
  setActiveColor,
  brushSize,
  setBrushSize,
  symmetry,
  setSymmetry,
  textString,
  setTextString,
  textFont,
  setTextFont,
  textScale,
  setTextScale,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onCommitPixels,
  onPreviewPixels,
  onFlipH,
  onFlipV,
  onInvert,
  onClearFrame,
  onNudgeFrame,
  onUpdateDisplay,
  onOpenDisplayModal,
  onGoToExport,
}) => {
  const t = getTranslations(lang);
  const currentFrame = frames[currentFrameIndex];
  const prevFrame = currentFrameIndex > 0 ? frames[currentFrameIndex - 1] : null;
  const nextFrame = currentFrameIndex < frames.length - 1 ? frames[currentFrameIndex + 1] : null;

  const editorWrapRef = useRef<HTMLDivElement | null>(null);
  const editorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniHwCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullHwCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [zoom, setZoom] = useState<number>(4);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [onionSkin, setOnionSkin] = useState<boolean>(false);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [fullscreenSim, setFullscreenSim] = useState<boolean>(false);

  // Clean shape filled toggle state derived from activeTool
  const isRectActive = activeTool === 'rect' || activeTool === 'rect_fill';
  const isCircleActive = activeTool === 'circle' || activeTool === 'circle_fill';
  const isShapeFilled = activeTool === 'rect_fill' || activeTool === 'circle_fill';

  // Pointer refs
  const isDrawingRef = useRef(false);
  const isPanningRef = useRef(false);
  const spaceDownRef = useRef(false);
  const panStartRef = useRef({ mx: 0, my: 0, px: 0, py: 0 });
  const drawStartRef = useRef({ x: 0, y: 0 });
  const lastPointRef = useRef({ x: 0, y: 0 });
  const baseBufferRef = useRef<Uint8ClampedArray | null>(null);
  const workingBufferRef = useRef<Uint8ClampedArray | null>(null);
  const eraseButtonRef = useRef(false);

  const fitCanvas = useCallback(() => {
    const wrap = editorWrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const availW = Math.max(140, rect.width - 72);
    const availH = Math.max(140, rect.height - 116);
    const best = Math.min(availW / display.width, availH / display.height);
    setZoom(Math.max(1, Math.min(24, Number(best.toFixed(2)))));
    setPan({ x: 0, y: 0 });
  }, [display.width, display.height]);

  useEffect(() => {
    const timer = setTimeout(fitCanvas, 40);
    return () => clearTimeout(timer);
  }, [fitCanvas]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        spaceDownRef.current = true;
      }
      if (e.key === 'Escape' && fullscreenSim) setFullscreenSim(false);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDownRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [fullscreenSim]);

  const getDrawRgb = useCallback(
    (forceErase: boolean) => {
      const eraseHex = display.colorMode === 'epaper3' ? '#ffffff' : '#000000';
      const raw = hexToRgb(forceErase || activeTool === 'eraser' ? eraseHex : activeColor);
      return quantizeRgb(raw.r, raw.g, raw.b, display.colorMode, display.visual.epaperAccent);
    },
    [activeColor, activeTool, display.colorMode, display.visual.epaperAccent]
  );

  // Render Pixel Canvas
  useEffect(() => {
    const canvas = editorCanvasRef.current;
    if (!canvas || !currentFrame) return;

    const scale = zoom;
    const cw = Math.max(1, Math.round(display.width * scale));
    const ch = Math.max(1, Math.round(display.height * scale));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = false;

    const activeBuf = workingBufferRef.current ?? currentFrame.pixels;
    const mapped = buildMappedDisplayCanvas(activeBuf, display);
    ctx.drawImage(mapped, 0, 0, cw, ch);

    // Onion skinning
    if (onionSkin && !isDrawingRef.current) {
      const drawGhost = (frame: FrameData | null, tint: string) => {
        if (!frame) return;
        const ghost = document.createElement('canvas');
        ghost.width = display.width;
        ghost.height = display.height;
        const gCtx = ghost.getContext('2d')!;
        const img = gCtx.createImageData(display.width, display.height);
        const rgb = hexToRgb(tint);
        for (let i = 0; i < frame.pixels.length; i += 4) {
          const lum = 0.299 * frame.pixels[i] + 0.587 * frame.pixels[i + 1] + 0.114 * frame.pixels[i + 2];
          const lit = display.colorMode === 'epaper3' ? lum < 200 : lum > 30;
          if (lit) {
            img.data[i] = rgb.r;
            img.data[i + 1] = rgb.g;
            img.data[i + 2] = rgb.b;
            img.data[i + 3] = 85;
          }
        }
        gCtx.putImageData(img, 0, 0);
        ctx.drawImage(ghost, 0, 0, cw, ch);
      };
      drawGhost(prevFrame, '#f43f5e');
      drawGhost(nextFrame, '#10b981');
    }

    // Text stamp hover preview
    if (activeTool === 'text' && hoverPos && textString.trim().length > 0 && !isDrawingRef.current) {
      const temp = cloneBuffer(activeBuf);
      drawBitmapText(
        temp,
        display.width,
        display.height,
        textString,
        hoverPos.x,
        hoverPos.y,
        getDrawRgb(false),
        textFont,
        textScale
      );
      const previewMapped = buildMappedDisplayCanvas(temp, display);
      ctx.save();
      ctx.globalAlpha = 0.78;
      ctx.drawImage(previewMapped, 0, 0, cw, ch);
      ctx.restore();
    }

    // Crisp pixel grid
    if (showGrid && scale >= 3.2) {
      ctx.save();
      ctx.strokeStyle =
        display.category === 'epaper' ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 1; x < display.width; x++) {
        const px = Math.round(x * scale) + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, ch);
      }
      for (let y = 1; y < display.height; y++) {
        const py = Math.round(y * scale) + 0.5;
        ctx.moveTo(0, py);
        ctx.lineTo(cw, py);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Dual-zone yellow/blue guide
    if (display.colorMode === 'mono1' && display.visual.oledTint === 'dual-yellow-blue') {
      const splitY = Math.round(display.visual.dualZoneSplitRow * scale) + 0.5;
      ctx.save();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, splitY);
      ctx.lineTo(cw, splitY);
      ctx.stroke();
      ctx.restore();
    }

    // Circular screen guide
    if (display.shape === 'circle') {
      ctx.save();
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.8)';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cw / 2, ch / 2, Math.min(cw, ch) / 2 - 1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Symmetry guides
    if (symmetry !== 'none') {
      ctx.save();
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.75)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.25;
      if (symmetry === 'horizontal' || symmetry === 'quad') {
        ctx.beginPath();
        ctx.moveTo(cw / 2, 0);
        ctx.lineTo(cw / 2, ch);
        ctx.stroke();
      }
      if (symmetry === 'vertical' || symmetry === 'quad') {
        ctx.beginPath();
        ctx.moveTo(0, ch / 2);
        ctx.lineTo(cw, ch / 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Brush cursor
    if (hoverPos && !isPanningRef.current && activeTool !== 'text' && activeTool !== 'move') {
      const isBrush = activeTool === 'pencil' || activeTool === 'eraser';
      const half = Math.floor(brushSize / 2);
      const bx = (hoverPos.x - (isBrush ? half : 0)) * scale;
      const by = (hoverPos.y - (isBrush ? half : 0)) * scale;
      const bSpan = (isBrush ? brushSize : 1) * scale;
      ctx.save();
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx + 0.5, by + 0.5, Math.max(2, bSpan - 1), Math.max(2, bSpan - 1));
      ctx.restore();
    }
  }, [
    currentFrame,
    prevFrame,
    nextFrame,
    display,
    zoom,
    showGrid,
    onionSkin,
    symmetry,
    hoverPos,
    activeTool,
    brushSize,
    textString,
    textFont,
    textScale,
    getDrawRgb,
  ]);

  // Render Docked Mini Hardware Preview & optional Fullscreen Simulator
  useEffect(() => {
    if (!currentFrame) return;
    if (miniHwCanvasRef.current) {
      renderHardwareSimulator(miniHwCanvasRef.current, currentFrame.pixels, display, interfaceType);
    }
    if (fullscreenSim && fullHwCanvasRef.current) {
      renderHardwareSimulator(fullHwCanvasRef.current, currentFrame.pixels, display, interfaceType);
    }
  }, [currentFrame, display, interfaceType, fullscreenSim]);

  // Pointer drawing handlers
  const eventToPixel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = editorCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * display.width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * display.height);
    return {
      x: Math.max(0, Math.min(display.width - 1, x)),
      y: Math.max(0, Math.min(display.height - 1, y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!currentFrame) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (e.button === 1 || spaceDownRef.current) {
      isPanningRef.current = true;
      panStartRef.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y };
      return;
    }

    const pt = eventToPixel(e);
    const isRightErase = e.button === 2;
    eraseButtonRef.current = isRightErase;

    if (activeTool === 'eyedropper' && !isRightErase) {
      const picked = getPixelRgb(currentFrame.pixels, display.width, pt.x, pt.y);
      setActiveColor(rgbToHex(picked.r, picked.g, picked.b));
      setActiveTool('pencil');
      return;
    }

    if (activeTool === 'text' && !isRightErase) {
      if (!textString.trim()) return;
      const buf = cloneBuffer(currentFrame.pixels);
      drawBitmapText(buf, display.width, display.height, textString, pt.x, pt.y, getDrawRgb(false), textFont, textScale);
      onCommitPixels(buf);
      return;
    }

    if (activeTool === 'bucket' && !isRightErase) {
      const buf = cloneBuffer(currentFrame.pixels);
      floodFill(buf, display.width, display.height, pt.x, pt.y, getDrawRgb(false));
      onCommitPixels(buf);
      return;
    }

    isDrawingRef.current = true;
    drawStartRef.current = pt;
    lastPointRef.current = pt;
    baseBufferRef.current = cloneBuffer(currentFrame.pixels);
    const work = cloneBuffer(currentFrame.pixels);
    workingBufferRef.current = work;

    if (activeTool === 'pencil' || activeTool === 'eraser' || isRightErase) {
      plotBrush(work, display.width, display.height, pt.x, pt.y, getDrawRgb(isRightErase), brushSize, symmetry);
      onPreviewPixels(cloneBuffer(work));
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPanningRef.current) {
      setPan({
        x: panStartRef.current.px + (e.clientX - panStartRef.current.mx),
        y: panStartRef.current.py + (e.clientY - panStartRef.current.my),
      });
      return;
    }

    const pt = eventToPixel(e);
    setHoverPos(pt);

    if (!isDrawingRef.current || !baseBufferRef.current || !workingBufferRef.current) return;
    const isRightErase = eraseButtonRef.current;

    if (activeTool === 'pencil' || activeTool === 'eraser' || isRightErase) {
      drawLine(
        workingBufferRef.current,
        display.width,
        display.height,
        lastPointRef.current.x,
        lastPointRef.current.y,
        pt.x,
        pt.y,
        getDrawRgb(isRightErase),
        brushSize,
        symmetry
      );
      lastPointRef.current = pt;
      onPreviewPixels(cloneBuffer(workingBufferRef.current));
      return;
    }

    if (activeTool === 'move') {
      const dx = pt.x - drawStartRef.current.x;
      const dy = pt.y - drawStartRef.current.y;
      const shifted = shiftBuffer(
        baseBufferRef.current,
        display.width,
        display.height,
        dx,
        dy,
        true,
        display.colorMode === 'epaper3' ? '#ffffff' : '#000000'
      );
      workingBufferRef.current = shifted;
      onPreviewPixels(cloneBuffer(shifted));
      return;
    }

    const fresh = cloneBuffer(baseBufferRef.current);
    const rgb = getDrawRgb(false);
    if (activeTool === 'line') {
      drawLine(fresh, display.width, display.height, drawStartRef.current.x, drawStartRef.current.y, pt.x, pt.y, rgb, brushSize, symmetry);
    } else if (activeTool === 'rect' || activeTool === 'rect_fill') {
      drawRect(fresh, display.width, display.height, drawStartRef.current.x, drawStartRef.current.y, pt.x, pt.y, rgb, activeTool === 'rect_fill', brushSize, symmetry);
    } else if (activeTool === 'circle' || activeTool === 'circle_fill') {
      drawEllipse(fresh, display.width, display.height, drawStartRef.current.x, drawStartRef.current.y, pt.x, pt.y, rgb, activeTool === 'circle_fill', brushSize, symmetry);
    }
    workingBufferRef.current = fresh;
    onPreviewPixels(cloneBuffer(fresh));
  };

  const handlePointerUp = () => {
    if (isPanningRef.current) {
      isPanningRef.current = false;
      return;
    }
    if (isDrawingRef.current && workingBufferRef.current) {
      const finalBuf = cloneBuffer(workingBufferRef.current);
      isDrawingRef.current = false;
      workingBufferRef.current = null;
      baseBufferRef.current = null;
      onCommitPixels(finalBuf);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    setZoom((z) => Math.max(0.75, Math.min(28, Number((z * factor).toFixed(2)))));
  };

  const fmtBytes = (b: number) => (b >= 1024 ? `${(b / 1024).toFixed(1)} KB` : `${b} B`);
  const flashPct = Math.min(100, (stats.totalRawBytes / (board.flashKB * 1024)) * 100);
  const overFlash = stats.totalRawBytes > board.flashKB * 1024 * 0.85;

  const toolButtons: Array<{
    id: DrawTool;
    activeMatch: boolean;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'pencil', activeMatch: activeTool === 'pencil', label: t.toolPencil, icon: <Pencil className="w-3.5 h-3.5" /> },
    { id: 'eraser', activeMatch: activeTool === 'eraser', label: t.toolEraser, icon: <Eraser className="w-3.5 h-3.5" /> },
    { id: 'bucket', activeMatch: activeTool === 'bucket', label: t.toolBucket, icon: <PaintBucket className="w-3.5 h-3.5" /> },
    { id: 'line', activeMatch: activeTool === 'line', label: t.toolLine, icon: <Minus className="w-3.5 h-3.5 -rotate-45" /> },
    { id: isShapeFilled && isRectActive ? 'rect_fill' : 'rect', activeMatch: isRectActive, label: t.toolRect, icon: <Square className="w-3.5 h-3.5" /> },
    { id: isShapeFilled && isCircleActive ? 'circle_fill' : 'circle', activeMatch: isCircleActive, label: t.toolCircle, icon: <Circle className="w-3.5 h-3.5" /> },
    { id: 'text', activeMatch: activeTool === 'text', label: t.toolText, icon: <Type className="w-3.5 h-3.5" /> },
    { id: 'eyedropper', activeMatch: activeTool === 'eyedropper', label: t.toolEyedropper, icon: <Pipette className="w-3.5 h-3.5" /> },
    { id: 'move', activeMatch: activeTool === 'move', label: t.toolMove, icon: <Move className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden">
      {/* LEFT PANEL: Labeled Tools + Contextual Options + Always-Visible Color Picker */}
      <aside className="w-[234px] shrink-0 bg-white dark:bg-[#1f2228] border-r border-gray-200 dark:border-[#2e323b] flex flex-col overflow-y-auto p-3 space-y-3.5">
        {/* Drawing Tools Grid */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
            {t.toolsTitle}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {toolButtons.map((btn) => (
              <button
                key={btn.label}
                onClick={() => setActiveTool(btn.id)}
                className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  btn.activeMatch
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-gray-50 dark:bg-[#272b34] text-gray-700 dark:text-gray-200 border-gray-200 dark:border-[#343945] hover:bg-gray-100 dark:hover:bg-[#303541]'
                }`}
              >
                {btn.icon}
                <span className="truncate">{btn.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Contextual: Shape Fill Toggle */}
        {(isRectActive || isCircleActive) && (
          <div className="grid grid-cols-2 gap-1 bg-gray-100 dark:bg-[#17191e] p-1 rounded-lg">
            <button
              onClick={() => setActiveTool(isRectActive ? 'rect' : 'circle')}
              className={`py-1 rounded-md text-xs font-medium cursor-pointer ${
                !isShapeFilled
                  ? 'bg-white dark:bg-[#2a2f3a] text-gray-900 dark:text-white shadow-sm'
                  : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              {t.shapeOutline}
            </button>
            <button
              onClick={() => setActiveTool(isRectActive ? 'rect_fill' : 'circle_fill')}
              className={`py-1 rounded-md text-xs font-medium cursor-pointer ${
                isShapeFilled
                  ? 'bg-white dark:bg-[#2a2f3a] text-gray-900 dark:text-white shadow-sm'
                  : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              {t.shapeFilled}
            </button>
          </div>
        )}

        {/* Contextual: Text Tool Settings */}
        {activeTool === 'text' && (
          <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/25 border border-blue-200 dark:border-blue-900/50 space-y-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-blue-900 dark:text-blue-200">
                {t.textContent}
              </span>
              <input
                type="text"
                value={textString}
                onChange={(e) => setTextString(e.target.value)}
                className="w-full bg-white dark:bg-[#17191e] border border-blue-300 dark:border-blue-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-gray-900 dark:text-white outline-none focus:border-blue-600"
              />
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={textFont}
                onChange={(e) => setTextFont(e.target.value as PixelFontId)}
                className="bg-white dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] rounded-md px-1.5 py-1 text-[11px] text-gray-800 dark:text-gray-100"
              >
                <option value="5x7">5×7 UA/EN</option>
                <option value="3x5">{lang === 'uk' ? '3×5 Малий' : '3×5 Micro'}</option>
                <option value="8x8">{lang === 'uk' ? '8×8 Жирний' : '8×8 Bold'}</option>
              </select>
              <select
                value={textScale}
                onChange={(e) => setTextScale(Number(e.target.value))}
                className="bg-white dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] rounded-md px-1.5 py-1 text-[11px] font-mono text-gray-800 dark:text-gray-100"
              >
                <option value={1}>1×</option>
                <option value={2}>2×</option>
                <option value={3}>3×</option>
                <option value={4}>4×</option>
              </select>
            </div>
            <p className="text-[10px] text-blue-700 dark:text-blue-300 leading-snug">{t.textHint}</p>
          </div>
        )}

        {/* Brush Size & Symmetry */}
        {activeTool !== 'bucket' && activeTool !== 'eyedropper' && activeTool !== 'text' && activeTool !== 'move' && (
          <div className="space-y-3 pt-1 border-t border-gray-100 dark:border-[#2a2e37]">
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                {t.brushSize}
              </span>
              <div className="grid grid-cols-4 gap-1">
                {[1, 2, 3, 5].map((sz) => (
                  <button
                    key={sz}
                    onClick={() => setBrushSize(sz)}
                    className={`py-1 rounded-md text-xs font-mono border cursor-pointer ${
                      brushSize === sz
                        ? 'bg-gray-900 dark:bg-white text-white dark:text-gray-900 border-transparent font-semibold'
                        : 'bg-gray-50 dark:bg-[#272b34] text-gray-700 dark:text-gray-300 border-gray-200 dark:border-[#343945]'
                    }`}
                  >
                    {sz}px
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                {t.symmetry}
              </span>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    ['none', t.symNone],
                    ['horizontal', t.symH],
                    ['vertical', t.symV],
                    ['quad', t.symQuad],
                  ] as Array<[SymmetryMode, string]>
                ).map(([sm, lbl]) => (
                  <button
                    key={sm}
                    onClick={() => setSymmetry(sm)}
                    className={`py-1 rounded-md text-[11px] font-medium border cursor-pointer ${
                      symmetry === sm
                        ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-500 text-blue-700 dark:text-blue-300'
                        : 'bg-gray-50 dark:bg-[#272b34] border-gray-200 dark:border-[#343945] text-gray-600 dark:text-gray-300'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Always-Visible Adaptive Color Palette */}
        <div className="space-y-2 pt-2 border-t border-gray-100 dark:border-[#2a2e37]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
              {t.colorTitle}
            </span>
            <span className="text-[10px] font-mono text-gray-400 uppercase">{display.colorMode}</span>
          </div>

          {display.colorMode === 'mono1' && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => setActiveColor('#ffffff')}
                className={`p-2 rounded-lg border flex items-center gap-2 text-xs font-medium cursor-pointer ${
                  activeColor.toLowerCase() === '#ffffff'
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-200'
                    : 'border-gray-200 dark:border-[#343945] text-gray-700 dark:text-gray-300'
                }`}
              >
                <span className="w-4 h-4 rounded-sm bg-sky-400 border border-black/15 shrink-0" />
                <span className="truncate">{t.pixelOn}</span>
              </button>
              <button
                onClick={() => setActiveColor('#000000')}
                className={`p-2 rounded-lg border flex items-center gap-2 text-xs font-medium cursor-pointer ${
                  activeColor.toLowerCase() === '#000000'
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-200'
                    : 'border-gray-200 dark:border-[#343945] text-gray-700 dark:text-gray-300'
                }`}
              >
                <span className="w-4 h-4 rounded-sm bg-gray-950 border border-gray-400 shrink-0" />
                <span className="truncate">{t.pixelOff}</span>
              </button>
            </div>
          )}

          {display.colorMode === 'gray4' && (
            <div className="grid grid-cols-8 gap-1">
              {Array.from({ length: 16 }, (_, i) => {
                const v = Math.round((i / 15) * 255);
                const hex = `#${v.toString(16).padStart(2, '0').repeat(3)}`;
                return (
                  <button
                    key={i}
                    onClick={() => setActiveColor(hex)}
                    className={`h-6 rounded border cursor-pointer ${
                      activeColor.toLowerCase() === hex
                        ? 'border-blue-600 ring-2 ring-blue-500/40'
                        : 'border-gray-300 dark:border-gray-600'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                );
              })}
            </div>
          )}

          {display.colorMode === 'epaper3' && (
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { hex: '#000000', lbl: lang === 'uk' ? 'Чорний' : 'Black' },
                { hex: '#ffffff', lbl: lang === 'uk' ? 'Білий' : 'White' },
                {
                  hex: display.visual.epaperAccent === 'yellow' ? '#ebc314' : '#d71e1e',
                  lbl:
                    display.visual.epaperAccent === 'yellow'
                      ? lang === 'uk'
                        ? 'Жовтий'
                        : 'Yellow'
                      : lang === 'uk'
                        ? 'Черв.'
                        : 'Red',
                },
              ].map((sw) => (
                <button
                  key={sw.hex}
                  onClick={() => setActiveColor(sw.hex)}
                  className={`p-1.5 rounded-lg border flex flex-col items-center gap-1 text-[10px] font-medium cursor-pointer ${
                    activeColor.toLowerCase() === sw.hex
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30'
                      : 'border-gray-200 dark:border-[#343945]'
                  }`}
                >
                  <span className="w-5 h-5 rounded border border-gray-300" style={{ backgroundColor: sw.hex }} />
                  <span>{sw.lbl}</span>
                </button>
              ))}
            </div>
          )}

          {(display.colorMode === 'rgb565' || display.colorMode === 'rgb332') && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={activeColor}
                  onChange={(e) => setActiveColor(e.target.value)}
                  className="w-9 h-8 rounded border border-gray-300 dark:border-gray-600 cursor-pointer"
                />
                <input
                  type="text"
                  value={activeColor.toUpperCase()}
                  onChange={(e) => {
                    if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value)) setActiveColor(e.target.value);
                  }}
                  className="flex-1 bg-gray-50 dark:bg-[#17191e] border border-gray-200 dark:border-[#343945] rounded-md px-2 py-1 text-xs font-mono text-gray-900 dark:text-white outline-none"
                />
              </div>
              <div className="grid grid-cols-7 gap-1">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => setActiveColor(hex)}
                    className={`h-6 rounded border cursor-pointer ${
                      activeColor.toLowerCase() === hex
                        ? 'border-blue-600 ring-2 ring-blue-500/40'
                        : 'border-gray-300 dark:border-gray-600'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Frame Quick Actions */}
        <div className="space-y-2 pt-2 border-t border-gray-100 dark:border-[#2a2e37]">
          <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
            {t.frameActions}
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={onFlipH}
              className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-gray-50 dark:bg-[#272b34] hover:bg-gray-100 dark:hover:bg-[#313642] border border-gray-200 dark:border-[#343945] text-[11px] text-gray-700 dark:text-gray-200 cursor-pointer"
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              <span>H</span>
            </button>
            <button
              onClick={onFlipV}
              className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-gray-50 dark:bg-[#272b34] hover:bg-gray-100 dark:hover:bg-[#313642] border border-gray-200 dark:border-[#343945] text-[11px] text-gray-700 dark:text-gray-200 cursor-pointer"
            >
              <FlipVertical2 className="w-3.5 h-3.5" />
              <span>V</span>
            </button>
            <button
              onClick={onInvert}
              className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-gray-50 dark:bg-[#272b34] hover:bg-gray-100 dark:hover:bg-[#313642] border border-gray-200 dark:border-[#343945] text-[11px] text-gray-700 dark:text-gray-200 cursor-pointer"
            >
              <Contrast className="w-3.5 h-3.5" />
              <span>{t.invert}</span>
            </button>
            <button
              onClick={onClearFrame}
              className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/50 border border-red-200 dark:border-red-900/50 text-[11px] text-red-600 dark:text-red-400 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t.clearFrame}</span>
            </button>
          </div>

          {/* Subtle 1px shift row */}
          <div className="flex items-center justify-between pt-1" title={t.nudgeTitle}>
            <span className="text-[10px] text-gray-400">1px:</span>
            <div className="flex items-center gap-1">
              <button onClick={() => onNudgeFrame(-1, 0)} className="p-1 rounded bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#323845] text-gray-600 dark:text-gray-300 cursor-pointer">
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => onNudgeFrame(0, -1)} className="p-1 rounded bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#323845] text-gray-600 dark:text-gray-300 cursor-pointer">
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => onNudgeFrame(0, 1)} className="p-1 rounded bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#323845] text-gray-600 dark:text-gray-300 cursor-pointer">
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => onNudgeFrame(1, 0)} className="p-1 rounded bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#323845] text-gray-600 dark:text-gray-300 cursor-pointer">
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* CENTER: Spacious Interactive Pixel Canvas */}
      <main
        ref={editorWrapRef}
        onWheel={handleWheel}
        className="relative flex-1 min-w-0 min-h-0 workbench-bg overflow-hidden flex items-center justify-center"
      >
        {/* Top Clean Floating Bar */}
        <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-1 bg-white/95 dark:bg-[#22262e]/95 backdrop-blur border border-gray-200 dark:border-[#343945] shadow-sm rounded-xl p-1">
            <button
              onClick={onUndo}
              disabled={!canUndo}
              title={t.undo}
              className="p-1.5 rounded-lg text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-[#2e333e] disabled:opacity-30 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={onRedo}
              disabled={!canRedo}
              title={t.redo}
              className="p-1.5 rounded-lg text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-[#2e333e] disabled:opacity-30 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <div className="w-px h-5 bg-gray-200 dark:bg-[#343945] mx-0.5" />
            <button
              onClick={() => setShowGrid((g) => !g)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                showGrid
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                  : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-[#2e333e]'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span>{t.grid}</span>
            </button>
            <button
              onClick={() => setOnionSkin((o) => !o)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                onionSkin
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                  : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-[#2e333e]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.onionSkin}</span>
            </button>
          </div>

          <div className="pointer-events-auto flex items-center gap-1 bg-white/95 dark:bg-[#22262e]/95 backdrop-blur border border-gray-200 dark:border-[#343945] shadow-sm rounded-xl p-1 text-xs font-mono">
            <button
              onClick={() => setZoom((z) => Math.max(0.75, Number((z * 0.8).toFixed(2))))}
              className="p-1.5 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-[#2e333e] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 text-gray-800 dark:text-gray-200 min-w-[46px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={() => setZoom((z) => Math.min(28, Number((z * 1.25).toFixed(2))))}
              className="p-1.5 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-[#2e333e] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={fitCanvas}
              className="px-2 py-1 rounded-lg text-[11px] font-sans font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-[#2e333e] cursor-pointer"
            >
              {t.fitZoom}
            </button>
          </div>
        </div>

        {/* Pixel Editor Canvas */}
        <div
          style={{ transform: `translate(${pan.x}px, ${pan.y}px)` }}
          className="relative shadow-xl rounded-sm overflow-hidden ring-1 ring-black/15 dark:ring-white/15"
        >
          <canvas
            ref={editorCanvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => setHoverPos(null)}
            onContextMenu={(e) => e.preventDefault()}
            className="block touch-none cursor-crosshair"
          />
        </div>

        {/* Subtle bottom coordinates bar */}
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between pointer-events-none text-[11px] text-gray-500 dark:text-gray-400">
          <div className="bg-white/90 dark:bg-[#22262e]/90 border border-gray-200 dark:border-[#343945] rounded-lg px-2.5 py-1 font-mono flex items-center gap-2">
            <span className="font-semibold text-gray-800 dark:text-gray-100">
              {display.width}×{display.height}
            </span>
            {hoverPos && (
              <span>
                X:{hoverPos.x} Y:{hoverPos.y}
              </span>
            )}
          </div>
          <div className="hidden xl:block bg-white/85 dark:bg-[#22262e]/85 border border-gray-200 dark:border-[#343945] rounded-lg px-2.5 py-1">
            {t.tipDraw}
          </div>
        </div>
      </main>

      {/* RIGHT PANEL: Calm Docked Live Display Preview & Summary */}
      <aside className="w-[280px] xl:w-[300px] shrink-0 bg-white dark:bg-[#1f2228] border-l border-gray-200 dark:border-[#2e323b] flex flex-col overflow-y-auto p-3 space-y-3">
        {/* Live Hardware Module Preview Card */}
        <div className="rounded-xl border border-gray-200 dark:border-[#323742] overflow-hidden bg-gray-50 dark:bg-[#181a1f] shrink-0">
          <div className="px-3 py-2 border-b border-gray-200 dark:border-[#2e323b] bg-white dark:bg-[#22262e] flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-800 dark:text-gray-100">
              {t.liveDisplayTitle}
            </span>
            <button
              onClick={() => setFullscreenSim(true)}
              className="p-1 rounded-md text-gray-500 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-[#313642] cursor-pointer"
              title={t.expandPreview}
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Physical dark preview tray so OLED/TFT glow looks realistic even in Light Mode */}
          <div className="bg-[#12151b] p-2.5 flex items-center justify-center h-[168px]">
            <canvas
              ref={miniHwCanvasRef}
              width={360}
              height={220}
              className="max-w-full max-h-[156px] object-contain"
            />
          </div>

          {/* Quick OLED tint / Bezel bar */}
          <div className="px-3 py-2.5 bg-white dark:bg-[#22262e] border-t border-gray-200 dark:border-[#2e323b] space-y-2">
            {(display.colorMode === 'mono1' || display.colorMode === 'gray4') && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-gray-500 dark:text-gray-400">{t.quickTint}</span>
                <div className="flex items-center gap-1.5">
                  {QUICK_TINTS.map((qt) => (
                    <button
                      key={qt.id}
                      onClick={() =>
                        onUpdateDisplay({
                          ...display,
                          visual: { ...display.visual, oledTint: qt.id },
                        })
                      }
                      title={qt.title}
                      className={`w-5 h-5 rounded-full border cursor-pointer ${
                        display.visual.oledTint === qt.id
                          ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-[#22262e] border-black/20'
                          : 'border-black/20'
                      }`}
                      style={{ background: qt.bg }}
                    />
                  ))}
                </div>
              </div>
            )}

            <label className="flex items-center justify-between text-[11px] text-gray-600 dark:text-gray-300 cursor-pointer">
              <span>{t.showBezelShort}</span>
              <input
                type="checkbox"
                checked={display.visual.showBezel}
                onChange={(e) =>
                  onUpdateDisplay({
                    ...display,
                    visual: { ...display.visual, showBezel: e.target.checked },
                  })
                }
                className="accent-blue-600"
              />
            </label>
          </div>
        </div>

        {/* Active Display Card */}
        <div className="rounded-xl border border-gray-200 dark:border-[#323742] p-3.5 space-y-2.5 bg-white dark:bg-[#242830]">
          <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
            {t.yourDisplay}
          </div>
          <div>
            <div className="text-sm font-bold text-gray-900 dark:text-white">{display.name}</div>
            <div className="text-xs text-gray-500 dark:text-gray-400 font-mono mt-0.5">
              {display.width}×{display.height} px • {display.controller} • {display.colorMode.toUpperCase()}
            </div>
          </div>
          <button
            onClick={onOpenDisplayModal}
            className="w-full py-2 px-3 rounded-lg bg-gray-100 dark:bg-[#2f343f] hover:bg-gray-200 dark:hover:bg-[#3a404d] text-xs font-semibold text-gray-800 dark:text-gray-100 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{t.changeDisplay}</span>
          </button>
        </div>

        {/* Quick Memory & Go To Code Card */}
        <div className="rounded-xl border border-gray-200 dark:border-[#323742] p-3.5 space-y-3 bg-white dark:bg-[#242830]">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-gray-700 dark:text-gray-200">{t.quickStats}</span>
            <span className="font-mono text-[11px] text-gray-500 dark:text-gray-400">
              {board.name.split(' ')[0]} ({board.flashKB >= 1024 ? `${board.flashKB / 1024}MB` : `${board.flashKB}KB`})
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="h-2 rounded-full bg-gray-100 dark:bg-[#17191e] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  overFlash ? 'bg-red-500' : flashPct > 65 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.max(3, flashPct)}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono text-gray-500 dark:text-gray-400">
              <span>{fmtBytes(stats.totalRawBytes)}</span>
              <span className="text-emerald-600 dark:text-emerald-400">
                RLE: {fmtBytes(stats.totalCompressedBytes)}
              </span>
            </div>
          </div>

          <button
            onClick={onGoToExport}
            className="w-full py-2.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {t.openCodeTab}
          </button>
        </div>
      </aside>

      {/* Optional Fullscreen Hardware Preview Lightbox */}
      {fullscreenSim && (
        <div
          onClick={() => setFullscreenSim(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#12151b] border border-gray-700 rounded-2xl p-6 max-w-3xl w-full flex flex-col items-center gap-4 shadow-2xl"
          >
            <div className="w-full flex items-center justify-between text-white">
              <span className="text-sm font-semibold">
                {display.name} ({display.width}×{display.height})
              </span>
              <button
                onClick={() => setFullscreenSim(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <canvas ref={fullHwCanvasRef} width={760} height={520} className="max-w-full max-h-[68vh]" />
          </div>
        </div>
      )}
    </div>
  );
};
