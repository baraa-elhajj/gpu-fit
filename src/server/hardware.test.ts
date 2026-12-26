import { describe, expect, test } from "vitest";
import { GiB } from "../shared/units.js";
import { detectApple, detectNvidia, parseNvidiaSmi } from "./hardware.js";

const ram = 32 * GiB;

describe("nvidia-smi", () => {
  test("one card, in MiB", () => {
    expect(parseNvidiaSmi("NVIDIA GeForce RTX 3050 Laptop GPU, 4096, 11\n", ram)).toEqual([
      { kind: "nvidia", name: "RTX 3050 Laptop GPU", source: "detected", ram, vram: 4 * GiB, vramUsed: 11 * 1024 ** 2 },
    ]);
  });

  test("several cards: the one with the most memory comes first", () => {
    const cards = parseNvidiaSmi("NVIDIA GeForce RTX 3060, 12288, 300\r\nNVIDIA GeForce RTX 4090, 24564, 1024\r\n", ram);
    expect(cards.map((card) => card.name)).toEqual(["RTX 4090", "RTX 3060"]);
  });

  test("non-numeric memory counts as not detected", () => {
    expect(parseNvidiaSmi("NVIDIA GB10, [N/A], [N/A]\n", ram)).toEqual([]);
    expect(parseNvidiaSmi("NVIDIA GeForce RTX 4090, [N/A], [N/A]\nNVIDIA GeForce RTX 3060, 12288, 300\n", ram).map((c) => c.name)).toEqual([
      "RTX 3060",
    ]);
  });

  test("no output, a missing binary or a timeout means no card", async () => {
    expect(parseNvidiaSmi("", ram)).toEqual([]);
    expect(await detectNvidia(ram, async () => undefined)).toEqual([]);
  });
});

describe("Apple Silicon", () => {
  test("the GPU limit is what Metal reports", async () => {
    const llama = {
      getVramState: async () => ({ total: 16 * GiB, used: 0, free: 16 * GiB, unifiedSize: 16 * GiB }),
      getGpuDeviceNames: async () => ["Apple M4 Pro"],
    };
    expect(await detectApple(llama, 24 * GiB)).toEqual({
      kind: "apple",
      name: "M4 Pro",
      source: "detected",
      ram: 24 * GiB,
      gpuLimit: 16 * GiB,
    });
  });

  test("no device means not detected", async () => {
    const llama = {
      getVramState: async () => ({ total: 0, used: 0, free: 0, unifiedSize: 0 }),
      getGpuDeviceNames: async () => [],
    };
    expect(await detectApple(llama, 24 * GiB)).toBeNull();
  });
});
