import firmware from "../build/firmware.wasm";
import data from "../board.json";
import { Badge } from "./badge.js";
import { MASK_COLOURS } from "./board.js";
import { createScene } from "./scene.js";
import { Terminal } from "./terminal.js";

const EEPROM_KEY = "plan10-badge-eeprom";
const PASSWORD_FLAG_ADDR = 42;
const ENDINGS = { LF: "\n", CRLF: "\r\n", CR: "\r", None: "" };
const $ = (id) => document.getElementById(id);

function loadEeprom() {
  try {
    return JSON.parse(localStorage.getItem(EEPROM_KEY)) ?? undefined;
  } catch {
    return undefined;
  }
}

function saveEeprom(bytes) {
  try {
    localStorage.setItem(EEPROM_KEY, JSON.stringify([...bytes]));
  } catch {
    // Storage is blocked: the EEPROM then lasts only as long as the page.
  }
}

async function start() {
  const terminal = new Terminal($("screen"));
  const tip = $("tip");
  const scene = await createScene($("stage"), data, {
    onAction: () => setPower(!badge.powered),
    onHover(info, event) {
      tip.hidden = !info;
      if (!info) return;
      tip.firstElementChild.textContent = info.title;
      tip.lastElementChild.textContent = info.note;
      const box = $("stage").getBoundingClientRect();
      tip.style.left = `${Math.min(event.clientX - box.left + 14, box.width - 250)}px`;
      tip.style.top = `${event.clientY - box.top + 14}px`;
    },
  });

  const activity = { toHost: 0, toBadge: 0 };
  const badge = new Badge(await WebAssembly.compile(firmware), {
    eeprom: loadEeprom(),
    onLeds: scene.setLeds,
    onEeprom: saveEeprom,
    onSerial(byte) {
      terminal.write(byte);
      activity.toHost = badge.now + 40_000;
    },
  });

  function setPower(on) {
    if (on) badge.powerOn();
    else badge.powerOff();
    scene.setPowered(on);
    $("power").textContent = on ? "Remove batteries" : "Insert batteries";
    refresh();
  }

  function setCable(on) {
    badge.connected = on;
    scene.setCable(on);
    $("screen").dataset.hint = on ? "Connected. Send an empty line to see the prompt." : "Plug in serial to talk to the badge.";
    $("cable").textContent = on ? "Unplug serial" : "Plug in serial";
    $("line").disabled = $("send").disabled = !on;
    refresh();
  }

  function refresh() {
    const state = badge.inspect();
    $("status").textContent = !badge.connected ? "Serial unplugged" : !badge.powered ? "No power" : `${badge.hostBaud} 8N1`;
    const flag = badge.eeprom[PASSWORD_FLAG_ADDR];
    const values = {
      unlocked: state?.unlocked,
      nedry: state?.nedry,
      wrongCount: state?.wrongCount,
      hue: state?.hue,
      buffer: state && JSON.stringify(state.buffer),
      eeprom: `0x${flag.toString(16).padStart(2, "0")}`,
      overruns: badge.overruns,
    };
    for (const [id, value] of Object.entries(values)) $(`v-${id}`).textContent = value ?? "off";
  }

  $("power").onclick = () => setPower(!badge.powered);
  $("cable").onclick = () => setCable(!badge.connected);
  $("clear").onclick = () => terminal.clear();
  $("erase").onclick = () => {
    badge.eeprom.fill(0xff);
    saveEeprom(badge.eeprom);
    if (badge.powered) badge.powerOff();
    setPower(true);
  };
  $("baud").onchange = (e) => badge.setHostBaud(+e.target.value);
  $("newline").onchange = (e) => (terminal.lfReturnsCursor = e.target.checked);
  $("light").oninput = (e) => scene.setRoomLight(e.target.value / 100);
  for (const name of Object.keys(MASK_COLOURS)) $("mask").add(new Option(name));
  $("mask").onchange = (e) => scene.setMask(e.target.value);
  for (const side of ["front", "back"]) $(side).onclick = () => scene.view(side);

  const history = [];
  let cursor = 0;
  $("form").onsubmit = (e) => {
    e.preventDefault();
    const text = $("line").value;
    badge.send(new TextEncoder().encode(text + ENDINGS[$("ending").value]));
    activity.toBadge = badge.now + 60_000;
    if (text) history.push(text);
    cursor = history.length;
    $("line").value = "";
  };
  $("line").onkeydown = (e) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    cursor = Math.min(Math.max(cursor + step, 0), history.length);
    $("line").value = history[cursor] ?? "";
  };

  $("mask").value = "Blue";
  scene.setMask("Blue");
  scene.setRoomLight($("light").value / 100);
  setCable(false);
  setPower(true);
  document.body.dataset.ready = "";

  let last = performance.now();
  let nextRefresh = 0;
  const frame = (time) => {
    const dt = Math.min(Math.max(time - last, 0), 100);
    last = time;
    badge.advance(dt * 1000);
    for (const name of ["toHost", "toBadge"]) scene.setActivity(name, activity[name] > badge.now);
    terminal.render();
    if (time > nextRefresh) {
      refresh();
      nextRefresh = time + 100;
    }
    scene.render(dt / 1000);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start().catch((error) => {
  console.error(error);
  $("screen").textContent = `The simulator could not start: ${error.message}\nIt needs WebGL 2 and WebAssembly.`;
});
