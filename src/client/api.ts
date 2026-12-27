import type { ApiError, GpuOption, HardwareInfo, Model, SearchResult } from "../shared/types.js";

/** A failed `/api` call: one of the PRD's error codes, or "unknown" for anything else. */
export class RequestFailure extends Error {
  constructor(
    readonly code: ApiError["error"] | "unknown",
    readonly retryAfter?: number,
  ) {
    super(code);
  }
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new RequestFailure("offline");
  }
  if (response.ok) return (await response.json()) as T;
  const body = (await response.json().catch(() => ({}))) as Partial<ApiError>;
  throw new RequestFailure(body.error ?? "unknown", body.retryAfter);
}

export const api = {
  hardware: () => getJson<HardwareInfo>("/api/hardware"),
  gpus: () => getJson<GpuOption[]>("/api/gpus"),
  search: (q: string, signal?: AbortSignal) => getJson<SearchResult[]>(`/api/search?q=${encodeURIComponent(q)}`, signal),
  model: (repo: string, signal?: AbortSignal) => getJson<Model>(`/api/model?repo=${encodeURIComponent(repo)}`, signal),
};
