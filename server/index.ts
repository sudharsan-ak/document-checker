// One process serves the API and the page.
import express from "express";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.ts";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// A hosted server sets the key itself, so the file is optional.
if (existsSync(at("../.env"))) process.loadEnvFile(at("../.env"));

const app = createApp();
const port = Number(process.env.PORT) || 3000;

if (process.argv.includes("--dev")) {
  // Development: Vite runs inside this server and reloads the page on changes.
  const { createServer } = await import("vite");
  const vite = await createServer({ configFile: at("../vite.config.ts"), server: { middlewareMode: true } });
  app.use(vite.middlewares);
} else {
  app.use(express.static(at("../dist")));
}

// 0.0.0.0 accepts connections from outside the machine, which hosting services need.
app.listen(port, "0.0.0.0", () => console.log(`Document checker: http://localhost:${port}`));
