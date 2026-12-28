import { expect, test } from "@playwright/test";
import { blockOutside, standInServer } from "./support.js";
import { textProblems } from "./text-check.js";

// Every screen state from the dev fixtures at the PRD's two sizes: no clipped or overlapping text.
// The screenshots land in test-results/screens. The PRD names idle, Yes (Apple), Slow and No (NVIDIA);
// the other states are checked too.

const FIXTURES = [
  "idle", "reading", "nvidia-yes", "nvidia-slow", "nvidia-no", "nvidia-busy", "nvidia-small-slow", "picked-4090-slow",
  "apple-idle", "apple-yes", "apple-slow", "apple-no", "apple-step", "no-gpu", "gated", "offline",
];
const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

test.beforeEach(async ({ page }) => blockOutside(page));

test("the list covers every fixture", async ({ page }) => {
  await page.goto("/?fixture");
  await expect(page.getByRole("link", { name: "idle", exact: true })).toBeVisible();
  const listed = await page.getByRole("link").allTextContents();
  expect(listed.toSorted()).toEqual(FIXTURES.toSorted());
});

for (const viewport of SIZES) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    for (const fixture of FIXTURES) {
      test(fixture, async ({ page }) => {
        await page.goto(`/?fixture=${fixture}`);
        await page.evaluate(() => document.fonts.ready);
        await expect(page.locator("main")).toBeVisible();
        if (fixture !== "no-gpu") await expect(page.getByRole("img")).toBeVisible();
        await page.screenshot({ path: `test-results/screens/${fixture}-${viewport.width}x${viewport.height}.png`, fullPage: true });
        expect(await page.evaluate(textProblems)).toEqual([]);
      });
    }

    // The GPU chip's and the model card's pop-ups, over the page.
    for (const [button, dialog, file] of [
      [/^GPU: /, "Pick the hardware", "gpu-pop-up"],
      [/^Model: /, "Pick a model", "model-pop-up"],
    ] as const) {
      test(file, async ({ page }) => {
        await standInServer(page);
        await page.goto("/?fixture=nvidia-slow");
        await page.evaluate(() => document.fonts.ready);
        await page.getByRole("button", { name: button }).click();
        await expect(page.getByRole("dialog", { name: dialog })).toBeVisible();
        await expect(page.getByRole("option").first()).toBeVisible();
        await page.screenshot({ path: `test-results/screens/${file}-${viewport.width}x${viewport.height}.png` });
        expect(await page.evaluate(textProblems)).toEqual([]);
      });
    }
  });
}
