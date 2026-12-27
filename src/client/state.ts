import { defaultContext, formatTokens } from "../shared/context.js";
import { estimateAppleGpuLimit } from "../shared/hardware.js";
import type { GpuOption, Hardware, HardwareInfo, Model } from "../shared/types.js";
import { verdict } from "../shared/verdict.js";
import { GiB } from "../shared/units.js";
import type { RequestFailure } from "./api.js";
import { defaultFile } from "./choices.js";
import { formatMemory } from "./copy.js";
import type { BoardState } from "./theme.js";

/** This computer's card (0 is the main one, then the others), or one picked from the list. */
export type HardwareChoice = { kind: "this"; index: number } | { kind: "picked"; name: string; memory: number };

export type ModelState =
  | { status: "none" }
  | { status: "reading"; repo: string }
  | { status: "ready"; model: Model }
  | { status: "failed"; repo: string; failure: RequestFailure };

export type State = {
  info?: HardwareInfo;
  gpus?: GpuOption[];
  choice: HardwareChoice;
  /** System RAM for NVIDIA cards, this computer's or picked ones; this computer's own when unset. */
  ram?: number;
  model: ModelState;
  /** The chosen file's label, e.g. "Q4_K_M". */
  file?: string;
  /** The chosen context length in tokens. */
  context?: number;
};

export type Action =
  | { type: "hardwareLoaded"; info: HardwareInfo }
  | { type: "gpusLoaded"; gpus: GpuOption[] }
  | { type: "chooseHardware"; choice: HardwareChoice }
  /** No `ram` goes back to this computer's own. */
  | { type: "setRam"; ram?: number }
  | { type: "readModel"; repo: string }
  | { type: "modelLoaded"; model: Model }
  | { type: "modelFailed"; repo: string; failure: RequestFailure }
  | { type: "chooseFile"; file: string }
  | { type: "chooseContext"; context: number };

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "hardwareLoaded":
      return { ...state, info: action.info };
    case "gpusLoaded":
      return { ...state, gpus: action.gpus };
    case "chooseHardware":
      return { ...state, choice: action.choice };
    case "setRam":
      return { ...state, ram: action.ram };
    case "readModel": {
      // A new model starts from the defaults; reading the same one again (Try again) keeps the choices.
      const same = modelRepo(state) === action.repo;
      return { ...state, model: { status: "reading", repo: action.repo }, file: same ? state.file : undefined, context: same ? state.context : undefined };
    }
    case "modelLoaded": {
      if (state.model.status !== "reading" || state.model.repo !== action.model.repo) return state;
      const { files, context } = action.model;
      // Keep a file and context from the URL when the model has them.
      const file = files.some((f) => f.label === state.file) ? state.file : defaultFile(files);
      const tokens = context.some((c) => c.tokens === state.context)
        ? state.context
        : defaultContext(context.at(-1)?.tokens ?? 0);
      return { ...state, model: { status: "ready", model: action.model }, file, context: tokens };
    }
    case "modelFailed":
      if (state.model.status !== "reading" || state.model.repo !== action.repo) return state;
      return { ...state, model: { status: "failed", repo: action.repo, failure: action.failure } };
    case "chooseFile":
      return { ...state, file: action.file };
    case "chooseContext":
      return { ...state, context: action.context };
  }
}

/** The repo being read, checked or that failed, if any. */
export function modelRepo(state: State): string | undefined {
  const { model } = state;
  return model.status === "none" ? undefined : model.status === "ready" ? model.model.repo : model.repo;
}

/** This computer's cards: the main one first. */
export function thisComputer(info: HardwareInfo): Hardware[] {
  return [info.detected, ...info.others].filter((card) => card !== null);
}

/**
 * Whether there's enough to draw the page: this computer's hardware, and the GPU list when
 * the URL names a picked card.
 */
export function isLoaded(state: State): boolean {
  return state.info !== undefined && (state.choice.kind === "this" || state.gpus !== undefined);
}

/** The hardware the verdict is for: undefined until it has loaded, or when no GPU was found and none is picked. */
export function chosenHardware(state: State): Hardware | undefined {
  const { info, gpus, choice } = state;
  if (!info) return undefined;
  const cards = thisComputer(info);
  if (choice.kind === "this") {
    const card = cards[choice.index] ?? cards[0];
    // Its RAM can be changed too, to see what more or less would do. Apple's memory is the chip's.
    return card?.kind === "nvidia" && state.ram !== undefined ? { ...card, ram: state.ram } : card;
  }
  const option = gpus?.find((gpu) => gpu.name === choice.name);
  // A card the list doesn't have, say from an edited URL, falls back to this computer.
  if (!option) return gpus ? cards[0] : undefined;
  if (option.kind === "apple") {
    return { kind: "apple", name: option.name, source: "picked", ram: choice.memory, gpuLimit: estimateAppleGpuLimit(choice.memory) };
  }
  return { kind: "nvidia", name: option.name, source: "picked", vram: choice.memory, ram: state.ram ?? info.ram };
}

/** The model, file and context the verdict is for, once the model has loaded. */
export function chosenCheck(state: State) {
  if (state.model.status !== "ready") return undefined;
  const { model } = state.model;
  const file = model.files.find((f) => f.label === state.file);
  const context = model.context.find((c) => c.tokens === state.context);
  return file && context ? { model, file, context } : undefined;
}

/** The board's color: the verdict, or idle (blue) while there's nothing to check. */
export function boardStateOf(state: State): BoardState {
  const hardware = chosenHardware(state);
  const check = chosenCheck(state);
  return hardware && check ? verdict(hardware, check.file.bytes, check.context.bytes).answer : "idle";
}

// The URL keeps a check, so reload and bookmarks restore it:
// ?gpu=RTX%204090&mem=24&ram=64&repo=unsloth/Qwen3-32B-GGUF&file=Q4_K_M&ctx=8K
// No `gpu` means this computer's main card; `gpu=this:1` is its second card.

export function stateFromUrl(search: string): State {
  const params = new URLSearchParams(search);
  const repo = params.get("repo") ?? undefined;
  const ram = parseGB(params.get("ram"));
  return {
    choice: choiceFromParams(params),
    ...(ram === undefined ? {} : { ram }),
    model: repo ? { status: "reading", repo } : { status: "none" },
    file: (repo && params.get("file")) || undefined,
    context: repo ? parseTokens(params.get("ctx")) : undefined,
  };
}

export function urlFromState(state: State): string {
  const params = new URLSearchParams();
  const { choice } = state;
  if (choice.kind === "this" && choice.index > 0) params.set("gpu", `this:${choice.index}`);
  if (choice.kind === "picked") {
    params.set("gpu", choice.name);
    params.set("mem", formatMemory(choice.memory));
  }
  if (state.ram !== undefined) params.set("ram", formatMemory(state.ram));
  const repo = modelRepo(state);
  if (repo) {
    params.set("repo", repo);
    if (state.file) params.set("file", state.file);
    if (state.context) params.set("ctx", formatTokens(state.context));
  }
  const query = params.toString().replaceAll("%2F", "/").replaceAll("+", "%20");
  return query ? `?${query}` : "";
}

function choiceFromParams(params: URLSearchParams): HardwareChoice {
  const gpu = params.get("gpu");
  if (!gpu) return { kind: "this", index: 0 };
  const thisIndex = /^this:(\d+)$/.exec(gpu)?.[1];
  if (thisIndex) return { kind: "this", index: Number(thisIndex) };
  const memory = parseGB(params.get("mem"));
  return memory === undefined ? { kind: "this", index: 0 } : { kind: "picked", name: gpu, memory };
}

function parseGB(value: string | null): number | undefined {
  const gb = Number(value);
  return value && Number.isFinite(gb) && gb > 0 ? gb * GiB : undefined;
}

/** "8K" is 8192, "1M" is 1048576, "4096" is 4096. */
function parseTokens(value: string | null): number | undefined {
  const match = /^(\d+)([KM]?)$/i.exec(value ?? "");
  if (!match) return undefined;
  return Number(match[1]) * { "": 1, K: 1024, M: 1024 ** 2 }[match[2]!.toUpperCase() as "" | "K" | "M"];
}
