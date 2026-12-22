import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Badge } from "../src/badge.js";

const module = new WebAssembly.Module(readFileSync(new URL("../build/firmware.wasm", import.meta.url)));
const LOCKED = [85, 0, 109];

function boot(stored) {
  const eeprom = new Uint8Array(128).fill(0xff);
  if (stored !== undefined) eeprom[42] = stored;
  const s = { out: "", leds: null };
  s.badge = new Badge(module, {
    eeprom,
    onLeds: (grb) => (s.leds = [...grb]),
    onSerial: (b) => (s.out += String.fromCharCode(b)),
  });
  s.type = (text, ms = 1500) => {
    s.out = "";
    s.badge.send(new TextEncoder().encode(text));
    s.badge.advance(ms * 1000);
    return s.out;
  };
  s.badge.powerOn();
  return s;
}

function bootLocked() {
  const s = boot(42);
  s.badge.advance(3e6);
  s.type("logout\n");
  return s;
}

test("LEDs light one at a time during start-up, before serial starts", () => {
  const s = boot();
  s.badge.advance(300_000);
  assert.deepEqual(s.leds, [...LOCKED, ...LOCKED, ...Array(9).fill(0)]);
  assert.equal(s.out, "");
});

test("banner takes real wire time at 9600 baud", () => {
  const s = boot(42);
  s.badge.advance(1_100_000);
  const early = s.out.length;
  s.badge.advance(2e6);
  assert.ok(early > 50 && early < 110, `${early} characters after 100 ms`);
  assert.match(s.out, /Vault 99/);
  assert.match(s.out, /Enter Command:\n> \r\n$/);
});

test("commands respond when unlocked", () => {
  const s = boot(42);
  s.badge.advance(3e6);
  assert.match(s.type("about\n"), /^about\n\nP-LAN #10 Badge/);
  assert.match(s.type("north\n"), /dark room!/);
  assert.match(s.type("nope\n"), /Unknown command\n\r\n$/);
});

test("logout locks, the password unlocks, and both persist to EEPROM", () => {
  const s = bootLocked();
  assert.equal(s.badge.inspect().unlocked, false);
  assert.equal(s.badge.eeprom[42], 0);
  assert.deepEqual(s.leds.slice(0, 3), LOCKED);
  assert.match(s.type("aquamarine\n"), /Password correct/);
  assert.equal(s.badge.inspect().unlocked, true);
  assert.equal(s.badge.eeprom[42], 42);
});

test("ten wrong passwords enable the 'please' bypass", () => {
  const s = bootLocked();
  assert.match(s.type("please\n"), /Incorrect/);
  for (let i = 0; i < 8; i++) s.type("x\n");
  assert.match(s.type("x\n"), /magic word/);
  assert.match(s.type("please\n"), /Password correct/);
});

test("a new badge starts locked and accepts the password", () => {
  const s = boot();
  s.badge.advance(3e6);
  assert.match(s.out, /Please enter the vault password/);
  assert.equal(s.badge.inspect().unlocked, false);
  assert.deepEqual(s.leds.slice(0, 3), LOCKED);
  assert.match(s.type("about\n"), /Incorrect Password/);
  assert.match(s.type("aquamarine\n"), /Password correct/);
});

test("lock state survives a power cycle", () => {
  const s = bootLocked();
  for (const unlocked of [false, true]) {
    if (unlocked) s.type("aquamarine\n");
    s.badge.powerOff();
    s.badge.powerOn();
    s.badge.advance(3e6);
    assert.equal(s.badge.inspect().unlocked, unlocked);
  }
});

test("CRLF line endings are accepted", () => {
  const s = boot(42);
  s.badge.advance(3e6);
  assert.match(s.type("about\r\n"), /P-LAN #10 Badge/);
});

test("the banner keeps its backslash", () => {
  const s = boot();
  s.badge.advance(3e6);
  assert.ok(s.out.includes("\n \\._ "));
});

test("the 80-byte buffer submits itself when full", () => {
  const s = bootLocked();
  assert.match(s.type("a".repeat(80), 2000), /Incorrect Password/);
  assert.equal(s.badge.inspect().buffer, "");
});

test("input sent while the badge is printing overruns the receive ring", () => {
  const s = boot(42);
  s.badge.advance(3e6);
  s.type("north\n" + "x".repeat(60));
  assert.ok(s.badge.overruns > 0);
});

test("mismatched baud rates garble both directions", () => {
  const s = boot(42);
  s.badge.setHostBaud(19200);
  s.badge.advance(3e6);
  assert.ok(s.out.length > 0);
  assert.doesNotMatch(s.out, /Vault/);
  s.badge.setHostBaud(9600);
  assert.match(s.type("about\n"), /Mintopia/);
});

test("a disconnected cable carries nothing", () => {
  const s = boot(42);
  s.badge.connected = false;
  s.badge.advance(3e6);
  assert.equal(s.type("about\n"), "");
  assert.equal(s.badge.inspect().buffer, "");
});
