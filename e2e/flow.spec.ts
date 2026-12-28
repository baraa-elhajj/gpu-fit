import { expect, test, type Page } from "@playwright/test";
import { blockOutside, standInServer } from "./support.js";

// The whole check by keyboard, with reduced motion [7], then the motion itself.

test.beforeEach(async ({ page }) => blockOutside(page));

const answer = (page: Page) => page.locator("[aria-live]");
const link = (page: Page) => page.locator("[data-link]");
const focusRing = (page: Page) => page.evaluate(() => getComputedStyle(document.activeElement!).outlineWidth);

test("the whole flow works by keyboard", async ({ page }) => {
  const requests = await standInServer(page);
  await page.goto("/");

  // Nothing opens by itself: Tab to the model card, and Enter opens the search.
  const card = page.getByRole("button", { name: "Choose LLM model" });
  await expect(card).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(card).toBeFocused();
  expect(await focusRing(page)).toBe("3px");
  await page.keyboard.press("Enter");

  // Type, pick with the arrow keys and Enter: the pop-up closes, back to the card.
  const field = page.getByRole("combobox", { name: "Model name on Hugging Face" });
  await expect(field).toBeFocused();
  await page.keyboard.type("qwen3");
  await expect(page.getByRole("option", { name: /Qwen3-32B-GGUF/ })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(answer(page)).toHaveText("It runs, but slowly.5.8 GB spills into system RAM.");
  await expect(link(page)).toHaveAttribute("data-link", "slow");
  const modelCard = page.getByRole("button", { name: "Model: Qwen3 32B" });
  await expect(modelCard).toBeFocused();
  const afterLoad = requests.length;

  // The GPU chip, on the board, comes next.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "GPU: RTX 4060 Ti 16 GB, this computer" })).toBeFocused();
  expect(await focusRing(page)).toBe("3px");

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
  await expect(link(page)).toHaveAttribute("data-link", "yes");
  expect(await page.evaluate(() => getComputedStyle(document.activeElement!.closest("label")!).outlineWidth)).toBe("3px");

  // Context: Tab to the slider, then End for the longest.
  await page.keyboard.press("Tab");
  const slider = page.getByRole("slider", { name: "Context length" });
  await expect(slider).toBeFocused();
  await page.keyboard.press("End");
  await expect(slider).toHaveAttribute("aria-valuetext", /^40K tokens/);

  // Hardware: back to the GPU chip, open its pop-up, search, Enter.
  for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "GPU: RTX 4060 Ti 16 GB, this computer" })).toBeFocused();
  await page.keyboard.press("Enter");
  const gpuDialog = page.getByRole("dialog", { name: "Pick the hardware" });
  await expect(gpuDialog.getByRole("combobox", { name: "Search NVIDIA cards and Apple chips" })).toBeFocused();
  await page.keyboard.type("4090");
  await page.keyboard.press("Enter");
  await expect(gpuDialog).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Can the RTX 4090 24 GB run Qwen3 32B?");
  const gpu = page.getByRole("button", { name: "GPU: RTX 4090 24 GB" });
  await expect(gpu).toBeFocused();

  // Nothing after the model loaded asked the server for anything. [5]
  expect(requests.slice(afterLoad)).toEqual([]);

  // `/` opens the model search from anywhere, with the name in it, selected, and its results listed.
  // Escape closes it, and focus goes back where it was.
  await page.keyboard.press("/");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Qwen3 32B");
  expect(await field.evaluate((input: HTMLInputElement) => [input.selectionStart, input.selectionEnd])).toEqual([0, 9]);
  await expect(page.getByRole("option", { name: /Qwen3-32B-GGUF/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(field).toBeHidden();
  await expect(gpu).toBeFocused();

  // With reduced motion nothing moved.
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test("the pop-ups close with Escape, their close button or a click on the dimmed page; the wire shows the verdict", async ({ page }) => {
  await standInServer(page);
  await page.goto("/?repo=unsloth/Qwen3-32B-GGUF");
  await expect(link(page)).toHaveAttribute("data-link", "slow");

  // The wire runs from the model card's bottom edge down into the GPU chip's top pins.
  const card = page.getByRole("button", { name: "Model: Qwen3 32B" });
  const gpu = page.getByRole("button", { name: "GPU: RTX 4060 Ti 16 GB, this computer" });
  const [cardBox, gpuBox, wireBox] = [(await card.boundingBox())!, (await gpu.boundingBox())!, (await link(page).boundingBox())!];
  expect(Math.abs(wireBox.y - (cardBox.y + cardBox.height))).toBeLessThan(16);
  expect(Math.abs(wireBox.y + wireBox.height - gpuBox.y)).toBeLessThan(16);
  expect(wireBox.x).toBeGreaterThan(gpuBox.x);
  expect(wireBox.x + wireBox.width).toBeLessThan(gpuBox.x + gpuBox.width);

  // A smaller GPU and less RAM: the wire snaps. The GPU pop-up has no RAM field: that's on the board.
  await gpu.click();
  const gpuDialog = page.getByRole("dialog", { name: "Pick the hardware" });
  await expect(gpuDialog.getByRole("combobox")).toBeFocused();
  await expect(gpuDialog.getByRole("spinbutton")).toHaveCount(0);
  await page.keyboard.type("3060 8");
  await page.keyboard.press("Enter");
  await expect(gpuDialog).toBeHidden();
  await page.getByRole("button", { name: "System RAM, 32 GB" }).click();
  await expect(page.getByRole("spinbutton", { name: "System RAM in GB" })).toBeFocused();
  await page.keyboard.type("8");
  await page.keyboard.press("Enter");
  await expect(link(page)).toHaveAttribute("data-link", "no");
  await expect(answer(page)).toContainText("No, it won't fit.");

  const modelDialog = page.getByRole("dialog", { name: "Pick a model" });
  await card.click();
  await expect(modelDialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(modelDialog).toBeHidden();
  await expect(card).toBeFocused();
  await card.click();
  await modelDialog.getByRole("button", { name: "Close" }).click();
  await expect(modelDialog).toBeHidden();
  await card.click();
  await page.mouse.click(5, 5);
  await expect(modelDialog).toBeHidden();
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
  await expect(answer(page)).toHaveText("");
  // Back online, picking the model again checks it.
  offline = false;
  await page.getByRole("button", { name: "Model: Qwen3 32B" }).click();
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
  await page.getByRole("button", { name: "GPU: RTX 4060 Ti 16 GB, this computer" }).click();
  await expect(page.getByRole("combobox", { name: "Search NVIDIA cards and Apple chips" })).toBeFocused();
  await page.keyboard.type("m4 pro 48");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Can the M4 Pro 48 GB run Qwen3 32B?");
  await expect(page.getByRole("button", { name: /^System RAM/ })).toHaveCount(0);
});

test("buttons show the pointer cursor", async ({ page }) => {
  await standInServer(page);
  await page.goto("/?repo=unsloth/Qwen3-32B-GGUF");
  await expect(answer(page)).toContainText("It runs, but slowly.");
  for (const name of ["All 26 versions", "Model: Qwen3 32B", "GPU: RTX 4060 Ti 16 GB, this computer", "System RAM, 32 GB"]) {
    await expect(page.getByRole("button", { name })).toHaveCSS("cursor", "pointer");
  }
});

test("a board with room to spare moves a quarter of it right and down, its card with it; the legend sits on the context panel", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/?fixture=nvidia-small-slow");
  const board = (await page.getByRole("img").boundingBox())!;
  const card = (await page.getByRole("button", { name: "Model: Meta Llama 3.1 8B Instruct" }).boundingBox())!;
  const legend = (await page.locator("dl").boundingBox())!;
  const window = page.viewportSize()!;
  // Across: of the room between the page's 56px margins, a quarter before the board, the rest after it.
  const left = board.x - 56;
  const right = window.width - 56 - (board.x + board.width);
  expect(left).toBeGreaterThan(100);
  expect(Math.abs(3 * left - right)).toBeLessThan(6);
  expect(Math.abs(card.x - board.x)).toBeLessThan(2);
  // Down: the card moves from the 44px margin as far as the board does, and three times that is left
  // under the board, above the 20px gap before the controls.
  const down = card.y - 44;
  expect(down).toBeGreaterThan(20);
  expect(Math.abs(3 * down - (legend.y - 20 - (board.y + board.height)))).toBeLessThan(6);
  // On a page with no room to spare nothing moves.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?fixture=nvidia-yes");
  expect((await page.getByRole("button", { name: "Model: Meta Llama 3.1 8B Instruct" }).boundingBox())!.y).toBeLessThan(46);

  // The legend: right on top of the context panel, its text lined up with the panel's.
  const below = (await page.locator("dl").boundingBox())!;
  const context = (await page.getByRole("region", { name: "Context length" }).boundingBox())!;
  expect(below.y + below.height).toBeLessThanOrEqual(context.y);
  expect(context.y - (below.y + below.height)).toBeLessThan(24);
  expect(Math.abs(below.x - context.x)).toBeLessThan(2);
  expect(Math.abs(below.width - context.width)).toBeLessThan(2);
});

test("while a model is read, a small line next to its card says so; before that, no answer at all", async ({ page }) => {
  await page.goto("/?fixture=idle");
  await expect(page.getByRole("button", { name: "Choose LLM model" })).toBeVisible();
  await expect(answer(page)).toHaveText("");

  await page.goto("/?fixture=reading");
  const line = answer(page);
  await expect(line).toHaveText("Reading the model...");
  const card = (await page.getByRole("button", { name: "Model: Qwen3 32B" }).boundingBox())!;
  const box = (await line.boundingBox())!;
  expect(box.x).toBeGreaterThan(card.x + card.width);
  expect(box.y).toBeGreaterThan(card.y);
  expect(box.y + box.height).toBeLessThan(card.y + card.height);
  expect(await line.locator("p").evaluate((p) => getComputedStyle(p).fontSize)).toBe("18px");
});

test.describe("motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("a model fills its chips in order, the color spreads, the wire draws in, and Slow's chevrons loop", async ({ page }) => {
    await standInServer(page);
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Choose LLM model" })).toBeVisible();
    await page.keyboard.press("/");
    await expect(page.getByRole("combobox", { name: "Model name on Hugging Face" })).toBeFocused();
    await page.keyboard.type("qwen3");
    await expect(page.getByRole("option", { name: /Qwen3-32B-GGUF/ })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(answer(page)).toContainText("It runs, but slowly.");
    const running = () =>
      page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName ?? (a.effect as KeyframeEffect).pseudoElement));
    const names = await running();
    const count = (all: unknown[], name: string) => all.filter((n) => n === name).length;
    // 15 chips of VRAM and 6 of RAM, each with its share of the 500 ms.
    expect(count(names, "chip-fill")).toBe(21);
    expect(names).toContain("::view-transition-new(root)");
    expect(count(names, "chevron")).toBe(3);
    // The wire's 7 lines draw in, then their signals show and crawl toward the GPU.
    expect(count(names, "link-draw")).toBe(7);
    expect(count(names, "link-late")).toBe(1);
    expect(count(names, "link-flow")).toBe(7);
    // Half a second later the fill and the drawing are done; the chevrons and signals keep going.
    await page.waitForTimeout(700);
    const still = await running();
    expect([count(still, "chevron"), count(still, "link-flow"), still.length]).toEqual([3, 7, 10]);
  });

  test("reading a header sweeps the chips, and the answer's dots appear one by one", async ({ page }) => {
    await standInServer(page);
    await page.route("**/api/model*", () => {}); // never answers
    await page.goto("/?repo=unsloth/Qwen3-32B-GGUF");
    await expect(answer(page)).toHaveText(/^Reading the model\.\.\./);
    const names = await page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName));
    // The wire's dashes march toward the GPU too, one animation a line.
    expect(names.sort()).toEqual(["dots", ...Array(7).fill("link-march"), "sweep"]);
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

  test("the wire draws in on Yes, its signals crawl on Slow, and on No it snaps apart", async ({ page }) => {
    await page.goto("/?fixture=nvidia-yes");
    const lines = link(page).locator("line[pathLength]");
    await expect(lines).toHaveCount(7);
    expect(await lines.first().evaluate((line) => getComputedStyle(line).animationName)).toBe("link-draw");
    const flow = () => link(page).locator("g[stroke-dasharray] line").first().evaluate((line) => getComputedStyle(line).animationDuration);
    expect(await flow()).toBe("0.8s");

    await page.goto("/?fixture=nvidia-slow");
    expect(await flow()).toBe("3.6s");

    // The two halves start together and spring apart.
    await page.goto("/?fixture=nvidia-no");
    const halves = link(page).locator(":scope > g");
    await expect(halves).toHaveCount(2);
    expect(await halves.evaluateAll((gs) => gs.map((g) => getComputedStyle(g).animationName))).toEqual(["link-snap", "link-snap"]);
  });
});
