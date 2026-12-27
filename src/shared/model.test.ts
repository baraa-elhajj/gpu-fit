import { expect, test } from "vitest";
import { modelName } from "./model.js";

test("model name: no owner, no -GGUF, hyphens as spaces", () => {
  expect(modelName("unsloth/Qwen3-32B-GGUF")).toBe("Qwen3 32B");
  expect(modelName("bartowski/Meta-Llama-3.1-8B-Instruct-GGUF")).toBe("Meta Llama 3.1 8B Instruct");
  expect(modelName("someone/tiny-model-gguf")).toBe("tiny model");
});
