import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { createBoard } from "./board.js";
import { createParts } from "./parts.js";

const CENTRE = new THREE.Vector3(0, -12, 0);
const HALF_EXTENT = 70;
const DARK = new THREE.Color("#07090a");
const BRIGHT = new THREE.Color("#8b9592");

export async function createScene(canvas, data, { onAction, onHover }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const keys = [[60, 90, 140], [-60, 70, -140]].map(([x, y, z]) => {
    const key = new THREE.DirectionalLight("#fff4e4");
    key.position.set(x, y, z);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.05;
    Object.assign(key.shadow.camera, { left: -70, right: 70, top: 70, bottom: -110, near: 20, far: 320 });
    scene.add(key);
    return key;
  });

  const board = await createBoard(data);
  const parts = createParts(data, board.chain);
  scene.add(board.group, parts.group);

  const camera = new THREE.PerspectiveCamera(32, 1, 5, 1200);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 45;
  controls.maxDistance = 600;
  controls.target.copy(CENTRE);

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.4, 0.5, 1.6);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let flight = null;
  const fit = () => HALF_EXTENT / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.min(1, camera.aspect * 1.15);

  function view(side, instant) {
    const s = side === "back" ? -1 : 1;
    const to = new THREE.Spherical().setFromVector3(new THREE.Vector3(0.28 * s, 0.12, s).setLength(fit()));
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if (to.theta - from.theta > Math.PI) to.theta -= 2 * Math.PI;
    if (from.theta - to.theta > Math.PI) to.theta += 2 * Math.PI;
    flight = { from, to, t: instant ? 1 : 0 };
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas.parentElement;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas.parentElement);
  resize();
  view("front", true);

  const ray = new THREE.Raycaster();
  const pick = (event) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((event.clientX - r.left) / r.width) * 2 - 1, 1 - ((event.clientY - r.top) / r.height) * 2), camera);
    let node = ray.intersectObjects([board.group, parts.group], true).find((h) => {
      for (let n = h.object; n; n = n.parent) if (!n.visible) return false;
      return true;
    })?.object;
    while (node && !node.userData.tip) node = node.parent;
    return node?.userData;
  };
  let down = null;
  canvas.addEventListener("pointerdown", (e) => {
    down = [e.clientX, e.clientY];
    flight = null;
    onHover(null);
  });
  canvas.addEventListener("pointerup", (e) => {
    const still = down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5;
    down = null;
    const hit = still && pick(e);
    if (hit?.action) onAction(hit.action);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (down || e.pointerType === "touch") return;
    const hit = pick(e);
    canvas.style.cursor = hit?.action ? "pointer" : "grab";
    onHover(hit?.tip ?? null, e);
  });
  canvas.addEventListener("pointerleave", () => onHover(null));

  const colour = new THREE.Color();
  let powered = true;

  return {
    view,
    setMask: board.setMask,
    setLeds(grb) {
      for (const { index, window, light } of parts.lamps) {
        // WS2812 PWM is linear in light output, so the bytes are already linear colour.
        colour.setRGB(grb[index * 3 + 1] / 255, grb[index * 3] / 255, grb[index * 3 + 2] / 255, THREE.LinearSRGBColorSpace);
        board.setLed(index, colour);
        window.color.copy(colour).multiplyScalar(9);
        light.color.copy(colour);
        light.intensity = 160;
      }
    },
    setRoomLight(level) {
      scene.background.copy(DARK).lerp(BRIGHT, level ** 1.4);
      scene.environmentIntensity = 0.03 + level * 0.55;
      for (const key of keys) key.intensity = level * 1.6;
    },
    setPowered: (on) => (powered = on),
    setCable: (on) => (parts.cable.group.visible = on),
    setActivity(name, on) {
      const { material, userData } = parts.cable.activity[name];
      material.color.copy(on ? userData.on : userData.off);
    },
    render(dt) {
      const { cells } = parts;
      cells.position.z = THREE.MathUtils.damp(cells.position.z, powered ? 0 : 60, 9, dt);
      cells.position.y = cells.position.z * 1.8;
      cells.visible = cells.position.z < 52;
      if (flight) {
        flight.t = Math.min(1, flight.t + dt / 0.9);
        const k = THREE.MathUtils.smootherstep(flight.t, 0, 1);
        const { from, to } = flight;
        const at = new THREE.Spherical(...["radius", "phi", "theta"].map((p) => THREE.MathUtils.lerp(from[p], to[p], k)));
        camera.position.setFromSpherical(at).add(controls.target);
        if (flight.t === 1) flight = null;
      }
      controls.update();
      composer.render(dt);
    },
  };
}
