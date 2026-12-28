import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  root: resolve(__dirname),
  publicDir: resolve(__dirname, "../assets"),
  resolve: {
    alias: {
      "@dbr/shared": resolve(__dirname, "../packages/shared/src/index.ts"),
    },
  },
  server: {
    port: 5173,
    open: false,
    fs: {
      allow: [resolve(__dirname, "..")],
    },
  },
  build: {
    outDir: resolve(__dirname, "dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        sandbox: resolve(__dirname, "sandbox.html"),
      },
    },
  },
});
