import { expect, test } from "vitest";
import { displayName, estimateAppleGpuLimit } from "./hardware.js";
import { GiB } from "./units.js";

test("drops NVIDIA, GeForce and Apple from names", () => {
  expect(displayName("NVIDIA GeForce RTX 4060 Ti")).toBe("RTX 4060 Ti");
  expect(displayName("NVIDIA RTX A6000")).toBe("RTX A6000");
  expect(displayName("Apple M4 Pro")).toBe("M4 Pro");
});

test("a picked Mac's GPU limit is 2/3 of memory up to 32 GB, 3/4 above", () => {
  expect(estimateAppleGpuLimit(24 * GiB)).toBe(16 * GiB);
  expect(estimateAppleGpuLimit(32 * GiB)).toBeCloseTo((64 / 3) * GiB);
  expect(estimateAppleGpuLimit(64 * GiB)).toBe(48 * GiB);
});
