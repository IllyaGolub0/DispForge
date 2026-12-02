import { BitLayout, BoardConfig, BoardPins, DisplayConfig } from '../types/studio';

/**
 * Generates a one-time Receiver Firmware sketch (.ino) for ESP32 / ESP8266
 * that accepts wireless Wi-Fi / Internet HTTP uploads AND USB Serial uploads directly from DispForge!
 */
export function generateWifiReceiverSketch(
  display: DisplayConfig,
  board: BoardConfig,
  pins: BoardPins,
  bitLayout: BitLayout
): { code: string; filename: string } {
  const isEsp8266 = board.id.includes('esp8266');
  const isColor = display.colorMode === 'rgb565' || display.colorMode === 'rgb332';
  const frameBytes =
    display.colorMode === 'rgb565'
      ? display.width * display.height * 2
      : display.colorMode === 'rgb332'
        ? display.width * display.height
        : display.colorMode === 'gray4'
          ? Math.ceil(display.width / 2) * display.height
          : Math.ceil(display.width / 8) * display.height;

  const wifiIncludes = isEsp8266
    ? `#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>
#include <LittleFS.h>
ESP8266WebServer server(80);`
    : `#include <WiFi.h>
#include <WebServer.h>
#include <LittleFS.h>
WebServer server(80);`;

  const displayDecl = isColor
    ? `#include <TFT_eSPI.h>
TFT_eSPI tft = TFT_eSPI();`
    : `#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 display(${display.width}, ${display.height}, &Wire, -1);`;

  const displayInit = isColor
    ? `  tft.init();
  tft.fillScreen(TFT_BLACK);
  tft.setSwapBytes(${bitLayout === 'rgb565_be' ? 'true' : 'false'});`
    : `  display.begin(SSD1306_SWITCHCAPVCC, ${pins.i2cAddr || '0x3C'});
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);`;

  const displayDraw = isColor
    ? `  tft.pushImage(0, 0, ${display.width}, ${display.height}, (uint16_t*)frameBuf);`
    : `  display.clearDisplay();
  display.drawBitmap(0, 0, frameBuf, ${display.width}, ${display.height}, SSD1306_WHITE);
  display.display();`;

  const code = `// ============================================================
// DispForge Wi-Fi + USB Live Receiver Firmware
// Flash this ONCE to your ${board.name} via Arduino IDE.
// After that, upload animations wirelessly from DispForge in 1 click!
// Display: ${display.name} (${display.width}x${display.height})
// ============================================================

#include <Arduino.h>
${wifiIncludes}
${displayDecl}

const char* WIFI_SSID = "YOUR_WIFI_NAME";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
const char* API_TOKEN = ""; // Optional: set matching password in DispForge

#define ANIM_FILE   "/anim.bin"
#define FRAME_BYTES ${frameBytes}

static uint8_t frameBuf[FRAME_BYTES];
static bool hasAnimation = false;
static uint16_t curFrame = 0;
static uint32_t lastFrameMs = 0;
static uint16_t curDelayMs = 80;

struct __attribute__((packed)) DfanHeader {
  char magic[4];
  uint8_t version, pixelFmt, codec, flags;
  uint16_t width, height, frameCount, defaultFps;
};

struct __attribute__((packed)) DfanEntry {
  uint32_t offset, size;
  uint16_t delayMs;
  uint8_t frameType, reserved;
};

static void sendCors() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type, X-DispForge-Token");
}

static bool checkAuth() {
  if (strlen(API_TOKEN) == 0) return true;
  return server.header("X-DispForge-Token") == String(API_TOKEN);
}

static void decodeRle(const uint8_t* src, uint32_t srcLen, uint8_t* dst, uint32_t dstMax, bool is16, bool isDelta) {
  uint32_t si = 0, di = 0;
  while (si < srcLen && di < dstMax) {
    uint8_t ctrl = src[si++];
    if (ctrl & 0x80) {
      uint8_t cnt = (ctrl & 0x7F) + 2;
      if (is16) {
        uint8_t b0 = src[si++], b1 = src[si++];
        while (cnt-- && di + 1 < dstMax) {
          if (isDelta) { dst[di] ^= b0; dst[di + 1] ^= b1; }
          else         { dst[di]  = b0; dst[di + 1]  = b1; }
          di += 2;
        }
      } else {
        uint8_t v = src[si++];
        while (cnt-- && di < dstMax) {
          dst[di] = isDelta ? (dst[di] ^ v) : v;
          di++;
        }
      }
    } else {
      uint16_t bytes = ((ctrl & 0x7F) + 1) * (is16 ? 2 : 1);
      while (bytes-- && si < srcLen && di < dstMax) {
        dst[di] = isDelta ? (dst[di] ^ src[si]) : src[si];
        si++; di++;
      }
    }
  }
}

static void playNextFrame() {
  if (!hasAnimation || millis() - lastFrameMs < curDelayMs) return;
  File f = LittleFS.open(ANIM_FILE, "r");
  if (!f) { hasAnimation = false; return; }

  DfanHeader hdr;
  if (f.read((uint8_t*)&hdr, sizeof(hdr)) != sizeof(hdr) || memcmp(hdr.magic, "DFAN", 4) != 0) {
    f.close(); hasAnimation = false; return;
  }

  if (curFrame >= hdr.frameCount) curFrame = 0;
  DfanEntry entry;
  f.seek(sizeof(DfanHeader) + (uint32_t)curFrame * sizeof(DfanEntry));
  f.read((uint8_t*)&entry, sizeof(entry));
  f.seek(entry.offset);

  if (hdr.codec == 0) {
    f.read(frameBuf, min((uint32_t)FRAME_BYTES, entry.size));
  } else {
    uint8_t* tmp = (uint8_t*)malloc(entry.size);
    if (tmp) {
      f.read(tmp, entry.size);
      decodeRle(tmp, entry.size, frameBuf, FRAME_BYTES, hdr.codec == 3 || hdr.codec == 4, entry.frameType == 1);
      free(tmp);
    }
  }
  f.close();

${displayDraw}
  curDelayMs = max((uint16_t)16, entry.delayMs);
  lastFrameMs = millis();
  curFrame = (curFrame + 1) % hdr.frameCount;
}

// Also accepts direct USB Serial DFUS uploads from DispForge!
static void pollUsbSerial() {
  if (Serial.available() < 9) return;
  if (Serial.peek() != 'D') { Serial.read(); return; }
  uint8_t hdr[9];
  Serial.readBytes(hdr, 9);
  if (memcmp(hdr, "DFUS", 4) != 0) return;

  uint32_t len = hdr[4] | ((uint32_t)hdr[5] << 8) | ((uint32_t)hdr[6] << 16) | ((uint32_t)hdr[7] << 24);
  uint8_t nameLen = hdr[8];
  char nameBuf[64];
  Serial.readBytes(nameBuf, min((uint8_t)63, nameLen));

  File f = LittleFS.open(ANIM_FILE, "w");
  if (!f) { Serial.println("ERR:LittleFS"); return; }
  uint8_t buf[256];
  uint32_t rem = len;
  while (rem > 0) {
    size_t got = Serial.readBytes(buf, min((uint32_t)sizeof(buf), rem));
    if (got == 0) break;
    f.write(buf, got);
    rem -= got;
  }
  f.close();
  curFrame = 0;
  hasAnimation = true;
  Serial.println("OK:SAVED");
}

void setup() {
  Serial.begin(115200);
${displayInit}
  LittleFS.begin(${isEsp8266 ? '' : 'true'});
  hasAnimation = LittleFS.exists(ANIM_FILE);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("Connecting to Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) { delay(300); Serial.print("."); }
  Serial.print("\\nDispForge Receiver IP: http://");
  Serial.println(WiFi.localIP());

  const char* headerKeys[] = {"X-DispForge-Token"};
  server.collectHeaders(headerKeys, 1);

  server.on("/api/info", HTTP_OPTIONS, []() { sendCors(); server.send(204); });
  server.on("/api/info", HTTP_GET, []() {
    sendCors();
    if (!checkAuth()) { server.send(401, "text/plain", "Unauthorized"); return; }
    String json = String("{\\"board\\":\\"${board.name}\\",\\"display\\":\\"${display.width}x${display.height}\\",\\"ok\\":true}");
    server.send(200, "application/json", json);
  });

  server.on("/api/upload", HTTP_OPTIONS, []() { sendCors(); server.send(204); });
  server.on("/api/upload", HTTP_POST, []() {
    sendCors();
    if (!checkAuth()) { server.send(401, "text/plain", "Unauthorized"); return; }
    String body = server.arg("plain");
    File f = LittleFS.open(ANIM_FILE, "w");
    if (!f) { server.send(500, "text/plain", "LittleFS write failed"); return; }
    f.write((const uint8_t*)body.c_str(), body.length());
    f.close();
    curFrame = 0;
    hasAnimation = true;
    server.send(200, "text/plain", "Uploaded & Playing!");
  });

  server.begin();
}

void loop() {
  server.handleClient();
  pollUsbSerial();
  playNextFrame();
}
`;

  return {
    code,
    filename: `dispforge_wifi_usb_receiver.ino`,
  };
}
