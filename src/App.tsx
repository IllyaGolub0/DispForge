import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BoardConfig,
  BoardPins,
  DisplayConfig,
  DisplayInterface,
  DrawTool,
  FrameData,
  Language,
  PixelFontId,
  PlaybackLoopMode,
  SerializedProject,
  SymmetryMode,
} from './types/studio';
import { DISPLAY_PRESETS } from './data/displays';
import { BOARD_PRESETS } from './data/boards';
import { ANIMATION_TEMPLATES } from './data/templates';
import {
  base64ToUint8,
  cloneBuffer,
  createSolidBuffer,
  flipBufferH,
  flipBufferV,
  invertBuffer,
  reQuantizeBuffer,
  resizeBufferCentered,
  shiftBuffer,
  uint8ToBase64,
} from './engine/pixelBuffer';
import { computeAnimationStats, getDefaultBitLayout } from './engine/codeGenerator';
import { TopNav, WorkspaceTab } from './components/TopNav';
import { EditorView } from './components/EditorView';
import { TimelineBar } from './components/TimelineBar';
import { MediaConverterView } from './components/MediaConverterView';
import { CodeExportView } from './components/CodeExportView';
import { FlashView } from './components/FlashView';
import { DisplayCustomizerModal } from './components/DisplayCustomizerModal';
import { TemplatesModal } from './components/TemplatesModal';
import { GuideModal } from './components/GuideModal';

const CUSTOM_DISPLAYS_KEY = 'dispforge_custom_displays_v1';
const THEME_KEY = 'dispforge_theme_v2';
const LANG_KEY = 'dispforge_lang_v1';

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function getInitialLang(): Language {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'uk' || saved === 'en') return saved;
  } catch {
    // ignore
  }
  return 'en';
}

function makeId(): string {
  return `fr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function cloneFrames(frames: FrameData[]): FrameData[] {
  return frames.map((f) => ({
    id: f.id,
    pixels: cloneBuffer(f.pixels),
    durationMs: f.durationMs,
  }));
}

export default function App() {
  const [lang, setLangState] = useState<Language>(getInitialLang);
  const [hasManualTheme, setHasManualTheme] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved === 'dark' || saved === 'light';
    } catch {
      return false;
    }
  });
  const [theme, setThemeState] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return getSystemTheme();
  });
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('editor');
  const [projectName, setProjectName] = useState<string>(() =>
    getInitialLang() === 'uk' ? 'Очі робота' : 'Robot Eyes'
  );

  const setLang = useCallback((nextLang: Language) => {
    setLangState(nextLang);
    setProjectName((prev) =>
      nextLang === 'en' && prev === 'Очі робота'
        ? 'Robot Eyes'
        : nextLang === 'uk' && prev === 'Robot Eyes'
          ? 'Очі робота'
          : prev
    );
    setTextString((prev) =>
      nextLang === 'en' && prev === 'ПРИВІТ'
        ? 'HELLO'
        : nextLang === 'uk' && prev === 'HELLO'
          ? 'ПРИВІТ'
          : prev
    );
    try {
      localStorage.setItem(LANG_KEY, nextLang);
    } catch {
      // ignore
    }
  }, []);

  const setTheme = useCallback((nextTheme: 'light' | 'dark') => {
    setHasManualTheme(true);
    setThemeState(nextTheme);
    try {
      localStorage.setItem(THEME_KEY, nextTheme);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Follow OS light/dark changes automatically until the user manually picks a theme
  useEffect(() => {
    if (hasManualTheme || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => {
      setThemeState(e.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [hasManualTheme]);

  // Display & Custom Display Profiles
  const [display, setDisplay] = useState<DisplayConfig>(DISPLAY_PRESETS[0]);
  const [customDisplays, setCustomDisplays] = useState<DisplayConfig[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_DISPLAYS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Board, Interface & Pins
  const [board, setBoard] = useState<BoardConfig>(BOARD_PRESETS[0]);
  const [customFlashKB, setCustomFlashKB] = useState<number | null>(null);
  const [interfaceType, setInterfaceType] = useState<DisplayInterface>(
    DISPLAY_PRESETS[0].defaultInterface
  );
  const [pins, setPins] = useState<BoardPins>({ ...BOARD_PRESETS[0].defaultPins });

  // Frames & Animation state
  const [frames, setFrames] = useState<FrameData[]>(() =>
    ANIMATION_TEMPLATES[0].generate(DISPLAY_PRESETS[0])
  );
  const [currentFrameIndex, setCurrentFrameIndex] = useState<number>(0);
  const [selectedFrameIds, setSelectedFrameIds] = useState<Set<string>>(() => new Set());
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [fps, setFps] = useState<number>(ANIMATION_TEMPLATES[0].recommendedFps);
  const [loopMode, setLoopMode] = useState<PlaybackLoopMode>('loop');
  const pingPongDirRef = useRef<1 | -1>(1);

  // Drawing Tools state
  const [activeTool, setActiveTool] = useState<DrawTool>('pencil');
  const [activeColor, setActiveColor] = useState<string>('#ffffff');
  const [brushSize, setBrushSize] = useState<number>(1);
  const [symmetry, setSymmetry] = useState<SymmetryMode>('none');
  const [textString, setTextString] = useState<string>(() =>
    getInitialLang() === 'uk' ? 'ПРИВІТ' : 'HELLO'
  );
  const [textFont, setTextFont] = useState<PixelFontId>('5x7');
  const [textScale, setTextScale] = useState<number>(1);

  // Modals (only secondary pickers — core workflows are full-page tabs!)
  const [showDisplayModal, setShowDisplayModal] = useState<boolean>(false);
  const [showTemplatesModal, setShowTemplatesModal] = useState<boolean>(false);
  const [showGuideModal, setShowGuideModal] = useState<boolean>(false);

  // Undo / Redo History
  const [historyPast, setHistoryPast] = useState<FrameData[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<FrameData[][]>([]);

  const pushHistory = useCallback((snapshot: FrameData[]) => {
    setHistoryPast((prev) => [...prev.slice(-34), cloneFrames(snapshot)]);
    setHistoryFuture([]);
  }, []);

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((fut) => [cloneFrames(frames), ...fut.slice(0, 34)]);
      setFrames(previous);
      setCurrentFrameIndex((idx) => Math.min(idx, previous.length - 1));
      return past.slice(0, -1);
    });
  }, [frames]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((fut) => {
      if (fut.length === 0) return fut;
      const next = fut[0];
      setHistoryPast((past) => [...past.slice(-34), cloneFrames(frames)]);
      setFrames(next);
      setCurrentFrameIndex((idx) => Math.min(idx, next.length - 1));
      return fut.slice(1);
    });
  }, [frames]);

  // Animation playback timer (active when viewing editor or display modal)
  useEffect(() => {
    if (!isPlaying || frames.length <= 1 || (activeTab !== 'editor' && !showDisplayModal)) return;
    const current = frames[currentFrameIndex];
    const delay = current?.durationMs ?? Math.round(1000 / Math.max(1, fps));

    const timer = window.setTimeout(() => {
      setCurrentFrameIndex((idx) => {
        if (loopMode === 'loop') return (idx + 1) % frames.length;
        if (loopMode === 'once') {
          if (idx + 1 >= frames.length) {
            setIsPlaying(false);
            return idx;
          }
          return idx + 1;
        }
        let next = idx + pingPongDirRef.current;
        if (next >= frames.length) {
          pingPongDirRef.current = -1;
          next = Math.max(0, frames.length - 2);
        } else if (next < 0) {
          pingPongDirRef.current = 1;
          next = Math.min(frames.length - 1, 1);
        }
        return next;
      });
    }, Math.max(16, delay));

    return () => window.clearTimeout(timer);
  }, [isPlaying, frames, currentFrameIndex, fps, loopMode, activeTab, showDisplayModal]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedFrameIds.size === 0) return;
    pushHistory(frames);
    const remaining = frames.filter((f) => !selectedFrameIds.has(f.id));
    if (remaining.length === 0) {
      const blank: FrameData = {
        id: makeId(),
        pixels: createSolidBuffer(
          display.width,
          display.height,
          display.colorMode === 'epaper3' ? '#ffffff' : '#000000'
        ),
        durationMs: null,
      };
      setFrames([blank]);
      setCurrentFrameIndex(0);
    } else {
      setFrames(remaining);
      setCurrentFrameIndex((idx) => Math.min(idx, remaining.length - 1));
    }
    setSelectedFrameIds(new Set());
    setIsPlaying(false);
  }, [frames, selectedFrameIds, pushHistory, display.width, display.height, display.colorMode]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (isInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (activeTab !== 'editor' || showDisplayModal || showTemplatesModal || showGuideModal) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedFrameIds.size > 0) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }
      if (e.key === 'Escape' && selectedFrameIds.size > 0) {
        setSelectedFrameIds(new Set());
        return;
      }

      switch (e.key.toLowerCase()) {
        case ' ':
          e.preventDefault();
          setIsPlaying((p) => !p);
          break;
        case 'b':
          setActiveTool('pencil');
          break;
        case 'e':
          setActiveTool('eraser');
          break;
        case 'l':
          setActiveTool('line');
          break;
        case 'r':
          setActiveTool('rect');
          break;
        case 'o':
          setActiveTool('circle');
          break;
        case 'g':
          setActiveTool('bucket');
          break;
        case 'i':
          setActiveTool('eyedropper');
          break;
        case 't':
          setActiveTool('text');
          break;
        case 'm':
          setActiveTool('move');
          break;
        case 'arrowleft':
          setIsPlaying(false);
          setCurrentFrameIndex((idx) => (idx - 1 + frames.length) % frames.length);
          break;
        case 'arrowright':
          setIsPlaying(false);
          setCurrentFrameIndex((idx) => (idx + 1) % frames.length);
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleDeleteSelected,
    selectedFrameIds.size,
    frames.length,
    activeTab,
    showDisplayModal,
    showTemplatesModal,
    showGuideModal,
  ]);

  // Memory stats
  const effectiveBoard = useMemo<BoardConfig>(
    () => (customFlashKB ? { ...board, flashKB: customFlashKB } : board),
    [board, customFlashKB]
  );

  const liveStats = useMemo(() => {
    const layout = getDefaultBitLayout(display.colorMode, effectiveBoard.defaultFramework);
    return computeAnimationStats(frames, display, effectiveBoard, layout).stats;
  }, [frames, display, effectiveBoard]);

  // Pixel drawing updates
  const handlePreviewPixels = useCallback(
    (newPixels: Uint8ClampedArray) => {
      setIsPlaying(false);
      setFrames((prev) =>
        prev.map((f, idx) => (idx === currentFrameIndex ? { ...f, pixels: newPixels } : f))
      );
    },
    [currentFrameIndex]
  );

  const handleCommitPixels = useCallback(
    (newPixels: Uint8ClampedArray) => {
      setIsPlaying(false);
      pushHistory(frames);
      setFrames((prev) =>
        prev.map((f, idx) => (idx === currentFrameIndex ? { ...f, pixels: newPixels } : f))
      );
    },
    [currentFrameIndex, frames, pushHistory]
  );

  const transformCurrentFrame = (fn: (buf: Uint8ClampedArray) => Uint8ClampedArray) => {
    const cur = frames[currentFrameIndex];
    if (!cur) return;
    pushHistory(frames);
    const updated = fn(cur.pixels);
    setFrames((prev) =>
      prev.map((f, idx) => (idx === currentFrameIndex ? { ...f, pixels: updated } : f))
    );
  };

  // Timeline actions
  const handleAddFrame = () => {
    pushHistory(frames);
    const blank: FrameData = {
      id: makeId(),
      pixels: createSolidBuffer(
        display.width,
        display.height,
        display.colorMode === 'epaper3' ? '#ffffff' : '#000000'
      ),
      durationMs: null,
    };
    const nextIdx = currentFrameIndex + 1;
    setFrames([...frames.slice(0, nextIdx), blank, ...frames.slice(nextIdx)]);
    setCurrentFrameIndex(nextIdx);
    setIsPlaying(false);
  };

  const handleDuplicateFrame = () => {
    const cur = frames[currentFrameIndex];
    if (!cur) return;
    pushHistory(frames);
    const dup: FrameData = {
      id: makeId(),
      pixels: cloneBuffer(cur.pixels),
      durationMs: cur.durationMs,
    };
    const nextIdx = currentFrameIndex + 1;
    setFrames([...frames.slice(0, nextIdx), dup, ...frames.slice(nextIdx)]);
    setCurrentFrameIndex(nextIdx);
  };

  const handleDeleteFrame = () => {
    if (frames.length <= 1) return;
    pushHistory(frames);
    const removedId = frames[currentFrameIndex]?.id;
    const next = frames.filter((_, idx) => idx !== currentFrameIndex);
    setFrames(next);
    setCurrentFrameIndex(Math.min(currentFrameIndex, next.length - 1));
    if (removedId) {
      setSelectedFrameIds((prev) => {
        const copy = new Set(prev);
        copy.delete(removedId);
        return copy;
      });
    }
  };

  const handleDuplicateSelected = useCallback(() => {
    if (selectedFrameIds.size === 0) return;
    pushHistory(frames);
    let lastSelectedIdx = -1;
    const copies: FrameData[] = [];
    frames.forEach((f, idx) => {
      if (selectedFrameIds.has(f.id)) {
        lastSelectedIdx = idx;
        copies.push({
          id: makeId(),
          pixels: cloneBuffer(f.pixels),
          durationMs: f.durationMs,
        });
      }
    });
    if (copies.length === 0) return;
    const insertAt = lastSelectedIdx + 1;
    setFrames([...frames.slice(0, insertAt), ...copies, ...frames.slice(insertAt)]);
    setSelectedFrameIds(new Set(copies.map((c) => c.id)));
    setCurrentFrameIndex(insertAt);
  }, [frames, selectedFrameIds, pushHistory]);

  // Keep selectedFrameIds clean whenever frames change (e.g. Undo/Redo/Template)
  useEffect(() => {
    const valid = new Set(frames.map((f) => f.id));
    setSelectedFrameIds((prev) => {
      let changed = false;
      for (const id of prev) {
        if (!valid.has(id)) {
          changed = true;
          break;
        }
      }
      if (!changed) return prev;
      const filtered = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) filtered.add(id);
      }
      return filtered;
    });
  }, [frames]);

  const handleMoveFrame = (dir: -1 | 1) => {
    const target = currentFrameIndex + dir;
    if (target < 0 || target >= frames.length) return;
    pushHistory(frames);
    const copy = [...frames];
    [copy[currentFrameIndex], copy[target]] = [copy[target], copy[currentFrameIndex]];
    setFrames(copy);
    setCurrentFrameIndex(target);
  };

  const handleReverseFrames = () => {
    if (frames.length < 2) return;
    pushHistory(frames);
    setFrames([...frames].reverse());
    setCurrentFrameIndex(0);
  };

  // Display change & custom profiles
  const applyDisplayChange = (
    nextDisplay: DisplayConfig,
    resize?: { w: number; h: number; scale: boolean }
  ) => {
    const dimChanged = nextDisplay.width !== display.width || nextDisplay.height !== display.height;
    const modeChanged =
      nextDisplay.colorMode !== display.colorMode ||
      nextDisplay.visual.epaperAccent !== display.visual.epaperAccent;

    if (dimChanged || modeChanged) {
      pushHistory(frames);
      setFrames((prev) =>
        prev.map((f) => ({
          ...f,
          pixels: dimChanged
            ? resizeBufferCentered(
                f.pixels,
                display.width,
                display.height,
                nextDisplay.width,
                nextDisplay.height,
                nextDisplay.colorMode,
                nextDisplay.visual.epaperAccent,
                resize?.scale ?? true
              )
            : reQuantizeBuffer(f.pixels, nextDisplay.colorMode, nextDisplay.visual.epaperAccent),
        }))
      );
    }

    if (modeChanged) {
      if (nextDisplay.colorMode === 'epaper3') setActiveColor('#000000');
      else if (nextDisplay.colorMode === 'mono1') setActiveColor('#ffffff');
      else if (nextDisplay.colorMode === 'rgb565') setActiveColor('#3b82f6');
    }

    setDisplay(nextDisplay);
  };

  const handleSelectDisplay = (preset: DisplayConfig, scaleFrames: boolean) => {
    applyDisplayChange(preset, { w: preset.width, h: preset.height, scale: scaleFrames });
    setInterfaceType(preset.defaultInterface);
  };

  const handleSaveCustomDisplay = (profile: DisplayConfig) => {
    const updated = [...customDisplays, profile];
    setCustomDisplays(updated);
    try {
      localStorage.setItem(CUSTOM_DISPLAYS_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
  };

  const handleDeleteCustomDisplay = (id: string) => {
    const updated = customDisplays.filter((d) => d.id !== id);
    setCustomDisplays(updated);
    try {
      localStorage.setItem(CUSTOM_DISPLAYS_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
  };

  const handleSelectBoard = (b: BoardConfig) => {
    setBoard(b);
    setCustomFlashKB(null);
    setPins({ ...b.defaultPins });
  };

  const handleApplyMediaFrames = (
    newFrames: FrameData[],
    mode: 'replace' | 'append',
    suggestedFps?: number,
    goToTab: 'editor' | 'export' = 'editor'
  ) => {
    pushHistory(frames);
    if (mode === 'replace') {
      setFrames(newFrames);
      setCurrentFrameIndex(0);
    } else {
      setFrames([...frames, ...newFrames]);
      setCurrentFrameIndex(frames.length);
    }
    if (suggestedFps) setFps(suggestedFps);
    setIsPlaying(newFrames.length > 1);
    setActiveTab(goToTab);
  };

  const handleSelectTemplate = (newFrames: FrameData[], tplFps: number, tplName: string) => {
    pushHistory(frames);
    setFrames(newFrames);
    setCurrentFrameIndex(0);
    setFps(tplFps);
    setProjectName(tplName);
    setIsPlaying(true);
    setActiveTab('editor');
  };

  // Save / Load Project JSON
  const handleExportProjectJson = () => {
    const payload: SerializedProject = {
      version: 1,
      name: projectName,
      fps,
      loopMode,
      display,
      boardId: board.id,
      pins,
      interfaceType,
      frames: frames.map((f) => ({
        id: f.id,
        durationMs: f.durationMs,
        dataBase64: uint8ToBase64(f.pixels),
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'project'}.dispforge.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportProjectJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as SerializedProject;
      if (!parsed.display || !Array.isArray(parsed.frames) || parsed.frames.length === 0) return;

      pushHistory(frames);
      setProjectName(parsed.name || (lang === 'uk' ? 'Імпортований проєкт' : 'Imported Project'));
      setDisplay(parsed.display);
      setFps(parsed.fps || 12);
      setLoopMode(parsed.loopMode || 'loop');
      setInterfaceType(parsed.interfaceType || parsed.display.defaultInterface);
      if (parsed.pins) setPins(parsed.pins);
      const foundBoard = BOARD_PRESETS.find((b) => b.id === parsed.boardId);
      if (foundBoard) setBoard(foundBoard);

      setFrames(
        parsed.frames.map((f) => ({
          id: f.id || makeId(),
          durationMs: f.durationMs ?? null,
          pixels: base64ToUint8(f.dataBase64),
        }))
      );
      setCurrentFrameIndex(0);
      setActiveTab('editor');
    } catch {
      // ignore malformed file
    }
  };

  const activePixels = frames[currentFrameIndex]?.pixels ?? frames[0].pixels;

  return (
    <div className="h-screen w-screen flex flex-col bg-[#f4f5f7] dark:bg-[#181a1f] text-gray-900 dark:text-gray-100 overflow-hidden">
      <TopNav
        lang={lang}
        setLang={setLang}
        theme={theme}
        setTheme={setTheme}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        projectName={projectName}
        setProjectName={setProjectName}
        display={display}
        onOpenDisplayModal={() => setShowDisplayModal(true)}
        onOpenTemplates={() => setShowTemplatesModal(true)}
        onOpenGuide={() => setShowGuideModal(true)}
      />

      {/* VIEW 1: EDITOR + TIMELINE */}
      {activeTab === 'editor' && (
        <>
          <EditorView
            lang={lang}
            display={display}
            board={effectiveBoard}
            interfaceType={interfaceType}
            stats={liveStats}
            frames={frames}
            currentFrameIndex={currentFrameIndex}
            activeTool={activeTool}
            setActiveTool={setActiveTool}
            activeColor={activeColor}
            setActiveColor={setActiveColor}
            brushSize={brushSize}
            setBrushSize={setBrushSize}
            symmetry={symmetry}
            setSymmetry={setSymmetry}
            textString={textString}
            setTextString={setTextString}
            textFont={textFont}
            setTextFont={setTextFont}
            textScale={textScale}
            setTextScale={setTextScale}
            canUndo={historyPast.length > 0}
            canRedo={historyFuture.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onCommitPixels={handleCommitPixels}
            onPreviewPixels={handlePreviewPixels}
            onFlipH={() => transformCurrentFrame((b) => flipBufferH(b, display.width, display.height))}
            onFlipV={() => transformCurrentFrame((b) => flipBufferV(b, display.width, display.height))}
            onInvert={() =>
              transformCurrentFrame((b) => invertBuffer(b, display.colorMode, display.visual.epaperAccent))
            }
            onClearFrame={() =>
              transformCurrentFrame(() =>
                createSolidBuffer(
                  display.width,
                  display.height,
                  display.colorMode === 'epaper3' ? '#ffffff' : '#000000'
                )
              )
            }
            onNudgeFrame={(dx, dy) =>
              transformCurrentFrame((b) =>
                shiftBuffer(
                  b,
                  display.width,
                  display.height,
                  dx,
                  dy,
                  true,
                  display.colorMode === 'epaper3' ? '#ffffff' : '#000000'
                )
              )
            }
            onUpdateDisplay={(next) => applyDisplayChange(next)}
            onOpenDisplayModal={() => setShowDisplayModal(true)}
            onGoToExport={() => setActiveTab('export')}
          />

          <TimelineBar
            lang={lang}
            display={display}
            frames={frames}
            currentFrameIndex={currentFrameIndex}
            setCurrentFrameIndex={setCurrentFrameIndex}
            selectedFrameIds={selectedFrameIds}
            setSelectedFrameIds={setSelectedFrameIds}
            isPlaying={isPlaying}
            setIsPlaying={setIsPlaying}
            fps={fps}
            setFps={setFps}
            loopMode={loopMode}
            setLoopMode={setLoopMode}
            onAddFrame={handleAddFrame}
            onDuplicateFrame={handleDuplicateFrame}
            onDeleteFrame={handleDeleteFrame}
            onDeleteSelected={handleDeleteSelected}
            onDuplicateSelected={handleDuplicateSelected}
            onMoveFrame={handleMoveFrame}
            onReverseFrames={handleReverseFrames}
            onSetFrameDuration={(idx, ms) =>
              setFrames((prev) => prev.map((f, i) => (i === idx ? { ...f, durationMs: ms } : f)))
            }
          />
        </>
      )}

      {/* VIEW 2: PHOTO / VIDEO / GIF CONVERTER */}
      {activeTab === 'media' && (
        <MediaConverterView
          lang={lang}
          display={display}
          interfaceType={interfaceType}
          onApplyFrames={handleApplyMediaFrames}
        />
      )}

      {/* VIEW 3: BOARD, WIRING & CODE EXPORT */}
      {activeTab === 'export' && (
        <CodeExportView
          lang={lang}
          projectName={projectName}
          frames={frames}
          currentFrameIndex={currentFrameIndex}
          fps={fps}
          display={display}
          board={effectiveBoard}
          onSelectBoard={handleSelectBoard}
          customFlashKB={customFlashKB}
          setCustomFlashKB={setCustomFlashKB}
          interfaceType={interfaceType}
          setInterfaceType={setInterfaceType}
          pins={pins}
          setPins={setPins}
          onExportProjectJson={handleExportProjectJson}
          onImportProjectJson={handleImportProjectJson}
        />
      )}

      {/* VIEW 4: DIRECT USB & WI-FI FLASHING */}
      {activeTab === 'flash' && (
        <FlashView
          lang={lang}
          projectName={projectName}
          frames={frames}
          fps={fps}
          display={display}
          board={effectiveBoard}
          pins={pins}
          interfaceType={interfaceType}
        />
      )}

      {/* DISPLAY PICKER & CUSTOMIZER DIALOG */}
      {showDisplayModal && (
        <DisplayCustomizerModal
          lang={lang}
          display={display}
          interfaceType={interfaceType}
          previewPixels={activePixels}
          customDisplays={customDisplays}
          onSelectDisplay={handleSelectDisplay}
          onUpdateDisplay={applyDisplayChange}
          onSaveCustomDisplay={handleSaveCustomDisplay}
          onDeleteCustomDisplay={handleDeleteCustomDisplay}
          onClose={() => setShowDisplayModal(false)}
        />
      )}

      {/* TEMPLATES GALLERY DIALOG */}
      {showTemplatesModal && (
        <TemplatesModal
          lang={lang}
          display={display}
          onClose={() => setShowTemplatesModal(false)}
          onSelectTemplate={handleSelectTemplate}
        />
      )}

      {/* INTERACTIVE USER GUIDE MODAL */}
      {showGuideModal && (
        <GuideModal
          lang={lang}
          onClose={() => setShowGuideModal(false)}
          onJumpToTab={(tab) => setActiveTab(tab)}
        />
      )}
    </div>
  );
}
