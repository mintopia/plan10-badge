#pragma once
#include "Arduino.h"

#define NEO_GRB 0

// Colour arithmetic matches megaTinyCore's tinyNeoPixel_Static, including its integer rounding.
class tinyNeoPixel {
public:
  tinyNeoPixel(uint16_t n, uint8_t, uint8_t, uint8_t *px) : count(n), pixels(px) {}
  void begin() {}
  void clear() { for (int i = 0; i < count * 3; i++) pixels[i] = 0; }
  void show() { host_leds_show(pixels, count * 3); }
  void setBrightness(uint8_t b);
  void setPixelColor(uint16_t n, uint8_t r, uint8_t g, uint8_t b);
  void setPixelColor(uint16_t n, uint32_t c) { setPixelColor(n, c >> 16, c >> 8, c); }
  static uint32_t ColorHSV(uint16_t hue, uint8_t sat, uint8_t val);

private:
  uint16_t count;
  uint8_t *pixels;
  uint8_t brightness = 0;
};
