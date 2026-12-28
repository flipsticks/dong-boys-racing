import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@dbr/shared": fileURLToPath(new URL("../packages/shared/src/index.ts", import.meta.url)) } },
  build: { rollupOptions: { input: fileURLToPath(new URL("./models-viewer.html", import.meta.url)) } },
});
