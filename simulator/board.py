import json, math, os, re, subprocess, tempfile
from pathlib import Path

HERE = Path(__file__).parent
PCB = HERE.parent / "PCB" / "PLAN Badge v4.kicad_pcb"
KICAD = os.environ.get("KICAD_CLI", "/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli")
CX, CY, R = 140, 100, 50
LAYERS = {"F.Cu": "#f00", "F.Mask": "#0f0", "F.SilkS": "#00f", "B.Cu": "#f00", "B.Mask": "#0f0", "B.SilkS": "#00f"}
TOKEN = re.compile(r'"((?:[^"\\]|\\.)*)"|([()])|([^\s()"]+)')


def parse(text):
    stack = [Node()]
    for m in TOKEN.finditer(text):
        if m[2] == "(":
            stack.append(Node())
            stack[-1].span = [m.start(), None]
        elif m[2] == ")":
            node = stack.pop()
            node.span[1] = m.end()
            stack[-1].append(node)
        else:
            stack[-1].append(m[1] if m[1] is not None else m[3])
    return stack[0][0]


class Node(list):
    def all(self, key):
        return [n for n in self if isinstance(n, Node) and n and n[0] == key]

    def get(self, key):
        return next(iter(self.all(key)), None)


def glyph_path(text):
    """The cached outlines are the only faithful copy of text whose font is not installed."""
    contours = [pts for poly in text.get("render_cache").all("polygon") for pts in poly.all("pts")]
    rings = [[(float(x), float(y)) for _, x, y in pts.all("xy")] for pts in contours]
    if "knockout" in text.get("layer"):
        xs, ys = zip(*(p for ring in rings for p in ring))
        l, r, t, b = min(xs) - .28, max(xs) + .28, min(ys) - .28, max(ys) + .27
        rings.insert(0, [(l, t), (r, t), (r, b), (l, b)])
    return "".join("M" + "L".join(f"{x - CX + R:.3f} {y - CY + R:.3f}" for x, y in ring) + "Z" for ring in rings)


def plot(pcb, layer, tmp):
    out = Path(tmp) / f"{layer}.svg"
    subprocess.run([KICAD, "pcb", "export", "svg", "--layers", layer, "--mode-single", "--page-size-mode", "2",
                    "--exclude-drawing-sheet", "--black-and-white", "--drill-shape-opt", "0", "-o", out, pcb],
                   check=True, stdout=subprocess.DEVNULL)
    return out.read_text()


def main():
    source = PCB.read_text()
    root = parse(source)
    texts = root.all("gr_text") + [t for fp in root.all("footprint") for t in fp.all("property") + fp.all("fp_text")]
    cached = [t for t in texts if t.get("render_cache") and "yes" not in (t.get("hide") or [])]

    stripped = source
    for t in sorted(cached, key=lambda t: -t.span[0]):
        stripped = stripped[:t.span[0]] + stripped[t.span[1]:]

    art = {}
    with tempfile.TemporaryDirectory() as tmp:
        pcb = Path(tmp) / "board.kicad_pcb"
        pcb.write_text(stripped)
        for layer, colour in LAYERS.items():
            svg = re.sub(r"<(title|desc)>.*?</\1>", "", plot(pcb, layer, tmp), flags=re.S)
            glyphs = "".join(glyph_path(t) for t in cached if t.get("layer")[1] == layer)
            svg = svg.replace("</svg>", f'<path d="{glyphs}" style="fill:#000000;stroke:none;fill-rule:evenodd"/></svg>')
            svg = re.sub(r"#000000", colour, re.sub(r"#FFFFFF", "#000", svg, flags=re.I))
            art[layer] = re.sub(r"\s+", " ", svg)

    parts, holes = [], []
    for fp in root.all("footprint"):
        at = [float(v) for v in fp.get("at")[1:]] + [0]
        props = {p[1]: p[2] for p in fp.all("property")}
        back = fp.get("layer")[1] == "B.Cu"
        parts.append({"ref": props["Reference"], "value": props["Value"], "x": at[0] - CX, "y": CY - at[1], "rot": at[2]})
        for pad in fp.all("pad"):
            if "thru_hole" not in pad[2]:
                continue
            px, py = float(pad.get("at")[1]), float(pad.get("at")[2])
            a = math.radians(at[2])
            x = at[0] + px * math.cos(a) + py * math.sin(a)
            y = at[1] - px * math.sin(a) + py * math.cos(a)
            net = pad.get("net")
            holes.append({"ref": props["Reference"], "pad": pad[1], "net": net[2] if net else "",
                          "x": x - CX, "y": CY - y, "d": float(pad.get("drill")[1])})

    (HERE / "board.json").write_text(json.dumps({"parts": parts, "holes": holes, "art": art}))
    print(f"{len(parts)} footprints, {len(holes)} holes, " + ", ".join(f"{k} {len(v)//1024}K" for k, v in art.items()))


main()
