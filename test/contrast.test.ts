import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { STATES } from "../src/client/theme.js";

const css = readFileSync(new URL("../src/client/styles.css", import.meta.url), "utf8");

// Text contrast with the PRD's tokens: at least 6:1, never below 4.5:1 (WCAG's formula).

type Rgb = [number, number, number];

function token(name: string): string {
  const value = new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, "i").exec(css)?.[1];
  if (!value) throw new Error(`No --color-${name} in styles.css`);
  return value;
}

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const channel = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
/** A color at `alpha` over a background, as Tailwind's `/70` opacity modifiers draw it. */
const over = (color: Rgb, alpha: number, background: Rgb): Rgb => color.map((c, i) => c * alpha + background[i]! * (1 - alpha)) as Rgb;

function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const white = rgb("#ffffff");
const chip = rgb(token("chip"));
const well = rgb(token("well"));

describe("text contrast", () => {
  // Page text, and the model field's placeholder: it's full silk, told apart by its lighter
  // weight, because at 70% it fell to 4.1:1 on the green board.
  test.each(Object.entries(STATES))("silk on mask, %s: at least 6:1", (_, colors) => {
    expect(contrast(rgb(colors.silk), rgb(colors.mask))).toBeGreaterThanOrEqual(6);
  });

  test("white on chip (GPU name, control panels) and on well (inputs, the chosen version): at least 6:1", () => {
    expect(contrast(white, chip)).toBeGreaterThanOrEqual(6);
    expect(contrast(white, well)).toBeGreaterThanOrEqual(6);
  });

  // The quieter text in the controls, by the opacity classes they use.
  test.each([
    ["white/60 on chip: the GPU picker's section headings", over(white, 0.6, chip), chip],
    ["white/70 on chip: sizes, downloads", over(white, 0.7, chip), chip],
    ["white/70 on well: the chosen version's size, placeholders", over(white, 0.7, well), well],
    ["white/70 on the highlighted row (white/12 over chip)", over(white, 0.7, over(white, 0.12, chip)), over(white, 0.12, chip)],
    ["white/75 on an empty panel (chip/35 over the idle mask)", over(white, 0.75, over(chip, 0.35, rgb(STATES.idle.mask))), over(chip, 0.35, rgb(STATES.idle.mask))],
  ])("%s: at least 6:1", (_, text, background) => {
    expect(contrast(text, background)).toBeGreaterThanOrEqual(6);
  });

  test("verdict marks on chip are told apart from it (3:1 for shapes)", () => {
    for (const mark of ["mark-yes", "mark-slow", "mark-no"]) expect(contrast(rgb(token(mark)), chip)).toBeGreaterThanOrEqual(3);
  });

  test("styles.css starts on the idle board, as theme.ts has it", () => {
    for (const name of ["mask", "trace", "silk", "metal"] as const) expect(token(name).toLowerCase()).toBe(STATES.idle[name].toLowerCase());
  });
});
