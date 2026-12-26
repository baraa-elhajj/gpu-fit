import { execFile } from "node:child_process";
import { totalmem } from "node:os";
import { promisify } from "node:util";
import type { Llama } from "node-llama-cpp";
import { displayName } from "../shared/hardware.js";
import type { AppleHardware, Hardware, NvidiaHardware } from "../shared/types.js";
import { isAppleSilicon, sharedLlama } from "./llama.js";

const MiB = 1024 ** 2;

export type DetectedHardware = { detected: Hardware | null; others: Hardware[]; ram: number };

/** This computer's GPU and RAM. With several NVIDIA cards, the one with the most memory. */
export async function detectHardware(): Promise<DetectedHardware> {
  const ram = totalmem();
  if (isAppleSilicon) {
    const detected = await sharedLlama()
      .then((llama) => detectApple(llama, ram))
      .catch(() => null);
    return { detected, others: [], ram };
  }
  const [detected = null, ...others] = await detectNvidia(ram);
  return { detected, others, ram };
}

/** Runs `nvidia-smi`; resolves to its output, or undefined when it's missing, fails or times out. */
export type NvidiaSmi = () => Promise<string | undefined>;

const runNvidiaSmi: NvidiaSmi = async () => {
  try {
    const { stdout } = await promisify(execFile)(
      "nvidia-smi",
      ["--query-gpu=name,memory.total,memory.used", "--format=csv,noheader,nounits"],
      { timeout: 3000, windowsHide: true },
    );
    return stdout;
  } catch {
    return undefined;
  }
};

/** NVIDIA cards, the one with the most memory first. Empty when there are none. */
export async function detectNvidia(ram: number, run: NvidiaSmi = runNvidiaSmi): Promise<NvidiaHardware[]> {
  const stdout = await run();
  return stdout === undefined ? [] : parseNvidiaSmi(stdout, ram);
}

/** Parses `name, memory.total, memory.used` lines in MiB. A card with non-numeric memory counts as not detected. */
export function parseNvidiaSmi(stdout: string, ram: number): NvidiaHardware[] {
  const cards: NvidiaHardware[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const fields = line.split(",").map((field) => field.trim());
    if (fields.length < 3) continue;
    const [total, used] = fields.slice(-2).map(Number) as [number, number];
    const name = fields.slice(0, -2).join(", ");
    if (!name || !Number.isFinite(total) || !Number.isFinite(used) || total <= 0) continue;
    cards.push({
      kind: "nvidia",
      name: displayName(name),
      source: "detected",
      ram,
      vram: total * MiB,
      vramUsed: used * MiB,
    });
  }
  // Stable sort keeps nvidia-smi's order between cards of the same size.
  return cards.sort((a, b) => b.vram - a.vram);
}

/** The Mac's GPU limit as Metal reports it today, which changes with the macOS version. */
export async function detectApple(
  llama: Pick<Llama, "getVramState" | "getGpuDeviceNames">,
  ram: number,
): Promise<AppleHardware | null> {
  const [{ total }, [name]] = await Promise.all([llama.getVramState(), llama.getGpuDeviceNames()]);
  if (!name || !(total > 0)) return null;
  return { kind: "apple", name: displayName(name), source: "detected", ram, gpuLimit: total };
}
