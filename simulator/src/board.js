import * as THREE from "three";

export const THICKNESS = 1.6;
const TEXTURE_SIZE = 4096;
const TOP = THICKNESS / 2;

export const MASK_COLOURS = {
  Green: ["#0b4a2c", "#14663d"],
  Black: ["#0d0e10", "#1a1c1f"],
  Blue: ["#0a2a66", "#143f8f"],
  Purple: ["#2f1250", "#472070"],
  Red: ["#7a0f12", "#9c1c1e"],
  White: ["#d8dad6", "#e6e7e3"],
};

async function channelPackedArtTexture(art, side) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = TEXTURE_SIZE;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  ctx.globalCompositeOperation = "lighter";
  for (const layer of ["Cu", "Mask", "SilkS"]) {
    const svg = art[`${side}.${layer}`]
      .replace(/width="[^"]*mm"/, `width="${TEXTURE_SIZE}"`)
      .replace(/height="[^"]*mm"/, `height="${TEXTURE_SIZE}"`);
    const img = new Image();
    img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    await img.decode();
    ctx.drawImage(img, 0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

function outline(holes) {
  const shape = new THREE.Shape().absarc(0, 0, 50, 0, Math.PI * 2);
  const slot = new THREE.Path();
  const [l, r, b, t, c] = [-5.525, 5.475, 42.05, 46.05, 1];
  slot.moveTo(l + c, b).lineTo(r - c, b).absarc(r - c, b + c, c, -Math.PI / 2, 0);
  slot.lineTo(r, t - c).absarc(r - c, t - c, c, 0, Math.PI / 2);
  slot.lineTo(l + c, t).absarc(l + c, t - c, c, Math.PI / 2, Math.PI);
  slot.lineTo(l, b + c).absarc(l + c, b + c, c, Math.PI, Math.PI * 1.5);
  shape.holes.push(slot);
  for (const h of holes) shape.holes.push(new THREE.Path().absarc(h.x, h.y, h.d / 2, 0, Math.PI * 2));
  return shape;
}

const GLOW = /* glsl */ `
  uniform vec4 uLed[5];
  uniform vec3 uLedColour[5];
  vec3 glow(vec2 p) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 5; i++) {
      vec2 d = p - uLed[i].xy;
      float r = length(d);
      float beam = mix(0.06, 1.0, smoothstep(-0.3, 0.8, dot(d, uLed[i].zw) / max(r, 0.001)));
      sum += uLedColour[i] * beam * (30.0 / (r * r + 30.0) + 0.35 * exp(-r / 14.0));
    }
    return sum;
  }
`;

function litMaterial(options, uniforms, fragment) {
  const material = new THREE.MeshStandardMaterial(options);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBoard;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBoard = position;");
    let source = shader.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vBoard;\n${fragment.head}`);
    for (const [chunk, code] of Object.entries(fragment.chunks)) {
      source = source.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
    }
    shader.fragmentShader = source;
  };
  material.customProgramCacheKey = () => fragment.head + Object.values(fragment.chunks).join();
  return material;
}

const FACE = {
  head: `${GLOW}
    uniform sampler2D uArt;
    uniform vec3 uMask;
    uniform vec3 uMaskCopper;`,
  chunks: {
    map_fragment: `
      vec3 art = texture2D(uArt, vBoard.xy / 100.0 + 0.5).rgb;
      float tin = art.r * art.g;
      float bare = art.g * (1.0 - art.r);
      vec3 laminate = vec3(0.50, 0.45, 0.24);
      vec3 coat = mix(uMask, uMaskCopper, art.r);
      diffuseColor.rgb = mix(coat, laminate, bare);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.78, 0.76), tin);
      float silk = art.b * (1.0 - art.g);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85), silk);`,
    roughnessmap_fragment: "roughnessFactor = mix(mix(mix(0.38, 0.8, bare), 0.32, tin), 0.75, silk);",
    metalnessmap_fragment: "metalnessFactor = tin;",
    emissivemap_fragment: "totalEmissiveRadiance += glow(vBoard.xy) * (bare * vec3(1.0, 0.95, 0.75) * 3.2 + (1.0 - art.r) * (1.0 - art.g) * uMask * 0.6);",
  },
};

const EDGE = {
  head: GLOW,
  chunks: { emissivemap_fragment: "totalEmissiveRadiance += glow(vBoard.xy) * vec3(1.0, 0.95, 0.75) * 3.2;" },
};

export async function createBoard({ parts, holes, art }) {
  const leds = parts.filter((p) => p.ref.startsWith("LED"));
  const chain = ["LED5", "LED4", "LED2", "LED1", "LED3"].map((ref) => {
    const p = leds.find((l) => l.ref === ref);
    const a = THREE.MathUtils.degToRad(p.rot);
    return { ...p, dir: new THREE.Vector2(-Math.sin(a), Math.cos(a)) };
  });

  const glow = {
    uLed: { value: chain.map((l) => new THREE.Vector4(l.x, l.y, l.dir.x, l.dir.y)) },
    uLedColour: { value: chain.map(() => new THREE.Color(0)) },
  };
  const mask = { uMask: { value: new THREE.Color() }, uMaskCopper: { value: new THREE.Color() } };

  const group = new THREE.Group();
  const shape = outline(holes);
  const faceGeometry = new THREE.ShapeGeometry(shape, 96);
  for (const [side, z] of [["F", TOP], ["B", -TOP]]) {
    const material = litMaterial(
      { side: side === "F" ? THREE.FrontSide : THREE.BackSide },
      { ...glow, ...mask, uArt: { value: await channelPackedArtTexture(art, side) } },
      FACE,
    );
    const face = new THREE.Mesh(faceGeometry, material);
    face.position.z = z;
    face.receiveShadow = true;
    group.add(face);
  }

  const rim = new THREE.ExtrudeGeometry(shape, { depth: THICKNESS, bevelEnabled: false, curveSegments: 96 });
  rim.translate(0, 0, -TOP);
  const edge = litMaterial({ color: "#a39a5c", roughness: 0.85 }, glow, EDGE);
  group.add(new THREE.Mesh(rim, [new THREE.MeshBasicMaterial({ visible: false }), edge]));

  const plating = new THREE.MeshStandardMaterial({ color: "#cfcfca", metalness: 1, roughness: 0.3, side: THREE.DoubleSide });
  for (const h of holes.filter((h) => h.net)) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(h.d / 2, h.d / 2, THICKNESS + 0.02, 20, 1, true), plating);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(h.x, h.y, 0);
    group.add(barrel);
  }

  return {
    group,
    chain,
    setLed: (i, colour) => glow.uLedColour.value[i].copy(colour),
    setMask(name) {
      mask.uMask.value.set(MASK_COLOURS[name][0]);
      mask.uMaskCopper.value.set(MASK_COLOURS[name][1]);
    },
  };
}
