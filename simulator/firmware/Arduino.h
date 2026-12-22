#pragma once
#include <stddef.h>
#include <stdint.h>

typedef uint8_t byte;
#define OUTPUT 1
#define PIN_PA1 4

extern "C" {
int strcmp(const char *a, const char *b);
__attribute__((import_module("env"), import_name("wait_us"))) void host_wait_us(uint32_t us);
__attribute__((import_module("env"), import_name("uart_write"))) void host_uart_write(uint8_t c);
__attribute__((import_module("env"), import_name("uart_begin"))) void host_uart_begin(uint32_t baud);
__attribute__((import_module("env"), import_name("uart_available"))) int host_uart_available(void);
__attribute__((import_module("env"), import_name("uart_read"))) int host_uart_read(void);
__attribute__((import_module("env"), import_name("leds_show"))) void host_leds_show(const uint8_t *grb, int len);
__attribute__((import_module("env"), import_name("eeprom_read"))) uint8_t host_eeprom_read(int addr);
__attribute__((import_module("env"), import_name("eeprom_write"))) void host_eeprom_write(int addr, uint8_t value);
}

inline void pinModeFast(uint8_t, uint8_t) {}
inline void delay(uint32_t ms) { host_wait_us(ms * 1000); }

struct HardwareSerial {
  void begin(uint32_t baud) { host_uart_begin(baud); }
  int available() { return host_uart_available(); }
  int read() { return host_uart_read(); }
  void print(char c) { host_uart_write(c); }
  void print(const char *s) { while (*s) host_uart_write(*s++); }
  void println(const char *s) { print(s); print("\r\n"); }
};
extern HardwareSerial Serial;
