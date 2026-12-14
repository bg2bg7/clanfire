import { mkdir, rm } from "node:fs/promises";

await rm("dist", { recursive: true, force: true });
await mkdir("dist/config", { recursive: true });

const result = await Bun.build({
  entrypoints: ["src/web/app.ts"],
  outdir: "dist",
  target: "browser",
  format: "esm",
  minify: false,
  sourcemap: "linked",
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log.message);
  }
  process.exit(1);
}

await Bun.write("dist/index.html", Bun.file("web/index.html"));
await Bun.write("dist/styles.css", Bun.file("web/styles.css"));
await Bun.write("dist/config/keybinds.json", Bun.file("config/keybinds.json"));

console.log("Built Clanfire web bundle to dist/");
