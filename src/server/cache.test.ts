import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import type { Model } from "../shared/types.js";
import { createModelStore } from "./cache.js";
import { ApiFailure } from "./errors.js";

const HOUR = 60 * 60 * 1000;
const model: Model = { repo: "o/r", name: "r", files: [{ label: "Q4_K_M", path: "r-Q4_K_M.gguf", bytes: 1 }], context: [] };

let dir: string;
let clock: number;
const now = () => clock;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "gpu-fit-cache-"));
  clock = Date.UTC(2026, 0, 1);
});

test("a model read in the last 24 hours comes from disk", async () => {
  const load = vi.fn(async () => model);
  await createModelStore({ dir, load, now }).get("o/r");
  clock += 23 * HOUR;
  // A new store, as after a restart, so this can only come from disk.
  expect(await createModelStore({ dir, load, now }).get("o/r")).toEqual(model);
  expect(load).toHaveBeenCalledOnce();
});

test("after 24 hours it's read again", async () => {
  const load = vi.fn(async () => model);
  const store = createModelStore({ dir, load, now });
  await store.get("o/r");
  clock += 25 * HOUR;
  await store.get("o/r");
  expect(load).toHaveBeenCalledTimes(2);
});

test("offline, an older entry is served", async () => {
  await createModelStore({ dir, load: async () => model, now }).get("o/r");
  clock += 30 * 24 * HOUR;
  const offline = createModelStore({ dir, load: async () => Promise.reject(new ApiFailure("offline")), now });
  expect(await offline.get("o/r")).toEqual(model);
});

test("offline with nothing cached is offline", async () => {
  const offline = createModelStore({ dir, load: async () => Promise.reject(new ApiFailure("offline")), now });
  await expect(offline.get("o/r")).rejects.toMatchObject({ code: "offline" });
});

test("other failures aren't hidden by an older entry", async () => {
  await createModelStore({ dir, load: async () => model, now }).get("o/r");
  clock += 25 * HOUR;
  const gated = createModelStore({ dir, load: async () => Promise.reject(new ApiFailure("gated")), now });
  await expect(gated.get("o/r")).rejects.toMatchObject({ code: "gated" });
});

test("requests for a repo being read share that read", async () => {
  const load = vi.fn(async () => model);
  const store = createModelStore({ dir, load, now });
  await Promise.all([store.get("o/r"), store.get("o/r")]);
  expect(load).toHaveBeenCalledOnce();
});

test("an unreadable entry is read again from Hugging Face", async () => {
  mkdirSync(join(dir, "models"));
  writeFileSync(join(dir, "models", "o--r.json"), "{ not json");
  const load = vi.fn(async () => model);
  expect(await createModelStore({ dir, load, now }).get("o/r")).toEqual(model);
  expect(load).toHaveBeenCalledOnce();
});
