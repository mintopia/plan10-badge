#pragma once
#include "Arduino.h"

struct EEPROMClass {
  uint8_t read(int addr) { return host_eeprom_read(addr); }
  void write(int addr, uint8_t value) { host_eeprom_write(addr, value); }
};
extern EEPROMClass EEPROM;
