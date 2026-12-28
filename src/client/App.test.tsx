// @vitest-environment happy-dom
// @vitest-environment-options {"url": "http://127.0.0.1:4747/"}
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { gpuOptions } from "../shared/gpus.js";
import type { HardwareInfo, Model, SearchResult } from "../shared/types.js";
import { GiB } from "../shared/units.js";
import { App } from "./App.js";
import llama8B from "./preview/models/bartowski--Meta-Llama-3.1-8B-Instruct-GGUF.json";
import qwen from "./preview/models/unsloth--Qwen3-32B-GGUF.json";

// The app against a stand-in server: our own /api answers, from the acceptance table's data.

const desktop: HardwareInfo = {
  detected: { kind: "nvidia", name: "RTX 4060 Ti", source: "detected", vram: 16 * GiB, vramUsed: 0.6 * GiB, ram: 32 * GiB },
  others: [],
  ram: 32 * GiB,
};
const results: SearchResult[] = [
  { repo: "unsloth/Qwen3-32B-GGUF", downloads: 1_234_567, gated: false },
  { repo: "google/gemma-3-27b-it-qat-q4_0-gguf", downloads: 45_000, gated: true },
];
const models: Record<string, Model> = { [qwen.repo]: qwen as Model, [llama8B.repo]: llama8B as Model };

let requests: string[];
let hardware: HardwareInfo;
let modelAnswer: (repo: string) => Response;

const words = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  requests = [];
  hardware = desktop;
  modelAnswer = (repo) => (models[repo] ? json(models[repo]) : json({ error: "no_gguf" }, 404));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), location.href);
      requests.push(url.pathname);
      switch (url.pathname) {
        case "/api/hardware":
          return json(hardware);
        case "/api/gpus":
          return json(gpuOptions());
        case "/api/search":
          // Like Hugging Face: every word of the query is somewhere in the repo's id.
          return json(results.filter((r) => words(url.searchParams.get("q")!).every((word) => r.repo.toLowerCase().includes(word))));
        case "/api/model":
          return modelAnswer(url.searchParams.get("repo")!);
      }
      return json({ error: "not found" }, 404);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

function start(search = "") {
  history.replaceState(null, "", `/${search}`);
  render(<App />);
}

const answer = () => document.querySelector("[aria-live]") as HTMLElement;
/** The page's heading, for screen readers: the question the board answers. */
const question = () => screen.getByRole("heading", { level: 1 }).textContent;
/** The warning or error dialog, once it's open. */
const alertDialog = () => screen.findByRole("alertdialog");

/** Clicks the model card and waits for the search field in the pop-up it opens. */
async function openModelSearch(user: ReturnType<typeof userEvent.setup>, card = "Choose LLM model") {
  await user.click(await screen.findByRole("button", { name: card }));
  const field = (await screen.findByRole("combobox", { name: "Model name on Hugging Face" })) as HTMLInputElement;
  await waitFor(() => expect(document.activeElement).toBe(field));
  return field;
}

async function pickQwen() {
  const user = userEvent.setup();
  start();
  await user.type(await openModelSearch(user), "qwen3");
  await screen.findByRole("option", { name: /Qwen3-32B-GGUF/ });
  await user.keyboard("{Enter}");
  await waitFor(() => expect(answer().textContent).toContain("It runs, but slowly."));
  return user;
}

describe("a check", () => {
  test("nothing opens by itself: the model card waits for a click", async () => {
    start();
    await screen.findByRole("button", { name: "Choose LLM model" });
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(question()).toBe("Can my RTX 4060 Ti 16 GB run a model?");
    expect(answer().textContent).toBe("");
  });

  test("picking a model gives the verdict at Q4_K_M and 8K, and the URL keeps it", async () => {
    await pickQwen();
    expect(answer().textContent).toContain("5.8 GB spills into system RAM.");
    expect(question()).toBe("Can my RTX 4060 Ti 16 GB run Qwen3 32B?");
    // The pop-up closed, and focus is back on the card, which shows the model.
    expect(screen.queryByRole("combobox")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Model: Qwen3 32B" })));
    expect((screen.getByRole("radio", { name: "Q4_K_M, 18.4 GB, slow" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole("slider", { name: "Context length" }).getAttribute("aria-valuetext")).toBe("8K tokens, 2.3 GB, slow");
    expect(location.search).toBe("?repo=unsloth/Qwen3-32B-GGUF&file=Q4_K_M&ctx=8K");
  });

  // Hardware too, through the GPU chip on the board: e2e/flow.spec.ts, since the board needs a real layout.
  test("changing quantization or context sends no request [5]", async () => {
    const user = await pickQwen();
    const before = requests.length;

    await user.click(screen.getByRole("radio", { name: /^Q2_K,/ }));
    expect(answer().textContent).toContain("Yes, it fits.");

    fireEvent.change(screen.getByRole("slider", { name: "Context length" }), { target: { value: "4" } });
    expect(answer().textContent).toContain("It runs, but slowly.");
    expect(location.search).toContain("file=Q2_K&ctx=32K");

    await user.click(screen.getByRole("button", { name: "All 26 versions" }));
    await user.click(screen.getByRole("radio", { name: /^IQ4_XS,/ }));

    expect(requests.slice(before)).toEqual([]);
  });

  test("a bookmark restores the check: RTX 4090 with 64 GB at 32K is slow by 3.8 GB", async () => {
    start("?gpu=RTX%204090&mem=24&ram=64&repo=unsloth/Qwen3-32B-GGUF&file=Q4_K_M&ctx=32K");
    await waitFor(() => expect(answer().textContent).toBe("It runs, but slowly.3.8 GB spills into system RAM."));
    expect(question()).toBe("Can the RTX 4090 24 GB run Qwen3 32B?");
    expect(screen.getByRole("button", { name: "Model: Qwen3 32B" }).textContent).toBe("ModelQwen3 32Bunsloth");
  });
});

describe("model search", () => {
  test("results show owner/name and downloads, and gated repos say Login needed", async () => {
    const user = userEvent.setup();
    start();
    await user.type(await openModelSearch(user), "gemma");
    const option = await screen.findByRole("option", { name: /gemma-3-27b/ });
    expect(option.textContent).toBe("google/gemma-3-27b-it-qat-q4_0-ggufLogin needed45K downloads");
  });

  test("lists nothing before 2 characters", async () => {
    const user = userEvent.setup();
    start();
    const field = await openModelSearch(user);
    expect(field.value).toBe("");
    screen.getByText("Search Hugging Face by name.", { selector: "dialog p" });
    await user.type(field, "q");
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(requests).not.toContain("/api/search");
    expect(screen.queryByRole("option")).toBeNull();
  });

  test("clicking the card keeps the model's name in the field, cursor at the end, and lists results", async () => {
    const user = await pickQwen();
    const card = screen.getByRole("button", { name: "Model: Qwen3 32B" });
    const field = await openModelSearch(user, "Model: Qwen3 32B");
    expect(field.value).toBe("Qwen3 32B");
    expect([field.selectionStart, field.selectionEnd]).toEqual([9, 9]);
    await screen.findByRole("option", { name: /Qwen3-32B-GGUF/ });
    // Escape closes it, and focus goes back to the card.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("combobox")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(card));
  });

  test("/ opens it from anywhere with the name selected, so typing replaces it", async () => {
    const user = await pickQwen();
    act(() => (document.activeElement as HTMLElement).blur());
    await user.keyboard("/");
    const field = (await screen.findByRole("combobox", { name: "Model name on Hugging Face" })) as HTMLInputElement;
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect([field.value, field.selectionStart, field.selectionEnd]).toEqual(["Qwen3 32B", 0, 9]);
    // Typing `/` in the field is just a slash.
    await user.keyboard("a/b");
    expect(field.value).toBe("a/b");
  });

  test("no results says so", async () => {
    const user = userEvent.setup();
    start();
    await user.type(await openModelSearch(user), "zzz");
    await screen.findByText('No GGUF models match "zzz". Try a shorter name.');
  });

  test.each([
    [404, { error: "no_gguf" }, "This repo has no GGUF files to check. Pick another one.", false],
    [403, { error: "gated" }, "This repo needs a Hugging Face login. Pick another upload of the same model, or set HF_TOKEN and restart.", false],
    [422, { error: "unsupported" }, "llama.cpp can't run this type of model yet.", false],
    [429, { error: "rate_limited", retryAfter: 55 }, "Hugging Face is limiting requests. Try again in 55 seconds.", false],
    [503, { error: "offline" }, "Can't reach Hugging Face. Check your connection.", true],
  ])("%i %o: the PRD's message in an error dialog, over the blue board", async (status, body, message, retry) => {
    modelAnswer = () => json(body, status);
    start("?repo=unsloth/Qwen3-32B-GGUF");
    const dialog = await alertDialog();
    expect(dialog.getAttribute("aria-labelledby") && document.getElementById(dialog.getAttribute("aria-labelledby")!)?.textContent).toBe("Can't check this model");
    expect(document.getElementById(dialog.getAttribute("aria-describedby")!)?.textContent).toBe(message);
    const buttons = within(dialog).getAllByRole("button").map((b) => b.textContent);
    expect(buttons).toEqual(retry ? ["Close", "Try again"] : ["OK"]);
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: retry ? "Try again" : "OK" }));
    expect(answer().textContent).toBe("");
    expect(document.querySelector("[style*='--color-mask']")?.getAttribute("style")).toContain("#1B3F8B");
    // Closed, it stays closed.
    fireEvent.click(within(dialog).getByRole("button", { name: retry ? "Close" : "OK" }));
    await waitFor(() => expect((dialog as HTMLDialogElement).open).toBe(false));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  test("offline offers Try again, which keeps the chosen file and context", async () => {
    modelAnswer = () => json({ error: "offline" }, 503);
    start("?repo=unsloth/Qwen3-32B-GGUF&file=Q8_0&ctx=32K");
    const dialog = await alertDialog();
    expect(dialog.textContent).toContain("Can't reach Hugging Face. Check your connection.");
    modelAnswer = (repo) => json(models[repo]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Try again" }));
    // Q8_0 at 32K needs 40.8 GB: past the 15 GB of VRAM it can use, within the 43 GB with RAM.
    await waitFor(() => expect(answer().textContent).toBe("It runs, but slowly.25.8 GB spills into system RAM."));
    expect(location.search).toBe("?repo=unsloth/Qwen3-32B-GGUF&file=Q8_0&ctx=32K");
  });
});

describe("hardware", () => {
  // The GPU chip's picker and System RAM are on the board, which needs a real layout: e2e/flow.spec.ts tests them.
  test("Yes on the detected card, but other apps hold the VRAM it needs", async () => {
    hardware = { ...desktop, detected: { ...desktop.detected!, vramUsed: 12 * GiB } as HardwareInfo["detected"] };
    start("?repo=bartowski/Meta-Llama-3.1-8B-Instruct-GGUF");
    await waitFor(() => expect(answer().textContent).toContain("Yes, it fits."));
    const dialog = await alertDialog();
    expect(dialog.textContent).toBe("VRAM in useOther apps are using 12.0 GB of VRAM. Close them first.OK");
    expect(answer().textContent).not.toContain("Other apps");
    // Once per model: a new file or context that's still too much doesn't bring it back.
    fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    fireEvent.change(screen.getByRole("slider", { name: "Context length" }), { target: { value: "2" } });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  test("hardware is read again when the window regains focus", async () => {
    start();
    await screen.findByRole("button", { name: "Choose LLM model" });
    const count = () => requests.filter((r) => r === "/api/hardware").length;
    expect(count()).toBe(1);
    act(() => void window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(count()).toBe(2));
  });

  test("with no GPU found, the picker opens with the message", async () => {
    hardware = { detected: null, others: [], ram: 32 * GiB };
    start();
    await screen.findByRole("dialog", { name: "Pick the hardware" });
    expect(question()).toBe("Can a GPU run a model?");
    const dialog = await alertDialog();
    expect(dialog.textContent).toBe("No GPU foundNo NVIDIA card or Apple Silicon chip found. Pick the hardware to check.OK");
    // OK puts focus back in the picker's search.
    fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    const search = screen.getByRole("combobox", { name: "Search NVIDIA cards and Apple chips" });
    await waitFor(() => expect(document.activeElement).toBe(search));
    const user = userEvent.setup();
    await user.type(search, "m4 pro 48");
    expect(within(screen.getByRole("listbox", { name: "Hardware" })).getAllByRole("option").map((o) => o.textContent)).toEqual(["M4 Pro48 GB"]);
    await user.keyboard("{Enter}");
    expect(question()).toBe("Can the M4 Pro 48 GB run a model?");
    expect(location.search).toBe("?gpu=M4%20Pro&mem=48");
  });
});
