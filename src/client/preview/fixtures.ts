import { gpuOptions } from "../../shared/gpus.js";
import type { Hardware, HardwareInfo, Model } from "../../shared/types.js";
import { GiB } from "../../shared/units.js";
import { RequestFailure } from "../api.js";
import type { HardwareChoice, State } from "../state.js";
import llama70BModel from "./models/bartowski--Llama-3.3-70B-Instruct-GGUF.json";
import llama8BModel from "./models/bartowski--Meta-Llama-3.1-8B-Instruct-GGUF.json";
import qwenModel from "./models/unsloth--Qwen3-32B-GGUF.json";

// Fixed data for every screen state. The models are `/api/model` answers saved from the
// acceptance table's repos, so sizes and context memory are real. Dev preview and screenshots only.

const llama8B = llama8BModel as Model;
const qwen = qwenModel as Model;
const llama70B = llama70BModel as Model;

const rtx4060Ti: Hardware = { kind: "nvidia", name: "RTX 4060 Ti", source: "detected", vram: 16 * GiB, vramUsed: 0.6 * GiB, ram: 32 * GiB };
const rtx3050Laptop: Hardware = { kind: "nvidia", name: "RTX 3050 Laptop GPU", source: "detected", vram: 4 * GiB, vramUsed: 0.01 * GiB, ram: 13953617920 };
const m4Pro: Hardware = { kind: "apple", name: "M4 Pro", source: "detected", ram: 24 * GiB, gpuLimit: 16 * GiB };

const desktop: HardwareInfo = { detected: rtx4060Ti, others: [], ram: 32 * GiB };
const laptop: HardwareInfo = { detected: rtx3050Laptop, others: [], ram: rtx3050Laptop.ram };
const mac: HardwareInfo = { detected: m4Pro, others: [], ram: m4Pro.ram };

const base: State = { info: desktop, gpus: gpuOptions(), choice: { kind: "this", index: 0 }, model: { status: "none" } };

function picked(name: string, gb: number): HardwareChoice {
  return { kind: "picked", name, memory: gb * GiB };
}

function ready(model: Model, file = "Q4_K_M", context = 8192): Partial<State> {
  return { model: { status: "ready", model }, file, context };
}

function failed(repo: string, code: RequestFailure["code"]): Partial<State> {
  return { model: { status: "failed", repo, failure: new RequestFailure(code) } };
}

const states = {
  idle: {},
  reading: { model: { status: "reading", repo: qwen.repo } },
  "nvidia-yes": ready(llama8B),
  "nvidia-slow": ready(qwen),
  "nvidia-no": ready(llama70B, "Q5_K_M"),
  "nvidia-busy": { info: { ...desktop, detected: { ...rtx4060Ti, vramUsed: 12 * GiB } }, ...ready(llama8B) },
  "nvidia-small-slow": { info: laptop, ...ready(llama8B) },
  "picked-4090-slow": { choice: picked("RTX 4090", 24), ram: 64 * GiB, ...ready(qwen, "Q4_K_M", 32768) },
  "apple-idle": { info: mac },
  "apple-yes": { info: mac, ...ready(llama8B) },
  "apple-slow": { choice: picked("M4 Pro", 24), ...ready(qwen, "Q3_K_M") },
  "apple-no": { choice: picked("M4 Pro", 24), ...ready(qwen) },
  "apple-step": { choice: picked("M3 Max", 36), ...ready(qwen) },
  "no-gpu": { info: { detected: null, others: [], ram: 32 * GiB } },
  gated: failed("google/gemma-3-27b-it-qat-q4_0-gguf", "gated"),
  offline: failed(qwen.repo, "offline"),
} satisfies Record<string, Partial<State>>;

export type FixtureName = keyof typeof states;

export const fixtures = Object.fromEntries(
  Object.entries(states).map(([name, state]) => [name, { ...base, ...state }]),
) as Record<FixtureName, State>;
