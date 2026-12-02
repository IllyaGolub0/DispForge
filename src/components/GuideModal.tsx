import React, { useState } from 'react';
import {
  BookOpen,
  Cable,
  Cpu,
  Film,
  Keyboard,
  Pencil,
  Sparkles,
  Usb,
  Wifi,
  X,
} from 'lucide-react';
import { Language } from '../types/studio';
import { WorkspaceTab } from './TopNav';

interface GuideModalProps {
  lang: Language;
  onClose: () => void;
  onJumpToTab: (tab: WorkspaceTab) => void;
}

type GuideSection = 'start' | 'wiring' | 'media' | 'flash';

export const GuideModal: React.FC<GuideModalProps> = ({ lang, onClose, onJumpToTab }) => {
  const [section, setSection] = useState<GuideSection>('start');
  const uk = lang === 'uk';

  const tabs: Array<{ id: GuideSection; label: string; icon: React.ReactNode }> = [
    {
      id: 'start',
      label: uk ? 'Швидкий старт' : 'Quick Start',
      icon: <Sparkles className="w-3.5 h-3.5" />,
    },
    {
      id: 'wiring',
      label: uk ? 'Підключення (піни)' : 'Wiring & Pins',
      icon: <Cable className="w-3.5 h-3.5" />,
    },
    {
      id: 'media',
      label: uk ? 'Фото, відео і .BIN' : 'Media & .BIN Tips',
      icon: <Film className="w-3.5 h-3.5" />,
    },
    {
      id: 'flash',
      label: uk ? 'Прошивка USB / Wi-Fi' : 'USB & Wi-Fi Flash',
      icon: <Usb className="w-3.5 h-3.5" />,
    },
  ];

  const shortcuts: Array<[string, string]> = uk
    ? [
        ['Пробіл', 'Грати / Пауза анімації (в Редакторі та у Фото/Відео)'],
        ['Пробіл + миша', 'Переміщати (панорамувати) полотно'],
        ['Колесо миші', 'Наблизити / віддалити полотно'],
        ['ПКМ на полотні', 'Швидко стерти піксель без зміни інструмента'],
        ['Ctrl+Z / Ctrl+Y', 'Скасувати / Повторити дію'],
        ['B / E / G / L / R / O / T', 'Олівець / Гумка / Заливка / Лінія / Квадрат / Коло / Текст'],
        ['← / →', 'Попередній / наступний кадр'],
        ['Shift + клік на кадрі', 'Вибрати діапазон кадрів у таймлайні'],
        ['Delete / Backspace', 'Видалити всі вибрані кадри'],
      ]
    : [
        ['Space', 'Play / Pause animation (in Editor and Photo/Video)'],
        ['Space + Drag', 'Pan around the canvas'],
        ['Mouse Wheel', 'Zoom canvas in / out'],
        ['Right-Click', 'Quick erase without switching tools'],
        ['Ctrl+Z / Ctrl+Y', 'Undo / Redo'],
        ['B / E / G / L / R / O / T', 'Pencil / Eraser / Fill / Line / Rect / Circle / Text'],
        ['← / →', 'Previous / Next frame'],
        ['Shift + Click frame', 'Select a contiguous range of frames'],
        ['Delete / Backspace', 'Delete all selected frames'],
      ];

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-4xl max-h-[88vh] bg-white dark:bg-[#1f2228] border border-gray-200 dark:border-[#323742] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 dark:border-[#2e323b] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900 dark:text-white">
                {uk ? 'Гайд: як користуватися DispForge' : 'DispForge User Guide'}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {uk
                  ? 'Покрокова інструкція від вибору дисплея до прошивки плати'
                  : 'Step-by-step walkthrough from display setup to uploading onto your board'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-[#2b303a] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-6 pt-3 pb-2.5 border-b border-gray-200 dark:border-[#2e323b] flex flex-wrap gap-1.5 bg-gray-50/70 dark:bg-[#1a1d23] shrink-0">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSection(tab.id)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                section === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-white dark:bg-[#252932] text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-[#343945] hover:bg-gray-100 dark:hover:bg-[#2f343f]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm text-gray-700 dark:text-gray-200">
          {/* SECTION 1: QUICK START */}
          {section === 'start' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#252932] border border-gray-200 dark:border-[#343945] space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-600 dark:text-blue-400">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px]">
                      1
                    </span>
                    <span>{uk ? 'Оберіть ваш дисплей' : 'Pick Your Display'}</span>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                    {uk
                      ? 'Натисніть на кнопку дисплея у верхньому меню (наприклад, SSD1306 128×64). Оберіть один із 17 модулів (OLED, кольоровий TFT, круглий GC9A01, E-Paper) або задайте власні розміри та колір.'
                      : 'Click the display button in the top bar (e.g. SSD1306 128×64). Pick from 17 hardware presets (OLED, Color TFT, Round GC9A01, E-Paper) or enter custom dimensions & color depth.'}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#252932] border border-gray-200 dark:border-[#343945] space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-600 dark:text-blue-400">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px]">
                      2
                    </span>
                    <span>{uk ? 'Намалюйте або завантажте медіа' : 'Draw or Convert Media'}</span>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                    {uk
                      ? 'Малюйте покадрово у «Редакторі», візьміть готовий приклад у «Шаблонах» або відкрийте «Фото / Відео», щоб перетворити будь-яке фото, GIF чи MP4-відео на анімацію для екрана.'
                      : 'Draw frame-by-frame in Editor, start from Templates, or open Photo / Video to convert any PNG, JPG, animated GIF, or MP4/WebM clip into display frames.'}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#252932] border border-gray-200 dark:border-[#343945] space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-600 dark:text-blue-400">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px]">
                      3
                    </span>
                    <span>{uk ? 'Оберіть плату і формат коду' : 'Configure Board & Code'}</span>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                    {uk
                      ? 'У вкладці «Код» оберіть свою плату (ESP32, Arduino, Pico, STM32…), перевірте таблицю пінів і розмір Flash. Для великих анімацій перемкніться на компактний формат .BIN.'
                      : 'In Code, choose your MCU (ESP32, Arduino, Pico, STM32…), verify the pin wiring table and Flash usage. For large color animations, switch to compact .BIN mode.'}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#252932] border border-gray-200 dark:border-[#343945] space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-600 dark:text-blue-400">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px]">
                      4
                    </span>
                    <span>{uk ? 'Завантажте на плату (USB / Wi-Fi)' : 'Flash Over USB or Wi-Fi'}</span>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                    {uk
                      ? 'У вкладці «Прошивка» відправте анімацію прямо з браузера по USB (MicroPython, ESP32/ESP8266 або USB-приймач) чи бездротово по Wi-Fi / інтернету!'
                      : 'In Flash, send your animation directly from Chrome/Edge via USB (MicroPython REPL, ESP32/ESP8266 flasher, or USB Receiver) or wirelessly over Wi-Fi / Internet!'}
                  </p>
                </div>
              </div>

              {/* Keyboard shortcuts */}
              <div className="rounded-xl border border-gray-200 dark:border-[#323742] overflow-hidden">
                <div className="px-4 py-2.5 bg-gray-50 dark:bg-[#252932] border-b border-gray-200 dark:border-[#323742] flex items-center gap-2 text-xs font-bold text-gray-800 dark:text-gray-100">
                  <Keyboard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{uk ? 'Корисні гарячі клавіші' : 'Useful Keyboard Shortcuts'}</span>
                </div>
                <div className="divide-y divide-gray-100 dark:divide-[#2b2f38] text-xs">
                  {shortcuts.map(([key, desc]) => (
                    <div key={key} className="px-4 py-2 flex items-center justify-between gap-4">
                      <kbd className="px-2 py-0.5 rounded bg-gray-100 dark:bg-[#17191e] border border-gray-300 dark:border-[#383e4b] font-mono text-[11px] font-semibold text-gray-800 dark:text-gray-200 shrink-0">
                        {key}
                      </kbd>
                      <span className="text-gray-600 dark:text-gray-300 text-right">{desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* SECTION 2: WIRING & PINS */}
          {section === 'wiring' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#252932] border border-gray-200 dark:border-[#343945] space-y-2.5">
                  <div className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-blue-600" />
                    <span>{uk ? 'I2C дисплеї (4 дроти — SSD1306 / SH1106)' : 'I2C Displays (4 Wires — SSD1306 / SH1106)'}</span>
                  </div>
                  <ul className="text-xs text-gray-600 dark:text-gray-300 space-y-1.5 font-mono">
                    <li>• <strong>VCC</strong> → 3.3V (ESP32/Pico/STM32) or 5V (Arduino)</li>
                    <li>• <strong>GND</strong> → GND</li>
                    <li>• <strong>SDA</strong> → ESP32: GPIO21 • Uno: A4 • Pico: GP4</li>
                    <li>• <strong>SCL</strong> → ESP32: GPIO22 • Uno: A5 • Pico: GP5</li>
                  </ul>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    {uk
                      ? 'Стандартна адреса I2C — 0x3C. Якщо екран не засвітився, спробуйте 0x3D у вкладці «Код».'
                      : 'Default I2C address is 0x3C. If the screen stays blank, try 0x3D in the Code tab.'}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#252932] border border-gray-200 dark:border-[#343945] space-y-2.5">
                  <div className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-blue-600" />
                    <span>{uk ? 'SPI дисплеї (7–8 дротів — TFT / Кольорові OLED)' : 'SPI Displays (7–8 Wires — TFT / Color OLED)'}</span>
                  </div>
                  <ul className="text-xs text-gray-600 dark:text-gray-300 space-y-1.5 font-mono">
                    <li>• <strong>VCC / GND</strong> → 3.3V / GND</li>
                    <li>• <strong>MOSI (SDA/DIN)</strong> → ESP32: GPIO23 • Pico: GP19</li>
                    <li>• <strong>SCLK (SCL/CLK)</strong> → ESP32: GPIO18 • Pico: GP18</li>
                    <li>• <strong>CS / DC / RST</strong> → any free GPIO pins</li>
                  </ul>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    {uk
                      ? 'Для бібліотеки TFT_eSPI пропишіть ці ж піни у файлі User_Setup.h.'
                      : 'When using TFT_eSPI, make sure the same pins are set in User_Setup.h.'}
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-900 dark:text-amber-200">
                <strong>{uk ? 'Увага щодо напруги:' : 'Voltage Note:'}</strong>{' '}
                {uk
                  ? 'Плати ESP32, ESP8266, Raspberry Pi Pico та STM32 працюють на логіці 3.3V. Більшість модулів ST7789, GC9A01 і E-Paper також живляться від 3.3V — не подавайте 5V на їхні сигнальні піни.'
                  : 'ESP32, ESP8266, Raspberry Pi Pico, and STM32 use 3.3V logic. Most ST7789, GC9A01, and E-Paper modules also require 3.3V — do not connect 5V to 3.3V signal pins.'}
              </div>
            </div>
          )}

          {/* SECTION 3: MEDIA & .BIN TIPS */}
          {section === 'media' && (
            <div className="space-y-4 text-xs leading-relaxed">
              <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#252932] border border-gray-200 dark:border-[#343945] space-y-2">
                <div className="font-bold text-gray-900 dark:text-white">
                  {uk ? 'Який алгоритм обробки (дізерингу) обрати?' : 'Which Dithering Algorithm Should I Pick?'}
                </div>
                <ul className="space-y-1.5 text-gray-600 dark:text-gray-300">
                  <li>
                    • <strong>Atkinson</strong> —{' '}
                    {uk
                      ? 'найкраще для статичних фото на монохромному OLED (чіткий контраст без «бруду»).'
                      : 'best for static photos on monochrome OLEDs (crisp contrast without noisy speckles).'}
                  </li>
                  <li>
                    • <strong>Bayer 4×4 / 8×8</strong> —{' '}
                    {uk
                      ? 'найкраще для відео та GIF! Стабільна сітка без хаотичного мерехтіння між кадрами.'
                      : 'best for videos & GIFs! Ordered pattern avoids flickering noise between frames.'}
                  </li>
                  <li>
                    • <strong>{uk ? 'Threshold (Поріг)' : 'Threshold'}</strong> —{' '}
                    {uk
                      ? 'ідеально для логотипів, піксель-арту, шрифтів і чітких іконок.'
                      : 'ideal for logos, icons, pixel art, and sharp black/white graphics.'}
                  </li>
                  <li>
                    • <strong>Sobel Edge</strong> —{' '}
                    {uk
                      ? 'перетворює фото або відео на стильний контурний малюнок (ефект ліній).'
                      : 'turns photos or videos into clean outline/wireframe animations.'}
                  </li>
                </ul>
              </div>

              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900/50 space-y-2">
                <div className="font-bold text-emerald-900 dark:text-emerald-200">
                  {uk ? 'Навіщо потрібен формат .BIN (Delta + RLE)?' : 'Why Export to .BIN (Delta + RLE)?'}
                </div>
                <p className="text-emerald-800 dark:text-emerald-300">
                  {uk
                    ? 'Велика кольорова TFT-анімація (наприклад, 240×240 × 18 кадрів) у вигляді тексту .h займає ~12 MB і повільно компілюється. У нашому бінарному контейнері DFAN (.bin) з Delta+RLE вона стискається до ~28 KB без жодної втрати якості! Просто збережіть .bin на LittleFS / SD-карту і використайте готовий код плеєра.'
                    : 'A color TFT animation (e.g. 240×240 × 18 frames) takes ~12 MB as a C text .h array and slows down compilation. Inside our DFAN .bin container with Delta+RLE compression, the exact same animation shrinks to ~28 KB completely losslessly! Store it on LittleFS / SD card and run the generated player.'}
                </p>
              </div>
            </div>
          )}

          {/* SECTION 4: DIRECT USB & WI-FI FLASHING */}
          {section === 'flash' && (
            <div className="space-y-3.5 text-xs leading-relaxed">
              <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#252932] border border-gray-200 dark:border-[#343945] space-y-1.5">
                <div className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Usb className="w-4 h-4 text-blue-600" />
                  <span>{uk ? '1. USB → MicroPython (Pico / ESP32 / ESP8266) — без додаткових програм' : '1. USB → MicroPython (Pico / ESP32 / ESP8266) — Zero Extra Firmware'}</span>
                </div>
                <p className="text-gray-600 dark:text-gray-300">
                  {uk
                    ? 'Якщо на вашій платі вже стоїть MicroPython, просто підключіть її по USB у Chrome/Edge і натисніть «Завантажити». DispForge сам запише .bin і скрипт плеєра main.py прямо у Flash плати та перезапустить її.'
                    : 'If your board runs MicroPython, just plug it in via USB in Chrome/Edge and click Upload. DispForge writes both the .bin file and main.py directly over Web Serial Raw REPL and reboots the board.'}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#252932] border border-gray-200 dark:border-[#343945] space-y-1.5">
                <div className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Wifi className="w-4 h-4 text-blue-600" />
                  <span>{uk ? '2. Через Wi-Fi або Інтернет (ESP32 / ESP8266)' : '2. Wireless over Wi-Fi / Internet (ESP32 / ESP8266)'}</span>
                </div>
                <p className="text-gray-600 dark:text-gray-300">
                  {uk
                    ? 'Прошийте один раз наш готовий скетч-приймач (вкладка «Прошивка» → «Wi-Fi / Інтернет»). Плата видасть свою IP-адресу (або підключіть її через Cloudflare Tunnel / ngrok для доступу через інтернет). Далі натискайте «Надіслати по Wi-Fi» — нова анімація завантажиться й одразу заграє на дисплеї!'
                    : 'Flash our one-time Wi-Fi Receiver sketch (in Flash → Wi-Fi / Internet). Your board prints its IP (or expose it over HTTPS via Cloudflare Tunnel / ngrok for remote internet uploads). Then click Send over Wi-Fi and watch your animation update live!'}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#252932] border border-gray-200 dark:border-[#343945] space-y-1.5">
                <div className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-blue-600" />
                  <span>{uk ? '3. Прямий USB-прошивальник ESP32 / ESP8266 (esptool-js) та USB-приймач' : '3. Direct ESP32 / ESP8266 Bootloader Flasher (esptool-js) & USB Serial'}</span>
                </div>
                <p className="text-gray-600 dark:text-gray-300">
                  {uk
                    ? 'Через вбудований esptool-js можна напряму прошити будь-який .bin у памʼять ESP32/ESP8266 за потрібною адресою (наприклад, 0x0, 0x10000 або розділ LittleFS). А режим «USB-приймач» передає анімацію по кабелю в наш універсальний скетч без перекомпіляції.'
                    : 'Built-in esptool-js lets you flash any .bin image directly into ESP32/ESP8266 Flash at a chosen address (e.g. 0x0, 0x10000, or data partition). USB Receiver mode streams .bin files directly over serial into the Receiver sketch with zero recompiling.'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer with quick action links */}
        <div className="px-6 py-3.5 bg-gray-50 dark:bg-[#1a1d23] border-t border-gray-200 dark:border-[#2e323b] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                onClose();
                onJumpToTab('editor');
              }}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#272b34] border border-gray-200 dark:border-[#363c48] text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-[#313642] flex items-center gap-1.5 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{uk ? 'Редактор' : 'Editor'}</span>
            </button>
            <button
              onClick={() => {
                onClose();
                onJumpToTab('media');
              }}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#272b34] border border-gray-200 dark:border-[#363c48] text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-[#313642] flex items-center gap-1.5 cursor-pointer"
            >
              <Film className="w-3.5 h-3.5" />
              <span>{uk ? 'Фото / Відео' : 'Photo / Video'}</span>
            </button>
            <button
              onClick={() => {
                onClose();
                onJumpToTab('flash');
              }}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#272b34] border border-gray-200 dark:border-[#363c48] text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-[#313642] flex items-center gap-1.5 cursor-pointer"
            >
              <Usb className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{uk ? 'Прошивка USB / Wi-Fi' : 'Flash USB / Wi-Fi'}</span>
            </button>
          </div>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
          >
            {uk ? 'Зрозуміло' : 'Got it'}
          </button>
        </div>
      </div>
    </div>
  );
};
