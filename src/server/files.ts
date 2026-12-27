import { parseGGUFQuantLabel } from "@huggingface/tasks";
import type { ModelFile } from "../shared/types.js";

/** One entry of Hugging Face's `/tree/main?recursive=true` answer. */
export type TreeEntry = { type: string; path: string; size: number };

const SPLIT = /-(\d{5})-of-\d{5}\.gguf$/i;
const SKIPPED = /mmproj|imatrix/i;
/**
 * Files that ride along with a model but aren't one, by a word in their path: a vocabulary, a LoRA
 * adapter, an MTP head, or a draft model for speculative decoding. A word, so whole folders such as
 * `MTP/` count, and "Flora" doesn't.
 */
const HELPER = /(?:^|[/._-])(?:vocab|lora|adapter|mtp|dflash|dspark|draft)(?=[/._-]|$)/i;
/** The PRD's fallback for names `parseGGUFQuantLabel` misses, such as Q4_K_L. */
const QUANT = /(?:UD-)?I?Q\d[A-Z0-9_]*|BF16|F(?:16|32)|MXFP4/gi;

/**
 * The repo's GGUF files, split files merged with their sizes added up, largest first. Drops vision
 * projectors (`mmproj`), importance matrices (`imatrix`) and helper files (see `HELPER`), unless every
 * file is a helper's: then the repo is one, such as a draft model's, and they all stay.
 */
export function ggufFiles(tree: TreeEntry[]): ModelFile[] {
  const gguf = tree.filter((entry) => entry.type === "file" && /\.gguf$/i.test(entry.path) && !SKIPPED.test(entry.path));
  const models = gguf.filter((entry) => !HELPER.test(entry.path));
  const groups = new Map<string, { path: string; part: number; bytes: number }>();
  for (const entry of models.length ? models : gguf) {
    const split = SPLIT.exec(entry.path);
    const stem = split ? entry.path.slice(0, split.index) : entry.path.replace(/\.gguf$/i, "");
    const part = split ? Number(split[1]) : 1;
    const group = groups.get(stem);
    if (!group) {
      groups.set(stem, { path: entry.path, part, bytes: entry.size });
      continue;
    }
    group.bytes += entry.size;
    if (part < group.part) Object.assign(group, { path: entry.path, part });
  }

  const labels = uniqueLabels([...groups.keys()]);
  return [...groups.values()]
    .map(({ path, bytes }, i) => ({ label: labels[i]!, path, bytes }))
    .sort((a, b) => b.bytes - a.bytes || a.label.localeCompare(b.label));
}

/**
 * A label per file stem (path without `.gguf` and split suffix): `parseGGUFQuantLabel`, then the
 * PRD's regex, then the file name. Labels must be unique, and the library gives Q4_0_4_4, Q4_0_4_8
 * and Q4_0_8_8 all as Q4_0, so labels that collide use the regex, then the file name, then the stem.
 */
function uniqueLabels(stems: string[]): string[] {
  const names = stems.map((stem) => stem.slice(stem.lastIndexOf("/") + 1));
  const fromRegex = names.map((name) => name.match(QUANT)?.at(-1)?.toUpperCase());

  let labels = names.map((name, i) => parseGGUFQuantLabel(name) ?? fromRegex[i] ?? name);
  labels = relabelCollisions(labels, (i) => fromRegex[i] ?? names[i]!);
  labels = relabelCollisions(labels, (i) => names[i]!);
  return relabelCollisions(labels, (i) => stems[i]!);
}

function relabelCollisions(labels: string[], fallback: (index: number) => string): string[] {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return labels.map((label, i) => (counts.get(label)! > 1 ? fallback(i) : label));
}
