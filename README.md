# DispForge — Редактор зображень і анімацій для OLED, TFT та E-Paper

Веб-додаток для створення, редагування, конвертації медіа, симуляції та експорту зображень і анімацій під мікроконтролери (**Arduino, ESP32, ESP8266, Raspberry Pi Pico, STM32, Teensy, ATtiny85, Flipper Zero**). Працює на 100% у браузері без бекенду.

## Основні можливості

- **17 готових дисплеїв + власний кастомізатор**:
  - OLED Mono (`SSD1306` 128×64, Dual-Zone Yellow/Blue, 128×32, `SH1106`, 64×48)
  - OLED Grayscale 4-bit (`SSD1327`, `SSD1322`)
  - Кольорові OLED / TFT RGB565 (`SSD1331`, `SSD1351`, `ST7735`, `ST7789`, круглий `GC9A01` 240×240, `ILI9341` 320×240)
  - Триколірний E-Paper (`SSD1680`) та LED-матриці (`WS2812B`, `MAX7219`)
  - Конструктор власного дисплея: довільна роздільність (`8×8`..`480×320`), глибина кольору, форма екрана (прямокутна / закруглена / кругла), колір світіння, PCB-корпус та збереження профілів.
- **Піксельний редактор і таймлайн**:
  - Інструменти малювання, заливка, фігури, піксельний текст (`5×7 UA/EN`, `3×5`, `8×8`), симетрія, калька попереднього кадру, Undo/Redo.
  - Мультивибір кадрів (`Shift+клік` / `Ctrl+клік` / галочки) для групового видалення та дублювання.
  - Реалістичний живий симулятор фізичного модуля дисплея.
- **Конвертер фото, GIF, відео та спрайт-листів**:
  - Підтримка PNG, JPG, WebP, SVG, анімованих GIF, відео MP4/WebM/MOV (з обрізкою `Trim` та FPS) і нарізки Sprite Sheet.
  - Синхронне програвання оригіналу разом із виглядом на дисплеї в реальному часі.
  - 8 алгоритмів дізерингу (`Atkinson`, `Floyd-Steinberg`, `Bayer 2×2 / 4×4 / 8×8`, `Stucki`, `Threshold`, `Sobel Edge`).
- **Експорт коду та компактних `.BIN` файлів**:
  - Генерація готових скетчів і хедерів: **Adafruit GFX, U8g2, TFT_eSPI, LVGL v9, MicroPython, CircuitPython, ESP-IDF / STM32 HAL, Raw C `.h`, Flipper Zero**.
  - Редагована таблиця пінів (`I2C` / `SPI` / `Parallel`) та живий калькулятор Flash-памʼяті плати.
  - **Бінарний експорт `.BIN`** (контейнер `DFAN` з `RLE8 / RLE16` та `Delta + RLE` або чистий Raw `.bin`) + готовий код плеєра для ESP32 LittleFS, Arduino SD, MicroPython та STM32/ESP-IDF.
  - Експорт у Animated GIF, Sprite Sheet PNG, Frame PNG і проєкт `.dispforge.json`.

## Локальний запуск

```bash
npm install
npm run dev
```

Збірка production-версії:

```bash
npm run build
npm run preview
```

## Як залити на GitHub і задеплоїти

### Варіант 1: GitHub Pages (автоматично, безкоштовно)
У проєкті вже налаштовано GitHub Actions workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

1. Створіть новий порожній репозиторій на [github.com/new](https://github.com/new) (наприклад, `DispForge` або `OledAnimCreate`).
2. Привʼяжіть репозиторій і відправте код:
   ```bash
   git remote add origin https://github.com/<ВАШ_ЛОГІН>/<НАЗВА_РЕПО>.git
   git push -u origin main
   ```
3. У репозиторії на GitHub відкрийте **Settings → Pages → Build and deployment → Source** і оберіть **GitHub Actions**.
4. Через ~1 хвилину сайт автоматично задеплоїться за адресою `https://<ВАШ_ЛОГІН>.github.io/<НАЗВА_РЕПО>/`.

### Варіант 2: Vercel або Netlify (1 клік)
Проєкт містить готові конфіги [`vercel.json`](vercel.json) та [`netlify.toml`](netlify.toml). Просто імпортуйте ваш GitHub-репозиторій на [vercel.com](https://vercel.com) або [app.netlify.com](https://app.netlify.com) — усі команди збірки визначаться автоматично.

## Ліцензія

[MIT](LICENSE)
