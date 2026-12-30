import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { savedTree } from "../../test/fixtures/hf.js";
import { readGgufFileInfo, type GgufFileInfo } from "node-llama-cpp";
import type { TreeEntry } from "./files.js";
import {
  contextMemory,
  headerFacts,
  headerFailure,
  isWholeModel,
  loadModel,
  spliceParts,
  withoutPreTokenizer,
  type ContextEstimator,
  type HeaderFacts,
  type ModelSources,
} from "./model.js";

function fakeInsights(overrides: Partial<ContextEstimator> = {}): ContextEstimator {
  return {
    isSupportedByLlamaCpp: true,
    trainContextSize: 40960,
    totalLayers: 65,
    estimateContextResourceRequirementsV2: async ({ contextSize }) => ({ gpuVram: contextSize * 1000, cpuRam: 1 }),
    ...overrides,
  };
}

/** Real headers' facts, read from Hugging Face on 2026-12-27. */
const FACTS = {
  qwen4: { type: "model", architecture: "qwen4exp", tensors: 911, blocks: 41 },
  glm: { type: "model", architecture: "glm5-next", tensors: 1412, blocks: 46 },
  vocab: { architecture: "llama", tensors: 0, blocks: 1 },
  lora: { type: "adapter", architecture: "qwen4exp", tensors: 2 },
  draft: { type: "model", architecture: "dflash", tensors: 81, blocks: 5 },
  mtp: { type: "model", architecture: "qwen4exp", tensors: 32, blocks: 41 },
} satisfies Record<string, HeaderFacts>;

/** A repo's saved tree, and headers that are a whole model's unless `facts` says otherwise for a path. */
function sources(
  repo: string,
  { insights = fakeInsights(), facts = {}, tree = savedTree(repo) }: { insights?: ContextEstimator; facts?: Record<string, HeaderFacts>; tree?: TreeEntry[] } = {},
): ModelSources & { readHeader: ReturnType<typeof vi.fn> } {
  return {
    fetchTree: async () => tree,
    readHeader: vi.fn(async (_repo: string, path: string) => ({ insights, facts: facts[path] ?? FACTS.qwen4 })),
  };
}

const file = (path: string, gb: number): TreeEntry => ({ type: "file", path, size: gb * 1024 ** 3 });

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
    const empty: ModelSources = { fetchTree: async () => [], readHeader: async () => ({ insights: fakeInsights(), facts: FACTS.qwen4 }) };
    await expect(loadModel("someone/empty", empty)).rejects.toMatchObject({ code: "no_gguf" });
  });

  test("a model llama.cpp can't run is unsupported", async () => {
    const unsupported = sources("unsloth/Qwen3-32B-GGUF", { insights: fakeInsights({ isSupportedByLlamaCpp: false }) });
    await expect(loadModel("unsloth/Qwen3-32B-GGUF", unsupported)).rejects.toMatchObject({ code: "unsupported" });
  });

  test("a helper's header isn't the context's source: the next smallest file's is, and the helper isn't a version", async () => {
    // Named like a version, so the name filter keeps it: only its header gives it away.
    const tree = [file("model-Q4_K_M.gguf", 20), file("model-Q2_K.gguf", 12), file("extra/model-Q8_0.gguf", 1)];
    const repo = sources("someone/model-GGUF", { tree, facts: { "extra/model-Q8_0.gguf": FACTS.mtp } });
    const model = await loadModel("someone/model-GGUF", repo);
    expect(repo.readHeader.mock.calls.map(([, path]) => path)).toEqual(["extra/model-Q8_0.gguf", "model-Q2_K.gguf"]);
    expect(model.files.map((f) => f.path)).toEqual(["model-Q4_K_M.gguf", "model-Q2_K.gguf"]);
  });

  test("after three helpers' headers it stops: no_gguf", async () => {
    const tree = [file("a.gguf", 4), file("b.gguf", 3), file("c.gguf", 2), file("d.gguf", 1)];
    const facts = { "d.gguf": FACTS.lora, "c.gguf": FACTS.vocab, "b.gguf": FACTS.draft };
    const repo = sources("someone/odd", { tree, facts });
    await expect(loadModel("someone/odd", repo)).rejects.toMatchObject({ code: "no_gguf" });
    expect(repo.readHeader).toHaveBeenCalledTimes(3);
  });

  test("the GLM repo whose vocabulary file made the weights 0.0 GB: only the model, and one header, its own", async () => {
    const repo = sources("ahmed22xa/GLM-5.3-Flash-Heretic-Maya-2bit", { facts: { "GLM-5.3-Flash-Heretic-Maya-2bit.gguf": FACTS.glm } });
    const model = await loadModel("ahmed22xa/GLM-5.3-Flash-Heretic-Maya-2bit", repo);
    expect(model.files.map((f) => f.path)).toEqual(["GLM-5.3-Flash-Heretic-Maya-2bit.gguf"]);
    expect(repo.readHeader).toHaveBeenCalledExactlyOnceWith("ahmed22xa/GLM-5.3-Flash-Heretic-Maya-2bit", "GLM-5.3-Flash-Heretic-Maya-2bit.gguf");
  });
});

describe("whole model or helper, by its header", () => {
  test.each([
    ["Qwen4 35B A3B, UD-IQ1_S", FACTS.qwen4, true],
    ["GLM 5.3 Flash, 2-bit", FACTS.glm, true],
    ["an older file with no general.type or block count", { tensors: 291 }, true],
    ["GLM 5.3 Flash's vocabulary: no tensors", FACTS.vocab, false],
    ["a LoRA adapter", FACTS.lora, false],
    ["a dflash draft model", FACTS.draft, false],
    ["Qwen4 35B A3B's MTP head: 32 tensors for 41 layers", FACTS.mtp, false],
  ])("%s: %s", (_, facts: HeaderFacts, whole) => {
    expect(isWholeModel(facts)).toBe(whole);
  });

  test("a split file whose first part is metadata only: the parts splice into one, tensors from the rest", () => {
    const part = (tensors: string[], extra: object = {}) =>
      ({
        tensorCount: tensors.length,
        totalTensorCount: tensors.length,
        totalMetadataSize: 100,
        totalTensorInfoSize: tensors.length * 10,
        fullTensorInfo: tensors.map((name) => ({ name })),
        sourceData: [{ part: tensors.join() }],
        ...extra,
      }) as unknown as GgufFileInfo;
    const first = part([], { metadata: { general: { architecture: "deepseek41" } }, fullTensorInfo: undefined, totalTensorInfoSize: undefined });
    const info = spliceParts(first, [part(["a", "b"]), part(["c"])]);
    expect(info.metadata).toBe(first.metadata);
    expect(info).toMatchObject({ splicedParts: 3, totalTensorCount: 3, totalMetadataSize: 300, totalTensorInfoSize: 30 });
    expect(info.fullTensorInfo).toEqual([
      { name: "a", filePart: 2 },
      { name: "b", filePart: 2 },
      { name: "c", filePart: 3 },
    ]);
    expect(info.sourceData).toHaveLength(3);
  });

  test("the facts come from general.type and architecture, every part's tensors and the block count", () => {
    const info = {
      metadata: { general: { type: "model", architecture: "qwen4exp" } },
      totalTensorCount: 911n,
      architectureMetadata: { block_count: 41 },
    } as unknown as GgufFileInfo;
    expect(headerFacts(info)).toEqual(FACTS.qwen4);
  });
});

describe("the header llama.cpp measures", () => {
  /** A GGUF v3 header with no tensors and these string keys, padded to the default 32-byte alignment. */
  function header(keys: Record<string, string>): Buffer {
    const u32 = (n: number) => Buffer.from(new Uint32Array([n]).buffer);
    const u64 = (n: number) => Buffer.from(new BigUint64Array([BigInt(n)]).buffer);
    const text = (s: string) => Buffer.concat([u64(s.length), Buffer.from(s, "latin1")]);
    const entries = Object.entries(keys).map(([key, value]) => Buffer.concat([text(key), u32(8), text(value)]));
    const bytes = Buffer.concat([Buffer.from("GGUF"), u32(3), u64(0), u64(entries.length), ...entries]);
    return Buffer.concat([bytes, Buffer.alloc((32 - (bytes.length % 32)) % 32)]);
  }
  const inMemory = (...buffers: Buffer[]) =>
    ({ metadata: {}, sourceData: buffers.map((buffer) => ({ type: "buffer", buffer })) }) as unknown as GgufFileInfo;

  test("a pre-tokenizer llama.cpp may not know (Qwen4's) is hidden by renaming its key, and nothing else changes", async () => {
    const original = header({ "general.architecture": "qwen4exp", "tokenizer.ggml.model": "gpt2", "tokenizer.ggml.pre": "qwen4" });
    const copy = Buffer.from(original);
    const info = inMemory(original);
    const shown = withoutPreTokenizer(info);
    const [data] = shown.sourceData;
    if (data?.type !== "buffer") throw new Error("expected the header's bytes");
    expect(original.equals(copy)).toBe(true);
    expect(shown.metadata).toBe(info.metadata);
    expect(data.buffer).toHaveLength(original.length);
    expect([...data.buffer].filter((byte, i) => byte !== original[i])).toHaveLength(1);

    const dir = mkdtempSync(join(tmpdir(), "gpu-fit-gguf-"));
    const path = join(dir, "header.gguf");
    writeFileSync(path, data.buffer);
    const { metadata } = await readGgufFileInfo(path, { readTensorInfo: false, logWarnings: false });
    expect(metadata).toEqual({ general: { architecture: "qwen4exp" }, tokenizer: { ggml: { model: "gpt2", pr_: "qwen4" } } });
  });

  test("headers with no pre-tokenizer, and headers read from disk, go to llama.cpp as they are", () => {
    const plain = header({ "general.architecture": "llama", "tokenizer.ggml.model": "llama" });
    const disk = { type: "path", path: "/models/llama.gguf", length: 640 } as const;
    const info = { ...inMemory(plain), sourceData: [{ type: "buffer", buffer: plain }, disk] } as unknown as GgufFileInfo;
    const shown = withoutPreTokenizer(info);
    expect(shown.sourceData[0]).toBe(info.sourceData[0]);
    expect(shown.sourceData[1]).toBe(disk);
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
