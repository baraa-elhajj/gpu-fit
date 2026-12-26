import { describe, expect, test } from "vitest";
import { estimateAppleGpuLimit } from "./hardware.js";
import type { Hardware } from "./types.js";
import { formatGB, GiB } from "./units.js";
import { verdict, type Verdict } from "./verdict.js";

const nvidia = (name: string, vram: number, ram: number): Hardware => ({
  kind: "nvidia",
  name,
  source: "picked",
  vram: vram * GiB,
  ram: ram * GiB,
});

const pickedMac = (name: string, memory: number): Hardware => ({
  kind: "apple",
  name,
  source: "picked",
  ram: memory * GiB,
  gpuLimit: estimateAppleGpuLimit(memory * GiB),
});

const rtx4060Ti = nvidia("RTX 4060 Ti", 16, 32);
const rtx4090 = nvidia("RTX 4090", 24, 64);
const m4Pro = pickedMac("M4 Pro", 24);

const amount = (result: Verdict) =>
  result.answer === "yes" ? result.spare : result.answer === "slow" ? result.over : result.short;

// The PRD's acceptance table. Byte counts are real Hugging Face sizes and llama.cpp estimates.
describe.each([
  { hardware: rtx4060Ti, file: "Llama 3.1 8B Q4_K_M, 8K", weights: 4920739232, context: 1386762240, need: "5.9", answer: "yes", gb: "9.1" },
  { hardware: rtx4060Ti, file: "Qwen3 32B Q4_K_M, 8K", weights: 19762150048, context: 2519486464, need: "20.8", answer: "slow", gb: "5.8" },
  { hardware: rtx4060Ti, file: "Llama 3.3 70B Q5_K_M, 8K", weights: 49949822112, context: 3039318016, need: "49.3", answer: "no", gb: "6.3" },
  { hardware: rtx4090, file: "Qwen3 32B Q4_K_M, 8K", weights: 19762150048, context: 2519486464, need: "20.8", answer: "yes", gb: "2.2" },
  { hardware: rtx4090, file: "Qwen3 32B Q4_K_M, 32K", weights: 19762150048, context: 8997588992, need: "26.8", answer: "slow", gb: "3.8" },
  { hardware: m4Pro, file: "Qwen3 32B Q3_K_M, 8K", weights: 15971778208, context: 2519486464, need: "17.2", answer: "slow", gb: "1.2" },
  { hardware: m4Pro, file: "Qwen3 32B Q4_K_M, 8K", weights: 19762150048, context: 2519486464, need: "20.8", answer: "no", gb: "0.8" },
])("$hardware.name, $file", ({ hardware, weights, context, need, answer, gb }) => {
  const result = verdict(hardware, weights, context);

  test(`is ${answer}, ${gb} GB`, () => {
    expect(result.answer).toBe(answer);
    expect(formatGB(amount(result))).toBe(gb);
  });

  test(`needs ${need} GB`, () => {
    expect(formatGB(result.need)).toBe(need);
  });
});

describe("edges", () => {
  test("exactly filling the GPU is yes, with nothing spare", () => {
    const result = verdict(rtx4060Ti, 15 * GiB, 0);
    expect(result).toMatchObject({ answer: "yes", spare: 0 });
  });

  test("an NVIDIA card with less RAM than the OS reserve gets nothing from RAM", () => {
    const result = verdict(nvidia("RTX 3050", 4, 2), 3.5 * GiB, 0);
    expect(result).toMatchObject({ answer: "no", all: 3 * GiB });
  });

  test("on Apple, all memory is the larger of the GPU limit and RAM less the OS reserve", () => {
    const mac: Hardware = { kind: "apple", name: "M1", source: "picked", ram: 8 * GiB, gpuLimit: 5.3 * GiB };
    expect(verdict(mac, 5 * GiB, 0)).toMatchObject({ answer: "yes" });
    expect(verdict(mac, 6 * GiB, 0)).toMatchObject({ answer: "no", all: 5.3 * GiB });
  });
});
