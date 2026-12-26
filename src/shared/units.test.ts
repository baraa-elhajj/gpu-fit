import { expect, test } from "vitest";
import { formatGB, GiB, legendGB } from "./units.js";

test("GB is bytes / 1024^3 with one decimal", () => {
  expect(formatGB(19762150048)).toBe("18.4");
  expect(formatGB(16 * GiB)).toBe("16.0");
  expect(formatGB(0)).toBe("0.0");
});

test("the legend's context is need minus weights, so the parts add up", () => {
  // Rounded on their own, context is 2.3 GB and 18.4 + 2.3 doesn't match 20.8.
  expect(formatGB(2519486464)).toBe("2.3");
  expect(legendGB(19762150048, 2519486464)).toEqual({ weights: "18.4", context: "2.4", need: "20.8" });
});
