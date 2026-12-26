// The engine script: `npm run check -- <repo> <label> [context]`, e.g.
// `npm run check -- unsloth/Qwen3-32B-GGUF Q4_K_M 8K`. Prints weights, context memory
// and the verdict for this computer, to compare against the PRD and against llama.cpp by hand.
import { formatTokens } from "../shared/context.js";
import type { Hardware } from "../shared/types.js";
import { formatGB, legendGB } from "../shared/units.js";
import { verdict, type Verdict } from "../shared/verdict.js";
import { ApiFailure } from "./errors.js";
import { detectHardware } from "./hardware.js";
import { REPO } from "./hf.js";
import { loadModel } from "./model.js";

const [repo, label, contextArg = "8K"] = process.argv.slice(2);
const tokens = parseTokens(contextArg);
if (!repo || !REPO.test(repo) || !label || tokens === undefined) {
  fail("Usage: npm run check -- <owner/repo> <label> [context, default 8K]");
}

const started = performance.now();
const [{ detected }, model] = await Promise.all([detectHardware(), loadModel(repo).catch(explain)]);
const seconds = ((performance.now() - started) / 1000).toFixed(1);

const file = model.files.find((f) => f.label.toUpperCase() === label.toUpperCase());
if (!file) fail(`No ${label} file. This repo has: ${model.files.map((f) => f.label).join(", ")}`);
const context = model.context.find((c) => c.tokens === tokens);
if (!context) fail(`No ${contextArg} stop. This model has: ${model.context.map((c) => formatTokens(c.tokens)).join(", ")}`);

const legend = legendGB(file.bytes, context.bytes);
console.log(`${model.repo}, ${file.label} (${file.path}), read in ${seconds} s\n`);
row("Model weights", legend.weights, file.bytes);
row(`Context, ${formatTokens(tokens)} tokens`, legend.context, context.bytes);
row("Needs", legend.need, file.bytes + context.bytes);

console.log("\nContext memory at every stop:");
for (const stop of model.context) row(`  ${formatTokens(stop.tokens)}`, formatGB(stop.bytes), stop.bytes);

console.log();
if (!detected) {
  console.log("No NVIDIA card or Apple Silicon chip found on this computer.");
} else {
  console.log(`This computer: ${describe(detected)}`);
  console.log(`Verdict: ${summarize(verdict(detected, file.bytes, context.bytes))}`);
}
// The shared llama.cpp instance keeps the process alive.
process.exit(0);

function row(name: string, gb: string, bytes: number): void {
  console.log(`${name.padEnd(24)}${gb.padStart(7)} GB ${String(bytes).padStart(14)} bytes`);
}

function describe(hardware: Hardware): string {
  const ram = `${formatGB(hardware.ram)} GB RAM`;
  return hardware.kind === "nvidia"
    ? `${hardware.name}, ${formatGB(hardware.vram)} GB VRAM (${formatGB(hardware.vramUsed ?? 0)} GB in use), ${ram}`
    : `${hardware.name}, GPU limit ${formatGB(hardware.gpuLimit)} GB, ${ram}`;
}

function summarize(result: Verdict): string {
  if (result.answer === "yes") return `Yes, ${formatGB(result.spare)} GB spare`;
  if (result.answer === "slow") return `Slow, ${formatGB(result.over)} GB over`;
  return `No, ${formatGB(result.short)} GB short`;
}

/** "8K" is 8192 tokens, "1M" is 1048576, "4096" is 4096. */
function parseTokens(text: string): number | undefined {
  const match = /^(\d+)([KM]?)$/i.exec(text.trim());
  if (!match) return undefined;
  const unit = { "": 1, K: 1024, M: 1024 ** 2 }[match[2]!.toUpperCase() as "" | "K" | "M"];
  return Number(match[1]) * unit;
}

function explain(error: unknown): never {
  if (error instanceof ApiFailure) {
    const retry = error.retryAfter === undefined ? "" : ` Try again in ${error.retryAfter} seconds.`;
    fail(`Hugging Face: ${error.code}.${retry}`);
  }
  throw error;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
