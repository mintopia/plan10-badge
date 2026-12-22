import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

const { outputFiles } = await build({
  entryPoints: ["src/main.js"],
  bundle: true,
  minify: true,
  write: false,
  format: "iife",
  target: "es2022",
  loader: { ".wasm": "binary" },
});
const script = outputFiles[0].text.replaceAll("</script", "<\\/script");
writeFileSync("index.html", readFileSync("src/index.template.html", "utf8").replace("/*BUNDLE*/", () => script));
console.log(`index.html ${Math.round(script.length / 1024)} KB`);
