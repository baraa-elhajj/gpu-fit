import { expect, test, type Page } from "@playwright/test";
import { blockOutside, standInServer } from "./support.js";

// The whole check by keyboard, with reduced motion [7], then the motion itself.

test.beforeEach(async ({ page }) => blockOutside(page));

const answer = (page: Page) => page.locator("[aria-live]");
const focusRing = (page: Page) => page.evaluate(() => getComputedStyle(document.activeElement!).outlineWidth);

test("the whole flow works by keyboard", async ({ page }) => {
  const requests = await standInServer(page);
  await page.goto("/");

  // The model field starts focused: type, pick with the arrow keys and Enter.
  const field = page.getByRole("combobox", { name: "Model name on Hugging Face" });
  await expect(field).toBeFocused();
  await page.keyboard.type("qwen3");
  await expect(page.getByRole("option", { name: /Qwen3-32B-GGUF/ })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(answer(page)).toHaveText("It runs, but slowly.5.8 GB spills into system RAM.");
  const modelButton = page.getByRole("button", { name: "Qwen3 32B" });
  await expect(modelButton).toBeFocused();
  expect(await focusRing(page)).toBe("3px");
  const afterLoad = requests.length;

  // System RAM, on the board: Tab to it, Enter opens its field with the size selected, Enter applies.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "System RAM, 32 GB" })).toBeFocused();
  expect(await focusRing(page)).toBe("3px");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("spinbutton", { name: "System RAM in GB" })).toBeFocused();
  await page.keyboard.type("64");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "System RAM, 64 GB" })).toBeFocused();
  await expect(page).toHaveURL(/\?ram=64&/);

  // Quantization: Tab past "All 26 versions" into the radio group, then arrow keys.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "All 26 versions" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("radio", { name: /^Q4_K_M,/ })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Q2_K, 11.5 GB, fits" })).toBeChecked();
  await expect(answer(page)).toContainText("Yes, it fits.");
  expect(await page.evaluate(() => getComputedStyle(document.activeElement!.closest("label")!).outlineWidth)).toBe("3px");

  // Context: Tab to the slider, then End for the longest.
  await page.keyboard.press("Tab");
  const slider = page.getByRole("slider", { name: "Context length" });
  await expect(slider).toBeFocused();
  await page.keyboard.press("End");
  await expect(slider).toHaveAttribute("aria-valuetext", /^40K tokens/);

  // Hardware: back to the GPU's name, open the picker, search, Enter.
  for (let i = 0; i < 5; i++) await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "RTX 4060 Ti 16 GB" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("combobox", { name: "Search NVIDIA cards and Apple chips" })).toBeFocused();
  await page.keyboard.type("4090");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Can the RTX 4090 24 GB run Qwen3 32B?");
  await expect(page.getByRole("button", { name: "RTX 4090 24 GB" })).toBeFocused();

  // Nothing after the model loaded asked the server for anything. [5]
  expect(requests.slice(afterLoad)).toEqual([]);

  // `/` goes back to the model field from anywhere, with the name in it and the results open.
  // Escape closes the results, then returns to the name.
  await page.keyboard.press("/");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Qwen3 32B");
  await expect(page.getByRole("option", { name: /Qwen3-32B-GGUF/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(modelButton).toBeFocused();

  // With reduced motion nothing moved.
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test("errors and warnings open a dialog in the middle of the window, and close by keyboard", async ({ page }) => {
  await standInServer(page);
  let offline = true;
  await page.route("**/api/model*", (route) => (offline ? route.fulfill({ status: 503, json: { error: "offline" } }) : route.fallback()));
  await page.goto("/?repo=unsloth/Qwen3-32B-GGUF");
  const dialog = page.getByRole("alertdialog", { name: "Can't check this model" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleDescription("Can't reach Hugging Face. Check your connection.");
  const box = (await dialog.boundingBox())!;
  const window = page.viewportSize()!;
  expect(Math.abs(box.x + box.width / 2 - window.width / 2)).toBeLessThan(2);
  expect(Math.abs(box.y + box.height / 2 - window.height / 2)).toBeLessThan(2);
  await expect(page.getByRole("button", { name: "Try again" })).toBeFocused();
  // Escape closes it, and the page shows the idle answer.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(answer(page)).toHaveText("Which model?Search Hugging Face by name.");
  // Back online, picking the model again checks it.
  offline = false;
  await page.getByRole("button", { name: "Qwen3 32B" }).click();
  await page.getByRole("option", { name: /Qwen3-32B-GGUF/ }).click();
  await expect(answer(page)).toContainText("It runs, but slowly.");
});

test("hovering a chip says what one chip holds, and on a hatched chip what hatching means", async ({ page }) => {
  await standInServer(page);
  await page.goto("/?repo=unsloth/Qwen3-32B-GGUF");
  await expect(answer(page)).toContainText("It runs, but slowly.");
  await expect(page.getByText("Hatched chips stay free.")).toHaveCount(0);
  const tip = page.getByRole("tooltip");

  const chip = page.locator("[data-chip]:not([data-hatched])").first();
  await chip.hover();
  await expect(tip).toHaveText("1 chip = 1 GB");
  // Above the chip, centered on it.
  const [chipBox, tipBox] = [(await chip.boundingBox())!, (await tip.boundingBox())!];
  expect(tipBox.y + tipBox.height).toBeLessThanOrEqual(chipBox.y);
  expect(Math.abs(tipBox.x + tipBox.width / 2 - (chipBox.x + chipBox.width / 2))).toBeLessThan(2);

  // The right-most hatched chip: the end of RAM, near the window's right edge.
  const hatched = page.locator("[data-hatched]");
  const lefts = await hatched.evaluateAll((chips) => chips.map((c) => c.getBoundingClientRect().left));
  await hatched.nth(lefts.indexOf(Math.max(...lefts))).hover();
  await expect(tip).toHaveText("1 chip = 1 GBHatched chips stay free.");
  // It stays inside the window.
  const right = (await tip.boundingBox())!;
  expect(right.x + right.width).toBeLessThanOrEqual(page.viewportSize()!.width - 8);

  await page.mouse.move(5, 5);
  await expect(tip).toBeHidden();
});

test("System RAM is edited on its label on the board, for this computer's card too", async ({ page }) => {
  await standInServer(page);
  await page.goto("/?repo=unsloth/Qwen3-32B-GGUF");
  await expect(answer(page)).toContainText("It runs, but slowly.");
  // The label is on the board, over the RAM module on its right.
  const label = (await page.getByRole("button", { name: "System RAM, 32 GB" }).boundingBox())!;
  const board = (await page.getByRole("img").boundingBox())!;
  expect(label.x).toBeGreaterThan(board.x + board.width / 2);
  expect(label.y).toBeLessThan(board.y + 40);

  const field = page.getByRole("spinbutton", { name: "System RAM in GB" });
  await page.getByRole("button", { name: "System RAM, 32 GB" }).click();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("32");
  // 15 GB of VRAM and 4 GB of RAM it can use: short of the 20.8 GB Qwen3 32B needs.
  await field.fill("8");
  await field.press("Enter");
  await expect(answer(page)).toHaveText("No, it won't fit.Short by 1.8 GB, even with system RAM.");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Can my RTX 4060 Ti 16 GB run Qwen3 32B?");
  await expect(page).toHaveURL(/\?ram=8&repo=/);

  // Escape leaves it as it was.
  await page.getByRole("button", { name: "System RAM, 8 GB" }).click();
  await field.fill("64");
  await field.press("Escape");
  await expect(page.getByRole("button", { name: "System RAM, 8 GB" })).toBeFocused();

  // Clicking away applies it, and this computer's own amount goes back to it.
  await page.getByRole("button", { name: "System RAM, 8 GB" }).click();
  await field.fill("32");
  await page.mouse.click(5, 5);
  await expect(answer(page)).toContainText("It runs, but slowly.");
  await expect(page).toHaveURL(/\?repo=unsloth\/Qwen3-32B-GGUF&file=Q4_K_M&ctx=8K$/);

  // An Apple chip's memory is the chip's: nothing to edit.
  await page.getByRole("button", { name: "RTX 4060 Ti 16 GB" }).click();
  await page.keyboard.type("m4 pro 48");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Can the M4 Pro 48 GB run Qwen3 32B?");
  await expect(page.getByRole("button", { name: /^System RAM/ })).toHaveCount(0);
});

test("buttons show the pointer cursor", async ({ page }) => {
  await standInServer(page);
  await page.goto("/?repo=unsloth/Qwen3-32B-GGUF");
  await expect(answer(page)).toContainText("It runs, but slowly.");
  for (const name of ["All 26 versions", "Qwen3 32B", "RTX 4060 Ti 16 GB", "System RAM, 32 GB"]) {
    await expect(page.getByRole("button", { name })).toHaveCSS("cursor", "pointer");
  }
});

test.describe("motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("a model fills its chips in order, the color spreads, and Slow's chevrons loop", async ({ page }) => {
    await standInServer(page);
    await page.goto("/");
    await page.keyboard.type("qwen3");
    await expect(page.getByRole("option", { name: /Qwen3-32B-GGUF/ })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(answer(page)).toContainText("It runs, but slowly.");
    const running = () =>
      page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName ?? (a.effect as KeyframeEffect).pseudoElement));
    const names = await running();
    // 15 chips of VRAM and 6 of RAM, each with its share of the 500 ms.
    expect(names.filter((n) => n === "chip-fill")).toHaveLength(21);
    expect(names).toContain("::view-transition-new(root)");
    expect(names.filter((n) => n === "chevron")).toHaveLength(3);
    // Half a second later the fill is done; the chevrons keep going.
    await page.waitForTimeout(700);
    expect(await running()).toEqual(["chevron", "chevron", "chevron"]);
  });

  test("reading a header sweeps the chips, and the answer's dots appear one by one", async ({ page }) => {
    await standInServer(page);
    await page.route("**/api/model*", () => {}); // never answers
    await page.goto("/?repo=unsloth/Qwen3-32B-GGUF");
    await expect(answer(page)).toHaveText(/^Reading the model\.\.\./);
    const names = await page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName));
    expect(names.sort()).toEqual(["dots", "sweep"]);
    // How much of "..." shows at each quarter of the 1.6 s loop: none, one dot, two, all three.
    const shown = await page.evaluate(() => {
      const dots = document.getAnimations().find((a) => (a as CSSAnimation).animationName === "dots")!;
      const span = (dots.effect as KeyframeEffect).target as HTMLElement;
      dots.pause();
      return [200, 600, 1000, 1400].map((time) => {
        dots.currentTime = time;
        const right = getComputedStyle(span).clipPath.match(/inset\(\S+ (\S+)/)?.[1];
        return right === undefined || right === "0px" ? 3 : Math.round(3 - (3 * parseFloat(right)) / 100);
      });
    });
    expect(shown).toEqual([0, 1, 2, 3]);
  });
});
