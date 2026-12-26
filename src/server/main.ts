import open from "open";
import { buildApp } from "./app.js";
import { DEFAULT_PORT, HOST } from "./config.js";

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

if (process.argv.includes("--open")) {
  open(url).catch(() => console.log("Couldn't open a browser. Open the address above."));
}
