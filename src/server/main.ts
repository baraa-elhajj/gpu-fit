import open from "open";
import { buildApp } from "./app.js";
import { DEFAULT_PORT, HOST } from "./config.js";
import { detectHardware } from "./hardware.js";
import { sharedLlama } from "./llama.js";

const requestedPort = Number(process.env.PORT) || DEFAULT_PORT;

async function listen(port: number): Promise<string> {
  const app = await buildApp();
  try {
    return await app.listen({ host: HOST, port });
  } catch (error) {
    await app.close();
    throw error;
  }
}

let url: string;
try {
  url = await listen(requestedPort);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
  url = await listen(0);
  console.warn(`Port ${requestedPort} is busy, so GPU Fit uses another one. \`npm run dev\` can't reach this one.`);
}

console.log(`GPU Fit is running at ${url}`);

// Get the slow parts going while the browser opens, so the page doesn't wait for them. A laptop's
// NVIDIA GPU sleeps when idle, and the first nvidia-smi wakes it, which takes about 1.5 s. Loading
// llama.cpp takes about a second, which the first model read would otherwise wait for. Failures
// show up again, with their messages, when the page asks.
detectHardware().catch(() => {});
sharedLlama().catch(() => {});

if (process.argv.includes("--open")) {
  open(url).catch(() => console.log("Couldn't open a browser. Open the address above."));
}
