import { Wire } from "./wire.js";

const LED_COUNT = 5;
const LEDS_SHOW_US = LED_COUNT * 24 * 1.25;
const EEPROM_SIZE = 128;
// megaTinyCore gives 256-byte parts 16-byte rings, one slot of which is always empty.
const RING_CAPACITY = 15;
const TX_HARDWARE_BYTES = 2;
const ASYNCIFY_STACK = 4096;

/** An ATtiny402 running the compiled firmware against simulated time, in microseconds. */
export class Badge {
  constructor(module, { eeprom, onLeds = () => {}, onSerial = () => {}, onEeprom = () => {} } = {}) {
    this.module = module;
    this.eeprom = new Uint8Array(EEPROM_SIZE).fill(0xff);
    if (eeprom) this.eeprom.set(eeprom);
    this.onLeds = onLeds;
    this.onEeprom = onEeprom;
    this.now = 0;
    this.baud = 9600;
    this.hostBaud = 9600;
    this.overruns = 0;
    this.connected = true;
    this.powered = false;
    this.toHost = new Wire(9600, 9600, (b) => this.connected && onSerial(b));
    this.toBadge = new Wire(9600, 9600, (b) => this.receive(b));
  }

  powerOn() {
    const instance = new WebAssembly.Instance(this.module, { env: this.imports() });
    this.cpu = instance.exports;
    this.cpu.__wasm_call_ctors();
    this.asyncify = this.cpu.memory.grow(1) * 65536;
    new Uint32Array(this.cpu.memory.buffer, this.asyncify, 2).set([this.asyncify + 8, this.asyncify + ASYNCIFY_STACK]);
    this.rx = [];
    this.txDone = [];
    this.uartOn = false;
    this.resume = null;
    this.toHost.reset(this.now);
    this.toBadge.reset(this.now);
    this.powered = true;
    this.cpu.run();
    this.cpu.asyncify_stop_unwind();
  }

  powerOff() {
    this.powered = false;
    this.cpu = null;
    this.onLeds(new Uint8Array(LED_COUNT * 3));
  }

  setHostBaud(baud) {
    this.hostBaud = baud;
    this.toHost.setBauds(this.baud, baud);
    this.toBadge.setBauds(baud, this.baud);
  }

  send(bytes) {
    if (this.powered && this.connected) for (const b of bytes) this.toBadge.send(b, this.now);
  }

  advance(us) {
    const end = this.now + us;
    while (this.powered) {
      const wake = this.resume.at;
      const out = this.toHost.nextArrival();
      const into = this.toBadge.nextArrival();
      const next = Math.min(wake, out, into);
      if (next > end) break;
      this.now = Math.max(this.now, next);
      if (next === out) this.toHost.receive();
      else if (next === into) this.toBadge.receive();
      else this.wake();
    }
    this.now = end;
  }

  wake() {
    this.cpu.asyncify_start_rewind(this.asyncify);
    this.cpu.run();
    this.cpu.asyncify_stop_unwind();
  }

  /** Suspend the CPU inside an import until `at`; returns true once it has been resumed. */
  blockUntil(at) {
    if (this.cpu.asyncify_get_state() === 2) {
      this.cpu.asyncify_stop_rewind();
      this.resume = null;
      return true;
    }
    new Uint32Array(this.cpu.memory.buffer, this.asyncify, 1)[0] = this.asyncify + 8;
    this.resume = { at };
    this.cpu.asyncify_start_unwind(this.asyncify);
    return false;
  }

  receive(byte) {
    if (!this.uartOn) return;
    if (this.rx.length < RING_CAPACITY) this.rx.push(byte);
    else this.overruns++;
  }

  imports() {
    return {
      wait_us: (us) => void this.blockUntil(this.now + us),
      uart_begin: (baud) => {
        this.baud = baud;
        this.uartOn = true;
        this.setHostBaud(this.hostBaud);
      },
      uart_write: (byte) => {
        const resuming = this.cpu.asyncify_get_state() === 2;
        this.txDone = this.txDone.filter((t) => t > this.now);
        const full = this.txDone.length >= RING_CAPACITY + TX_HARDWARE_BYTES;
        if ((resuming || full) && !this.blockUntil(this.txDone[0])) return;
        this.txDone.push(this.toHost.send(byte, this.now));
      },
      uart_available: () => this.rx.length,
      uart_read: () => this.rx.shift() ?? -1,
      leds_show: (ptr, len) => {
        if (!this.blockUntil(this.now + LEDS_SHOW_US)) return;
        this.onLeds(new Uint8Array(this.cpu.memory.buffer, ptr, len).slice());
      },
      eeprom_read: (addr) => this.eeprom[addr],
      eeprom_write: (addr, value) => {
        this.eeprom[addr] = value;
        this.onEeprom(this.eeprom);
      },
    };
  }

  inspect() {
    if (!this.powered) return null;
    const { cpu } = this;
    const count = cpu.get_count();
    const pending = new Uint8Array(cpu.memory.buffer, cpu.get_buffer(), count);
    return {
      unlocked: !!cpu.get_unlocked(),
      nedry: !!cpu.get_nedry(),
      wrongCount: cpu.get_wrong_count(),
      hue: cpu.get_hue(),
      buffer: String.fromCharCode(...pending),
    };
  }
}
