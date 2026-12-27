import { describe, expect, test } from "vitest";
import type { HardwareInfo, Model } from "../shared/types.js";
import { GiB } from "../shared/units.js";
import { RequestFailure } from "./api.js";
import { chosenHardware, reducer, stateFromUrl, urlFromState, type State } from "./state.js";

const info: HardwareInfo = {
  detected: { kind: "nvidia", name: "RTX 4060 Ti", source: "detected", vram: 16 * GiB, vramUsed: GiB, ram: 32 * GiB },
  others: [{ kind: "nvidia", name: "RTX 3060", source: "detected", vram: 12 * GiB, vramUsed: 0, ram: 32 * GiB }],
  ram: 32 * GiB,
};
const gpus = [
  { kind: "nvidia" as const, name: "RTX 4090", memory: [24 * GiB], aliases: [] },
  { kind: "apple" as const, name: "M4 Pro", memory: [24 * GiB, 48 * GiB, 64 * GiB], aliases: [] },
];
const qwen: Model = {
  repo: "unsloth/Qwen3-32B-GGUF",
  name: "Qwen3 32B",
  files: [
    { label: "Q8_0", path: "Qwen3-32B-Q8_0.gguf", bytes: 34817719968 },
    { label: "Q4_K_M", path: "Qwen3-32B-Q4_K_M.gguf", bytes: 19762150048 },
  ],
  context: [2048, 4096, 8192, 16384, 32768, 40960].map((tokens) => ({ tokens, bytes: tokens * 307_000 })),
};

describe("URL", () => {
  test("a picked card, its RAM and a check survive a round trip", () => {
    const url = "?gpu=RTX%204090&mem=24&ram=64&repo=unsloth/Qwen3-32B-GGUF&file=Q4_K_M&ctx=32K";
    const state = stateFromUrl(url);
    expect(state).toEqual({
      choice: { kind: "picked", name: "RTX 4090", memory: 24 * GiB },
      ram: 64 * GiB,
      model: { status: "reading", repo: "unsloth/Qwen3-32B-GGUF" },
      file: "Q4_K_M",
      context: 32768,
    });
    expect(urlFromState(state)).toBe(url);
  });

  test("no gpu is this computer's main card, and an empty URL is an empty check", () => {
    expect(stateFromUrl("")).toEqual({ choice: { kind: "this", index: 0 }, model: { status: "none" }, file: undefined, context: undefined });
    expect(urlFromState(stateFromUrl(""))).toBe("");
    expect(stateFromUrl("?gpu=this:1").choice).toEqual({ kind: "this", index: 1 });
  });

  test("a picked card without a size falls back to this computer", () => {
    expect(stateFromUrl("?gpu=RTX%204090").choice).toEqual({ kind: "this", index: 0 });
  });
});

describe("hardware", () => {
  const base = { ...stateFromUrl(""), info, gpus };

  test("this computer's cards", () => {
    expect(chosenHardware(base)?.name).toBe("RTX 4060 Ti");
    expect(chosenHardware({ ...base, choice: { kind: "this", index: 1 } })?.name).toBe("RTX 3060");
  });

  test("a picked NVIDIA card gets this computer's RAM unless it's changed", () => {
    const picked: State = { ...base, choice: { kind: "picked", name: "RTX 4090", memory: 24 * GiB } };
    expect(chosenHardware(picked)).toEqual({ kind: "nvidia", name: "RTX 4090", source: "picked", vram: 24 * GiB, ram: 32 * GiB });
    expect(chosenHardware(reducer(picked, { type: "setRam", ram: 64 * GiB }))).toMatchObject({ ram: 64 * GiB });
  });

  test("the RAM setting applies to this computer's NVIDIA cards too, and the URL keeps it", () => {
    const withRam = reducer(base, { type: "setRam", ram: 64 * GiB });
    expect(chosenHardware(withRam)).toEqual({ ...info.detected, ram: 64 * GiB });
    expect(urlFromState(withRam)).toBe("?ram=64");
    expect(stateFromUrl("?ram=64").ram).toBe(64 * GiB);
    // No RAM goes back to this computer's own.
    expect(chosenHardware(reducer(withRam, { type: "setRam" }))?.ram).toBe(32 * GiB);
    expect(urlFromState(reducer(withRam, { type: "setRam" }))).toBe("");
  });

  test("an Apple chip's memory is its own: the RAM setting doesn't change it", () => {
    const withRam = reducer(base, { type: "setRam", ram: 64 * GiB });
    const picked: State = { ...withRam, choice: { kind: "picked", name: "M4 Pro", memory: 24 * GiB } };
    expect(chosenHardware(picked)?.ram).toBe(24 * GiB);
    const detected: State = {
      ...withRam,
      info: { detected: { kind: "apple", name: "M4 Pro", source: "detected", ram: 48 * GiB, gpuLimit: 36 * GiB }, others: [], ram: 48 * GiB },
    };
    expect(chosenHardware(detected)?.ram).toBe(48 * GiB);
  });

  test("a card the list doesn't have falls back to this computer", () => {
    expect(chosenHardware({ ...base, choice: { kind: "picked", name: "RTX 9999", memory: 8 * GiB } })?.name).toBe("RTX 4060 Ti");
  });

  test("a picked Mac's GPU limit is estimated from its memory", () => {
    const mac: State = { ...base, choice: { kind: "picked", name: "M4 Pro", memory: 24 * GiB } };
    expect(chosenHardware(mac)).toEqual({ kind: "apple", name: "M4 Pro", source: "picked", ram: 24 * GiB, gpuLimit: 16 * GiB });
  });
});

describe("loading a model", () => {
  test("starts from Q4_K_M and 8K", () => {
    const state = reducer(reducer(stateFromUrl(""), { type: "readModel", repo: qwen.repo }), { type: "modelLoaded", model: qwen });
    expect(state).toMatchObject({ model: { status: "ready" }, file: "Q4_K_M", context: 8192 });
  });

  test("keeps a file and context from the URL when the model has them", () => {
    const fromUrl = stateFromUrl(`?repo=${qwen.repo}&file=Q8_0&ctx=32K`);
    expect(reducer(fromUrl, { type: "modelLoaded", model: qwen })).toMatchObject({ file: "Q8_0", context: 32768 });
    const stale = stateFromUrl(`?repo=${qwen.repo}&file=Q9_X&ctx=3K`);
    expect(reducer(stale, { type: "modelLoaded", model: qwen })).toMatchObject({ file: "Q4_K_M", context: 8192 });
  });

  test("an answer for a repo no longer being read is ignored", () => {
    const reading = reducer(stateFromUrl(""), { type: "readModel", repo: "other/Model-GGUF" });
    expect(reducer(reading, { type: "modelLoaded", model: qwen })).toBe(reading);
    expect(reducer(reading, { type: "modelFailed", repo: qwen.repo, failure: new RequestFailure("gated") })).toBe(reading);
  });

  test("picking another model forgets the last file and context", () => {
    const loaded = reducer(stateFromUrl(`?repo=${qwen.repo}`), { type: "modelLoaded", model: qwen });
    expect(reducer(loaded, { type: "readModel", repo: "other/Model-GGUF" })).toMatchObject({ file: undefined, context: undefined });
  });

  test("trying the same model again keeps them", () => {
    const failed = reducer(stateFromUrl(`?repo=${qwen.repo}&file=Q8_0&ctx=32K`), {
      type: "modelFailed",
      repo: qwen.repo,
      failure: new RequestFailure("offline"),
    });
    expect(reducer(failed, { type: "readModel", repo: qwen.repo })).toMatchObject({ file: "Q8_0", context: 32768 });
  });
});
