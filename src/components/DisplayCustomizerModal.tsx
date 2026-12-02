import React, { useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Check, Search, Sliders, Sparkles, Trash2, X } from 'lucide-react';
import {
  ColorMode,
  DisplayCategory,
  DisplayConfig,
  DisplayInterface,
  Language,
  OledTint,
  PcbColor,
  ScreenShape,
} from '../types/studio';
import { DISPLAY_PRESETS } from '../data/displays';
import { renderHardwareSimulator } from '../engine/hardwareRenderer';
import { getTranslations } from '../i18n/translations';

interface DisplayCustomizerModalProps {
  lang: Language;
  display: DisplayConfig;
  interfaceType: DisplayInterface;
  previewPixels: Uint8ClampedArray;
  customDisplays: DisplayConfig[];
  onSelectDisplay: (preset: DisplayConfig, scaleFrames: boolean) => void;
  onUpdateDisplay: (next: DisplayConfig, resize?: { w: number; h: number; scale: boolean }) => void;
  onSaveCustomDisplay: (profile: DisplayConfig) => void;
  onDeleteCustomDisplay: (id: string) => void;
  onClose: () => void;
}

const OLED_TINTS: Array<{ id: OledTint; labelUk: string; labelEn: string; swatch: string }> = [
  { id: 'ice-blue', labelUk: 'Блакитний', labelEn: 'Ice Blue', swatch: '#50d4ff' },
  { id: 'white', labelUk: 'Білий', labelEn: 'White', swatch: '#eef6ff' },
  { id: 'cyan', labelUk: 'Бірюзовий', labelEn: 'Cyan', swatch: '#00e5ff' },
  { id: 'amber', labelUk: 'Жовтий', labelEn: 'Amber', swatch: '#ffb01c' },
  { id: 'green', labelUk: 'Зелений', labelEn: 'Green', swatch: '#2dff88' },
  {
    id: 'dual-yellow-blue',
    labelUk: 'Жовт./Блак.',
    labelEn: 'Yel / Blue',
    swatch: 'linear-gradient(180deg,#ffd828 45%,#3ec8ff 55%)',
  },
];

const PCB_SWATCHES: Array<{ id: PcbColor; labelUk: string; labelEn: string; color: string }> = [
  { id: 'pcb-blue', labelUk: 'Синій', labelEn: 'Blue', color: '#103569' },
  { id: 'pcb-black', labelUk: 'Чорний', labelEn: 'Black', color: '#1b202b' },
  { id: 'pcb-teal', labelUk: 'Бірюз.', labelEn: 'Teal', color: '#0f5254' },
  { id: 'pcb-red', labelUk: 'Черв.', labelEn: 'Red', color: '#6b1820' },
  { id: 'pcb-purple', labelUk: 'Фіолет.', labelEn: 'Purple', color: '#3b1c69' },
  { id: 'frameless', labelUk: 'Без рамки', labelEn: 'None', color: 'transparent' },
];

const QUICK_SIZES: Array<[number, number, string]> = [
  [128, 64, 'OLED 128×64'],
  [128, 32, 'OLED 128×32'],
  [128, 128, 'Square 128×128'],
  [160, 128, 'TFT 160×128'],
  [240, 240, 'IPS 240×240'],
  [320, 240, 'TFT 320×240'],
];

export const DisplayCustomizerModal: React.FC<DisplayCustomizerModalProps> = ({
  lang,
  display,
  interfaceType,
  previewPixels,
  customDisplays,
  onSelectDisplay,
  onUpdateDisplay,
  onSaveCustomDisplay,
  onDeleteCustomDisplay,
  onClose,
}) => {
  const t = getTranslations(lang);
  const [activeTab, setActiveTab] = useState<'presets' | 'custom' | 'appearance'>('presets');
  const [catFilter, setCatFilter] = useState<'all' | DisplayCategory>('all');
  const [query, setQuery] = useState('');
  const [customW, setCustomW] = useState(display.width);
  const [customH, setCustomH] = useState(display.height);
  const [scaleOnResize, setScaleOnResize] = useState(true);
  const [profileName, setProfileName] = useState('');

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setCustomW(display.width);
    setCustomH(display.height);
  }, [display.width, display.height]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    renderHardwareSimulator(canvas, previewPixels, display, interfaceType);
  }, [previewPixels, display, interfaceType]);

  const filtered = DISPLAY_PRESETS.filter((d) => {
    const catOk = catFilter === 'all' || d.category === catFilter;
    const q = query.trim().toLowerCase();
    if (!q) return catOk;
    return (
      catOk &&
      (d.name.toLowerCase().includes(q) ||
        d.controller.toLowerCase().includes(q) ||
        `${d.width}x${d.height}`.includes(q) ||
        d.descriptionUk.toLowerCase().includes(q) ||
        d.descriptionEn.toLowerCase().includes(q))
    );
  });

  const applyCustomSize = (wVal = customW, hVal = customH) => {
    const w = Math.max(8, Math.min(480, Math.round(wVal || 128)));
    const h = Math.max(8, Math.min(320, Math.round(hVal || 64)));
    setCustomW(w);
    setCustomH(h);
    onUpdateDisplay(
      { ...display, width: w, height: h, isCustom: true, name: `${display.controller} ${w}×${h}` },
      { w, h, scale: scaleOnResize }
    );
  };

  const handleSaveProfile = () => {
    const name = profileName.trim() || `${display.controller} ${display.width}×${display.height}`;
    onSaveCustomDisplay({
      ...display,
      id: `custom_${Date.now()}`,
      name,
      category: 'custom',
      isCustom: true,
    });
    setProfileName('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-5xl max-h-[88vh] bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#323742] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 dark:border-[#2e323b] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-base font-bold text-gray-900 dark:text-white">
              {t.displayModalTitle}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{t.displayModalSub}</p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-[#2b303a] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main Body: Live Hardware Preview (Left) + Controls (Right) */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left: Live Module Preview */}
          <div className="lg:col-span-5 bg-[#eef0f4] dark:bg-[#15171c] border-b lg:border-b-0 lg:border-r border-gray-200 dark:border-[#2e323b] p-5 flex flex-col items-center justify-between gap-4">
            <div className="w-full flex items-center justify-between text-xs">
              <span className="font-semibold text-gray-700 dark:text-gray-200">{display.name}</span>
              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-white dark:bg-[#252932] border border-gray-200 dark:border-[#343945] text-gray-600 dark:text-gray-300">
                {display.width}×{display.height} • {display.colorMode.toUpperCase()}
              </span>
            </div>

            <div className="flex-1 w-full flex items-center justify-center min-h-[220px]">
              <canvas
                ref={previewCanvasRef}
                width={420}
                height={320}
                className="max-w-full max-h-[280px] object-contain"
              />
            </div>

            <p className="text-xs text-center text-gray-500 dark:text-gray-400 max-w-xs">
              {lang === 'uk' ? display.descriptionUk : display.descriptionEn}
            </p>
          </div>

          {/* Right: Tabs & Options */}
          <div className="lg:col-span-7 flex flex-col min-h-0">
            {/* Inner Tab Bar */}
            <div className="px-5 pt-4 pb-3 border-b border-gray-200 dark:border-[#2e323b] flex items-center gap-2 shrink-0">
              {(
                [
                  ['presets', t.tabPresets, <Sparkles className="w-3.5 h-3.5" />],
                  ['custom', t.tabCustom, <Sliders className="w-3.5 h-3.5" />],
                  ['appearance', t.tabAppearance, null],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === id
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-100 dark:bg-[#272b34] text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-[#313642]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* TAB 1: READY DISPLAYS */}
              {activeTab === 'presets' && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={t.searchDisplay}
                        className="w-full pl-9 pr-3 py-2 rounded-lg bg-gray-50 dark:bg-[#17191e] border border-gray-200 dark:border-[#323742] text-xs text-gray-900 dark:text-gray-100 outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['all', t.catAll],
                        ['oled', t.catOled],
                        ['tft', t.catTft],
                        ['epaper', t.catEpaper],
                        ['matrix', t.catMatrix],
                      ] as Array<['all' | DisplayCategory, string]>
                    ).map(([cat, lbl]) => (
                      <button
                        key={cat}
                        onClick={() => setCatFilter(cat)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                          catFilter === cat
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                            : 'bg-gray-50 dark:bg-[#262a33] text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-[#333844]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {filtered.map((preset) => {
                      const selected = display.id === preset.id;
                      return (
                        <button
                          key={preset.id}
                          onClick={() => onSelectDisplay(preset, scaleOnResize)}
                          className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                            selected
                              ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-500 ring-1 ring-blue-500/30'
                              : 'bg-white dark:bg-[#252932] hover:bg-gray-50 dark:hover:bg-[#2c313c] border-gray-200 dark:border-[#343945]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-gray-900 dark:text-white leading-snug">
                              {preset.name}
                            </span>
                            {selected && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                          </div>
                          <div className="flex items-center gap-2 mt-1.5 text-[11px] font-mono text-gray-500 dark:text-gray-400">
                            <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-[#191b20] text-gray-800 dark:text-gray-200">
                              {preset.width}×{preset.height}
                            </span>
                            <span>{preset.controller}</span>
                            <span className="ml-auto uppercase text-[10px]">{preset.colorMode}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {/* TAB 2: CUSTOM DISPLAY BUILDER */}
              {activeTab === 'custom' && (
                <div className="space-y-5">
                  {/* Quick dimension pills */}
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                      {lang === 'uk' ? 'Швидкий вибір розміру' : 'Quick Resolution Presets'}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_SIZES.map(([w, h, lbl]) => (
                        <button
                          key={lbl}
                          onClick={() => applyCustomSize(w, h)}
                          className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-[#272b34] hover:bg-gray-200 dark:hover:bg-[#333946] text-xs font-mono text-gray-700 dark:text-gray-200 cursor-pointer"
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Custom W x H */}
                  <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#252932] border border-gray-200 dark:border-[#343945] space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                          {t.widthPx}
                        </span>
                        <input
                          type="number"
                          min={8}
                          max={480}
                          value={customW}
                          onChange={(e) => setCustomW(Number(e.target.value))}
                          className="w-full bg-white dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] rounded-lg px-3 py-2 text-sm font-mono text-gray-900 dark:text-white outline-none focus:border-blue-500"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                          {t.heightPx}
                        </span>
                        <input
                          type="number"
                          min={8}
                          max={320}
                          value={customH}
                          onChange={(e) => setCustomH(Number(e.target.value))}
                          className="w-full bg-white dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] rounded-lg px-3 py-2 text-sm font-mono text-gray-900 dark:text-white outline-none focus:border-blue-500"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={scaleOnResize}
                          onChange={(e) => setScaleOnResize(e.target.checked)}
                          className="rounded accent-blue-600"
                        />
                        <span>{t.scaleContent}</span>
                      </label>
                      <button
                        onClick={() => applyCustomSize()}
                        className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        {t.applyResize}
                      </button>
                    </div>
                  </div>

                  {/* Color Mode & Shape */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="space-y-1.5">
                      <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                        {t.colorMode}
                      </span>
                      <select
                        value={display.colorMode}
                        onChange={(e) =>
                          onUpdateDisplay({ ...display, colorMode: e.target.value as ColorMode })
                        }
                        className="w-full bg-white dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] rounded-lg px-3 py-2 text-xs text-gray-900 dark:text-white outline-none focus:border-blue-500"
                      >
                        <option value="mono1">
                          {lang === 'uk' ? 'Чорно-білий (1-bit OLED / LCD)' : 'Monochrome (1-bit OLED / LCD)'}
                        </option>
                        <option value="gray4">
                          {lang === 'uk' ? '16 відтінків сірого (4-bit OLED)' : '16-level Grayscale (4-bit OLED)'}
                        </option>
                        <option value="epaper3">
                          {lang === 'uk' ? '3-колірний E-Paper (Ч/Б/Черв.)' : 'Tri-Color E-Paper (B/W/Accent)'}
                        </option>
                        <option value="rgb332">
                          {lang === 'uk' ? '256 кольорів (8-bit RGB332)' : '256 Colors (8-bit RGB332)'}
                        </option>
                        <option value="rgb565">
                          {lang === 'uk' ? 'Повноколірний TFT (16-bit RGB565)' : 'Full Color TFT (16-bit RGB565)'}
                        </option>
                      </select>
                    </label>

                    <div className="space-y-1.5">
                      <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                        {t.screenShape}
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            ['rect', t.shapeRect],
                            ['rounded', t.shapeRounded],
                            ['circle', t.shapeCircle],
                          ] as Array<[ScreenShape, string]>
                        ).map(([sh, lbl]) => (
                          <button
                            key={sh}
                            onClick={() => onUpdateDisplay({ ...display, shape: sh })}
                            className={`py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                              display.shape === sh
                                ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 text-blue-700 dark:text-blue-300'
                                : 'bg-white dark:bg-[#252932] border-gray-200 dark:border-[#343945] text-gray-700 dark:text-gray-300'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Save custom display profile */}
                  <div className="pt-3 border-t border-gray-200 dark:border-[#2e323b] space-y-2.5">
                    <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                      {t.savedProfiles}
                    </span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        placeholder={t.saveCustomPreset}
                        className="flex-1 bg-white dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] rounded-lg px-3 py-1.5 text-xs text-gray-900 dark:text-white outline-none focus:border-blue-500"
                      />
                      <button
                        onClick={handleSaveProfile}
                        className="px-3.5 py-1.5 rounded-lg bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        <span>{t.saveBtn}</span>
                      </button>
                    </div>

                    {customDisplays.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        {customDisplays.map((cd) => (
                          <div
                            key={cd.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-gray-50 dark:bg-[#252932] border border-gray-200 dark:border-[#343945]"
                          >
                            <button
                              onClick={() => onSelectDisplay(cd, scaleOnResize)}
                              className="text-left text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline truncate flex-1 cursor-pointer"
                            >
                              {cd.name} ({cd.width}×{cd.height})
                            </button>
                            <button
                              onClick={() => onDeleteCustomDisplay(cd.id)}
                              className="text-gray-400 hover:text-red-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: SIMULATOR APPEARANCE */}
              {activeTab === 'appearance' && (
                <div className="space-y-4">
                  {(display.colorMode === 'mono1' || display.colorMode === 'gray4') && (
                    <div className="space-y-2">
                      <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                        {t.oledTint}
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {OLED_TINTS.map((tint) => (
                          <button
                            key={tint.id}
                            onClick={() =>
                              onUpdateDisplay({
                                ...display,
                                visual: { ...display.visual, oledTint: tint.id },
                              })
                            }
                            className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                              display.visual.oledTint === tint.id
                                ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 text-blue-700 dark:text-blue-300'
                                : 'bg-white dark:bg-[#252932] border-gray-200 dark:border-[#343945] text-gray-700 dark:text-gray-300'
                            }`}
                          >
                            <span
                              className="w-4 h-4 rounded-full border border-black/20 shrink-0"
                              style={{ background: tint.swatch }}
                            />
                            <span className="truncate">
                              {lang === 'uk' ? tint.labelUk : tint.labelEn}
                            </span>
                          </button>
                        ))}
                      </div>

                      {display.visual.oledTint === 'dual-yellow-blue' && (
                        <div className="pt-1 space-y-1">
                          <div className="flex justify-between text-xs text-gray-600 dark:text-gray-300">
                            <span>{t.dualSplitRow}</span>
                            <span className="font-mono">{display.visual.dualZoneSplitRow} px</span>
                          </div>
                          <input
                            type="range"
                            min={4}
                            max={Math.max(8, display.height - 4)}
                            value={display.visual.dualZoneSplitRow}
                            onChange={(e) =>
                              onUpdateDisplay({
                                ...display,
                                visual: {
                                  ...display.visual,
                                  dualZoneSplitRow: Number(e.target.value),
                                },
                              })
                            }
                            className="w-full"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                      {t.pcbColor}
                    </span>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {PCB_SWATCHES.map((p) => (
                        <button
                          key={p.id}
                          onClick={() =>
                            onUpdateDisplay({
                              ...display,
                              visual: {
                                ...display.visual,
                                pcbColor: p.id,
                                showBezel: p.id !== 'frameless',
                              },
                            })
                          }
                          className={`p-2 rounded-lg border flex flex-col items-center gap-1 text-[11px] cursor-pointer ${
                            display.visual.pcbColor === p.id
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300'
                              : 'border-gray-200 dark:border-[#343945] text-gray-600 dark:text-gray-300'
                          }`}
                        >
                          <span
                            className="w-6 h-6 rounded-md border border-gray-300 dark:border-gray-600"
                            style={{
                              backgroundColor: p.color === 'transparent' ? '#e5e7eb' : p.color,
                            }}
                          />
                          <span className="truncate">{lang === 'uk' ? p.labelUk : p.labelEn}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-gray-700 dark:text-gray-300">
                      <span>{t.bloom}</span>
                      <span className="font-mono">{Math.round(display.visual.bloomIntensity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={display.visual.bloomIntensity}
                      onChange={(e) =>
                        onUpdateDisplay({
                          ...display,
                          visual: { ...display.visual, bloomIntensity: Number(e.target.value) },
                        })
                      }
                      className="w-full"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs text-gray-700 dark:text-gray-200">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={display.visual.showBezel}
                        onChange={(e) =>
                          onUpdateDisplay({
                            ...display,
                            visual: { ...display.visual, showBezel: e.target.checked },
                          })
                        }
                      />
                      <span>{t.showBezel}</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={display.visual.showPins}
                        onChange={(e) =>
                          onUpdateDisplay({
                            ...display,
                            visual: { ...display.visual, showPins: e.target.checked },
                          })
                        }
                      />
                      <span>{t.showPins}</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={display.visual.showPixelGrid}
                        onChange={(e) =>
                          onUpdateDisplay({
                            ...display,
                            visual: { ...display.visual, showPixelGrid: e.target.checked },
                          })
                        }
                      />
                      <span>{t.showPixelGrid}</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={display.visual.backlightBleed}
                        onChange={(e) =>
                          onUpdateDisplay({
                            ...display,
                            visual: { ...display.visual, backlightBleed: e.target.checked },
                          })
                        }
                      />
                      <span>{t.backlightBleed}</span>
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                      {t.bezelLabel}
                    </span>
                    <input
                      type="text"
                      value={display.visual.bezelLabel}
                      onChange={(e) =>
                        onUpdateDisplay({
                          ...display,
                          visual: { ...display.visual, bezelLabel: e.target.value },
                        })
                      }
                      className="w-full bg-white dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] rounded-lg px-3 py-1.5 text-xs font-mono text-gray-900 dark:text-white outline-none focus:border-blue-500"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-gray-50 dark:bg-[#1a1d23] border-t border-gray-200 dark:border-[#2e323b] flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
          >
            {t.done}
          </button>
        </div>
      </div>
    </div>
  );
};
