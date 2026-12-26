import { SKUS } from "@huggingface/tasks";
import { displayName } from "../shared/hardware.js";
import type { GpuOption } from "../shared/types.js";
import { GiB } from "../shared/units.js";

type Spec = { memory?: number[]; aliases?: string[] };

/** The GPU picker's lists: every NVIDIA card, then every Apple Silicon chip. Sizes in `SKUS` are GB. */
export function gpuOptions(): GpuOption[] {
  return [
    ...options("nvidia", SKUS.GPU.NVIDIA),
    ...options("apple", SKUS["Apple Silicon"]["-"]),
  ];
}

function options(kind: GpuOption["kind"], specs: Record<string, Spec>): GpuOption[] {
  return Object.entries(specs)
    .filter(([, spec]) => spec.memory?.length)
    .map(([name, spec]) => ({
      kind,
      name: displayName(name),
      memory: spec.memory!.map((gb) => gb * GiB),
      aliases: spec.aliases ?? [],
    }));
}
