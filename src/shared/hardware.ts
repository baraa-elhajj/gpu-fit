import { GiB } from "./units.js";

/** "NVIDIA GeForce RTX 4090" becomes "RTX 4090", "Apple M4 Pro" becomes "M4 Pro". */
export function displayName(name: string): string {
  return ["NVIDIA ", "GeForce ", "Apple "].reduce((rest, word) => rest.replaceAll(word, ""), name).trim();
}

/**
 * A picked Mac has no live GPU limit, so estimate it: 2/3 of memory up to 32 GB, 3/4 above.
 * Never use this for the detected Mac: its limit changes with the macOS version.
 */
export function estimateAppleGpuLimit(memory: number): number {
  return memory <= 32 * GiB ? (memory * 2) / 3 : (memory * 3) / 4;
}
