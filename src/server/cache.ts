import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Model } from "../shared/types.js";
import { ApiFailure } from "./errors.js";
import { loadModel } from "./model.js";

const MAX_AGE = 24 * 60 * 60 * 1000;

/**
 * Bump when `Model` changes shape, or what goes into it, so old entries are read again. 2: helper
 * files (vocabularies, LoRA adapters, MTP heads, draft models) are no longer versions or the context's source.
 * 3: llama.cpp measures context for models whose pre-tokenizer it doesn't know (Qwen4), instead of a formula.
 */
const FORMAT = 3;

type Entry = { format: number; savedAt: number; model: Model };

export type ModelStore = { get(repo: string): Promise<Model> };

/** This user's cache folder for the app, outside the repo. */
export function defaultCacheDir(): string {
  const home = homedir();
  if (process.platform === "win32") return join(process.env.LOCALAPPDATA || join(home, "AppData", "Local"), "gpu-fit", "Cache");
  if (process.platform === "darwin") return join(home, "Library", "Caches", "gpu-fit");
  return join(process.env.XDG_CACHE_HOME || join(home, ".cache"), "gpu-fit");
}

/**
 * Models read from Hugging Face, kept on disk for 24 hours. When Hugging Face can't be reached,
 * an older entry is served instead, so a model checked before still gets a verdict offline.
 * Requests for a repo already being read share that read.
 */
export function createModelStore({
  dir = defaultCacheDir(),
  load = loadModel,
  now = Date.now,
}: { dir?: string; load?: (repo: string) => Promise<Model>; now?: () => number } = {}): ModelStore {
  const folder = join(dir, "models");
  const reading = new Map<string, Promise<Model>>();
  const fileFor = (repo: string) => join(folder, `${repo.replace("/", "--")}.json`);

  async function read(repo: string): Promise<Entry | undefined> {
    try {
      const entry = JSON.parse(await readFile(fileFor(repo), "utf8")) as Entry;
      return entry.format === FORMAT ? entry : undefined;
    } catch {
      return undefined;
    }
  }

  async function save(repo: string, model: Model): Promise<void> {
    const entry: Entry = { format: FORMAT, savedAt: now(), model };
    const file = fileFor(repo);
    await mkdir(folder, { recursive: true });
    await writeFile(`${file}.tmp`, JSON.stringify(entry));
    await rename(`${file}.tmp`, file);
  }

  async function resolve(repo: string): Promise<Model> {
    const cached = await read(repo);
    if (cached && now() - cached.savedAt < MAX_AGE) return cached.model;
    try {
      const model = await load(repo);
      // A cache that can't be written shouldn't fail the check.
      await save(repo, model).catch((error) => console.warn(`Couldn't cache ${repo}:`, error));
      return model;
    } catch (error) {
      if (cached && error instanceof ApiFailure && error.code === "offline") return cached.model;
      throw error;
    }
  }

  return {
    get(repo) {
      let model = reading.get(repo);
      if (!model) {
        model = resolve(repo).finally(() => reading.delete(repo));
        reading.set(repo, model);
      }
      return model;
    },
  };
}
