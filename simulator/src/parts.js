import * as THREE from "three";
import { THICKNESS } from "./board.js";

const TOP = THICKNESS / 2;
const std = (color, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const metal = std("#d2d2cd", 0.28, 1);
const plastic = std("#17181a", 0.55);
const ceramic = std("#9a7350", 0.6);
const housing = std("#ecebe5", 0.6);

const NOTES = {
  U1: "Microcontroller running firmware.ino",
  U2: "Boost converter, 3 V to 5 V",
  L1: "Boost inductor",
  D1: "Boost output Schottky",
  D2: "Reverse polarity protection",
  R1: "Boost snubber",
  C3: "Boost snubber",
  R2: "LED data series resistor",
  C7: "Boost output capacitor",
  C8: "Boost input capacitor",
  BT1: "2 x AAA holder. Click to remove or insert the cells",
};

function box(w, d, h, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), material);
  mesh.position.set(x, y, z + h / 2);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function rod(radius, length, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 40), material);
  mesh.rotation.z = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

function label(text, w, h, { font = "600 64px sans-serif", fg = "#b9bbb8", bg } = {}) {
  const canvas = document.createElement("canvas");
  canvas.height = 128;
  canvas.width = Math.round((128 * w) / h);
  const ctx = canvas.getContext("2d");
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.font = font;
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, 66, canvas.width * 0.94);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, transparent: !bg, roughness: 0.6 }));
}

function chip0805(body, height) {
  return [box(1.3, 1.25, height, body), box(0.38, 1.27, height + 0.02, metal, -0.82), box(0.38, 1.27, height + 0.02, metal, 0.82)];
}

function leaded({ w, d, h, pins, reach, pinWidth }) {
  const out = [box(w, d, h - 0.15, plastic, 0, 0, 0.15)];
  for (const [x, y] of pins) {
    const s = Math.sign(x);
    out.push(box(0.5, pinWidth, 0.18, metal, s * (w / 2 + 0.2), y, h * 0.5));
    out.push(box(0.18, pinWidth, h * 0.5 + 0.1, metal, s * (w / 2 + 0.42), y, 0));
    out.push(box(reach - w / 2 - 0.42, pinWidth, 0.18, metal, (s * (reach + w / 2 + 0.42)) / 2, y, 0));
  }
  return out;
}

const BUILDERS = [
  [/^C\d/, () => chip0805(ceramic, 1.1)],
  [/^R\d/, () => [...chip0805(plastic, 0.5)]],
  [/^D2/, () => chip0805(plastic, 0.9)],
  [/^D1/, () => [box(1.8, 1.3, 1, plastic), box(0.25, 1.32, 1.01, std("#b8b8b4"), -0.6), box(2.7, 0.35, 0.2, metal)]],
  [/^L1/, () => [box(2, 1.6, 1, std("#3b3c3f", 0.5)), box(0.45, 1.62, 1.02, metal, -0.8), box(0.45, 1.62, 1.02, metal, 0.8)]],
  [/^U2/, () => leaded({ w: 1.6, d: 2.9, h: 1, reach: 1.45, pinWidth: 0.4, pins: [[-1, 0.95], [-1, 0], [-1, -0.95], [1, 0.95], [1, -0.95]] })],
];

function soic() {
  const pins = [-1, 1].flatMap((s) => [1.905, 0.635, -0.635, -1.905].map((y) => [s, y]));
  const parts = leaded({ w: 3.9, d: 4.9, h: 1.6, reach: 3.05, pinWidth: 0.42, pins });
  const text = label("TINY402", 3.2, 0.9);
  text.position.z = 1.605;
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.28, 24), std("#4b4d4f", 0.8));
  dot.position.set(-1.35, 1.85, 1.605);
  return [...parts, text, dot];
}

function cellGroup(plusRight) {
  const cell = new THREE.Group();
  const s = plusRight ? 1 : -1;
  cell.add(rod(5.1, 30, std("#23282b", 0.35, 0.4), -s * 6.2));
  cell.add(rod(5.1, 12.5, std("#c98a3c", 0.3, 0.7), s * 15.05));
  cell.add(rod(4.6, 0.3, metal, s * 21.4), rod(4.6, 0.3, metal, -s * 21.3), rod(1.8, 1.1, metal, s * 22));
  const text = label("AAA  LR03  1.5V", 25, 4, { fg: "#e4e2d8", bg: "#23282b" });
  text.position.set(-s * 5.5, 0, 5.12);
  const plus = label("+", 4, 4, { font: "700 110px sans-serif", fg: "#23282b", bg: "#c98a3c" });
  plus.position.set(s * 17, 0, 5.12);
  cell.add(text, plus);
  return cell;
}

function spring(x, y, z, s) {
  const points = Array.from({ length: 90 }, (_, i) => {
    const t = i / 89;
    const a = t * Math.PI * 9;
    const r = 3.4 - 1.6 * t;
    return new THREE.Vector3(x - s * t * 4.2, y + Math.cos(a) * r, z + Math.sin(a) * r);
  });
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 180, 0.28, 6), metal);
}

function holder() {
  const w = 54.6, d = 22.3, axis = 6.5;
  const tray = [
    box(w, d, 1.1, plastic),
    box(1.2, d, 9.5, plastic, -w / 2 + 0.6), box(1.2, d, 9.5, plastic, w / 2 - 0.6),
    box(w, 0.9, 6.5, plastic, 0, d / 2 - 0.45), box(w, 0.9, 6.5, plastic, 0, -d / 2 + 0.45),
    box(w, 0.7, 3.2, plastic),
  ];
  for (const x of [-1, 1]) for (const y of [-5.5, 5.5]) tray.push(box(3.4, 5, 0.3, metal, x * (w / 2 + 1.5), y), box(0.3, 7, 7, metal, x * (w / 2 - 1.4), y, 1.5));
  tray.push(spring(-w / 2 + 1.5, 5.5, axis, -1), spring(w / 2 - 1.5, -5.5, axis, 1));
  const cells = new THREE.Group();
  const upper = cellGroup(true), lower = cellGroup(false);
  upper.position.set(1.8, 5.5, axis);
  lower.position.set(-1.8, -5.5, axis);
  cells.add(upper, lower);
  return { tray, cells };
}

export function createParts({ parts, holes }, chain) {
  const group = new THREE.Group();
  const lamps = [];
  let cells;

  for (const p of parts) {
    const part = new THREE.Group();
    part.position.set(p.x, p.y, TOP);
    part.rotation.z = THREE.MathUtils.degToRad(p.rot);
    const index = chain.findIndex((l) => l.ref === p.ref);
    part.userData.tip = { title: `${p.ref}  ${p.value}`, note: NOTES[p.ref] ?? (p.ref.startsWith("C") ? "Decoupling capacitor" : "") };

    if (index >= 0) {
      part.userData.tip.note = `Pixel ${index} in the data chain, firing outwards into the bare rim`;
      const window = new THREE.MeshBasicMaterial({ color: 0 });
      const face = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1.1), window);
      face.position.set(0, 2.011, 0.85);
      face.rotation.set(-Math.PI / 2, Math.PI, 0);
      const light = new THREE.PointLight(0, 0, 90, 2);
      light.position.set(0, 4, 2.2);
      part.add(box(4, 2, 1.6, housing, 0, 1), face, light);
      lamps.push({ index, window, light });
    } else if (p.ref === "U1") {
      part.rotation.z = 0;
      part.add(...soic());
    } else if (p.ref === "BT1") {
      part.rotation.z = 0;
      const built = holder();
      cells = built.cells;
      part.userData.action = "power";
      part.add(...built.tray, cells);
    } else {
      const builder = BUILDERS.find(([pattern]) => pattern.test(p.ref));
      if (!builder) continue;
      part.add(...builder[1]());
    }
    group.add(part);
  }

  const cable = createCable(holes);
  group.add(cable.group, createLanyard());
  return { group, lamps, cells, cable };
}

function createCable(holes) {
  const group = new THREE.Group();
  const pin = (n) => holes.find((h) => h.ref === "J2" && h.pad === n);
  const wires = [["1", "#1b1b1d", "GND"], ["2", "#d9a21b", "adapter TX to badge RX"], ["3", "#2f8f5b", "badge TX to adapter RX"]];
  const dongle = new THREE.Group();
  dongle.position.set(-9.7, -76, 6);
  dongle.userData.tip = { title: "USB serial adapter", note: "Shares ground; the badge stays on battery power" };
  dongle.add(box(17, 26, 1.6, std("#8f1f22", 0.4)), box(12, 15, 4.5, metal, 0, -19, -0.6), box(5, 5, 1, plastic, 0, -3, 1.6), box(10.5, 2.5, 2.5, plastic, 0, 11.5, 1.6));
  const lamp = (x, colour) => {
    const m = box(1.6, 0.9, 0.7, new THREE.MeshBasicMaterial({ color: "#2a1a1a" }), x, 4, 1.6);
    m.userData.on = new THREE.Color(colour).multiplyScalar(2.5);
    m.userData.off = m.material.color.clone();
    dongle.add(m);
    return m;
  };
  const activity = { toHost: lamp(4.5, "#ffb020"), toBadge: lamp(-4.5, "#40e070") };
  group.add(dongle);
  wires.forEach(([n, colour, note], i) => {
    const h = pin(n);
    const x = -9.7 + (1 - i) * 2.54;
    const material = std(colour, 0.5);
    const wire = new THREE.Group();
    wire.userData.tip = { title: `J2 pin ${n}`, note };
    wire.add(box(0.64, 0.64, 5, metal, h.x, h.y, -TOP - 1.5), box(2.45, 2.45, 13, plastic, h.x, h.y, TOP + 0.2));
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(h.x, h.y, TOP + 12), new THREE.Vector3(h.x, h.y - 1, TOP + 20),
      new THREE.Vector3(h.x + (i - 1) * 1.5, h.y - 10, TOP + 23), new THREE.Vector3(x, -56, 14), new THREE.Vector3(x, -64, 8.9),
    ]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(path, 60, 0.65, 10), material);
    tube.castShadow = true;
    wire.add(tube);
    group.add(wire);
  });
  return { group, activity };
}

function createLanyard() {
  const path = new THREE.CatmullRomCurve3([[170, 34], [90, 14], [52, 4], [45.4, 1.6], [44.6, 0], [45.4, -1.6], [52, -4], [90, -14], [170, -34]].map(([y, z]) => new THREE.Vector3(0, y, z)));
  const points = path.getPoints(120);
  const position = [], index = [];
  points.forEach((p, i) => {
    position.push(-4.5, p.y, p.z, 4.5, p.y, p.z);
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: "#3a4650", roughness: 0.9, side: THREE.DoubleSide }));
}
