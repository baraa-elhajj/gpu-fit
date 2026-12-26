import { expect, test } from "vitest";
import { contextStops, defaultContext, formatTokens } from "./context.js";

test("stops double from 2K up to the model's maximum", () => {
  expect(contextStops(131072).map(formatTokens)).toEqual(["2K", "4K", "8K", "16K", "32K", "64K", "128K"]);
});

test("a maximum between stops is added as the last stop", () => {
  expect(contextStops(40960).map(formatTokens)).toEqual(["2K", "4K", "8K", "16K", "32K", "40K"]);
});

test("a maximum under 2K is the only stop", () => {
  expect(contextStops(1024)).toEqual([1024]);
});

test("the default is 8K, or the maximum if lower", () => {
  expect(defaultContext(40960)).toBe(8192);
  expect(defaultContext(4096)).toBe(4096);
});

test("tokens read as K and M", () => {
  expect(formatTokens(8192)).toBe("8K");
  expect(formatTokens(1048576)).toBe("1M");
  expect(formatTokens(1000)).toBe("1000");
});
