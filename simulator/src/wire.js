const FRAME_BITS = 10;

/** One direction of an 8N1 serial line, decoded by sampling so mismatched baud rates garble realistically. */
export class Wire {
  constructor(txBaud, rxBaud, onByte) {
    this.onByte = onByte;
    this.setBauds(txBaud, rxBaud);
    this.reset(0);
  }

  setBauds(tx, rx) {
    this.txBit = 1e6 / tx;
    this.rxBit = 1e6 / rx;
  }

  reset(now) {
    this.frames = [];
    this.lineFree = now;
    this.rxFrom = now;
  }

  /** Queue a byte; returns the time its stop bit ends. */
  send(byte, now) {
    const start = Math.max(now, this.lineFree);
    this.lineFree = start + FRAME_BITS * this.txBit;
    this.frames.push({ start, bit: this.txBit, bits: (byte << 1) | 0x200 });
    return this.lineFree;
  }

  level(t) {
    const f = this.frames.find((f) => t >= f.start && t < f.start + FRAME_BITS * f.bit);
    return f ? (f.bits >> Math.floor((t - f.start) / f.bit)) & 1 : 1;
  }

  nextFallingEdge() {
    for (const f of this.frames) {
      for (let i = 0; i < FRAME_BITS; i++) {
        const t = f.start + i * f.bit;
        const high = i === 0 || (f.bits >> (i - 1)) & 1;
        if (t >= this.rxFrom && high && !((f.bits >> i) & 1)) return t;
      }
    }
    return Infinity;
  }

  /** Time the receiver will finish its next byte, or Infinity while the line is idle. */
  nextArrival() {
    return this.nextFallingEdge() + 9.5 * this.rxBit;
  }

  receive() {
    const edge = this.nextFallingEdge();
    let byte = 0;
    for (let i = 0; i < 8; i++) byte |= this.level(edge + (1.5 + i) * this.rxBit) << i;
    this.rxFrom = edge + 9.5 * this.rxBit;
    this.frames = this.frames.filter((f) => f.start + FRAME_BITS * f.bit > this.rxFrom);
    this.onByte(byte);
  }
}
