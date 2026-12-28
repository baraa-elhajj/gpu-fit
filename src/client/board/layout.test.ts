import { describe, expect, test } from "vitest";
import { estimateAppleGpuLimit } from "../../shared/hardware.js";
import type { Hardware } from "../../shared/types.js";
import { GiB } from "../../shared/units.js";
import { boardLayout, type ChipFill } from "./layout.js";

const rtx4060Ti: Hardware = { kind: "nvidia", name: "RTX 4060 Ti", source: "picked", vram: 16 * GiB, ram: 32 * GiB };
const m4Pro: Hardware = { kind: "apple", name: "M4 Pro", source: "picked", ram: 24 * GiB, gpuLimit: estimateAppleGpuLimit(24 * GiB) };

const QWEN_Q4 = 19762150048;
const QWEN_8K = 2519486464;

const total = (chips: ChipFill[], part: "weights" | "context" | "reserved") => chips.reduce((sum, chip) => sum + chip[part], 0);

describe("chip size", () => {
  test("16 GB of VRAM and 32 GB of RAM is 1 GB a chip: 4 columns and 8", () => {
    const layout = boardLayout(rtx4060Ti);
    expect(layout.unit).toBe(GiB);
    expect(layout.regions.map((r) => [r.kind, r.chips.length, r.columns])).toEqual([
      ["vram", 16, 4],
      ["ram", 32, 8],
    ]);
  });

  test("the smallest size that keeps the board within 12 columns", () => {
    expect(boardLayout(m4Pro).unit).toBe(GiB / 2); // 48 chips, 12 columns
    const big: Hardware = { ...rtx4060Ti, vram: 24 * GiB, ram: 64 * GiB };
    expect(boardLayout(big).unit).toBe(2 * GiB); // 1 GB would be 6 + 16 columns
  });

  test("a size that isn't a whole number of chips ends in a partial chip", () => {
    const laptop: Hardware = { kind: "nvidia", name: "RTX 3050 Laptop GPU", source: "detected", vram: 4 * GiB, ram: 13953617920 };
    const ram = boardLayout(laptop).regions[1]!;
    expect(ram.chips).toHaveLength(26);
    expect(ram.chips.at(-1)!.capacity).toBeCloseTo(0.99, 2);
  });
});

describe("kept free", () => {
  test("NVIDIA: the last 1 GB of VRAM and the last 4 GB of RAM", () => {
    const [vram, ram] = boardLayout(rtx4060Ti).regions;
    expect(vram!.chips.map((chip) => chip.reserved)).toEqual([...Array(15).fill(0), 1]);
    expect(total(ram!.chips, "reserved")).toBe(4);
    expect(ram!.chips.slice(-4).every((chip) => chip.reserved === 1)).toBe(true);
  });

  test("Apple: the pool past all memory", () => {
    const pool = boardLayout(m4Pro).regions[0]!;
    expect(total(pool.chips, "reserved")).toBe(8); // 4 GB in half-GB chips
  });
});

describe("fill", () => {
  test("weights first, then context, spilling from VRAM into RAM", () => {
    const layout = boardLayout(rtx4060Ti, QWEN_Q4, QWEN_8K);
    const [vram, ram] = layout.regions;
    expect(total(vram!.chips, "weights")).toBe(15);
    expect(total(vram!.chips, "context")).toBe(0);
    expect(total(ram!.chips, "weights")).toBeCloseTo(QWEN_Q4 / GiB - 15);
    expect(total(ram!.chips, "context")).toBeCloseTo(QWEN_8K / GiB);
    expect(layout.lastFilled).toEqual({ region: 1, chip: 5 }); // 5.75 GB into RAM
  });

  test("a chip where weights end and context starts holds both, in proportion", () => {
    const ram = boardLayout(rtx4060Ti, QWEN_Q4, QWEN_8K).regions[1]!;
    const chip = ram.chips[3]!;
    expect(chip.weights).toBeCloseTo(QWEN_Q4 / GiB - 18);
    expect(chip.weights + chip.context).toBeCloseTo(1);
  });

  test("what doesn't fit isn't laid out: the board fills up to the memory kept free", () => {
    const layout = boardLayout(rtx4060Ti, 49949822112, 3039318016); // 6.3 GB short
    const [vram, ram] = layout.regions;
    expect(layout.regions).toHaveLength(2);
    expect(total(vram!.chips, "weights") + total(vram!.chips, "context")).toBeCloseTo(15);
    expect(total(ram!.chips, "weights") + total(ram!.chips, "context")).toBeCloseTo(28);
    expect(layout.lastFilled).toEqual({ region: 1, chip: 27 });
  });

  test("an empty board has nothing filled", () => {
    const layout = boardLayout(rtx4060Ti);
    expect(layout.lastFilled).toBeUndefined();
  });
});

describe("GPU limit", () => {
  test("Apple: the line sits after the last chip the GPU may use", () => {
    expect(boardLayout(m4Pro).gpuLimitChips).toBe(32); // 16 GB in half-GB chips
  });

  test("Apple, slow: chips past the line fill", () => {
    const pool = boardLayout(m4Pro, 15971778208, QWEN_8K).regions[0]!;
    expect(total(pool.chips.slice(32), "weights") + total(pool.chips.slice(32), "context")).toBeGreaterThan(2);
  });

  test("NVIDIA has no line", () => {
    expect(boardLayout(rtx4060Ti).gpuLimitChips).toBeUndefined();
  });
});
