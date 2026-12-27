import { describe, expect, test } from "vitest";
import { savedTree } from "../../test/fixtures/hf.js";
import { ggufFiles } from "./files.js";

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

describe("helper files", () => {
  test("Qwen4 35B A3B: no MTP heads or dflash drafts, so Q8_0 and BF16 are the model's again, and no 0.2 GB Q4_K_M", () => {
    const files = ggufFiles(savedTree("unsloth/Qwen4-35B-A3B-GGUF"));
    expect(files.filter((f) => /mtp|dflash/i.test(f.path))).toEqual([]);
    expect(byLabel(files, "Q8_0")?.path).toBe("Q8_0/Qwen4-35B-A3B-Q8_0-00001-of-00002.gguf");
    expect(byLabel(files, "BF16")?.path).toBe("BF16/Qwen4-35B-A3B-BF16-00001-of-00003.gguf");
    expect(byLabel(files, "Q4_K_M")).toBeUndefined();
    expect(files.at(-1)?.label).toBe("UD-IQ1_S");
  });

  test("GLM 5.3 Flash 2-bit: the vocabulary and the projector go, the model stays", () => {
    expect(ggufFiles(savedTree("ahmed22xa/GLM-5.3-Flash-Heretic-Maya-2bit")).map((f) => f.path)).toEqual(["GLM-5.3-Flash-Heretic-Maya-2bit.gguf"]);
  });

  test("Qwen4 35B A3B Uncensored: no LoRA adapters", () => {
    const files = ggufFiles(savedTree("AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF"));
    expect(files.filter((f) => /lora/i.test(f.path))).toEqual([]);
    expect(files.length).toBe(10);
  });

  test("helper words count only as whole words, and a repo of nothing but helpers keeps them", () => {
    const flora = ggufFiles([
      { type: "file", path: "Flora-7B-Q4_K_M.gguf", size: 4 },
      { type: "file", path: "Flora-7B-draft-Q8_0.gguf", size: 1 },
    ]);
    expect(flora.map((f) => f.path)).toEqual(["Flora-7B-Q4_K_M.gguf"]);
    const drafts = ggufFiles([
      { type: "file", path: "Qwen3-0.6B-draft-Q8_0.gguf", size: 2 },
      { type: "file", path: "Qwen3-0.6B-draft-Q4_K_M.gguf", size: 1 },
    ]);
    expect(drafts.map((f) => f.label)).toEqual(["Q8_0", "Q4_K_M"]);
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
