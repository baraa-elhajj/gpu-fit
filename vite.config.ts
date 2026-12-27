import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { DEFAULT_PORT } from "./src/server/config.js";

export default defineConfig({
  root: "src/client",
  // Playwright's dev server gets its own cache, and with it its own process lock, so it can run
  // next to `npm run dev`.
  cacheDir: process.env.GPU_FIT_E2E ? `${import.meta.dirname}/node_modules/.vite-e2e` : undefined,
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "../../dist/client",
    emptyOutDir: true,
    rolldownOptions: {
      // @huggingface/tasks doesn't declare itself free of side effects, so without this the
      // client would carry all of it (snippets, task lists) for the two GGUF helpers it uses.
      treeshake: { moduleSideEffects: (id) => !id.includes("/node_modules/@huggingface/tasks/") },
    },
  },
  server: {
    host: "127.0.0.1",
    proxy: {
      "/api/": `http://127.0.0.1:${DEFAULT_PORT}`,
    },
  },
});
