import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const candidateEntries = [
  "index.html",
  "map-viewer.html",
  "models-viewer.html",
  "sandbox.html",
  "fizz-mockups.html",
  "snag-mockups.html",
] as const;

const rollupInput: Record<string, string> = {};
for (const entry of candidateEntries) {
  const fullPath = path.resolve(__dirname, entry);
  if (fs.existsSync(fullPath)) {
    rollupInput[entry.replace(/\.html$/, "")] = fullPath;
  }
}

export default defineConfig({
  root: __dirname,
  publicDir: path.resolve(repoRoot, "assets"),
  resolve: {
    alias: {
      "@dbr/shared": path.resolve(repoRoot, "packages/shared/src/index.ts"),
    },
  },
  server: {
    port: 5173,
    fs: {
      allow: [repoRoot],
    },
    proxy: {
      "/ws": {
        target: "ws://localhost:3000",
        ws: true,
      },
      "/api": {
        target: "http://localhost:3000",
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: rollupInput,
    },
  },
});
