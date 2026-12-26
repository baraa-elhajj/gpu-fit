import { getLlama, LlamaLogLevel, type Llama } from "node-llama-cpp";

export const isAppleSilicon = process.platform === "darwin" && process.arch === "arm64";

let shared: Promise<Llama> | undefined;

/**
 * The one llama.cpp instance: Metal on Apple Silicon, where it also reports the GPU limit,
 * and the CPU build elsewhere, which is all the estimates need. Never builds llama.cpp.
 */
export function sharedLlama(): Promise<Llama> {
  shared ??= getLlama({
    gpu: isAppleSilicon ? "metal" : false,
    build: "never",
    logLevel: LlamaLogLevel.error,
    progressLogs: false,
  });
  return shared;
}
