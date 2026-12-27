import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { gpuOptions } from "../src/shared/gpus.js";
import type { HardwareInfo, Model, SearchResult } from "../src/shared/types.js";
import { GiB } from "../src/shared/units.js";

/** Only this computer: anything else, Hugging Face included, is aborted. */
export async function blockOutside(page: Page) {
  await page.route(
    (url) => !["127.0.0.1", "localhost"].includes(url.hostname),
    (route) => route.abort(),
  );
}

function savedModel(file: string): Model {
  return JSON.parse(readFileSync(new URL(`../src/client/preview/models/${file}.json`, import.meta.url), "utf8")) as Model;
}

const models = [savedModel("unsloth--Qwen3-32B-GGUF"), savedModel("bartowski--Meta-Llama-3.1-8B-Instruct-GGUF")];

export const desktop: HardwareInfo = {
  detected: { kind: "nvidia", name: "RTX 4060 Ti", source: "detected", vram: 16 * GiB, vramUsed: 0.6 * GiB, ram: 32 * GiB },
  others: [],
  ram: 32 * GiB,
};

const results: SearchResult[] = models.map((model, i) => ({ repo: model.repo, downloads: 1_000_000 - i, gated: false }));

/** Stands in for our server with the acceptance table's data, and counts the requests it answers. */
export async function standInServer(page: Page) {
  const requests: string[] = [];
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    requests.push(url.pathname);
    switch (url.pathname) {
      case "/api/hardware":
        return route.fulfill({ json: desktop });
      case "/api/gpus":
        return route.fulfill({ json: gpuOptions() });
      case "/api/search": {
        // Like Hugging Face: every word of the query is somewhere in the repo's id.
        const words = url.searchParams.get("q")!.toLowerCase().split(/\s+/).filter(Boolean);
        return route.fulfill({ json: results.filter((r) => words.every((word) => r.repo.toLowerCase().includes(word))) });
      }
      case "/api/model": {
        const model = models.find((m) => m.repo === url.searchParams.get("repo"));
        return model ? route.fulfill({ json: model }) : route.fulfill({ status: 404, json: { error: "no_gguf" } });
      }
    }
    return route.fulfill({ status: 404, json: { error: "not found" } });
  });
  return requests;
}
