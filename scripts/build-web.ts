import { createHash } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { basename } from "node:path";

function shortHash(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex").slice(0, 10);
}

await rm("dist", { recursive: true, force: true });
await mkdir("dist/config", { recursive: true });

// Compute a unique build ID from git HEAD (if available) + build timestamp
let gitRev = "";
try {
  const proc = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"]);
  if (proc.exitCode === 0) {
    gitRev = new TextDecoder().decode(proc.stdout).trim();
  }
} catch {
  // ignore if git is unavailable
}
const buildId = gitRev
  ? `${gitRev}-${Date.now().toString(36)}`
  : Date.now().toString(36);

const define = {
  __CLANFIRE_BUILD__: JSON.stringify(buildId),
};

const result = await Bun.build({
  entrypoints: ["src/web/app.ts"],
  outdir: "dist",
  naming: "app-[hash].[ext]",
  target: "browser",
  format: "esm",
  minify: false,
  sourcemap: "linked",
  define,
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log.message);
  }
  process.exit(1);
}

const editorResult = await Bun.build({
  entrypoints: ["src/web/editor/editorApp.ts"],
  outdir: "dist",
  naming: "editor-[hash].[ext]",
  target: "browser",
  format: "esm",
  minify: false,
  sourcemap: "linked",
  define,
});

if (!editorResult.success) {
  for (const log of editorResult.logs) {
    console.error(log.message);
  }
  process.exit(1);
}

const appJsOut = result.outputs.find((o) => o.kind === "entry-point");
const editorJsOut = editorResult.outputs.find((o) => o.kind === "entry-point");
if (!appJsOut || !editorJsOut) {
  console.error("Failed to locate built JS entrypoints");
  process.exit(1);
}

const appJsName = basename(appJsOut.path);
const editorJsName = basename(editorJsOut.path);

// Content-hash CSS files
const stylesCssText = await Bun.file("web/styles.css").text();
const stylesCssName = `styles-${shortHash(stylesCssText)}.css`;
await Bun.write(`dist/${stylesCssName}`, stylesCssText);

const editorCssText = await Bun.file("web/editor.css").text();
const editorCssName = `editor-${shortHash(editorCssText)}.css`;
await Bun.write(`dist/${editorCssName}`, editorCssText);

// Rewrite HTML asset references to point to the content-hashed JS & CSS files
const indexHtml = (await Bun.file("web/index.html").text())
  .replace('href="./styles.css"', `href="./${stylesCssName}"`)
  .replace('src="./app.js"', `src="./${appJsName}"`);
await Bun.write("dist/index.html", indexHtml);

const editorHtml = (await Bun.file("web/editor.html").text())
  .replace('href="./editor.css"', `href="./${editorCssName}"`)
  .replace('src="./editor.js"', `src="./${editorJsName}"`);
await Bun.write("dist/editor.html", editorHtml);

await Bun.write("dist/config/keybinds.json", Bun.file("config/keybinds.json"));
await Bun.write(
  "dist/version.json",
  `${JSON.stringify({ build: buildId }, null, 2)}\n`,
);

console.log(
  `Built Clanfire web + map editor bundles to dist/ (build ${buildId}: ${appJsName}, ${stylesCssName}, ${editorJsName}, ${editorCssName})`,
);
