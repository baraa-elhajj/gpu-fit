import { formatTokens } from "../shared/context.js";
import type { Hardware } from "../shared/types.js";
import { formatGB, GiB } from "../shared/units.js";
import type { Verdict } from "../shared/verdict.js";

/** A hardware size for labels: "16" for 16 GB, "13" for 12.99 GB, "4.5" for 4.5 GB. */
export function formatMemory(bytes: number): string {
  return String(Math.round((bytes / GiB) * 10) / 10);
}

/** "RTX 4060 Ti 16 GB", "M4 Pro 24 GB". */
export function hardwareLabel(hardware: Hardware): string {
  return `${hardware.name} ${formatMemory(hardware.kind === "nvidia" ? hardware.vram : hardware.ram)} GB`;
}

/**
 * The page's heading, for screen readers only: the board and the model card show the rest.
 * "my" for detected hardware, "the" for picked.
 */
export function questionText(hardware: Hardware | undefined, model: string | undefined): string {
  const gpu = hardware ? `${hardware.source === "detected" ? "my" : "the"} ${hardwareLabel(hardware)}` : "a GPU";
  return `Can ${gpu} run ${model ?? "a model"}?`;
}

export const CHOOSE_MODEL = "Choose LLM model";

/** The pop-ups' titles: the GPU chip's and the model card's. */
export const PICKER_TITLES = { hardware: "Pick the hardware", model: "Pick a model" } as const;

/** The answer and the line under it, from the PRD's text table. None before a model is picked. */
export function answerText(hardware: Hardware | undefined, result: Verdict | "idle" | "reading"): { answer: string; detail: string } {
  if (result === "idle") return { answer: "", detail: "" };
  // Screen shows it small, next to the model card, with the dots after it appearing one by one.
  if (result === "reading") return { answer: "Reading the model", detail: "" };
  const apple = hardware?.kind === "apple";
  switch (result.answer) {
    case "yes":
      return {
        answer: "Yes, it fits.",
        detail: apple ? `${formatGB(result.spare)} GB to spare under the GPU limit.` : `${formatGB(result.spare)} GB of VRAM to spare.`,
      };
    case "slow":
      return {
        answer: "It runs, but slowly.",
        detail: apple ? `${formatGB(result.over)} GB over the GPU limit.` : `${formatGB(result.over)} GB spills into system RAM.`,
      };
    case "no":
      return {
        answer: "No, it won't fit.",
        detail: apple ? `Short by ${formatGB(result.short)} GB.` : `Short by ${formatGB(result.short)} GB, even with system RAM.`,
      };
  }
}

/** The tooltip over a chip: what one chip stands for, and on a hatched chip what hatching means. */
export function chipTip(unit: number, hatched: boolean): string[] {
  return [`1 chip = ${formatMemory(unit)} GB`, ...(hatched ? ["Hatched chips stay free."] : [])];
}

export function contextLabel(tokens: number): string {
  return `Context, ${formatTokens(tokens)} tokens`;
}

/** How each verdict reads in a mark's label: "Q4_K_M, 18.4 GB, slow". */
export const VERDICT_WORDS = { yes: "fits", slow: "slow", no: "won't fit" } as const;

export const NO_GPU = "No NVIDIA card or Apple Silicon chip found. Pick the hardware to check.";

/** The titles of the warning and error dialogs; their messages are the PRD's. */
export const ALERT_TITLES = { noGpu: "No GPU found", failure: "Can't check this model", busy: "VRAM in use" } as const;

export function noResults(q: string): string {
  return `No GGUF models match "${q}". Try a shorter name.`;
}

/** The PRD's message for a model that couldn't be read. */
export function failureMessage(code: string, retryAfter?: number): string {
  switch (code) {
    case "no_gguf":
      return "This repo has no GGUF files to check. Pick another one.";
    case "gated":
      return "This repo needs a Hugging Face login. Pick another upload of the same model, or set HF_TOKEN and restart.";
    case "unsupported":
      return "llama.cpp can't run this type of model yet.";
    case "rate_limited":
      return `Hugging Face is limiting requests. Try again in ${retryAfter ?? 60} seconds.`;
    case "offline":
      return "Can't reach Hugging Face. Check your connection.";
    default:
      return "Something went wrong reading this repo. Try again.";
  }
}

/** Yes on the detected card, but other apps hold VRAM the model needs. */
export function vramBusy(used: number): string {
  return `Other apps are using ${formatGB(used)} GB of VRAM. Close them first.`;
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

/** 9663173 becomes "9.7M". */
export function formatDownloads(downloads: number): string {
  return compact.format(downloads);
}
