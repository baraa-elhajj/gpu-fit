import { afterEach, expect, test } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";

let server: FastifyInstance | undefined;
afterEach(() => server?.close());

test("a request to Hugging Face fails", async () => {
  const error = await fetch("https://huggingface.co/api/models").catch((e: unknown) => e);
  expect(error).toBeInstanceOf(Error);
  expect(String((error as Error).cause)).toMatch(/must not reach the network/);
});

test("loopback requests still work", async () => {
  server = Fastify();
  server.get("/", async () => "ok");
  const url = await server.listen({ host: "127.0.0.1", port: 0 });
  expect(await (await fetch(url)).text()).toBe("ok");
});
