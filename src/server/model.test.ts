import { describe, expect, test, vi } from "vitest";
import { savedTree } from "../../test/fixtures/hf.js";
import { contextMemory, headerFailure, loadModel, type ContextEstimator, type ModelSources } from "./model.js";

function fakeInsights(overrides: Partial<ContextEstimator> = {}): ContextEstimator {
  return {
    isSupportedByLlamaCpp: true,
    trainContextSize: 40960,
    totalLayers: 65,
    estimateContextResourceRequirementsV2: async ({ contextSize }) => ({ gpuVram: contextSize * 1000, cpuRam: 1 }),
    ...overrides,
  };
}

function sources(repo: string, insights = fakeInsights()): ModelSources & { readHeader: ReturnType<typeof vi.fn> } {
  return {
    fetchTree: async () => savedTree(repo),
    readHeader: vi.fn(async () => insights),
  };
}

describe("loadModel", () => {
  test("reads one header, from the smallest file", async () => {
    const qwen = sources("unsloth/Qwen3-32B-GGUF");
    const model = await loadModel("unsloth/Qwen3-32B-GGUF", qwen);
    expect(qwen.readHeader).toHaveBeenCalledOnce();
    expect(qwen.readHeader).toHaveBeenCalledWith("unsloth/Qwen3-32B-GGUF", "Qwen3-32B-UD-IQ1_S.gguf");
    expect(model.name).toBe("Qwen3 32B");
    expect(model.files).toHaveLength(26);
  });

  test("a repo with no GGUF files is no_gguf", async () => {
    const empty: ModelSources = { fetchTree: async () => [], readHeader: async () => fakeInsights() };
    await expect(loadModel("someone/empty", empty)).rejects.toMatchObject({ code: "no_gguf" });
  });

  test("a model llama.cpp can't run is unsupported", async () => {
    const unsupported = sources("unsloth/Qwen3-32B-GGUF", fakeInsights({ isSupportedByLlamaCpp: false }));
    await expect(loadModel("unsloth/Qwen3-32B-GGUF", unsupported)).rejects.toMatchObject({ code: "unsupported" });
  });
});

test("context memory is GPU plus CPU memory at each stop, with every layer on the GPU", async () => {
  const estimate = vi.fn(async ({ contextSize }: { contextSize: number }) => ({ gpuVram: contextSize, cpuRam: 7 }));
  const context = await contextMemory(fakeInsights({ estimateContextResourceRequirementsV2: estimate }));
  expect(context.map((stop) => stop.tokens)).toEqual([2048, 4096, 8192, 16384, 32768, 40960]);
  expect(context[2]).toEqual({ tokens: 8192, bytes: 8192 + 7 });
  expect(estimate).toHaveBeenCalledWith({ contextSize: 8192, modelGpuLayers: 65 });
});

describe("header read failures", () => {
  test.each([
    ["Failed to fetch byte range: 401 Unauthorized", "gated"],
    ["Failed to fetch byte range: 403 Forbidden", "gated"],
    ["Failed to fetch byte range: 429 Too Many Requests", "rate_limited"],
  ])("%j is %s", (message, code) => {
    expect(headerFailure(new Error(message))).toMatchObject({ code });
  });

  test("a lost network or a timeout is offline", () => {
    expect(headerFailure(new TypeError("fetch failed"))).toMatchObject({ code: "offline" });
    expect(headerFailure(new DOMException("timed out", "TimeoutError"))).toMatchObject({ code: "offline" });
  });

  test("anything else stays as it is", () => {
    const error = new Error("Invalid GGUF magic");
    expect(headerFailure(error)).toBe(error);
  });
});
