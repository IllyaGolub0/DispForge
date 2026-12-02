export type Language = 'uk' | 'en';

export type DisplayCategory = 'oled' | 'tft' | 'epaper' | 'matrix' | 'custom';

export type ColorMode =
  | 'mono1'     // 1-bit monochrome (OLED / E-Paper)
  | 'gray4'     // 4-bit grayscale (16 levels, SSD1327 / SSD1322)
  | 'epaper3'   // 3-color E-Paper (Black / White / Accent Red or Yellow)
  | 'rgb332'    // 8-bit RGB332
  | 'rgb565';   // 16-bit RGB565 (TFT / Color OLED)

export type ScreenShape = 'rect' | 'rounded' | 'circle';

export type DisplayInterface = 'i2c' | 'spi' | 'parallel' | 'onewire';

export type OledTint =
  | 'white'
  | 'ice-blue'
  | 'cyan'
  | 'amber'
  | 'green'
  | 'dual-yellow-blue';

export type PcbColor =
  | 'pcb-blue'
  | 'pcb-black'
  | 'pcb-teal'
  | 'pcb-red'
  | 'pcb-purple'
  | 'frameless';

export interface DisplayVisualConfig {
  oledTint: OledTint;
  dualZoneSplitRow: number; // Row where yellow ends and blue starts (e.g. 16 on 128x64)
  epaperAccent: 'red' | 'yellow';
  pcbColor: PcbColor;
  showBezel: boolean;
  showPins: boolean;
  showPixelGrid: boolean;
  bloomIntensity: number; // 0 to 1
  backlightBleed: boolean;
  bezelLabel: string;
}

export interface DisplayConfig {
  id: string;
  name: string;
  category: DisplayCategory;
  controller: string;
  width: number;
  height: number;
  colorMode: ColorMode;
  shape: ScreenShape;
  defaultInterface: DisplayInterface;
  supportedInterfaces: DisplayInterface[];
  diagonalInch?: string;
  descriptionUk: string;
  descriptionEn: string;
  visual: DisplayVisualConfig;
  isCustom?: boolean;
}

export type FrameworkId =
  | 'adafruit_gfx'
  | 'u8g2'
  | 'tft_espi'
  | 'lvgl'
  | 'micropython'
  | 'circuitpython'
  | 'raw_c'
  | 'esp_idf_hal'
  | 'flipper_zero';

export interface BoardPins {
  sda: string;
  scl: string;
  mosi: string;
  sclk: string;
  cs: string;
  dc: string;
  rst: string;
  bl: string;
  i2cAddr: string;
}

export interface BoardConfig {
  id: string;
  name: string;
  family: string;
  mcu: string;
  flashKB: number;
  ramKB: number;
  voltage: '3.3V' | '5V';
  useProgmem: boolean;
  progmemMacro: string;
  supportedFrameworks: FrameworkId[];
  defaultFramework: FrameworkId;
  defaultPins: BoardPins;
  notesUk: string;
  notesEn: string;
  isCustom?: boolean;
}

export type DrawTool =
  | 'pencil'
  | 'eraser'
  | 'line'
  | 'rect'
  | 'rect_fill'
  | 'circle'
  | 'circle_fill'
  | 'bucket'
  | 'eyedropper'
  | 'text'
  | 'move';

export type SymmetryMode = 'none' | 'horizontal' | 'vertical' | 'quad';

export type PixelFontId = '5x7' | '3x5' | '8x8';

export type ViewMode = 'editor' | 'split' | 'hardware';

export type PlaybackLoopMode = 'loop' | 'pingpong' | 'once';

export interface FrameData {
  id: string;
  /** RGBA pixel buffer of length width * height * 4 */
  pixels: Uint8ClampedArray;
  /** Optional per-frame delay override in ms (null = use global FPS) */
  durationMs: number | null;
}

export type DitherAlgorithm =
  | 'threshold'
  | 'floyd-steinberg'
  | 'atkinson'
  | 'bayer2'
  | 'bayer4'
  | 'bayer8'
  | 'stucki'
  | 'edge-sobel';

export type MediaFitMode = 'contain' | 'cover' | 'stretch' | 'pixel';

export type StaticPhotoMotion =
  | 'none'
  | 'pan-left'
  | 'pan-right'
  | 'zoom-in'
  | 'bounce'
  | 'glitch'
  | 'wipe-reveal'
  | 'pulse';

export interface MediaConvertSettings {
  dither: DitherAlgorithm;
  threshold: number; // 0..255
  brightness: number; // -100..100
  contrast: number; // -100..100
  gamma: number; // 0.3..3.0
  saturation: number; // -100..100
  sharpen: number; // 0..1
  invert: boolean;
  fitMode: MediaFitMode;
  matteColor: string; // hex for transparent areas
  panX: number; // -1..1
  panY: number; // -1..1
  scale: number; // 0.5..3.0
  // Video / Motion settings
  targetFps: number;
  maxFrames: number;
  trimStartSec: number;
  trimEndSec: number;
  staticMotion: StaticPhotoMotion;
  staticMotionFrames: number;
  // Sprite sheet
  spriteCols: number;
  spriteRows: number;
}

export type BitLayout =
  | 'horizontal_msb' // Adafruit GFX drawBitmap
  | 'horizontal_lsb' // U8g2 drawXBMP / XBM
  | 'vertical_page'  // Native SSD1306 page-addressed GDDRAM
  | 'gray4_packed'   // 2 pixels per byte
  | 'epaper_dual'    // Black + Red planes
  | 'rgb332'         // 1 byte per pixel
  | 'rgb565_be'      // 2 bytes per pixel Big Endian
  | 'rgb565_le';     // 2 bytes per pixel Little Endian (byte-swapped)

export interface ExportConfig {
  framework: FrameworkId;
  interfaceType: DisplayInterface;
  bitLayout: BitLayout;
  arrayName: string;
  useRleCompression: boolean;
  includeFullSketch: boolean;
  includeWiringComments: boolean;
  loopAnimation: boolean;
  invertOutputBits: boolean;
}

export interface SerializedProject {
  version: number;
  name: string;
  fps: number;
  loopMode: PlaybackLoopMode;
  display: DisplayConfig;
  boardId: string;
  customBoard?: BoardConfig;
  pins: BoardPins;
  interfaceType: DisplayInterface;
  frames: Array<{
    id: string;
    durationMs: number | null;
    dataBase64: string;
  }>;
}
