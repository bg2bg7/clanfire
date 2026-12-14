const PORT = Number(process.env.PORT) || 3000;

async function buildAppBundle(): Promise<Response> {
  const result = await Bun.build({
    entrypoints: ["src/web/app.ts"],
    target: "browser",
    format: "esm",
    sourcemap: "inline",
  });

  if (!result.success) {
    const msg = result.logs.map((l) => l.message).join("\n");
    return new Response(`console.error(${JSON.stringify("Build failed:\n" + msg)});`, {
      status: 500,
      headers: { "Content-Type": "application/javascript; charset=utf-8" },
    });
  }

  const output = result.outputs[0];
  if (!output) {
    return new Response("Missing build output", { status: 500 });
  }
  const code = await output.text();
  return new Response(code, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

const server = Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    const path = url.pathname;

    if (path === "/" || path === "/index.html") {
      return new Response(Bun.file("web/index.html"), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (path === "/styles.css") {
      return new Response(Bun.file("web/styles.css"), {
        headers: {
          "Content-Type": "text/css; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (path === "/config/keybinds.json") {
      return new Response(Bun.file("config/keybinds.json"), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (path === "/app.js") {
      return buildAppBundle();
    }

    return new Response("Not Found", { status: 404 });
  },
});

console.log(`Clanfire dev server running at http://localhost:${server.port}`);
