import { readFileSync } from "node:fs";
import type { TreeEntry } from "../../src/server/files.js";

function saved<T>(name: string): T {
  return JSON.parse(readFileSync(new URL(`hf/${name}.json`, import.meta.url), "utf8"));
}

/** A saved `/api/models/{repo}/tree/main?recursive=true` answer. */
export function savedTree(repo: string): TreeEntry[] {
  return saved(`tree-${repo.replace("/", "--")}`);
}

/** A saved `/api/models?search=…&filter=gguf&…` answer. */
export function savedSearch(name: "qwen3" | "gemma-3-google"): { id: string; downloads: number; gated: false | string }[] {
  return saved(`search-${name}`);
}
