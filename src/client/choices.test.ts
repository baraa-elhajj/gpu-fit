import { describe, expect, test } from "vitest";
import type { ModelFile } from "../shared/types.js";
import { defaultFile, visibleFiles } from "./choices.js";

const files = (...labels: string[]): ModelFile[] =>
  labels.map((label, i) => ({ label, path: `m-${label}.gguf`, bytes: (labels.length - i) * 1e9 }));

describe("default file", () => {
  test("Q4_K_M when there is one", () => {
    expect(defaultFile(files("Q8_0", "Q4_K_M", "Q2_K"))).toBe("Q4_K_M");
  });

  test("otherwise the nearest version, from @huggingface/tasks", () => {
    expect(defaultFile(files("Q8_0", "Q5_K_M", "Q4_K_S", "Q3_K_M"))).toBe("Q4_K_S");
    expect(defaultFile(files("Q8_0", "Q6_K"))).toBe("Q6_K");
  });

  test("Unsloth's UD- versions count as their quantization, which the library ranks above Q4_K_M", () => {
    // The nearest version is the largest one no bigger than Q4_K_M, and Q4_K_XL is bigger.
    expect(defaultFile(files("UD-Q8_K_XL", "UD-Q4_K_XL", "UD-Q3_K_XL", "UD-Q2_K_XL"))).toBe("UD-Q3_K_XL");
  });

  test("with no known version, the smallest file", () => {
    expect(defaultFile(files("big", "tiny"))).toBe("tiny");
  });
});

describe("visible versions", () => {
  test("up to 8 files, all of them", () => {
    const eight = files("Q8_0", "Q6_K", "Q5_K_M", "Q5_K_S", "Q4_K_M", "Q4_K_S", "Q3_K_M", "Q2_K");
    expect(visibleFiles(eight, "Q4_K_M")).toEqual(eight);
  });

  test("more, the common versions present plus the selected one, in size order", () => {
    const many = files("BF16", "Q8_0", "Q6_K", "Q5_K_M", "Q5_K_S", "Q4_K_M", "Q4_K_S", "IQ4_XS", "Q3_K_M", "Q2_K");
    expect(visibleFiles(many, "IQ4_XS").map((f) => f.label)).toEqual(["Q8_0", "Q6_K", "Q5_K_M", "Q4_K_M", "IQ4_XS", "Q3_K_M", "Q2_K"]);
  });
});
