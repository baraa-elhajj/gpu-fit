import type { SearchResult } from "../shared/types.js";
import { ApiFailure } from "./errors.js";
import type { TreeEntry } from "./files.js";

export const HF_ORIGIN = "https://huggingface.co";

/**
 * The PRD's `owner/name` pattern, `^[\w.-]+/[\w.-]+$`, also refusing `.` and `..` as a part:
 * no repo is called that, and they would change the path of the URL they go into.
 */
export const REPO = /^(?!\.+\/)[\w.-]+\/(?!\.+$)[\w.-]+$/;

/** A Hugging Face API call that takes longer than this counts as offline. */
const API_TIMEOUT = 15_000;

export function hfToken(): string | undefined {
  return process.env.HF_TOKEN?.trim() || undefined;
}

/** The URL `readGgufFileInfo` reads a header from. */
export function fileUrl(repo: string, path: string): string {
  return `${HF_ORIGIN}/${repo}/resolve/main/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** GGUF repos matching `q`, most downloaded first. */
export async function searchModels(q: string): Promise<SearchResult[]> {
  const url = new URL("/api/models", HF_ORIGIN);
  for (const [key, value] of [
    ["search", q],
    ["filter", "gguf"],
    ["sort", "downloads"],
    ["limit", "20"],
    ["expand", "downloads"],
    ["expand", "gated"],
  ]) {
    url.searchParams.append(key!, value!);
  }
  const models = (await (await hfFetch(url.href)).json()) as { id: string; downloads?: number; gated?: false | string }[];
  // With HF_TOKEN set, the app doesn't say "Login needed": the token may have access.
  const loggedIn = hfToken() !== undefined;
  return models.map((model) => ({ repo: model.id, downloads: model.downloads ?? 0, gated: Boolean(model.gated) && !loggedIn }));
}

/** Every file in the repo, following Hugging Face's pagination. */
export async function fetchTree(repo: string): Promise<TreeEntry[]> {
  const entries: TreeEntry[] = [];
  let url: string | undefined = `${HF_ORIGIN}/api/models/${repo}/tree/main?recursive=true`;
  while (url) {
    const response = await hfFetch(url);
    entries.push(...((await response.json()) as TreeEntry[]));
    url = nextPage(response.headers.get("link"));
  }
  return entries;
}

/**
 * Checks that a file can be downloaded before reading its header. Gated repos list their files
 * without a login but refuse the download, and this one request says so with the right error.
 */
export async function checkFileAccess(url: string): Promise<void> {
  await hfFetch(url, { method: "HEAD", redirect: "manual" });
}

/** Fetches from huggingface.co with `HF_TOKEN` when set, mapping failures to the PRD's error codes. */
async function hfFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = hfToken();
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      signal: AbortSignal.timeout(API_TIMEOUT),
    });
  } catch {
    throw new ApiFailure("offline");
  }
  // With `redirect: "manual"`, a redirect to the file's storage means the file is there.
  if (response.ok || (response.status >= 300 && response.status < 400)) return response;
  throw failureFor(response.status, response.headers);
}

/** The error for a status Hugging Face answered with. */
/** The wait shown when Hugging Face limits requests without saying for how long. */
const DEFAULT_RETRY_AFTER = 60;

export function failureFor(status: number, headers?: Headers): Error {
  if (status === 401 || status === 403) return new ApiFailure("gated");
  if (status === 429) {
    // `RateLimit: "api";r=0;t=55` says the limit resets in 55 seconds; `Retry-After: 55` is the standard way.
    const seconds = /\bt=(\d+)/.exec(headers?.get("ratelimit") ?? "")?.[1] ?? /^\d+$/.exec(headers?.get("retry-after") ?? "")?.[0];
    return new ApiFailure("rate_limited", seconds === undefined ? DEFAULT_RETRY_AFTER : Number(seconds));
  }
  return new Error(`Hugging Face answered ${status}`);
}

/** The `rel="next"` URL of a `Link` header, only if it stays on huggingface.co. */
function nextPage(link: string | null): string | undefined {
  const next = link?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
  return next && new URL(next).origin === HF_ORIGIN ? next : undefined;
}
