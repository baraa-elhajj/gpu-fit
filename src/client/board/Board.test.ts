import { describe, expect, test } from "vitest";
import { estimateAppleGpuLimit } from "../../shared/hardware.js";
import type { AppleHardware, Hardware } from "../../shared/types.js";
import { GiB } from "../../shared/units.js";
import { boardGeometry, limitSpot } from "./Board.js";
import { boardLayout } from "./layout.js";

const mac = (name: string, gb: number): AppleHardware => ({ kind: "apple", name, source: "picked", ram: gb * GiB, gpuLimit: estimateAppleGpuLimit(gb * GiB) });
const m4Pro = mac("M4 Pro", 24);
const rtx4060Ti: Hardware = { kind: "nvidia", name: "RTX 4060 Ti", source: "detected", vram: 16 * GiB, vramUsed: 0, ram: 32 * GiB };

// The GPU and the room for its traces, then 78 units a column less the last gap.
const width = (columns: number) => 176 + 72 + columns * 78 - 12;

describe("small screens", () => {
  test("an Apple pool wraps into bands of at most six columns, as narrow as NVIDIA's board", () => {
    const geometry = boardGeometry(m4Pro, boardLayout(m4Pro), true);
    expect(geometry.kind === "apple" && geometry.memory.columns).toBe(6);
    expect(geometry.width).toBe(width(6));
    expect(geometry.width).toBeLessThanOrEqual(boardGeometry(rtx4060Ti, boardLayout(rtx4060Ti), true).width + 50);
  });

  test("bands are balanced: 9 columns are 5 and 4", () => {
    const m3Max = mac("M3 Max", 36);
    expect(boardLayout(m3Max).regions[0]!.columns).toBe(9);
    const geometry = boardGeometry(m3Max, boardLayout(m3Max), true);
    expect(geometry.kind === "apple" && geometry.memory.columns).toBe(5);
  });

  test("wide screens keep one row of columns", () => {
    const geometry = boardGeometry(m4Pro, boardLayout(m4Pro));
    expect(geometry.kind === "apple" && geometry.memory.columns).toBe(12);
    expect(geometry.width).toBe(width(12));
  });

  test("the gap between bands only widens when the GPU limit's label sits there", () => {
    // 24 GB: the limit is at 32 of 48 chips, in the second band, so its label is under the board.
    const m4 = boardGeometry(m4Pro, boardLayout(m4Pro), true);
    // 4 rows of 66 with 12 between, then the gap.
    expect(m4.kind === "apple" && m4.memory.bandStep).toBe(300 + 28);
    // A limit after the first band's last column leaves its label between the bands.
    const between: AppleHardware = { ...m4Pro, gpuLimit: 12 * GiB };
    const geometry = boardGeometry(between, boardLayout(between), true);
    expect(geometry.kind === "apple" && geometry.memory.bandStep).toBe(300 + 56);
  });

  test("what doesn't fit goes under the pool, and the board is only as tall as it needs", () => {
    const layout = boardLayout(m4Pro, 19762150048, 2519486464);
    expect(layout.overflow).toHaveLength(2);
    const geometry = boardGeometry(m4Pro, layout, true);
    expect(geometry.overflow.x).toBe(176 + 72);
    expect(geometry.overflow.y).toBeGreaterThan(60 + 300 + 28 + 300);
    expect(geometry.height).toBe(geometry.overflow.y + 2 * 78 - 12 + 4);
  });
});

describe("GPU limit line", () => {
  test("in the band and column gap it falls in", () => {
    // 32 chips of 4 rows is 8 full columns: with 6 a band, after the second band's second column.
    expect(limitSpot(32, 6)).toEqual({ band: 1, column: 2, rest: 0 });
    // 27 chips: 6 full columns and 3 chips into the next one.
    expect(limitSpot(27, 5)).toEqual({ band: 1, column: 1, rest: 3 });
  });

  test("between two bands it closes the first", () => {
    expect(limitSpot(24, 6)).toEqual({ band: 0, column: 6, rest: 0 });
  });

  test("a pool that doesn't wrap keeps it in one band, even at the very end", () => {
    expect(limitSpot(48, 12)).toEqual({ band: 0, column: 12, rest: 0 });
    expect(limitSpot(32, Infinity)).toEqual({ band: 0, column: 8, rest: 0 });
  });
});
