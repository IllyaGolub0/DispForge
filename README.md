# DispForge

**Browser-based pixel art, animation, and media-to-display studio for OLED, TFT, E-Paper, and LED Matrix screens.**

[Live Demo](https://illyagolub0.github.io/DispForge/) · [English](#english) · [Українська](#українська)

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-22C55E?style=flat-square)

---

## English

**DispForge** lets makers and embedded developers draw pixel animations, convert photos, GIFs, or video clips, preview them on a realistic hardware module simulator, and export ready-to-compile code or compact `.bin` animation files — running **100% locally in the browser** with no backend or uploads.

### Features

- **17 Display Presets + Custom Display Builder**
  - Monochrome OLEDs (`SSD1306` 128×64, Dual-Zone Yellow/Blue, 128×32, 64×48, `SH1106`), 4-bit grayscale OLEDs (`SSD1327`, `SSD1322`), color OLED/TFT RGB565 panels (`SSD1331`, `SSD1351`, `ST7735`, `ST7789`, circular `GC9A01` 240×240, `ILI9341` 320×240), tri-color E-Paper (`SSD1680`), and LED matrices (`WS2812B`, `MAX7219`).
  - Full customizer: custom resolution (`8×8` to `480×320`), color depth (`1-bit Mono`, `4-bit Gray`, `3-Color E-Paper`, `RGB332`, `RGB565`), rectangular/rounded/circular screen geometry, OLED tint & dual-zone split row, PCB color, glow/pixel grid, and saved custom profiles (`localStorage`).
- **Pixel Editor & Animation Timeline**
  - Pencil, eraser, flood fill, line, rectangle/circle (outline or filled), pixel text (`5×7 UA/EN`, `3×5`, `8×8`), eyedropper, frame nudge, symmetry (`H / V / 4-way`), onion skinning, and undo/redo history.
  - Multi-frame timeline with `Loop / Ping-Pong / Once`, global FPS + per-frame `ms` overrides, and **multi-frame selection** (`Shift+Click` range, `Ctrl+Click` toggle, or corner checkboxes) for batch delete and duplicate.
  - 8 procedural starter templates (Robot Eyes, 3D Cube, ECG Monitor, Audio Equalizer, Matrix Rain, Orbital Loader, Round Smartwatch Dial, Weather HUD) that adapt automatically to any display size and color mode.
- **Photo, GIF, Video & Sprite Sheet Converter**
  - Import PNG, JPG, WebP, SVG, animated GIFs, MP4/WebM/MOV videos (with start/end trim and FPS sampling), or grid sprite sheets — plus static-photo animation effects (`Pan`, `Zoom`, `Bounce`, `Pulse`, `Glitch`, `Wipe`).
  - **Live synchronized playback**: play the original GIF/video side by side with the live hardware display preview while tweaking dithering and adjustments in real time.
  - 8 dithering & processing modes: `Atkinson`, `Floyd-Steinberg`, `Ordered Bayer 2×2 / 4×4 / 8×8` (flicker-free for video), `Stucki`, `Threshold`, and `Sobel Edge Outline`.
- **Multi-Board Code & Compact `.BIN` Export**
  - Supported boards with Flash budget estimator & editable `I2C / SPI / Parallel` pinout tables: **ESP32, ESP32-S3, Arduino Uno/Nano, Arduino Mega 2560, ESP8266, Raspberry Pi Pico / Pico 2, STM32 Black Pill, Teensy 4.1, ATtiny85, Flipper Zero**.
  - Export targets: **Adafruit GFX, U8g2, TFT_eSPI, LVGL v9, MicroPython, CircuitPython, ESP-IDF / STM32 HAL, Raw C `.h`, Flipper Zero XBM**, plus **Animated GIF**, **Sprite Sheet PNG**, **Frame PNG**, and `.dispforge.json` project files.
  - **Binary `.BIN` export** for LittleFS, SPIFFS, SD cards, and external Flash — supports both headerless raw streams and the compact **`DFAN` v1** container with `RLE8 / RLE16` and inter-frame `Delta + RLE` compression (often 10–50× smaller than uncompressed frames and >100× smaller than C text arrays), complete with ready-to-run player code.

### Compact `.BIN` Format (`DFAN` v1, Little-Endian)

| Section | Offset / Layout | Description |
| :--- | :--- | :--- |
| **Header** (`16 B`) | `0..3` `"DFAN"`, `4` version (`1`), `5` pixelFmt (`0..7`), `6` codec (`0..4`), `7` flags, `8..15` `uint16` `width`, `height`, `frameCount`, `defaultFps` | Container metadata |
| **Frame Table** (`12 B × N`) | `uint32 offset`, `uint32 size`, `uint16 delayMs`, `uint8 frameType` (`0`=key, `1`=XOR delta), `uint8 reserved` | `O(1)` frame index & per-frame timing |
| **Payload Data** | Concatenated frame buffers | Codecs: `0` RAW, `1` RLE8, `2` Delta+RLE8, `3` RLE16 (RGB565), `4` Delta+RLE16 |

### Run Locally

```bash
git clone https://github.com/IllyaGolub0/DispForge.git
cd DispForge
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

---

## Українська

**DispForge** — веб-студія для створення піксельних зображень та анімацій для OLED, TFT, E-Paper і LED-матриць. Дозволяє малювати покадрово, конвертувати фото, GIF і відео, перевіряти результат на реалістичному симуляторі дисплея та експортувати готовий код або компактні `.bin` файли. Працює **повністю локально в браузері** без серверів і завантаження файлів у хмару.

### Основні можливості

- **17 готових дисплеїв + конструктор власного дисплея**
  - Монохромні OLED (`SSD1306` 128×64, Dual-Zone Yellow/Blue, 128×32, 64×48, `SH1106`), 4-бітні градації сірого (`SSD1327`, `SSD1322`), кольорові OLED/TFT RGB565 (`SSD1331`, `SSD1351`, `ST7735`, `ST7789`, круглий `GC9A01` 240×240, `ILI9341` 320×240), триколірний E-Paper (`SSD1680`) та LED-матриці (`WS2812B`, `MAX7219`).
  - Власний кастомізатор: довільна роздільність (`8×8`..`480×320`), глибина кольору (`1-bit Mono`, `4-bit Gray`, `3-Color E-Paper`, `RGB332`, `RGB565`), форма екрана (прямокутна, закруглена, кругла), колір світіння OLED, межа жовтої зони, колір PCB, світіння, сітка пікселів та збереження власних профілів у `localStorage`.
- **Піксельний редактор і таймлайн**
  - Олівець, гумка, заливка, лінія, квадрат і коло (контур/залиті), піксельний текст (`5×7 UA/EN`, `3×5`, `8×8`), піпетка, зсув кадру, симетрія (`Гориз. / Верт. / 4 сторони`), калька попереднього кадру (Onion Skin) та Undo/Redo.
  - Таймлайн із режимами `По колу / Туди-назад / Один раз`, глобальною швидкістю FPS + затримкою для кожного кадру в `мс`, а також **мультивибором кадрів** (`Shift+клік` для діапазону, `Ctrl+клік` або галочки) для групового видалення й дублювання.
  - 8 вбудованих процедурних шаблонів (*Очі робота, 3D куб, Кардіограма, Аудіо еквалайзер, Цифровий дощ, Орбітальний лоадер, Циферблат годинника, Метеостанція*), які автоматично підлаштовуються під будь-який дисплей.
- **Конвертер фото, GIF, відео та спрайт-листів**
  - Підтримка PNG, JPG, WebP, SVG, анімованих GIF, відео MP4/WebM/MOV (з обрізкою початку/кінця та вибором FPS), нарізки Sprite Sheet і створення анімації зі статичного фото (`Проїзд`, `Zoom`, `Погойдування`, `Пульсація`, `Glitch`, `Поява`).
  - **Синхронне програвання в реальному часі**: дивіться оригінал разом із виглядом на реальному дисплеї прямо під час налаштування яскравості, контрасту, порогу й дізерингу.
  - 8 режимів обробки: `Atkinson`, `Floyd-Steinberg`, `Bayer 2×2 / 4×4 / 8×8` (без мерехтіння для відео), `Stucki`, `Поріг` і `Контури (Sobel)`.
- **Підтримка плат, схема пінів, код та `.BIN` файли**
  - Плати з контролем обсягу Flash-памʼяті та редагованою таблицею пінів (`I2C / SPI / Parallel`): **ESP32, ESP32-S3, Arduino Uno/Nano, Arduino Mega 2560, ESP8266, Raspberry Pi Pico / Pico 2, STM32 Black Pill, Teensy 4.1, ATtiny85, Flipper Zero**.
  - Експорт коду: **Adafruit GFX, U8g2, TFT_eSPI, LVGL v9, MicroPython, CircuitPython, ESP-IDF / STM32 HAL, Raw C `.h`, Flipper Zero XBM**, а також **Animated GIF**, **Sprite Sheet PNG**, **Кадр PNG** і збереження проєкту (`.dispforge.json`).
  - **Компактні `.BIN` файли** для LittleFS, SPIFFS, SD-карти чи зовнішньої Flash: чистий Raw `.bin` або контейнер **`DFAN` v1** зі стисненням `RLE8 / RLE16` та міжкадровим `Delta + RLE` (у десятки разів менше за сирі байти й понад 100× менше за текстові C-масиви) разом із готовим кодом плеєра.

### Локальний запуск

```bash
git clone https://github.com/IllyaGolub0/DispForge.git
cd DispForge
npm install
npm run dev
```

Збірка production-версії:

```bash
npm run build
npm run preview
```

### Ліцензія / License

[MIT](LICENSE)
