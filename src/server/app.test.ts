import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./app.js";

let app: FastifyInstance | undefined;
afterEach(() => app?.close());

function clientDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "gpu-fit-client-"));
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>GPU Fit</title>");
  return dir;
}

test("serves the built client", async () => {
  app = await buildApp({ clientDir: clientDir() });
  const response = await app.inject("/");
  expect(response.statusCode).toBe(200);
  expect(response.headers["content-type"]).toMatch(/text\/html/);
});

test("an unknown /api path is a JSON 404, not the page", async () => {
  app = await buildApp({ clientDir: clientDir() });
  const response = await app.inject("/api/nothing");
  expect(response.statusCode).toBe(404);
  expect(response.headers["content-type"]).toMatch(/application\/json/);
});
