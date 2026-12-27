// Shapes shared by the server and the browser. All memory is in bytes.

type HardwareBase = {
  /** Without "NVIDIA ", "GeForce " or "Apple ", e.g. "RTX 4060 Ti". */
  name: string;
  source: "detected" | "picked";
  /** System RAM. On Apple, all unified memory. */
  ram: number;
};

export type NvidiaHardware = HardwareBase & {
  kind: "nvidia";
  vram: number;
  /** Detected cards only. */
  vramUsed?: number;
};

export type AppleHardware = HardwareBase & {
  kind: "apple";
  gpuLimit: number;
};

export type Hardware = NvidiaHardware | AppleHardware;

/** `/api/hardware`: this computer's GPU (the NVIDIA card with the most memory), its other cards, and its RAM. */
export type HardwareInfo = { detected: Hardware | null; others: Hardware[]; ram: number };

export type ModelFile = {
  /** Quantization label such as "Q4_K_M", unique within the model. */
  label: string;
  /** Path in the repo. For split files, the first part. */
  path: string;
  /** All parts added up. */
  bytes: number;
};

export type Model = {
  repo: string;
  /** The repo without owner and "-GGUF", hyphens as spaces. */
  name: string;
  /** Largest first. */
  files: ModelFile[];
  /** Context memory at each context stop, smallest first. */
  context: { tokens: number; bytes: number }[];
};

export type ApiError = {
  error: "no_gguf" | "gated" | "unsupported" | "rate_limited" | "offline";
  /** Seconds. */
  retryAfter?: number;
};

/** One result of `/api/search`. */
export type SearchResult = {
  repo: string;
  downloads: number;
  /** Downloading needs a Hugging Face login and `HF_TOKEN` isn't set, so the result says "Login needed". */
  gated: boolean;
};

/** One card or chip in the GPU picker, from `@huggingface/tasks`' `SKUS`. */
export type GpuOption = {
  kind: "nvidia" | "apple";
  /** Without "NVIDIA ", "GeForce " or "Apple ". */
  name: string;
  /** The sizes it's sold with, in bytes. The user picks one when there are several. */
  memory: number[];
  /** Other names to search by, such as "DGX Spark". */
  aliases: string[];
};
