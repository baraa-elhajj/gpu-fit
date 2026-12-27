import { findNearestQuantType, GGMLFileQuantizationType } from "@huggingface/tasks";
import type { ModelFile } from "../shared/types.js";

const DEFAULT_QUANT = "Q4_K_M";

/** The versions shown without opening the full list, when a repo has more than 8. */
const COMMON_QUANTS = ["Q8_0", "Q6_K", "Q5_K_M", "Q4_K_M", "Q3_K_M", "Q2_K"];
const SHOW_ALL_UP_TO = 8;

/** Q4_K_M, else the nearest version `@huggingface/tasks` finds, else the smallest file. */
export function defaultFile(files: ModelFile[]): string | undefined {
  if (files.some((file) => file.label === DEFAULT_QUANT)) return DEFAULT_QUANT;
  const typed = files.flatMap((file) => {
    const type = quantType(file.label);
    return type === undefined ? [] : [{ file, type }];
  });
  const nearest = findNearestQuantType(GGMLFileQuantizationType.Q4_K_M, typed.map((t) => t.type));
  return typed.find((t) => t.type === nearest)?.file.label ?? files.at(-1)?.label;
}

/** The library's type for a label: "UD-Q4_K_XL" is Q4_K_XL. */
function quantType(label: string): GGMLFileQuantizationType | undefined {
  const type = (GGMLFileQuantizationType as unknown as Record<string, number>)[label.replace(/^UD-/, "")];
  return type === undefined ? undefined : (type as GGMLFileQuantizationType);
}

/** Up to 8 files, all of them. More, the common versions that are present plus the selected one. */
export function visibleFiles(files: ModelFile[], selected: string | undefined): ModelFile[] {
  if (files.length <= SHOW_ALL_UP_TO) return files;
  return files.filter((file) => COMMON_QUANTS.includes(file.label) || file.label === selected);
}
