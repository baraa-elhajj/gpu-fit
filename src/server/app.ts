import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Fastify, { type FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";

/** Vite's build output, as seen from the compiled server in dist/node/server. */
const BUILT_CLIENT_DIR = fileURLToPath(new URL("../../client/", import.meta.url));

/**
 * Builds the app without listening, so tests can call it with `inject`.
 * `/api` routes arrive in M2. Static files are served without a catch-all,
 * so an unknown `/api` path gets a JSON 404 instead of the page.
 */
export async function buildApp({ clientDir = BUILT_CLIENT_DIR } = {}): Promise<FastifyInstance> {
  const app = Fastify();

  // In `npm run dev` there is no build: Vite serves the client.
  if (existsSync(clientDir)) {
    await app.register(fastifyStatic, { root: clientDir });
  }

  return app;
}
