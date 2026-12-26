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

/** The answer and the line under it, from the PRD's text table. */
export function answerText(hardware: Hardware, result: Verdict | "idle" | "reading"): { answer: string; detail: string } {
  if (result === "idle") return { answer: "Which model?", detail: "Search Hugging Face by name." };
  if (result === "reading") return { answer: "Reading the model.", detail: "Getting its file list and header from Hugging Face." };
  const apple = hardware.kind === "apple";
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

export function contextLabel(tokens: number): string {
  return `Context, ${formatTokens(tokens)} tokens`;
}
