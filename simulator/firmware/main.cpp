#include "Arduino.h"
#include "EEPROM.h"
#include "tinyNeoPixel_Static.h"

HardwareSerial Serial;
EEPROMClass EEPROM;

int strcmp(const char *a, const char *b) {
  while (*a && *a == *b) a++, b++;
  return (uint8_t)*a - (uint8_t)*b;
}

void tinyNeoPixel::setBrightness(uint8_t b) {
  uint8_t next = b + 1;
  if (next == brightness) return;
  uint8_t old = brightness - 1;
  uint16_t scale = old == 0 ? 0 : b == 255 ? 65535 / old : (((uint16_t)next << 8) - 1) / old;
  for (int i = 0; i < count * 3; i++) pixels[i] = (pixels[i] * scale) >> 8;
  brightness = next;
}

void tinyNeoPixel::setPixelColor(uint16_t n, uint8_t r, uint8_t g, uint8_t b) {
  if (n >= count) return;
  if (brightness) {
    r = (r * brightness) >> 8;
    g = (g * brightness) >> 8;
    b = (b * brightness) >> 8;
  }
  pixels[n * 3] = g;
  pixels[n * 3 + 1] = r;
  pixels[n * 3 + 2] = b;
}

uint32_t tinyNeoPixel::ColorHSV(uint16_t h16, uint8_t sat, uint8_t val) {
  uint16_t hue = (h16 * 1530L + 32768) / 65536;
  uint8_t r = 0, g = 0, b = 0;
  if (hue < 255) r = 255, g = hue;
  else if (hue < 510) r = 510 - hue, g = 255;
  else if (hue < 765) g = 255, b = hue - 510;
  else if (hue < 1020) g = 1020 - hue, b = 255;
  else if (hue < 1275) r = hue - 1020, b = 255;
  else if (hue < 1530) r = 255, b = 1530 - hue;
  else r = 255;
  uint32_t v1 = 1 + val;
  uint16_t s1 = 1 + sat;
  uint8_t s2 = 255 - sat;
  return ((((((r * s1) >> 8) + s2) * v1) & 0xff00) << 8) |
         (((((g * s1) >> 8) + s2) * v1) & 0xff00) |
         ((((b * s1) >> 8) + s2) * v1) >> 8;
}

// The Arduino IDE generates these prototypes for .ino files.
void passwordPrompt();
void cmdPrompt();
void updateLED();
void readFromSerial();
void printWelcome();

#include "../../firmware.ino"

extern "C" {
void run() {
  setup();
  for (;;) loop();
}
int get_unlocked() { return unlocked; }
int get_nedry() { return nedry; }
int get_count() { return count; }
int get_wrong_count() { return wrongCount; }
int get_hue() { return hue; }
const char *get_buffer() { return buffer; }
}
