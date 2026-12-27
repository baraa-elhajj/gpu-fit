import { defineConfig } from "@playwright/test";

const PORT = 5198;

// Browser tests against the Vite dev server, where the fixtures at /?fixture live. They use the
// installed Chrome, and e2e/support.ts aborts every request that leaves this computer.
export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: "chrome",
    // Screenshots and the keyboard flow run with reduced motion; e2e/flow.spec.ts turns it back on to check the motion.
    reducedMotion: "reduce",
  },
  webServer: {
    // Not `npx vite`: this machine's npm 9 trips over package.json's overrides.
    command: `node node_modules/vite/bin/vite.js --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    env: { GPU_FIT_E2E: "1" },
    reuseExistingServer: false,
  },
});
