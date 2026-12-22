const MAX_LINES = 400;

export class Terminal {
  constructor(element) {
    this.element = element;
    this.lfReturnsCursor = true;
    this.clear();
  }

  clear() {
    this.lines = [""];
    this.column = 0;
    this.dirty = true;
  }

  write(byte) {
    if (byte === 13) this.column = 0;
    else if (byte === 10) {
      this.lines.push("");
      if (this.lines.length > MAX_LINES) this.lines.shift();
      if (this.lfReturnsCursor) this.column = 0;
    } else {
      const char = byte >= 32 && byte < 127 ? String.fromCharCode(byte) : "\ufffd";
      const line = this.lines.at(-1).padEnd(this.column);
      this.lines[this.lines.length - 1] = line.slice(0, this.column) + char + line.slice(this.column + 1);
      this.column++;
    }
    this.dirty = true;
  }

  render() {
    if (!this.dirty) return;
    this.dirty = false;
    const el = this.element;
    const pinned = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    el.textContent = this.lines.join("\n");
    if (pinned) el.scrollTop = el.scrollHeight;
  }
}
