export const GiB = 1024 ** 3;

/** VRAM that llama.cpp keeps free by default. */
export const VRAM_MARGIN = GiB;

/** System RAM left for the operating system. */
export const OS_RESERVE = 4 * GiB;

/**
 * Bytes as shown: bytes / 1024^3 with one decimal, labeled GB, because VRAM is sold that way.
 * Hugging Face shows decimal GB, so its sizes read about 7% higher.
 */
export function formatGB(bytes: number): string {
  return (tenths(bytes) / 10).toFixed(1);
}

/** The legend's numbers, rounded so displayed weights + context always equal displayed need. */
export function legendGB(weights: number, contextMemory: number): { weights: string; context: string; need: string } {
  const weightsTenths = tenths(weights);
  const needTenths = tenths(weights + contextMemory);
  return {
    weights: (weightsTenths / 10).toFixed(1),
    context: ((needTenths - weightsTenths) / 10).toFixed(1),
    need: (needTenths / 10).toFixed(1),
  };
}

function tenths(bytes: number): number {
  return Math.round((bytes / GiB) * 10);
}
