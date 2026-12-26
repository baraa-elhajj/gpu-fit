import { estimateAppleGpuLimit } from "../../shared/hardware.js";
import type { Hardware } from "../../shared/types.js";
import { GiB } from "../../shared/units.js";
import type { CheckedModel, ScreenProps } from "../Screen.js";

// Fixed data for every board state, from the PRD's acceptance table: real Hugging Face sizes
// and llama.cpp's context estimates. Only used by the dev preview and screenshots.

const rtx4060Ti: Hardware = {
  kind: "nvidia",
  name: "RTX 4060 Ti",
  source: "detected",
  vram: 16 * GiB,
  vramUsed: 0.6 * GiB,
  ram: 32 * GiB,
};
const rtx3050Laptop: Hardware = {
  kind: "nvidia",
  name: "RTX 3050 Laptop GPU",
  source: "detected",
  vram: 4 * GiB,
  vramUsed: 0.01 * GiB,
  ram: 13953617920,
};
const myM4Pro: Hardware = { kind: "apple", name: "M4 Pro", source: "detected", ram: 24 * GiB, gpuLimit: 16 * GiB };
const pickedM4Pro: Hardware = { kind: "apple", name: "M4 Pro", source: "picked", ram: 24 * GiB, gpuLimit: estimateAppleGpuLimit(24 * GiB) };
const pickedM3Max: Hardware = { kind: "apple", name: "M3 Max", source: "picked", ram: 36 * GiB, gpuLimit: estimateAppleGpuLimit(36 * GiB) };

const llama8B: CheckedModel = { name: "Meta Llama 3.1 8B Instruct", weights: 4920739232, context: 1386762240, tokens: 8192 };
const qwen32BQ4: CheckedModel = { name: "Qwen3 32B", weights: 19762150048, context: 2519486464, tokens: 8192 };
const qwen32BQ3: CheckedModel = { name: "Qwen3 32B", weights: 15971778208, context: 2519486464, tokens: 8192 };
const llama70B: CheckedModel = { name: "Llama 3.3 70B Instruct", weights: 49949822112, context: 3039318016, tokens: 8192 };

export const fixtures = {
  idle: { hardware: rtx4060Ti },
  reading: { hardware: rtx4060Ti, reading: "Qwen3 32B" },
  "nvidia-yes": { hardware: rtx4060Ti, model: llama8B },
  "nvidia-slow": { hardware: rtx4060Ti, model: qwen32BQ4 },
  "nvidia-no": { hardware: rtx4060Ti, model: llama70B },
  "nvidia-small-slow": { hardware: rtx3050Laptop, model: llama8B },
  "apple-idle": { hardware: myM4Pro },
  "apple-yes": { hardware: myM4Pro, model: llama8B },
  "apple-slow": { hardware: pickedM4Pro, model: qwen32BQ3 },
  "apple-no": { hardware: pickedM4Pro, model: qwen32BQ4 },
  "apple-step": { hardware: pickedM3Max, model: qwen32BQ4 },
} satisfies Record<string, ScreenProps>;

export type FixtureName = keyof typeof fixtures;
