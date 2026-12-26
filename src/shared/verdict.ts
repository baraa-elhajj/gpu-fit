import type { Hardware } from "./types.js";
import { OS_RESERVE, VRAM_MARGIN } from "./units.js";

export type Verdict = {
  /** Weights plus context memory. */
  need: number;
  /** What the GPU can hold. */
  gpu: number;
  /** What the GPU and system RAM can hold together. */
  all: number;
} & ({ answer: "yes"; spare: number } | { answer: "slow"; over: number } | { answer: "no"; short: number });

/** Whether a model fits. Pure, so the browser can run it for every option. All values in bytes. */
export function verdict(hardware: Hardware, weights: number, contextMemory: number): Verdict {
  const need = weights + contextMemory;
  const ramLeft = hardware.ram - OS_RESERVE;
  const gpu = hardware.kind === "nvidia" ? hardware.vram - VRAM_MARGIN : hardware.gpuLimit;
  const all = hardware.kind === "nvidia" ? gpu + Math.max(0, ramLeft) : Math.max(gpu, ramLeft);

  if (need <= gpu) return { answer: "yes", need, gpu, all, spare: gpu - need };
  if (need <= all) return { answer: "slow", need, gpu, all, over: need - gpu };
  return { answer: "no", need, gpu, all, short: need - all };
}
