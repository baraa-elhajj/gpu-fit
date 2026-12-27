import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { savedSearch, savedTree } from "../../test/fixtures/hf.js";
import type { GpuOption, Model } from "../shared/types.js";
import { GiB } from "../shared/units.js";
import { buildApp, type AppOptions } from "./app.js";
import { createModelStore } from "./cache.js";
import { ApiFailure } from "./errors.js";
import { loadModel, type ContextEstimator } from "./model.js";

let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  vi.unstubAllGlobals();
});

async function start(options: AppOptions = {}): Promise<FastifyInstance> {
  app = await buildApp({ clientDir: "/nonexistent", ...options });
  return app;
}

/** Stands in for a GGUF header: Qwen3 32B's context memory at each stop, as llama.cpp estimates it. */
const qwenHeader: ContextEstimator = {
  isSupportedByLlamaCpp: true,
  trainContextSize: 40960,
  totalLayers: 65,
  estimateContextResourceRequirementsV2: async ({ contextSize }) => ({ gpuVram: contextSize * 307_000, cpuRam: 0 }),
};

/** What Qwen3 32B's header says about the file: a whole model, 64 layers. */
const qwenFacts = { type: "model", architecture: "qwen3", tensors: 707, blocks: 64 };

/** A model store reading saved Hugging Face answers, caching in a temporary folder. */
function savedModels(dir = mkdtempSync(join(tmpdir(), "gpu-fit-api-"))) {
  const load = vi.fn((repo: string) => loadModel(repo, { fetchTree: async () => savedTree(repo), readHeader: async () => ({ insights: qwenHeader, facts: qwenFacts }) }));
  return { dir, load, store: createModelStore({ dir, load }) };
}

test("GET /api/hardware is this computer's GPU and RAM", async () => {
  const hardware = {
    detected: { kind: "nvidia" as const, name: "RTX 4060 Ti", source: "detected" as const, ram: 32 * GiB, vram: 16 * GiB, vramUsed: GiB },
    others: [],
    ram: 32 * GiB,
  };
  const response = await (await start({ detectHardware: async () => hardware })).inject("/api/hardware");
  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual(hardware);
});

describe("GET /api/gpus", () => {
  test("lists every NVIDIA card and Apple chip, with sizes in bytes and short names", async () => {
    const gpus = (await (await start()).inject("/api/gpus")).json<GpuOption[]>();
    expect(gpus.filter((gpu) => gpu.kind === "nvidia")).toHaveLength(147);
    expect(gpus.filter((gpu) => gpu.kind === "apple")).toHaveLength(21);
    expect(gpus.find((gpu) => gpu.name === "RTX 4090")).toEqual({ kind: "nvidia", name: "RTX 4090", memory: [24 * GiB], aliases: [] });
    expect(gpus.find((gpu) => gpu.name === "M4 Pro")?.memory).toEqual([24 * GiB, 48 * GiB, 64 * GiB]);
    expect(gpus.some((gpu) => /^(NVIDIA|GeForce|Apple) /.test(gpu.name))).toBe(false);
  });
});

describe("GET /api/search", () => {
  test("returns repo, downloads and gated", async () => {
    vi.stubGlobal("fetch", async () => Response.json(savedSearch("gemma-3-google")));
    const response = await (await start()).inject("/api/search?q=gemma-3");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toContainEqual({ repo: "google/gemma-3-1b-it-qat-q4_0-gguf", downloads: 940, gated: true });
  });

  test("no matches is an empty list", async () => {
    vi.stubGlobal("fetch", async () => Response.json([]));
    expect((await (await start()).inject("/api/search?q=zzzzqqq")).json()).toEqual([]);
  });

  test("fewer than 2 characters is refused", async () => {
    const search = vi.fn();
    expect((await (await start({ search })).inject("/api/search?q=a")).statusCode).toBe(400);
    expect(search).not.toHaveBeenCalled();
  });
});

describe("GET /api/model", () => {
  test("returns the model's files and context memory", async () => {
    const { store } = savedModels();
    const response = await (await start({ models: store })).inject("/api/model?repo=unsloth/Qwen3-32B-GGUF");
    expect(response.statusCode).toBe(200);
    const model = response.json<Model>();
    expect(model.name).toBe("Qwen3 32B");
    expect(model.files).toHaveLength(26);
    expect(model.files).toContainEqual({ label: "Q4_K_M", path: "Qwen3-32B-Q4_K_M.gguf", bytes: 19762150048 });
    expect(model.context.map((stop) => stop.tokens)).toEqual([2048, 4096, 8192, 16384, 32768, 40960]);
  });

  test.each(["noslash", "a/b/c", "../etc", "o/r?x=1", "o/r%2F"])("refuses repo %j", async (repo) => {
    const get = vi.fn();
    const response = await (await start({ models: { get } })).inject(`/api/model?repo=${encodeURIComponent(repo)}`);
    expect(response.statusCode).toBe(400);
    expect(get).not.toHaveBeenCalled();
  });

  test.each([
    ["no_gguf", 404],
    ["gated", 403],
    ["unsupported", 422],
    ["offline", 503],
  ] as const)("%s is %i with an ApiError body", async (code, status) => {
    const models = { get: async () => Promise.reject(new ApiFailure(code)) };
    const response = await (await start({ models })).inject("/api/model?repo=o/r");
    expect(response.statusCode).toBe(status);
    expect(response.json()).toEqual({ error: code });
  });

  test("rate_limited is 429 with the seconds to wait", async () => {
    const models = { get: async () => Promise.reject(new ApiFailure("rate_limited", 55)) };
    const response = await (await start({ models })).inject("/api/model?repo=o/r");
    expect(response.statusCode).toBe(429);
    expect(response.headers["retry-after"]).toBe("55");
    expect(response.json()).toEqual({ error: "rate_limited", retryAfter: 55 });
  });

  test("an unexpected failure is a 500 without details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const models = { get: async () => Promise.reject(new Error("disk on fire")) };
    const response = await (await start({ models })).inject("/api/model?repo=o/r");
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain("disk on fire");
  });

  test("with the network off, a model checked before still returns its data", async () => {
    const online = savedModels();
    const first = await (await start({ models: online.store })).inject("/api/model?repo=unsloth/Qwen3-32B-GGUF");
    await app!.close();

    // A restart with Hugging Face unreachable, days later.
    vi.useFakeTimers({ now: Date.now() + 5 * 24 * 60 * 60 * 1000, toFake: ["Date"] });
    const offline = createModelStore({ dir: online.dir, load: async () => Promise.reject(new ApiFailure("offline")) });
    const second = await (await start({ models: offline })).inject("/api/model?repo=unsloth/Qwen3-32B-GGUF");
    vi.useRealTimers();

    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(first.json());
  });
});
