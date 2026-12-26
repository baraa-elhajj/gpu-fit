import { describe, expect, test } from "vitest";
import { savedTree } from "../../test/fixtures/hf.js";
import { ggufFiles, modelName } from "./files.js";

const llama8B = ggufFiles(savedTree("bartowski/Meta-Llama-3.1-8B-Instruct-GGUF"));
const qwen32B = ggufFiles(savedTree("unsloth/Qwen3-32B-GGUF"));
const llama70B = ggufFiles(savedTree("bartowski/Llama-3.3-70B-Instruct-GGUF"));

const byLabel = (files: typeof llama8B, label: string) => files.find((file) => file.label === label);

describe("file list", () => {
  test("split files merge, with their sizes added up and the first part's path", () => {
    expect(byLabel(llama70B, "Q5_K_M")).toEqual({
      label: "Q5_K_M",
      path: "Llama-3.3-70B-Instruct-Q5_K_M/Llama-3.3-70B-Instruct-Q5_K_M-00001-of-00002.gguf",
      bytes: 49949822112,
    });
    expect(byLabel(llama70B, "F16")?.bytes).toBe(39678971904 + 39981658560 + 39981625728 + 21475662432);
  });

  test("Qwen3 32B has 26 versions, largest first", () => {
    expect(qwen32B).toHaveLength(26);
    expect(qwen32B[0]?.label).toBe("BF16");
    expect(qwen32B.at(-1)?.label).toBe("UD-IQ1_S");
    const sizes = qwen32B.map((file) => file.bytes);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  });

  test("keeps only .gguf files, without vision projectors or importance matrices", () => {
    const files = ggufFiles([
      { type: "file", path: "model-Q4_K_M.gguf", size: 4 },
      { type: "file", path: "mmproj-model-f16.gguf", size: 1 },
      { type: "file", path: "model.imatrix.gguf", size: 1 },
      { type: "file", path: "README.md", size: 1 },
      { type: "directory", path: "Q8_0.gguf", size: 0 },
    ]);
    expect(files.map((file) => file.path)).toEqual(["model-Q4_K_M.gguf"]);
  });
});

describe("labels", () => {
  test("the PRD's regex catches names the library misses", () => {
    expect(byLabel(llama8B, "Q4_K_L")?.path).toBe("Meta-Llama-3.1-8B-Instruct-Q4_K_L.gguf");
    expect(byLabel(llama70B, "Q5_K_L")?.bytes).toBe(39853877184 + 10744407264);
  });

  test("Q4_0 repacks get their own labels instead of all being Q4_0", () => {
    expect(llama70B.map((file) => file.label).filter((label) => label.startsWith("Q4_0")).sort()).toEqual([
      "Q4_0",
      "Q4_0_4_4",
      "Q4_0_4_8",
      "Q4_0_8_8",
    ]);
  });

  test("Unsloth's dynamic quants keep their UD- prefix", () => {
    expect(byLabel(qwen32B, "UD-Q4_K_XL")?.bytes).toBe(20021713568);
  });

  test("every label in a repo is unique", () => {
    for (const files of [llama8B, qwen32B, llama70B]) {
      expect(new Set(files.map((file) => file.label)).size).toBe(files.length);
    }
  });

  test("other names: lowercase, MXFP4, and no quantization at all", () => {
    const labels = ggufFiles([
      { type: "file", path: "Phi-3-mini-4k-instruct-q4.gguf", size: 3 },
      { type: "file", path: "gpt-oss-20b-MXFP4.gguf", size: 2 },
      { type: "file", path: "tinyllama.gguf", size: 1 },
    ]).map((file) => file.label);
    expect(labels).toEqual(["Q4", "MXFP4", "tinyllama"]);
  });
});

test("model name: no owner, no -GGUF, hyphens as spaces", () => {
  expect(modelName("unsloth/Qwen3-32B-GGUF")).toBe("Qwen3 32B");
  expect(modelName("bartowski/Meta-Llama-3.1-8B-Instruct-GGUF")).toBe("Meta Llama 3.1 8B Instruct");
  expect(modelName("someone/tiny-model-gguf")).toBe("tiny model");
});
