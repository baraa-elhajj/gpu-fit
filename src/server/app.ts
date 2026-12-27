import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Fastify, { type FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";
import { api, type ApiDeps } from "./api.js";
import { createModelStore } from "./cache.js";
import { gpuOptions } from "../shared/gpus.js";
import { detectHardware } from "./hardware.js";
import { searchModels } from "./hf.js";

/** Vite's build output, as seen from the compiled server in dist/node/server. */
const BUILT_CLIENT_DIR = fileURLToPath(new URL("../../client/", import.meta.url));

export type AppOptions = { clientDir?: string } & Partial<ApiDeps>;

/**
 * Builds the app without listening, so tests can call it with `inject` and their own stand-ins
 * for the hardware, Hugging Face and the cache. Static files are served without a catch-all,
 * so an unknown `/api` path gets a JSON 404 instead of the page.
 */
export async function buildApp({ clientDir = BUILT_CLIENT_DIR, ...deps }: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify();

  await app.register(
    api({
      detectHardware: deps.detectHardware ?? detectHardware,
      gpuOptions: deps.gpuOptions ?? gpuOptions,
      search: deps.search ?? searchModels,
      models: deps.models ?? createModelStore(),
    }),
    { prefix: "/api" },
  );

  // In `npm run dev` there is no build: Vite serves the client.
  if (existsSync(clientDir)) {
    await app.register(fastifyStatic, { root: clientDir });
  }

  return app;
}
