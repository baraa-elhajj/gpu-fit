import { GgufInsights, readGgufFileInfo } from "node-llama-cpp";
import { contextStops } from "../shared/context.js";
import type { Model } from "../shared/types.js";
import { ApiFailure } from "./errors.js";
import { modelName } from "../shared/model.js";
import { ggufFiles, type TreeEntry } from "./files.js";
import { checkFileAccess, failureFor, fetchTree, fileUrl, hfToken } from "./hf.js";
import { sharedLlama } from "./llama.js";

/** The parts of `GgufInsights` the engine uses, so tests can stand in for it. */
export type ContextEstimator = Pick<
  GgufInsights,
  "isSupportedByLlamaCpp" | "trainContextSize" | "totalLayers" | "estimateContextResourceRequirementsV2"
>;

export type ModelSources = {
  fetchTree(repo: string): Promise<TreeEntry[]>;
  readHeader(repo: string, path: string): Promise<ContextEstimator>;
};

/** Used when a header doesn't say how long a context the model was trained on. */
const FALLBACK_TRAIN_CONTEXT = 8192;

/**
 * A header is a few MB, so allow for slow connections. The library's own default retries a failed
 * request 10 times with up to 16 s between tries, which would keep an offline check waiting for minutes.
 */
const HEADER_TIMEOUT = 120_000;
const HEADER_RETRIES = { retries: 2, factor: 2, minTimeout: 500, maxTimeout: 2000 };

const liveSources: ModelSources = {
  fetchTree: (repo) => fetchTree(repo),
  async readHeader(repo, path) {
    const url = fileUrl(repo, path);
    await checkFileAccess(url);
    const token = hfToken();
    let info;
    try {
      info = await readGgufFileInfo(url, {
        tokens: token ? { huggingFace: token } : undefined,
        logWarnings: false,
        fetchRetryOptions: HEADER_RETRIES,
        signal: AbortSignal.timeout(HEADER_TIMEOUT),
      });
    } catch (error) {
      throw headerFailure(error);
    }
    return GgufInsights.from(info, await sharedLlama());
  },
};

/**
 * Maps a failed header read to the PRD's error codes. `readGgufFileInfo` reports a refused
 * download as "Failed to fetch byte range: 401 Unauthorized", and a lost network as a
 * `TypeError` or a timeout.
 */
export function headerFailure(error: unknown): unknown {
  const status = /fetch byte range: (\d{3})/.exec(error instanceof Error ? error.message : "")?.[1];
  if (status) return failureFor(Number(status));
  if (error instanceof TypeError || (error instanceof DOMException && error.name === "TimeoutError")) {
    return new ApiFailure("offline");
  }
  return error;
}

/**
 * Reads the repo's file list and one header, from the smallest file. That's a few MB, not the model.
 * Context memory doesn't depend on quantization, so one header covers every file.
 */
export async function loadModel(repo: string, sources: ModelSources = liveSources): Promise<Model> {
  const files = ggufFiles(await sources.fetchTree(repo));
  const smallest = files.at(-1);
  if (!smallest) throw new ApiFailure("no_gguf");

  const insights = await sources.readHeader(repo, smallest.path);
  if (!insights.isSupportedByLlamaCpp) throw new ApiFailure("unsupported");

  return { repo, name: modelName(repo), files, context: await contextMemory(insights) };
}

/**
 * Context memory at each stop, from llama.cpp's own estimate (KV cache, graph and the rest).
 * Never a hand-written formula: those ignore sliding-window attention and overshoot by up to 4x.
 */
export async function contextMemory(insights: ContextEstimator): Promise<Model["context"]> {
  const context: Model["context"] = [];
  for (const tokens of contextStops(insights.trainContextSize ?? FALLBACK_TRAIN_CONTEXT)) {
    const { gpuVram, cpuRam } = await insights.estimateContextResourceRequirementsV2({
      contextSize: tokens,
      modelGpuLayers: insights.totalLayers,
    });
    context.push({ tokens, bytes: gpuVram + cpuRam });
  }
  return context;
}
