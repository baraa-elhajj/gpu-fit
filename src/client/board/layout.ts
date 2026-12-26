import type { Hardware } from "../../shared/types.js";
import { GiB, OS_RESERVE, VRAM_MARGIN } from "../../shared/units.js";

export const ROWS = 4;
const MAX_COLUMNS = 12;
const UNITS = [0.5, 1, 2, 4, 8, 16, 32].map((gb) => gb * GiB);

/**
 * What one chip holds, as fractions of a chip, drawn top to bottom: weights, context,
 * empty space, then memory kept free. `capacity` is below 1 for a last chip that's only partly there.
 */
export type ChipFill = { weights: number; context: number; reserved: number; capacity: number };

export type Region = {
  kind: "vram" | "ram" | "pool";
  bytes: number;
  chips: ChipFill[];
  columns: number;
};

export type BoardLayout = {
  /** Bytes per chip. Every chip on screen stands for the same amount. */
  unit: number;
  /** NVIDIA: VRAM, then system RAM. Apple: one unified pool. */
  regions: Region[];
  /** What has nowhere to go, drawn as dashed chips past the board. */
  overflow: ChipFill[];
  /** Apple: where the GPU limit line goes, in chips from the start of the pool. */
  gpuLimitChips?: number;
  /** The last chip holding anything, where a new verdict color starts spreading. Region `regions.length` is the overflow. */
  lastFilled?: { region: number; chip: number };
};

/**
 * Lays out memory as chips: fill top to bottom, then the next column, weights first, then context.
 * Memory kept free sits at the end of its region and is never filled.
 */
export function boardLayout(hardware: Hardware, weights = 0, context = 0): BoardLayout {
  const specs = memoryRegions(hardware);
  const unit =
    UNITS.find((size) => specs.reduce((sum, spec) => sum + columnsFor(spec.bytes, size), 0) <= MAX_COLUMNS) ??
    UNITS.at(-1)!;
  const need = weights + context;

  // `start` is where each region's usable memory begins, counting usable memory across regions.
  let start = 0;
  const regions = specs.map(({ kind, bytes, reserved }) => {
    const usable = bytes - reserved;
    const chips = chipRanges(bytes, unit).map(([from, to]) => ({
      weights: overlap(from, to, Math.max(0, -start), Math.min(usable, weights - start)) / unit,
      context: overlap(from, to, Math.max(0, weights - start), Math.min(usable, need - start)) / unit,
      reserved: overlap(from, to, usable, bytes) / unit,
      capacity: (to - from) / unit,
    }));
    start += usable;
    return { kind, bytes, chips, columns: Math.ceil(chips.length / ROWS) };
  });

  const overflow = chipRanges(Math.max(0, need - start), unit).map(([from, to]) => ({
    weights: overlap(from, to, 0, weights - start) / unit,
    context: overlap(from, to, weights - start, need - start) / unit,
    reserved: 0,
    capacity: (to - from) / unit,
  }));

  const layout: BoardLayout = { unit, regions, overflow, lastFilled: lastFilled([...regions.map((r) => r.chips), overflow]) };
  if (hardware.kind === "apple") layout.gpuLimitChips = Math.min(hardware.gpuLimit, hardware.ram) / unit;
  return layout;
}

/** NVIDIA keeps the last 1 GB of VRAM and 4 GB of RAM free. Apple keeps free the pool past `all`. */
function memoryRegions(hardware: Hardware): { kind: Region["kind"]; bytes: number; reserved: number }[] {
  if (hardware.kind === "nvidia") {
    return [
      { kind: "vram", bytes: hardware.vram, reserved: Math.min(VRAM_MARGIN, hardware.vram) },
      { kind: "ram", bytes: hardware.ram, reserved: Math.min(OS_RESERVE, hardware.ram) },
    ];
  }
  const all = Math.max(hardware.gpuLimit, hardware.ram - OS_RESERVE);
  return [{ kind: "pool", bytes: hardware.ram, reserved: Math.max(0, hardware.ram - all) }];
}

/** Each chip's byte range within `bytes`. The last one is shorter when `bytes` isn't a whole number of chips. */
function chipRanges(bytes: number, unit: number): [number, number][] {
  // Hardware sizes in bytes rarely divide exactly, so ignore a sliver under a millionth of a chip.
  const count = Math.max(0, Math.ceil(bytes / unit - 1e-6));
  return Array.from({ length: count }, (_, i) => [i * unit, Math.min((i + 1) * unit, bytes)]);
}

function columnsFor(bytes: number, unit: number): number {
  return Math.ceil(chipRanges(bytes, unit).length / ROWS);
}

function overlap(from: number, to: number, start: number, end: number): number {
  return Math.max(0, Math.min(to, end) - Math.max(from, start));
}

function lastFilled(groups: ChipFill[][]): BoardLayout["lastFilled"] {
  for (let region = groups.length - 1; region >= 0; region--) {
    const chips = groups[region]!;
    for (let chip = chips.length - 1; chip >= 0; chip--) {
      if (chips[chip]!.weights + chips[chip]!.context > 0) return { region, chip };
    }
  }
  return undefined;
}
