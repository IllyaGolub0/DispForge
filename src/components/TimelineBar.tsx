import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  SkipBack,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import { DisplayConfig, FrameData, Language, PlaybackLoopMode } from '../types/studio';
import { buildMappedDisplayCanvas } from '../engine/hardwareRenderer';
import { getTranslations } from '../i18n/translations';

interface TimelineBarProps {
  lang: Language;
  display: DisplayConfig;
  frames: FrameData[];
  currentFrameIndex: number;
  setCurrentFrameIndex: (idx: number) => void;
  selectedFrameIds: Set<string>;
  setSelectedFrameIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  isPlaying: boolean;
  setIsPlaying: (p: boolean) => void;
  fps: number;
  setFps: (fps: number) => void;
  loopMode: PlaybackLoopMode;
  setLoopMode: (mode: PlaybackLoopMode) => void;
  onAddFrame: () => void;
  onDuplicateFrame: () => void;
  onDeleteFrame: () => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
  onMoveFrame: (dir: -1 | 1) => void;
  onReverseFrames: () => void;
  onSetFrameDuration: (idx: number, ms: number | null) => void;
}

const FrameThumb: React.FC<{
  frame: FrameData;
  display: DisplayConfig;
  index: number;
  isActive: boolean;
  isSelected: boolean;
  showCheckboxes: boolean;
  globalFps: number;
  onCardClick: (e: React.MouseEvent) => void;
  onToggleCheck: (e: React.MouseEvent) => void;
}> = ({
  frame,
  display,
  index,
  isActive,
  isSelected,
  showCheckboxes,
  globalFps,
  onCardClick,
  onToggleCheck,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const mapped = buildMappedDisplayCanvas(frame.pixels, display);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = display.category === 'epaper' ? '#e0dfd6' : '#0b0e14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const scale = Math.min(canvas.width / display.width, canvas.height / display.height);
    const dw = Math.max(1, Math.round(display.width * scale));
    const dh = Math.max(1, Math.round(display.height * scale));
    const dx = Math.floor((canvas.width - dw) / 2);
    const dy = Math.floor((canvas.height - dh) / 2);

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(mapped, dx, dy, dw, dh);
  }, [frame.pixels, display]);

  const effectiveMs = frame.durationMs ?? Math.round(1000 / Math.max(1, globalFps));

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onCardClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onCardClick(e as unknown as React.MouseEvent);
        }
      }}
      className={`group relative shrink-0 w-[90px] h-[68px] rounded-xl overflow-hidden border-2 transition-all cursor-pointer flex flex-col ${
        isSelected
          ? 'border-red-500 ring-2 ring-red-500/25 shadow-sm'
          : isActive
            ? 'border-blue-600 ring-2 ring-blue-500/25 shadow-sm'
            : 'border-gray-200 dark:border-[#323742] hover:border-gray-400 dark:hover:border-gray-500'
      }`}
    >
      {/* Multi-select checkbox (visible on hover, when selected, or in select mode) */}
      <button
        type="button"
        onClick={onToggleCheck}
        aria-label={`Select frame ${index + 1}`}
        className={`absolute top-1 left-1 z-10 w-5 h-5 rounded-md flex items-center justify-center border transition-all cursor-pointer ${
          isSelected
            ? 'bg-blue-600 border-blue-600 text-white opacity-100 shadow-sm'
            : showCheckboxes
              ? 'bg-white/90 dark:bg-[#1f2228]/90 border-gray-400 dark:border-gray-500 text-transparent opacity-100 hover:border-blue-500'
              : 'bg-white/85 dark:bg-[#1f2228]/85 border-gray-400 dark:border-gray-500 text-transparent opacity-0 group-hover:opacity-100 hover:border-blue-500'
        }`}
      >
        <Check className="w-3 h-3 stroke-[3]" />
      </button>

      <canvas ref={canvasRef} width={88} height={48} className="w-full h-[46px] block" />

      {/* Subtle highlight tint when selected */}
      {isSelected && (
        <div className="pointer-events-none absolute inset-0 bg-blue-500/12" />
      )}

      <div className="h-[20px] px-1.5 bg-white dark:bg-[#242830] border-t border-gray-200 dark:border-[#323742] flex items-center justify-between text-[10px] font-mono">
        <span
          className={
            isSelected
              ? 'text-red-500 dark:text-red-400 font-bold'
              : isActive
                ? 'text-blue-600 dark:text-blue-400 font-bold'
                : 'text-gray-500 dark:text-gray-400'
          }
        >
          #{index + 1}
        </span>
        <span className={frame.durationMs !== null ? 'text-amber-600 dark:text-amber-400' : 'text-gray-400'}>
          {effectiveMs}ms
        </span>
      </div>
    </div>
  );
};

export const TimelineBar: React.FC<TimelineBarProps> = ({
  lang,
  display,
  frames,
  currentFrameIndex,
  setCurrentFrameIndex,
  selectedFrameIds,
  setSelectedFrameIds,
  isPlaying,
  setIsPlaying,
  fps,
  setFps,
  loopMode,
  setLoopMode,
  onAddFrame,
  onDuplicateFrame,
  onDeleteFrame,
  onDeleteSelected,
  onDuplicateSelected,
  onMoveFrame,
  onReverseFrames,
  onSetFrameDuration,
}) => {
  const t = getTranslations(lang);
  const currentFrame = frames[currentFrameIndex];
  const [selectMode, setSelectMode] = useState(false);
  const anchorIndexRef = useRef<number>(currentFrameIndex);

  const selectedCount = selectedFrameIds.size;
  const hasSelection = selectedCount > 0;
  const showCheckboxes = selectMode || hasSelection;

  const cycleLoop = () => {
    const order: PlaybackLoopMode[] = ['loop', 'pingpong', 'once'];
    setLoopMode(order[(order.indexOf(loopMode) + 1) % order.length]);
  };

  const loopText =
    loopMode === 'loop' ? t.loopNormal : loopMode === 'pingpong' ? t.loopPingPong : t.loopOnce;

  const toggleFrameId = (id: string, idx: number, shiftKey: boolean) => {
    setSelectedFrameIds((prev) => {
      const next = new Set(prev);
      if (shiftKey) {
        const start = Math.min(anchorIndexRef.current, idx);
        const end = Math.max(anchorIndexRef.current, idx);
        for (let i = start; i <= end; i++) {
          if (frames[i]) next.add(frames[i].id);
        }
      } else {
        if (next.has(id)) next.delete(id);
        else next.add(id);
        anchorIndexRef.current = idx;
      }
      return next;
    });
  };

  const handleCardClick = (e: React.MouseEvent, frame: FrameData, idx: number) => {
    if (e.shiftKey) {
      e.preventDefault();
      toggleFrameId(frame.id, idx, true);
      setCurrentFrameIndex(idx);
      return;
    }
    if (e.ctrlKey || e.metaKey || selectMode) {
      e.preventDefault();
      toggleFrameId(frame.id, idx, false);
      setCurrentFrameIndex(idx);
      return;
    }
    // Normal click: switch to frame & clear multi-selection
    if (hasSelection) setSelectedFrameIds(new Set());
    anchorIndexRef.current = idx;
    setCurrentFrameIndex(idx);
  };

  const handleSelectAll = () => {
    setSelectedFrameIds(new Set(frames.map((f) => f.id)));
  };

  const handleClearSelection = () => {
    setSelectedFrameIds(new Set());
    setSelectMode(false);
  };

  return (
    <section className="h-[132px] shrink-0 bg-white dark:bg-[#1f2228] border-t border-gray-200 dark:border-[#2e323b] flex flex-col z-10">
      {/* Top Control Strip */}
      <div className="h-10 px-3 sm:px-4 border-b border-gray-100 dark:border-[#2b2f38] flex items-center justify-between gap-3 overflow-x-auto">
        {hasSelection ? (
          /* Clean Multi-Selection Action Bar */
          <div className="flex items-center justify-between w-full gap-2">
            <div className="flex items-center gap-2 shrink-0">
              <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-bold">
                {t.selectedCount}: {selectedCount} / {frames.length}
              </span>
              <button
                onClick={handleSelectAll}
                className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#313642] text-xs font-medium text-gray-700 dark:text-gray-200 cursor-pointer"
              >
                {t.selectAll}
              </button>
              <button
                onClick={handleClearSelection}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#313642] text-xs font-medium text-gray-600 dark:text-gray-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>{t.clearSelection}</span>
              </button>
              <span className="hidden xl:inline text-[11px] text-gray-400 ml-1">
                {t.selectHint}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={onDuplicateSelected}
                className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#313642] text-xs font-semibold text-gray-800 dark:text-gray-100 cursor-pointer"
              >
                <CopyPlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>
                  {t.duplicateSelected} ({selectedCount})
                </span>
              </button>
              <button
                onClick={() => {
                  onDeleteSelected();
                  setSelectMode(false);
                }}
                className="flex items-center gap-1.5 px-3.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {t.deleteSelected} ({selectedCount})
                </span>
              </button>
            </div>
          </div>
        ) : (
          /* Standard Playback & Frame Bar */
          <>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => setCurrentFrameIndex((currentFrameIndex - 1 + frames.length) % frames.length)}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-[#2b303a] text-gray-600 dark:text-gray-300 cursor-pointer"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={() => setIsPlaying(!isPlaying)}
                className={`px-3 py-1 rounded-lg flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  isPlaying
                    ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900'
                    : 'bg-blue-600 hover:bg-blue-700 text-white'
                }`}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? t.pause : t.play}</span>
              </button>

              <button
                onClick={() => setCurrentFrameIndex((currentFrameIndex + 1) % frames.length)}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-[#2b303a] text-gray-600 dark:text-gray-300 cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={cycleLoop}
                className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#313642] text-xs font-medium text-gray-700 dark:text-gray-200 flex items-center gap-1.5 cursor-pointer"
              >
                {loopMode === 'once' ? <Repeat1 className="w-3.5 h-3.5" /> : <Repeat className="w-3.5 h-3.5" />}
                <span>{loopText}</span>
              </button>

              <div className="w-px h-4 bg-gray-200 dark:bg-[#343945] mx-1" />

              <div className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                <span>{t.fps}:</span>
                <input
                  type="range"
                  min={1}
                  max={60}
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value))}
                  className="w-20"
                />
                <span className="font-mono font-semibold text-gray-900 dark:text-white min-w-[54px]">
                  {fps} {t.fpsUnit}
                </span>
              </div>

              {currentFrame && (
                <div className="hidden lg:flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 ml-2">
                  <span>{t.frameDelay} #{currentFrameIndex + 1}:</span>
                  <input
                    type="number"
                    min={15}
                    max={10000}
                    step={10}
                    placeholder={`${Math.round(1000 / Math.max(1, fps))}`}
                    value={currentFrame.durationMs ?? ''}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      onSetFrameDuration(currentFrameIndex, val === '' ? null : Math.max(15, Number(val)));
                    }}
                    className="w-16 bg-gray-50 dark:bg-[#17191e] border border-gray-200 dark:border-[#343945] rounded-md px-2 py-0.5 text-xs font-mono text-gray-900 dark:text-white outline-none focus:border-blue-500"
                  />
                  <span>ms</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-xs font-mono text-gray-500 dark:text-gray-400 mr-1">
                {currentFrameIndex + 1} / {frames.length}
              </span>
              <button
                onClick={() => setSelectMode((s) => !s)}
                title={t.selectHint}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  selectMode
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#313642] text-gray-800 dark:text-gray-100'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.selectFrames}</span>
              </button>
              <button
                onClick={onAddFrame}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#313642] text-xs font-medium text-gray-800 dark:text-gray-100 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span className="hidden sm:inline">{t.addFrame}</span>
              </button>
              <button
                onClick={onDuplicateFrame}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#313642] text-xs font-medium text-gray-800 dark:text-gray-100 cursor-pointer"
              >
                <CopyPlus className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">{t.duplicateFrame}</span>
              </button>
              <button
                onClick={() => onMoveFrame(-1)}
                disabled={currentFrameIndex === 0}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-[#2b303a] text-gray-600 dark:text-gray-300 disabled:opacity-30 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => onMoveFrame(1)}
                disabled={currentFrameIndex >= frames.length - 1}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-[#2b303a] text-gray-600 dark:text-gray-300 disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={onReverseFrames}
                disabled={frames.length < 2}
                title={t.reverseFrames}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-[#2b303a] text-gray-600 dark:text-gray-300 disabled:opacity-30 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={onDeleteFrame}
                disabled={frames.length <= 1}
                title={t.deleteFrame}
                className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 text-red-500 disabled:opacity-30 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Filmstrip */}
      <div className="flex-1 px-4 py-2 flex items-center gap-2 overflow-x-auto bg-gray-50/70 dark:bg-[#191b20]">
        {frames.map((frame, idx) => (
          <FrameThumb
            key={frame.id}
            frame={frame}
            display={display}
            index={idx}
            isActive={idx === currentFrameIndex}
            isSelected={selectedFrameIds.has(frame.id)}
            showCheckboxes={showCheckboxes}
            globalFps={fps}
            onCardClick={(e) => handleCardClick(e, frame, idx)}
            onToggleCheck={(e) => {
              e.stopPropagation();
              toggleFrameId(frame.id, idx, e.shiftKey);
            }}
          />
        ))}
        <button
          onClick={onAddFrame}
          className="shrink-0 w-[72px] h-[68px] rounded-xl border-2 border-dashed border-gray-300 dark:border-[#343945] hover:border-blue-500 text-gray-400 hover:text-blue-600 flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>+1</span>
        </button>
      </div>
    </section>
  );
};
