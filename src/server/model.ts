import { GgufInsights, readGgufFileInfo, type GgufFileInfo } from "node-llama-cpp";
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

/** What a header says about its file beyond the context estimate: enough to tell a whole model from a helper. */
export type HeaderFacts = {
  /** `general.type`: "model", or "adapter" for a LoRA. */
  type?: string;
  architecture?: string;
  /** Tensors in all of the file's parts. */
  tensors: number;
  /** The model's layers: `<architecture>.block_count`. */
  blocks?: number;
};

export type Header = { insights: ContextEstimator; facts: HeaderFacts };

export type ModelSources = {
  fetchTree(repo: string): Promise<TreeEntry[]>;
  readHeader(repo: string, path: string): Promise<Header>;
};

/** Draft models for speculative decoding: they only run beside the model they speed up. */
const DRAFT_ARCHITECTURES = new Set(["dflash"]);

/** At most this many headers are read, smallest file first, looking for a whole model's. */
const MAX_HEADERS = 3;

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
    const options: ReadOptions = {
      tokens: token ? { huggingFace: token } : undefined,
      logWarnings: false,
      fetchRetryOptions: HEADER_RETRIES,
      signal: AbortSignal.timeout(HEADER_TIMEOUT),
    };
    let info;
    try {
      info = await readGgufFileInfo(url, options);
    } catch (error) {
      if (!(error instanceof Error && PAST_THE_END.test(error.message))) throw headerFailure(error);
      try {
        info = await readMetadataFirstSplit(url, options);
      } catch (retryError) {
        throw headerFailure(retryError);
      }
      if (!info) throw headerFailure(error);
    }
    return { insights: await GgufInsights.from(withoutPreTokenizer(info), await sharedLlama()), facts: headerFacts(info) };
  },
};

const PRE_TOKENIZER_KEY = "tokenizer.ggml.pre";

/** The pre-tokenizer's key as a header holds it: the key's length (u64), the key, then its value's type (u32, 8 for a string). */
const PRE_TOKENIZER_ENTRY = (() => {
  const length = Buffer.alloc(8);
  length.writeBigUInt64LE(BigInt(PRE_TOKENIZER_KEY.length));
  const type = Buffer.alloc(4);
  type.writeUInt32LE(8);
  return Buffer.concat([length, Buffer.from(PRE_TOKENIZER_KEY, "latin1"), type]);
})();

/**
 * The header with its pre-tokenizer's name hidden from llama.cpp, which `GgufInsights` hands it.
 * `estimateContextResourceRequirementsV2` loads the model from its header to measure it, vocabulary
 * included, and llama.cpp refuses a pre-tokenizer newer than itself, such as Qwen4's `qwen4`: it
 * prints "failed to load model", and the estimate falls back to a formula that put Qwen4's context
 * 2.4 to 4 times too high. The pre-tokenizer only picks how text is split, never memory: with no name
 * llama.cpp uses its default, and every model that loaded before gives the same numbers. Renaming the
 * key's last letter keeps every offset. Copies the header's bytes; the parsed metadata keeps the name.
 */
export function withoutPreTokenizer(info: GgufFileInfo): GgufFileInfo {
  return {
    ...info,
    sourceData: info.sourceData.map((data) => {
      if (data.type !== "buffer") return data;
      const at = data.buffer.indexOf(PRE_TOKENIZER_ENTRY);
      if (at < 0) return data;
      const buffer = Buffer.from(data.buffer);
      buffer.write("_", at + 8 + PRE_TOKENIZER_KEY.length - 1, "latin1");
      return { type: "buffer", buffer };
    }),
  };
}

type ReadOptions = NonNullable<Parameters<typeof readGgufFileInfo>[1]>;

const SPLIT_URL = /-(\d{5})-of-(\d{5})\.gguf$/i;
/** How `readGgufFileInfo` fails on a first split part with no tensors: it reads past the part's end. */
const PAST_THE_END = /exceeds the file size/;

/**
 * Reads a split file whose first part holds only the metadata, as `gguf-split --no-tensor-first-split`
 * writes it. `readGgufFileInfo` looks for tensor data past the end of such a part, so this reads the
 * part's metadata alone, then every other part with its tensor info, and splices them as
 * `readGgufFileInfo` does. Undefined when the first part has tensors after all: not this case.
 */
async function readMetadataFirstSplit(url: string, options: ReadOptions): Promise<GgufFileInfo | undefined> {
  const split = SPLIT_URL.exec(url);
  if (!split || split[1] !== "00001") return undefined;
  const first = await readGgufFileInfo(url, { ...options, spliceSplitFiles: false, readTensorInfo: false });
  if (Number(first.tensorCount) !== 0) return undefined;
  const parts = Array.from({ length: Number(split[2]) - 1 }, (_, i) => url.replace(SPLIT_URL, `-${String(i + 2).padStart(5, "0")}-of-${split[2]}.gguf`));
  const rest = await Promise.all(parts.map((part) => readGgufFileInfo(part, { ...options, spliceSplitFiles: false })));
  return spliceParts(first, rest);
}

/** A first part with no tensors and the parts after it, as one file's info, the way `readGgufFileInfo` splices parts. */
export function spliceParts(first: GgufFileInfo, rest: GgufFileInfo[]): GgufFileInfo {
  const parts = [first, ...rest];
  return {
    ...first,
    splicedParts: parts.length,
    totalTensorCount: parts.reduce((sum, part) => sum + Number(part.totalTensorCount), 0),
    totalMetadataSize: parts.reduce((sum, part) => sum + part.totalMetadataSize, 0),
    totalTensorInfoSize: parts.reduce((sum, part) => sum + (part.totalTensorInfoSize ?? 0), 0),
    fullTensorInfo: rest.flatMap((part, i) => (part.fullTensorInfo ?? []).map((tensor) => ({ ...tensor, filePart: i + 2 }))),
    sourceData: parts.flatMap((part) => part.sourceData),
  };
}

export function headerFacts(info: GgufFileInfo): HeaderFacts {
  const general = info.metadata.general as { type?: string; architecture?: string };
  return {
    type: general.type,
    architecture: general.architecture,
    tensors: Number(info.totalTensorCount),
    blocks: info.architectureMetadata.block_count,
  };
}

/**
 * Whether a header is a whole model's, and not a helper's that `ggufFiles` didn't catch by name: a LoRA
 * adapter, a vocabulary with no weights, a draft model, or an MTP head (the tensors of one extra
 * prediction layer, fewer than the model's layers; a whole model has several per layer).
 */
export function isWholeModel(facts: HeaderFacts): boolean {
  if (facts.type === "adapter" || facts.tensors === 0) return false;
  if (facts.architecture !== undefined && DRAFT_ARCHITECTURES.has(facts.architecture)) return false;
  return facts.blocks === undefined || facts.tensors >= facts.blocks;
}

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
 * Context memory doesn't depend on quantization, so one header covers every file. A header that
 * isn't a whole model's (`isWholeModel`) says nothing about the model's context, and its file isn't a
 * version either: it's dropped, and the next smallest file's header is read, up to `MAX_HEADERS`.
 */
export async function loadModel(repo: string, sources: ModelSources = liveSources): Promise<Model> {
  let files = ggufFiles(await sources.fetchTree(repo));
  for (const file of [...files].reverse().slice(0, MAX_HEADERS)) {
    const { insights, facts } = await sources.readHeader(repo, file.path);
    if (!isWholeModel(facts)) {
      files = files.filter((other) => other !== file);
      continue;
    }
    if (!insights.isSupportedByLlamaCpp) throw new ApiFailure("unsupported");
    return { repo, name: modelName(repo), files, context: await contextMemory(insights) };
  }
  throw new ApiFailure("no_gguf");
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
